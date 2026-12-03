/*
 * Ciclo de dia y noche con un cielo procedural (sin imagenes).
 *
 * Dibuja el cielo con vs_sky.glsl / fs_sky.glsl y, ademas, mueve la luz de la
 * escena (Light3D) para que acompane al sol de dia y a la luna de noche.
 *
 * Uso en la escena:
 *   constructor:  this.sky = new DaySky(gl, this.sun, [18, 0, 17]);
 *   render():     this.sky.update(deltaTime);                  // antes de mandar los uniforms de luz
 *                 this.sky.draw(viewProjectionMatrix, this.camera.posArray);  // antes de dibujar el mapa
 *   setupUI():    this.sky.setupUI(gui);
 */


'use strict';

import * as twgl from 'twgl-base.js';
import type GUI from 'lil-gui';
import { M4, type Mat4, type Vec3 } from './3d-lib';
import { type Color } from './color.ts';
import { Light3D } from './light3d.ts';

import vsSkyGLSL from '../assets/shaders/vs_sky.glsl?raw';
import fsSkyGLSL from '../assets/shaders/fs_sky.glsl?raw';


// Igual que smoothstep de GLSL (con a < b)
function smoothstep(a: number, b: number, x: number): number {
    const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
}

// Mezcla lineal de dos colores: 0 = a, 1 = b
function mix(a: number[], b: number[], t: number): number[] {
    return a.map((v, i) => v + (b[i] - v) * t);
}


export class DaySky {

    // Hora del dia (0 a 24). Solo cambia con los botones de setupUI.
    settings = {
        hour: 12,
    };

    // Vector unitario que apunta al sol (lo usa el shader del cielo)
    sunDir: number[] = [0, 1, 0];

    private readonly gl: WebGL2RenderingContext;
    private readonly light: Light3D;
    private readonly center: number[];
    private readonly programInfo: twgl.ProgramInfo;
    private readonly bufferInfo: twgl.BufferInfo;
    private readonly vao: WebGLVertexArrayObject;
    private clock: number = 0;   // segundos, para el brillo de las estrellas

    /*
     * light:  la luz de la escena, que se va a mover y a cambiar de color.
     * center: punto alrededor del cual "orbita" la luz (el centro del mapa).
     */
    constructor(gl: WebGL2RenderingContext, light: Light3D, center: number[] = [0, 0, 0]) {
        this.gl = gl;
        this.light = light;
        this.center = center;

        this.programInfo = twgl.createProgramInfo(gl, [vsSkyGLSL, fsSkyGLSL]);

        // Un solo triangulo enorme que cubre toda la pantalla
        this.bufferInfo = twgl.createBufferInfoFromArrays(gl, {
            a_position: { numComponents: 2, data: [-1, -1, 3, -1, -1, 3] },
        });
        this.vao = twgl.createVAOFromBufferInfo(gl, this.programInfo, this.bufferInfo);

        this.apply();
    }

    /*
     * Avanza el reloj y actualiza el sol y la luz.
     * deltaMs es el mismo deltaTime que recibe render().
     */
    update(deltaMs: number): void {
        this.clock += deltaMs / 1000;
        this.apply();
    }

    /*
     * Dibuja el cielo. Va ANTES que el resto de la escena: no usa el
     * depth test, asi que todo lo que se dibuje despues queda encima.
     */
    draw(viewProjectionMatrix: Mat4, cameraPos: Vec3): void {
        const { gl } = this;

        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);

        gl.useProgram(this.programInfo.program);
        twgl.setUniforms(this.programInfo, {
            u_invViewProj: M4.inverse(viewProjectionMatrix),
            u_cameraPos: cameraPos,
            u_sunDir: this.sunDir,
            u_time: this.clock,
        });
        gl.bindVertexArray(this.vao);
        twgl.drawBufferInfo(gl, this.bufferInfo);

        // La escena espera tenerlos prendidos
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.CULL_FACE);
    }

    // Calcula la direccion del sol y ajusta la luz de la escena
    private apply(): void {
        // 6h: sale por +X, 12h: arriba, 18h: se pone por -X, 0h: abajo.
        // El 0.25 en Z inclina un poco la trayectoria.
        const angle = (this.settings.hour - 6) / 24 * 2 * Math.PI;
        const x = Math.cos(angle);
        const y = Math.sin(angle);
        const z = 0.25;
        const len = Math.hypot(x, y, z);
        const sun = [x / len, y / len, z / len];
        this.sunDir = sun;

        const e = sun[1];                                   // altura del sol
        const day = smoothstep(-0.18, 0.22, e);             // 0 = noche, 1 = dia
        const twilight = Math.exp(-((e / 0.22) ** 2));      // maximo al amanecer / atardecer
        const sunPower = smoothstep(0.0, 0.15, e);          // 0 con el sol bajo el horizonte
        const moonPower = smoothstep(0.0, 0.15, -e);

        // De dia la luz viene del sol, de noche de la luna (lado contrario).
        // En el cambio las dos potencias son 0, asi que el salto no se nota.
        const side = e >= 0 ? 1 : -1;
        const distance = 40;
        this.light.position.x = this.center[0] + sun[0] * side * distance;
        this.light.position.y = this.center[1] + sun[1] * side * distance;
        this.light.position.z = this.center[2] + sun[2] * side * distance;

        const sunColor = mix([1.0, 0.97, 0.9], [1.0, 0.6, 0.35], twilight);
        const moonColor = [0.22, 0.28, 0.5];
        const ambient = mix([0.09, 0.11, 0.2], [0.3, 0.3, 0.3], day);
        const diffuse = [0, 1, 2].map(i => sunColor[i] * sunPower + moonColor[i] * moonPower);

        this.light.ambient = [...ambient, 1.0] as Color;
        this.light.diffuse = [...diffuse, 1.0] as Color;
        this.light.specular = [...diffuse, 1.0] as Color;
    }

    // Controles en la GUI
    setupUI(gui: GUI): void {
        const folder = gui.addFolder('Sky:');

        // 6.6 = sol recien salido (con el brillo naranja), 12 = sol arriba, 0 = noche
        const presets = {
            amanecer: () => { this.settings.hour = 6.6; },
            mediodia: () => { this.settings.hour = 12; },
            noche: () => { this.settings.hour = 0; },
        };
        folder.add(presets, 'amanecer').name('amanecer');
        folder.add(presets, 'mediodia').name('mediodia');
        folder.add(presets, 'noche').name('noche');
    }
}