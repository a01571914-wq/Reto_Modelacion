/*
 * Traffic simulation: cars and traffic lights from the Python server
 * (TrafficBackend/city_server.py), with interpolated movement.
 *
 * Requires running the server from the TC2008B repo:
 * TC2008B/BaseProject/Backend/agents_server.py
 *
 * Gilberto Echeverria
 * 2026-09-04
 */


'use strict';

import * as twgl from 'twgl-base.js';
import GUI from 'lil-gui';
import { M4, V3, type Mat4, type Vec3 } from '../libs/3d-lib';
import { Scene } from '../libs/scene_multi_shader.js';
import { randomColor } from '../libs/color.ts';
import { Object3DProgram } from '../libs/object3d_multi_shader.ts';
import { Camera3D } from '../libs/camera3d.ts';
import { Light3D } from '../libs/light3d.ts';   // TEMP: teammate's step 2
import { cubeFaceColors } from '../libs/shapes.ts';

// Functions and arrays for the communication with the API
import { agents, obstacles, trafficLights, stats, initAgentsModel,
         update, getAgents, getObstacles,
         getTrafficLights } from '../libs/api_connection.js';

// Define the shader code, using GLSL 3.00
import vsColorGLSL from '../assets/shaders/vs_color.glsl?raw';
import fsColorGLSL from '../assets/shaders/fs_color.glsl?raw';

class APIConnectionScene extends Scene {

    // Variable for the scene settings
    settings = {
        // Speed in degrees
        rotationSpeed: {
            x: 10,
            y: 10,
            z: 10,
        },
        updateDelay: 1000,
    };

    // Duration of the animation in milliseconds
    camera: Camera3D;
    object: Object3DProgram;
    elapsed: number = 0;
    updating: boolean = false;    // avoids overlapping requests

    constructor(gl: WebGL2RenderingContext) {
        super(gl, {
            color: {vs: vsColorGLSL, fs: fsColorGLSL},
        });

        // Configure the camera for this scene
        this.camera = new Camera3D(
            0,              // ID
            45,             // Distance to target
            0,              // Azimut
            1.1,            // Elevation
            [0, 0, 10],
            [18, 0, 17]);   // Target: center of the 36 x 35 map
        // Make the camera respond to keyboard events
        this.camera.setupControls();

        // Create a base cube object to be replicated in the scene
        this.object = this.addObject('cube', 'color', cubeFaceColors(0.5), randomColor());

        // TEMP (teammate's step 3): placeholder cubes for the car and the
        // traffic light. Replace with the OBJ models, keeping these names.
        this.addObject('car', 'color', cubeFaceColors(0.3), randomColor());
        const trafficLightBase = this.addObject('trafficLight', 'color', cubeFaceColors(0.3), randomColor()); 
        trafficLightBase.transforms.s = { x: 0.5, y: 4, z: 0.5 };   // tall pillar, easy to see 

        // TEMP (teammate's step 2): light above the map
        this.addLight('main', new Light3D(
            0,                      // ID
            [18, 40, 17],           // Position
            [0.4, 0.4, 0.4, 1.0],   // Ambient
            [1.0, 1.0, 1.0, 1.0],   // Diffuse
            [1.0, 1.0, 1.0, 1.0],   // Specular
        ));
    }

    prepareObject(
        name: string,
        object: Object3DProgram,
        viewProjectionMatrix: Mat4,
        position: Vec3 = object.posArray,
    ): void {
        // Get the WebGL context and program info

        // Prepare the vector for translation and scale
        const v3_tra: Vec3 = position;
        const v3_sca: Vec3 = object.scaArray;

        // Create the individual transform matrices
        const scaMat: Mat4 = M4.scale(v3_sca);
        const rotXMat: Mat4 = M4.rotationX(object.transforms.rr.x);
        const rotYMat: Mat4 = M4.rotationY(object.transforms.rr.y);
        const rotZMat: Mat4 = M4.rotationZ(object.transforms.rr.z);
        const traMat: Mat4 = M4.translation(v3_tra);

        // Create the composite matrix with all transformations
        let transforms: Mat4 = M4.identity();
        transforms = M4.multiply(scaMat, transforms);
        transforms = M4.multiply(rotXMat, transforms);
        transforms = M4.multiply(rotYMat, transforms);
        transforms = M4.multiply(rotZMat, transforms);
        transforms = M4.multiply(traMat, transforms);

        // Apply the projection to the final matrix for the
        // World-View-Projection
        const wvpMat: Mat4 = M4.multiply(viewProjectionMatrix, transforms);

        // The matrix to be used for normal transformations
        const normalMat = M4.transpose(M4.inverse(transforms));

        let uniforms = {
            u_world: transforms,
            u_worldViewProjection: wvpMat,
            u_worldInverseTransform: normalMat,
            u_ambientColor: object.color,
            u_diffuseColor: object.color,
            u_specularColor: object.color,
            u_shininess: object.shininess,
        }

        this.drawObject(name, uniforms);
    }

    // Function to do the actual display of the scene
    async render(deltaTime: number): Promise<number> {
        const { gl } = this;

        // Clear the canvas
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        // Tell webgl to cull faces
        gl.enable(gl.CULL_FACE);
        gl.enable(gl.DEPTH_TEST);

        // Scene uniforms
        const light = this.getLight('main');   // TEMP: teammate's step 2
        const globalUniforms = {
            u_viewWorldPosition: this.camera.posArray,
            // TEMP: teammate's step 2
            u_lightWorldPosition: light.posArray,
            u_ambientLight: light.ambient,
            u_diffuseLight: light.diffuse,
            u_specularLight: light.specular,
        }
        // Set the global uniforms for all the programs used
        for (const [_name, program] of this.programs) {
            gl.useProgram(program.program);
            twgl.setUniforms(program, globalUniforms);
        }

        // Check for camera keys and update the camera position
        this.camera.checkKeys();
        const viewProjectionMatrix = this.camera.setupViewProjection(gl);

        this.renderObstacles(viewProjectionMatrix);

        for (const o of trafficLights) {
            this.prepareObject('trafficLight', o, viewProjectionMatrix);
        }
        this.renderAgents(viewProjectionMatrix);

        // Time since the last update, used for the interpolation
        this.elapsed += deltaTime;

        // Stop asking for updates when the server says running: false
        if (stats.running && !this.updating
            && this.elapsed >= this.settings.updateDelay) {
            this.updating = true;
            await update(this, 'car', 'trafficLight');
            this.updating = false;
            this.elapsed = 0;
        }

        return 0;
    }

    renderObstacles(
        viewProjectionMatrix: Mat4,
    ): void {
        for (const object of obstacles) {
                this.prepareObject('cube', object, viewProjectionMatrix);
        }

    }

    renderAgents(
        viewProjectionMatrix: Mat4,
    ): void {
        // 0 = at the old position, 1 = at the new one
        const t = this.settings.updateDelay > 0
            ? Math.min(this.elapsed / this.settings.updateDelay, 1)
            : 1;

        for (const car of agents) {
            const a = car.oldPosArray as unknown as Vec3;
            const b = car.posArray;
            const pos = V3.create(
                a[0] + (b[0] - a[0]) * t,
                a[1] + (b[1] - a[1]) * t,
                a[2] + (b[2] - a[2]) * t,
            );
            this.prepareObject('car', car, viewProjectionMatrix, pos);
        }
    }

    // Setup UI controls
    setupUI() {
        const gui = new GUI();

        const animFolder = gui.addFolder('Animation:');
        animFolder.add(this.settings, 'updateDelay', 0, 2000);

        const statsFolder = gui.addFolder('Simulation:');
        statsFolder.add(stats, 'currentStep').name('step').listen().disable();
        statsFolder.add(stats, 'activeCars').name('active cars').listen().disable();
        statsFolder.add(stats, 'arrived').name('arrived').listen().disable();
    }
}

/*
 * Main function to initialize the WebGL context, create the scene, and set up the UI.
 */
async function main(): Promise<number> {
    const canvas = document.querySelector('canvas');
    if (!canvas) {
        throw new Error('No canvas element found in the document');
    }

    const gl = canvas.getContext('webgl2');
    if (!gl) {
        throw new Error('WebGL2 is not supported by this browser');
    }

    const scene = new APIConnectionScene(gl);

    // Initialize the agents model
    await initAgentsModel();

    // Get the agents and obstacles
    await getAgents(scene, 'car');
    await getObstacles(scene, 'cube');
    await getTrafficLights(scene, 'trafficLight');

    scene.setupUI();
    scene.draw(0);

    return 0;
}

main()