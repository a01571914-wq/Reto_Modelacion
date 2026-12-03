/*
 * Traffic simulation: cars and traffic lights from the Python server
 * (TrafficBackend/city_server.py), with interpolated movement.
 *
 * Basado en random_agents.ts (BaseProject) y en
 * 15_API_Connection/02_lit_objects.ts (TC2008B, rama phong).
 *
 * Pasos 1-4: archivos, luces, modelos OBJ y mapa estatico.
 * Pasos 5-8: autos dinamicos, semaforos, interpolacion y GUI.
 * Extra: ciclo de dia y noche con cielo procedural (libs/sky.ts).
 */


'use strict';

import * as twgl from 'twgl-base.js';
import GUI from 'lil-gui';
import { M4, V3, type Mat4, type Vec3 } from '../libs/3d-lib';
import { exportHeatmapPNG, resetHeatmap } from '../libs/heatmap.ts';
import { Scene } from '../libs/scene_multi_shader.js';
import { type Color } from '../libs/color.ts';
import { Object3DProgram, GeometryTemplate } from '../libs/object3d_multi_shader.ts';
import { Camera3D } from '../libs/camera3d.ts';
import { Light3D } from '../libs/light3d.ts';                       // Paso 2
import { ObjLoader, type ObjArrays, type MaterialGroup } from '../libs/obj_loader.js';  // Paso 3
import { DaySky } from '../libs/sky.ts';                            // Dia y noche

// Functions and arrays for the communication with the API
import { agents, turns, obstacles, roads, destinations, trafficLights, stats,
         initAgentsModel, update, getAgents, getObstacles,
         getRoads, getDestinations, getTrafficLights,
         simConfig, sendConfig, resetSimulation } from '../libs/api_connection.js';

// Shaders Phong del repo (se quedan como estan)
import vsColorGLSL from '../assets/shaders/vs_color.glsl?raw';
import fsColorGLSL from '../assets/shaders/fs_color.glsl?raw';
// TEXTURAS: Phong con sampler2D (para los autos)
import vsTextureGLSL from '../assets/shaders/vs_texture.glsl?raw';
import fsTextureGLSL from '../assets/shaders/fs_texture.glsl?raw';

// Paso 3: modelos OBJ
import mcqueenObj from '../assets/models/LightingMcqueen.obj?raw';
import mcqueenMtl from '../assets/models/LightingMcqueen.mtl?raw';
import luigiObj from '../assets/models/Luigi.obj?raw';
import luigiMtl from '../assets/models/Luigi.mtl?raw';
import filmoreObj from '../assets/models/Filmore.obj?raw';
import filmoreMtl from '../assets/models/Filmore.mtl?raw';
import francescoObj from '../assets/models/FrancescoBernoulli.obj?raw';
import francescoMtl from '../assets/models/FrancescoBernoulli.mtl?raw';
import guidoObj from '../assets/models/Guido.obj?raw';
import guidoMtl from '../assets/models/Guido.mtl?raw';
import materObj from '../assets/models/Mater.obj?raw';
import materMtl from '../assets/models/Mater.mtl?raw';
import ramoneObj from '../assets/models/Ramone.obj?raw';
import ramoneMtl from '../assets/models/Ramone.mtl?raw';
import modelObj from '../assets/models/model.obj?raw';
import modelMtl from '../assets/models/model.mtl?raw';
import sheriffObj from '../assets/models/Sheriff.obj?raw';
import sheriffMtl from '../assets/models/Sheriff.mtl?raw';
import docHudsonObj from '../assets/models/dochudson.obj?raw';
import docHudsonMtl from '../assets/models/dochudson.mtl?raw';
import sallyObj from '../assets/models/sally.obj?raw';
import sallyMtl from '../assets/models/sally.mtl?raw';
import floObj from '../assets/models/Flo.obj?raw';
import floMtl from '../assets/models/Flo.mtl?raw';
import stoplightObj from '../assets/models/stoplight_1.obj?raw';
import stoplightMtl from '../assets/models/stoplight_1.mtl?raw';
import cubeObj from '../assets/models/cube_normals.obj?raw';
import cozyConeObj from '../assets/models/cozycone9_sketchfab.obj?raw';
import cozyConeMtl from '../assets/models/cozycone9_sketchfab.mtl?raw';
import roadObj from '../assets/models/road.obj?raw';
// Skyline: varios edificios en un solo OBJ (ver loadSkyline)
import skylineObj from '../assets/models/BACKGROUND_CITY_SKYLINE.obj?raw';
import skylineMtl from '../assets/models/BACKGROUND_CITY_SKYLINE.mtl?raw';   // TEXTURAS

// Nombres de los modelos de auto. Cada auto nuevo toma uno al azar.
const CAR_MODELS = ['mcqueen', 'luigi', 'filmore', 'francesco', 'guido', 'mater', 'ramone', 'model', 'sheriff', 'dochudson', 'sally', 'flo'];

// Edificios: se llenan en loadSkyline ('skyline0', 'skyline1', ...).
// Cada edificio del mapa toma uno al azar.
const BUILDING_MODELS: string[] = [];

// Colores de fachada (el OBJ usa texturas que no vienen incluidas, y el
// shader Phong solo usa un color por objeto)
const BUILDING_COLORS: Color[] = [
    [0.55, 0.65, 0.78, 1.0],   // vidrio azul
    [0.45, 0.52, 0.60, 1.0],   // vidrio oscuro
    [0.72, 0.72, 0.74, 1.0],   // concreto claro
    [0.55, 0.55, 0.58, 1.0],   // concreto
    [0.78, 0.70, 0.58, 1.0],   // arenisca
    [0.62, 0.48, 0.40, 1.0],   // ladrillo
    [0.60, 0.70, 0.68, 1.0],   // vidrio verdoso
];

// TEXTURAS: un pedazo del modelo con su propio material.
// Se dibuja con el mismo VAO del modelo, solo los vertices [start, start + count).
interface ModelPart {
    start: number;
    count: number;
    texture: WebGLTexture;
    diffuse: Color;     // Kd (blanco si hay textura)
    specular: Color;    // Ks
    shininess: number;  // Ns
}

// TEXTURAS: piezas de cada modelo, guardadas por su geometria (template).
// Las copias de duplicateObject comparten el template del objeto base,
// asi que cada auto encuentra sus piezas sin tocar api_connection.ts.
const MODEL_PARTS = new Map<GeometryTemplate, ModelPart[]>();

// LUCES: tiene que ser igual a MAX_POINT_LIGHTS de fs_color / fs_texture
const MAX_POINT_LIGHTS = 64;
// LUCES: colores neon para las luces de algunos edificios
const NEON_COLORS: Color[] = [
    [1.0, 0.2, 0.6, 1.0],   // rosa
    [0.1, 0.8, 1.0, 1.0],   // cian
    [0.6, 0.3, 1.0, 1.0],   // morado
    [0.2, 1.0, 0.4, 1.0],   // verde
    [1.0, 0.5, 0.1, 1.0],   // naranja
];

// LUCES: una luz de punto (posicion en el mundo y color)
interface PointLight {
    position: number[];
    color: Color;
}


class TrafficScene extends Scene {

    settings = {
        updateDelay: 1000,
        // TEXTURAS: brillo minimo de los autos. Algunos MTL traen Ks = 0
        // (Luigi) y sin esto se verian sin reflejo de la luz.
        minSpecular: 0.4,
        // TEXTURAS: multiplica el Ns del MTL (mas alto = brillo mas chico y fuerte)
        shininessScale: 1.0,
        // LUCES: luces de semaforos y edificios
        lightIntensity: 3.0,    // que tan fuertes son
        lightRange: 4.0,        // hasta que distancia llegan (en celdas)
        buildingLights: 16,     // cuantos edificios tienen luz
        trafficLightWeight: 0.6,    // fuerza de los semaforos
        buildingLightWeight: 1.6,   // fuerza de los edificios
    };

    // LUCES: luces de los edificios (se escogen al azar en pickBuildingLights)
    buildingLights: PointLight[] = [];

    // TEXTURAS: cada imagen se carga una sola vez
    textureCache = new Map<string, WebGLTexture>();
    whiteTexture!: WebGLTexture;

    camera: Camera3D;
    // Paso 2. No se llama 'lights' porque Scene ya tiene un campo con ese nombre
    sun: Light3D;
    // Cielo y ciclo de dia / noche: tambien mueve la luz 'sun'
    sky: DaySky;
    elapsed: number = 0;
    updating: boolean = false;    // avoids overlapping requests

    constructor(gl: WebGL2RenderingContext) {
        super(gl, {
            color: {vs: vsColorGLSL, fs: fsColorGLSL},
            texture: {vs: vsTextureGLSL, fs: fsTextureGLSL},    // TEXTURAS
        });

        // TEXTURAS: textura blanca de 1 x 1 para materiales sin imagen.
        // Blanco * Kd = Kd, asi que se ven con su color del MTL.
        this.whiteTexture = twgl.createTexture(gl, {
            src: [255, 255, 255, 255],
        });

        // El mapa mide 36 x 35 celdas: la camara mira a su centro
        this.camera = new Camera3D(
            0,              // ID
            35,             // Distancia al centro
            0,              // Azimut
            0.9,            // Elevacion
            [0, 0, 10],
            [18, 0, 17]);   // Centro del mapa
        this.camera.setupControls();

        // Paso 2: una luz arriba del mapa (igual que 02_lit_objects.ts).
        // Los valores de abajo son solo iniciales: DaySky los reescribe
        // en cada frame segun la hora del dia.
        this.sun = new Light3D(
            0,                      // ID
            [18, 30, 25],           // Posicion
            [0.3, 0.3, 0.3, 1.0],   // Ambiente
            [1.0, 1.0, 1.0, 1.0],   // Difusa
            [1.0, 1.0, 1.0, 1.0],   // Especular
        );

        // Cielo: la luz orbita alrededor del centro del mapa
        this.sky = new DaySky(gl, this.sun, [18, 0, 17]);
        // LUCES: empieza de noche para que se vean las luces
        this.sky.settings.hour = 0;

        // Paso 3: un objeto base por tipo. Los demas se copian de estos.
        // Autos: se acomodan solos (ver loadCar). 'nose' es hacia donde
        // apunta el frente del modelo en su archivo OBJ.
        this.loadCar('mcqueen', mcqueenObj, mcqueenMtl, [0.85, 0.05, 0.05, 1.0], '+z');
        this.loadCar('luigi', luigiObj, luigiMtl, [0.95, 0.8, 0.1, 1.0], '+z');
        this.loadCar('filmore', filmoreObj, filmoreMtl, [0.45, 0.75, 0.55, 1.0], '+z');
        this.loadCar('francesco', francescoObj, francescoMtl, [0.75, 0.15, 0.2, 1.0], '+z');
        this.loadCar('guido', guidoObj, guidoMtl, [0.2, 0.45, 0.85, 1.0], '+z');
        this.loadCar('mater', materObj, materMtl, [0.55, 0.4, 0.25, 1.0], '+z');
        this.loadCar('ramone', ramoneObj, ramoneMtl, [0.6, 0.2, 0.7, 1.0], '+z');
        // Chick Hicks: su frente esta hacia +X en el OBJ, no hacia +Z
        this.loadCar('model', modelObj, modelMtl, [0.5, 0.5, 0.5, 1.0], '+x');
        this.loadCar('sheriff', sheriffObj, sheriffMtl, [0.1, 0.1, 0.1, 1.0], '+z');
        this.loadCar('dochudson', docHudsonObj, docHudsonMtl, [0.1, 0.15, 0.4, 1.0], '+z');
        this.loadCar('sally', sallyObj, sallyMtl, [0.3, 0.6, 0.85, 1.0], '+z');
        this.loadCar('flo', floObj, floMtl, [0.35, 0.75, 0.7, 1.0], '+z');

        // El semaforo se pinta de verde o rojo segun su estado
        this.loadModel('trafficLight', stoplightObj, stoplightMtl, 0.4);
        this.loadModel('building', cubeObj, '', 0.45, [0.55, 0.6, 0.7, 1.0]);
        // Edificios: los del OBJ del skyline
        this.loadSkyline(skylineObj, skylineMtl, 0.9, 2.5);
        // Calle: tramo recto de road.obj (largo en Z, banquetas a los lados),
        // ajustado a una celda y girado segun la direccion (ver loadTile)
        this.loadTile('road', roadObj, '', [0.3, 0.3, 0.32, 1.0], 0.08);

        this.loadCar('destination', cozyConeObj, cozyConeMtl, [0.95, 0.45, 0.1, 1.0], '+x', 0.8);
    }

    /*
     * Prepara un OBJ para el ObjLoader:
     *  - Parte las caras de 4+ vertices en triangulos, porque el ObjLoader
     *    solo sabe leer triangulos.
     *  - Si se da 'skipMaterial', quita las caras de ese material.
     */
    cleanObj(objString: string, skipMaterial: string = ''): string {
        let skip = false;
        const out: string[] = [];
        for (const line of objString.split('\n')) {
            const parts = line.trim().split(/\s+/);
            if (parts[0] == 'usemtl') {
                skip = skipMaterial != '' && parts[1] == skipMaterial;
            }
            if (parts[0] == 'f') {
                if (skip) continue;
                const v = parts.slice(1);
                for (let i = 1; i < v.length - 1; i++) {
                    out.push(`f ${v[0]} ${v[i]} ${v[i + 1]}`);
                }
                continue;
            }
            out.push(line);
        }
        return out.join('\n');
    }

    /*
     * Carga una loseta de calle y la ajusta a una celda de 1 x 1:
     *  - Se gira para que su eje Z quede en X, la direccion "Right"
     *    (0 grados). getRoads la gira segun la direccion de la calle.
     *  - Se estira para cubrir la celda completa (asi las losetas se unen).
     *  - Su cara de arriba queda en y = 0 y mide 'height' de grueso.
     */
    loadTile(name: string, objString: string, mtlString: string,
             color: Color, height: number = 0.05): void {
        const loader = new ObjLoader();
        if (mtlString != '') {
            loader.loadMtl(mtlString);
        }
        const objArrays: ObjArrays = loader.loadObj(this.cleanObj(objString));
        const pos = objArrays.a_position.data;
        const nor = objArrays.a_normal.data;

        // Girar: el largo (Z) pasa a X
        for (const data of [pos, nor]) {
            for (let i = 0; i < data.length; i += 3) {
                const x = data[i];
                data[i] = data[i + 2];
                data[i + 2] = -x;
            }
        }

        const min = [Infinity, Infinity, Infinity];
        const max = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < pos.length; i += 3) {
            for (let k = 0; k < 3; k++) {
                min[k] = Math.min(min[k], pos[i + k]);
                max[k] = Math.max(max[k], pos[i + k]);
            }
        }

        // Centrar en X y Z con tamano 1, y dejar la cara de arriba en y = 0
        for (let i = 0; i < pos.length; i += 3) {
            pos[i]     = (pos[i]     - min[0]) / (max[0] - min[0]) - 0.5;
            pos[i + 1] = ((pos[i + 1] - min[1]) / (max[1] - min[1]) - 1) * height;
            pos[i + 2] = (pos[i + 2] - min[2]) / (max[2] - min[2]) - 0.5;
        }

        // TEXTURAS: se usan las 'vt' de road.obj con su imagen
        // (public/textures/road/road_Polygon_1_BaseColor.png)
        const object = this.addObject(name, 'texture', objArrays, color);
        this.setupTexturedPart(object, 'road', 'road_Polygon_1_BaseColor.png',
                               color, pos.length / 3);
    }

    /*
     * TEXTURAS: el modelo entero es una sola pieza con la imagen
     * public/textures/<folder>/<file>. Si la imagen no esta, usa 'fallback'.
     */
    setupTexturedPart(object: Object3DProgram, folder: string, file: string,
                      fallback: Color, count: number): void {
        const part: ModelPart = {
            start: 0,
            count: count,
            texture: this.whiteTexture,
            diffuse: [1, 1, 1, 1],
            specular: [0.3, 0.3, 0.3, 1.0],
            shininess: 40,
        };
        if (file != '') {
            part.texture = this.getTexture(folder, file,
                () => { part.diffuse = fallback; part.texture = this.whiteTexture; });
        } else {
            part.diffuse = fallback;
        }
        MODEL_PARTS.set(object.template, [part]);
    }

    /*
     * Paso 3: lee un OBJ (y su MTL, si hay) y crea el objeto base 'name'.
     * El shader Phong usa un solo color por objeto: si no se da 'color'
     * se toma el Kd del primer material del MTL.
     */
    loadModel(name: string, objString: string, mtlString: string,
              scale: number, color?: Color): void {
        const loader = new ObjLoader();
        if (mtlString != '') {
            loader.loadMtl(mtlString);
        }
        const objArrays: ObjArrays = loader.loadObj(objString);

        if (color === undefined) {
            const kd = objArrays.a_color.data.slice(0, 3);
            color = [kd[0], kd[1], kd[2], 1.0];
        }

        const object = this.addObject(name, 'color', objArrays, color);
        object.transforms.s = {x: scale, y: scale, z: scale};
    }

    /*
     * Paso 3: carga un modelo de auto y lo deja listo para el mapa:
     *  - Lo gira para que su frente ('nose') quede hacia +X, que es la
     *    direccion "Right" (0 grados) de setHeading en api_connection.ts.
     *  - Lo centra en X y Z, y lo apoya en el suelo (Y minima = 0).
     *  - Lo escala para que su lado mas largo mida 'fit' (0.9 = cabe en una celda).
     */
    loadCar(name: string, objString: string, mtlString: string,
            color: Color, nose: '+x' | '-x' | '+z' | '-z', fit: number = 0.9): void {
        const loader = new ObjLoader();
        loader.loadMtl(mtlString);
        const objArrays: ObjArrays = loader.loadObj(objString);
        const pos = objArrays.a_position.data;
        const nor = objArrays.a_normal.data;

        // Girar en Y para que el frente quede hacia +X
        for (const data of [pos, nor]) {
            for (let i = 0; i < data.length; i += 3) {
                const x = data[i];
                const z = data[i + 2];
                if (nose == '+z') { data[i] = z;  data[i + 2] = -x; }
                if (nose == '-z') { data[i] = -z; data[i + 2] = x; }
                if (nose == '-x') { data[i] = -x; data[i + 2] = -z; }
            }
        }

        // Caja que encierra al modelo
        const min = [Infinity, Infinity, Infinity];
        const max = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < pos.length; i += 3) {
            for (let k = 0; k < 3; k++) {
                min[k] = Math.min(min[k], pos[i + k]);
                max[k] = Math.max(max[k], pos[i + k]);
            }
        }
        const size = Math.max(max[0] - min[0], max[2] - min[2]);
        const s = fit / size;
        const cx = (min[0] + max[0]) / 2;
        const cz = (min[2] + max[2]) / 2;

        // Centrar, apoyar en el suelo y escalar
        for (let i = 0; i < pos.length; i += 3) {
            pos[i]     = (pos[i]     - cx)     * s;
            pos[i + 1] = (pos[i + 1] - min[1]) * s;
            pos[i + 2] = (pos[i + 2] - cz)     * s;
        }

        // TEXTURAS: programa 'texture' y una pieza por material
        const object = this.addObject(name, 'texture', objArrays, color);
        this.setupParts(name, object, loader.groups, color);
    }

    /*
     * TEXTURAS: carga una imagen como textura de WebGL (igual que
     * 11_Lighting/06_light_textures.ts del profe).
     * Las imagenes van en public/textures/<modelo>/, y Vite las sirve en
     * /textures/<modelo>/<archivo>.
     * Si la imagen no existe, se llama onError y el material usa su Kd.
     */
    getTexture(model: string, file: string, onError: () => void): WebGLTexture {
        const url = encodeURI(`/textures/${model}/${file}`);
        const cached = this.textureCache.get(url);
        if (cached) {
            return cached;
        }
        const { gl } = this;
        const texture = twgl.createTexture(gl, {
            src: url,
            // Las 'vt' del OBJ empiezan abajo; las imagenes, arriba
            flipY: 1,
            // Mientras carga se ve blanca (en vez del azul de twgl)
            color: [1, 1, 1, 1],
            min: gl.LINEAR_MIPMAP_LINEAR,
            mag: gl.LINEAR,
        }, (err: unknown) => {
            if (err) {
                console.warn(`No se encontro la textura ${url}`);
                onError();
            }
        });
        this.textureCache.set(url, texture);
        return texture;
    }

    /*
     * TEXTURAS: crea las piezas (una por cada 'usemtl') del modelo 'name'.
     *  - Con map_Kd: textura de la imagen y color difuso blanco.
     *    Si la imagen no esta en public/textures, usa el color 'fallback'
     *    (el que ya le dabas a cada auto en loadCar).
     *  - Sin map_Kd: textura blanca y color difuso = Kd.
     *  - Ks y Ns del MTL para el brillo (el reflejo de la luz).
     */
    setupParts(name: string, object: Object3DProgram,
               groups: MaterialGroup[], fallback: Color): void {
        const parts: ModelPart[] = groups.map(group => {
            const mtl = group.material;
            const kd: Color = mtl?.Kd
                ? [mtl.Kd[0], mtl.Kd[1], mtl.Kd[2], 1.0]
                : fallback;
            const part: ModelPart = {
                start: group.start,
                count: group.count,
                texture: this.whiteTexture,
                diffuse: kd,
                specular: mtl?.Ks
                    ? [mtl.Ks[0], mtl.Ks[1], mtl.Ks[2], 1.0]
                    : [0.5, 0.5, 0.5, 1.0],
                shininess: mtl?.Ns ?? 30,
            };
            if (mtl?.map_Kd) {
                part.diffuse = [1, 1, 1, 1];
                part.texture = this.getTexture(name, mtl.map_Kd,
                    () => { part.diffuse = fallback; part.texture = this.whiteTexture; });
            }
            return part;
        });
        MODEL_PARTS.set(object.template, parts);
    }

    /*
     * Carga BACKGROUND_CITY_SKYLINE.obj, que NO es un solo edificio: trae
     * 19 edificios (objetos 'o BACKGROUND_BUILDING...') regados por la
     * escena, y 7 luces de azotea ('o RED_FLARE...', 'o Flare').
     *
     *  - Cada bloque 'o' cuyo nombre tenga 'BUILDING' es un edificio.
     *  - Las luces se ignoran: son cuadros planos que solo se ven bien con
     *    su textura transparente.
     *  - TEXTURAS: cada edificio usa la imagen (map_Kd) de su material:
     *    BACKGROUND_BUILDING_1_DIFFUSE_TEST.png o ..._2_..., en
     *    public/textures/skyline/. Las 'vt' del OBJ ya apuntan a esas imagenes.
     *  - El OBJ se lee UNA sola vez y despues se reparten los triangulos.
     *  - Cada edificio se centra, se apoya en y = 0 y se escala igual en
     *    los 3 ejes para que su lado mas largo (en X/Z) mida 'fit' y su
     *    altura no pase de 'maxHeight' (son rascacielos muy altos).
     *  - Se crean los objetos base 'skyline0', 'skyline1', ...
     *    (en BUILDING_MODELS).
     */
    loadSkyline(objString: string, mtlString: string,
                fit: number = 0.9, maxHeight: number = 2.5): void {
        // 1. Triangular y anotar a que bloque 'o' pertenece cada triangulo
        const lines: string[] = [];
        const blockOfTri: number[] = [];
        const isBuilding: boolean[] = [];
        const blockMaterial: string[] = [];   // TEXTURAS: 'usemtl' de cada bloque
        let block = -1;
        for (const raw of objString.split('\n')) {
            const line = raw.trim();
            const parts = line.split(/\s+/);
            if (parts[0] == 'o') {
                block++;
                isBuilding.push((parts[1] ?? '').toUpperCase().includes('BUILDING'));
                blockMaterial.push('');
            } else if (parts[0] == 'usemtl' && block >= 0) {
                blockMaterial[block] = parts[1];
            } else if (parts[0] == 'f') {
                const v = parts.slice(1);
                for (let i = 1; i < v.length - 1; i++) {
                    lines.push(`f ${v[0]} ${v[i]} ${v[i + 1]}`);
                    blockOfTri.push(Math.max(block, 0));
                }
                continue;
            }
            lines.push(line);
        }

        // 2. Leer el OBJ completo una vez
        const loader = new ObjLoader();
        loader.loadMtl(mtlString);
        const all = loader.loadObj(lines.join('\n'));
        const P = all.a_position.data;
        const N = all.a_normal.data;
        const T = all.a_texCoord.data;    // TEXTURAS: 2 numeros por vertice
        // TEXTURAS: nombre del material -> archivo de imagen (map_Kd)
        const imageOf = new Map<string, string>();
        for (const group of loader.groups) {
            imageOf.set(group.name, group.material?.map_Kd ?? '');
        }
        if (P.length / 9 != blockOfTri.length) {
            console.warn('loadSkyline: triangulos no coinciden',
                         P.length / 9, blockOfTri.length);
        }

        // 3. Repartir los triangulos por edificio
        const buildings = new Map<number, { p: number[], n: number[], t: number[] }>();
        for (let t = 0; t < blockOfTri.length; t++) {
            const b = blockOfTri[t];
            if (!isBuilding[b]) continue;
            let h = buildings.get(b);
            if (!h) {
                h = { p: [], n: [], t: [] };
                buildings.set(b, h);
            }
            for (let k = t * 9; k < t * 9 + 9; k++) {
                h.p.push(P[k]);
                h.n.push(N[k] ?? 0);
            }
            for (let k = t * 6; k < t * 6 + 6; k++) {
                h.t.push(T[k] ?? 0);
            }
        }

        // 4. Normalizar cada edificio y crear su objeto base
        [...buildings.keys()].sort((a, b) => a - b).forEach((b, idx) => {
            const { p, n, t } = buildings.get(b)!;
            const min = [Infinity, Infinity, Infinity];
            const max = [-Infinity, -Infinity, -Infinity];
            for (let i = 0; i < p.length; i += 3) {
                for (let k = 0; k < 3; k++) {
                    min[k] = Math.min(min[k], p[i + k]);
                    max[k] = Math.max(max[k], p[i + k]);
                }
            }
            const s = Math.min(fit / Math.max(max[0] - min[0], max[2] - min[2]),
                               maxHeight / (max[1] - min[1]));
            const cx = (min[0] + max[0]) / 2;
            const cz = (min[2] + max[2]) / 2;
            for (let i = 0; i < p.length; i += 3) {
                p[i]     = (p[i]     - cx)     * s;
                p[i + 1] = (p[i + 1] - min[1]) * s;
                p[i + 2] = (p[i + 2] - cz)     * s;
            }

            const count = p.length / 3;
            const arrays: ObjArrays = {
                a_position: { numComponents: 3, data: p },
                a_normal:   { numComponents: 3, data: n },
                a_color:    { numComponents: 4, data: new Array(count * 4).fill(1) },
                a_texCoord: { numComponents: 2, data: t },     // TEXTURAS
            };
            const name = 'skyline' + idx;
            // TEXTURAS: programa 'texture' con la imagen de su material.
            // Si la imagen no esta, se ve con su color de la paleta.
            const color = BUILDING_COLORS[idx % BUILDING_COLORS.length];
            const object = this.addObject(name, 'texture', arrays, color);
            this.setupTexturedPart(object, 'skyline', imageOf.get(blockMaterial[b]) ?? '',
                                   color, count);
            BUILDING_MODELS.push(name);
        });

        console.log(`loadSkyline: ${BUILDING_MODELS.length} edificios cargados`);
    }

    prepareObject(
        object: Object3DProgram,
        viewProjectionMatrix: Mat4,
        position: Vec3 = object.posArray,
    ): void {
        const v3_tra: Vec3 = position;
        const v3_sca: Vec3 = object.scaArray;

        const scaMat: Mat4 = M4.scale(v3_sca);
        const rotXMat: Mat4 = M4.rotationX(object.transforms.rr.x);
        const rotYMat: Mat4 = M4.rotationY(object.transforms.rr.y);
        const rotZMat: Mat4 = M4.rotationZ(object.transforms.rr.z);
        const traMat: Mat4 = M4.translation(v3_tra);

        let transforms: Mat4 = M4.identity();
        transforms = M4.multiply(scaMat, transforms);
        transforms = M4.multiply(rotXMat, transforms);
        transforms = M4.multiply(rotYMat, transforms);
        transforms = M4.multiply(rotZMat, transforms);
        transforms = M4.multiply(traMat, transforms);

        const wvpMat: Mat4 = M4.multiply(viewProjectionMatrix, transforms);
        const normalMat = M4.transpose(M4.inverse(transforms));

        let uniforms = {
            u_world: transforms,
            u_worldViewProjection: wvpMat,
            u_worldInverseTransform: normalMat,
            u_ambientColor: object.color,
            u_diffuseColor: object.color,
            u_specularColor: object.color,
            // Las copias de duplicateObject no traen shininess
            u_shininess: object.shininess ?? 30,
        }

        // Cada objeto se dibuja con su propia geometria (la de su objeto base).
        // Asi en la misma lista puede haber autos de modelos distintos.
        const { gl } = this;
        gl.useProgram(object.programInfo.program);
        twgl.setUniforms(object.programInfo, uniforms);
        gl.bindVertexArray(object.vao);

        // TEXTURAS: si el modelo tiene piezas, se dibuja una por una con su
        // material y su textura. Todas usan el mismo VAO y las mismas matrices.
        const parts = MODEL_PARTS.get(object.template);
        if (!parts) {
            twgl.drawBufferInfo(gl, object.bufferInfo);
            return;
        }
        for (const part of parts) {
            const min = this.settings.minSpecular;
            twgl.setUniforms(object.programInfo, {
                u_ambientColor: part.diffuse,
                u_diffuseColor: part.diffuse,
                u_specularColor: [
                    Math.max(part.specular[0], min),
                    Math.max(part.specular[1], min),
                    Math.max(part.specular[2], min),
                    1.0,
                ],
                u_shininess: Math.max(part.shininess * this.settings.shininessScale, 1),
                u_texture: part.texture,
            });
            twgl.drawBufferInfo(gl, object.bufferInfo, gl.TRIANGLES, part.count, part.start);
        }
    }

    async render(deltaTime: number): Promise<number> {
        const { gl } = this;

        // Se borra el color y la profundidad. El cielo cubre toda la
        // pantalla, asi que el color de fondo ya no se ve.
        gl.clearColor(0.6, 0.8, 1.0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        gl.enable(gl.CULL_FACE);
        gl.enable(gl.DEPTH_TEST);

        // Dia y noche: avanza la hora y ajusta la luz ANTES de mandarla
        this.sky.update(deltaTime);

        // Paso 2: mandar la luz a los shaders (sin esto todo se ve negro)
        const globalUniforms = {
            u_viewWorldPosition: this.camera.posArray,
            u_lightWorldPosition: this.sun.posArray,
            u_ambientLight: this.sun.ambient,
            u_diffuseLight: this.sun.diffuse,
            u_specularLight: this.sun.specular,
        }
        for (const [_name, program] of this.programs) {
            gl.useProgram(program.program);
            twgl.setUniforms(program, globalUniforms);
            twgl.setUniforms(program, this.pointLightUniforms());   // LUCES
        }

        this.camera.checkKeys();
        const viewProjectionMatrix = this.camera.setupViewProjection(gl);

        // El cielo va primero: lo demas se dibuja encima
        this.sky.draw(viewProjectionMatrix, this.camera.posArray);

        // Paso 4: mapa estatico
        this.renderList(roads, viewProjectionMatrix);
        this.renderList(obstacles, viewProjectionMatrix);
        this.renderList(destinations, viewProjectionMatrix);
        // Paso 6: semaforos
        this.renderList(trafficLights, viewProjectionMatrix);
        // Paso 7: autos con interpolacion
        this.renderAgents(viewProjectionMatrix);

        // Time since the last update, used for the interpolation
        this.elapsed += deltaTime;

        // Stop asking for updates when the server says running: false
        if (stats.running && !this.updating
            && this.elapsed >= this.settings.updateDelay) {
            this.updating = true;
            await update(this, CAR_MODELS, 'trafficLight');
            this.updating = false;
            this.elapsed = 0;
        }

        return 0;
    }

    /*
     * LUCES: junta las luces de punto en arreglos para el shader, igual
     * que 11_Lighting/05_multiple_lights.ts del profe (lightPositions,
     * lightDiffuses). Se hace en cada frame porque los semaforos cambian.
     */
    pointLightUniforms() {
        const lights: PointLight[] = [];
        // Cada semaforo ilumina con su color (verde o rojo). Van en
        // pares (un semaforo por carril), por eso pesan un poco menos.
        const t = this.settings.trafficLightWeight;
        for (const light of trafficLights) {
            const c = light.color;
            lights.push({
                position: [light.posArray[0], 0.8, light.posArray[2]],
                color: [c[0] * t, c[1] * t, c[2] * t, 1.0],
            });
        }
        const b = this.settings.buildingLightWeight;
        for (const light of this.buildingLights) {
            const c = light.color;
            lights.push({
                position: light.position,
                color: [c[0] * b, c[1] * b, c[2] * b, 1.0],
            });
        }

        const positions: number[] = [];
        const colors: number[] = [];
        for (const light of lights.slice(0, MAX_POINT_LIGHTS)) {
            positions.push(...light.position);
            colors.push(...light.color);
        }

        // De dia casi no se notan: se encienden conforme oscurece.
        // sunDir[1] es la altura del sol (1 = mediodia, negativo = noche).
        const night = Math.min(Math.max((0.2 - this.sky.sunDir[1]) / 0.4, 0), 1);

        return {
            u_numPointLights: positions.length / 3,
            // twgl no acepta arreglos vacios
            u_pointLightPosition: positions.length > 0 ? positions : [0, 0, 0],
            u_pointLightColor: colors.length > 0 ? colors : [0, 0, 0, 0],
            u_pointLightRange: this.settings.lightRange,
            u_pointLightIntensity: this.settings.lightIntensity * (0.25 + 0.75 * night),
        };
    }

    /*
     * LUCES: escoge 'buildingLights' edificios al azar que esten junto a
     * una calle, y pone una luz de color entre el edificio y la calle
     * (como un letrero). Asi se pinta la pared del edificio y la calle.
     */
    pickBuildingLights(): void {
        const roadCells = new Set(roads.map((r) => `${r.posArray[0]},${r.posArray[2]}`));
        const candidates: PointLight[] = [];
        for (const building of obstacles) {
            const [x, , z] = building.posArray;
            for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                if (roadCells.has(`${x + dx},${z + dz}`)) {
                    candidates.push({
                        position: [x + dx * 0.6, 0.5, z + dz * 0.6],
                        color: NEON_COLORS[Math.floor(Math.random() * NEON_COLORS.length)],
                    });
                    break;
                }
            }
        }
        // Revolver y quedarse con los primeros (sin pasarse del maximo)
        for (let i = candidates.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
        }
        const room = Math.max(MAX_POINT_LIGHTS - trafficLights.length, 0);
        this.buildingLights = candidates.slice(0, Math.min(this.settings.buildingLights, room));
    }

    // Dibuja todos los objetos de una lista
    renderList(list: Object3DProgram[], viewProjectionMatrix: Mat4): void {
        for (const object of list) {
            this.prepareObject(object, viewProjectionMatrix);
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

            // Giro gradual: de turn.from a turn.to con el mismo t.
            // diff se ajusta a [-PI, PI] para girar por el lado mas corto
            // (de 350 a 10 grados gira 20, no 340).
            const turn = turns.get(car.id);
            if (turn) {
                let diff = turn.to - turn.from;
                diff = Math.atan2(Math.sin(diff), Math.cos(diff));
                car.transforms.rr.y = turn.from + diff * t;
            }

            this.prepareObject(car, viewProjectionMatrix, pos);
        }
    }

    setupUI() {
        const gui = new GUI();

        // Simulacion: velocidad, aparicion de coches y reinicio
        const simFolder = gui.addFolder('Simulación');
        simFolder.add(this.settings, 'updateDelay', 100, 2000, 50).name('Duración (ms)');
        simFolder.add(simConfig, 'spawnEvery', 1, 20, 1).name('Aparición cada (steps)')
            .onFinishChange(() => sendConfig());
        simFolder.add(simConfig, 'carsPerSpawn', 1, 4, 1).name('Vehículos x paso')
            .onFinishChange(() => sendConfig());
        simFolder.add({ reset: async () => {
            await resetSimulation(this, CAR_MODELS, 'trafficLight');
            resetHeatmap();
            this.elapsed = 0;
        } }, 'reset').name('Reiniciar simulación');
        simFolder.add(stats, 'currentStep').name('step').listen().disable();
        simFolder.add(stats, 'activeCars').name('coches activos').listen().disable();
        simFolder.add(stats, 'arrived').name('llegaron').listen().disable();

        // Camara desde la GUI, ademas de las teclas. Con listen() los
        // sliders se mueven solos cuando usas las teclas.
        const cam = this.camera;
        const camFolder = gui.addFolder('Cámara');
        camFolder.add(cam, 'azimuth', -Math.PI, Math.PI).name('giro').decimals(2).listen();
        camFolder.add(cam, 'elevation', cam.minElevation, cam.maxElevation)
            .name('altura').decimals(2).listen();
        camFolder.add(cam, 'distance', 5, 80).name('zoom').decimals(1).listen();
        camFolder.add(cam.target, 'x', 0, 36).name('centro x').decimals(1).listen();
        camFolder.add(cam.target, 'z', 0, 35).name('centro z').decimals(1).listen();
        camFolder.add({ reset: () => {
            cam.azimuth = 0;
            cam.elevation = 0.9;
            cam.distance = 35;
            cam.target.x = 18;
            cam.target.z = 17;
            cam.panOffset = [0, 0, 0];
        } }, 'reset').name('vista inicial');
        // Con la vista inicial el horizonte queda fuera de pantalla: esta
        // vista baja la camara para ver el sol, la luna y las estrellas.
        camFolder.add({ cielo: () => {
            cam.elevation = 0.12;
            cam.distance = 55;
        } }, 'cielo').name('ver cielo');

        // LUCES: semaforos y edificios
        const lightFolder = gui.addFolder('Luces');
        lightFolder.add(this.settings, 'lightIntensity', 0, 4).name('Intensidad').decimals(2);
        lightFolder.add(this.settings, 'lightRange', 0.5, 8).name('Alcance').decimals(1);
        lightFolder.add(this.settings, 'buildingLights', 0, MAX_POINT_LIGHTS - trafficLights.length, 1)
            .name('Edificios con luz')
            .onFinishChange(() => this.pickBuildingLights());
        lightFolder.add(this.settings, 'trafficLightWeight', 0, 2).name('Semáforos').decimals(2);
        lightFolder.add(this.settings, 'buildingLightWeight', 0, 3).name('Edificios').decimals(2);

        // Dia y noche: hora, ciclo automatico y atajos
        this.sky.setupUI(gui);

        // Heatmaps: generate the images and the CSV files
        const heatFolder = gui.addFolder('Heatmap:');
        const cells = (list: Object3DProgram[]): [number, number][] =>
            list.map((o) => [o.posArray[0], o.posArray[2]]);
        heatFolder.add({ png: () => exportHeatmapPNG({
            buildings: cells(obstacles),
            roads: cells(roads),
            destinations: cells(destinations),
        }) }, 'png').name('generar mapas (PNG)');
        heatFolder.add({ reset: () => resetHeatmap() }, 'reset').name('reiniciar conteo');
    }
}


/*
 * Paso 4: ajusta los edificios despues de pedirlos al servidor.
 * Cada edificio es uno de los del skyline (ya vienen centrados, apoyados
 * en y = 0 y del tamano de una celda, ver loadSkyline). Aqui solo se
 * apoyan en el suelo, se giran 0/90/180/270 grados y se les da un color
 * de fachada, para que edificios iguales no se vean identicos.
 */
function placeBuildings(): void {
    for (const building of obstacles) {
        building.transforms.s = {x: 1, y: 1, z: 1};
        building.transforms.t.y = 0;
        const quarter = Math.floor(Math.random() * 4);
        building.transforms.rd.y = quarter * 90;
        building.transforms.rr.y = quarter * Math.PI / 2;
        building.shininess = 20;
        // getObstacles les da un color al azar: mejor uno de la paleta
        const base = BUILDING_COLORS[Math.floor(Math.random() * BUILDING_COLORS.length)];
        const v = 0.9 + Math.random() * 0.15;
        building.color = [base[0] * v, base[1] * v, base[2] * v, 1.0];
    }
}

async function main(): Promise<number> {
    const canvas = document.querySelector('canvas');
    if (!canvas) {
        throw new Error('No canvas element found in the document');
    }

    const gl = canvas.getContext('webgl2');
    if (!gl) {
        throw new Error('WebGL2 is not supported by this browser');
    }

    const scene = new TrafficScene(gl);

    await initAgentsModel();

    // Paso 4: el mapa se pide una sola vez al iniciar
    // Cada edificio toma uno de los del skyline al azar
    // (si no se cargo ninguno, se usa el cubo de antes)
    await getObstacles(scene, BUILDING_MODELS.length > 0 ? BUILDING_MODELS : 'building');
    await getRoads(scene, 'road');
    await getDestinations(scene, 'destination');
    placeBuildings();

    await getAgents(scene, CAR_MODELS);
    await getTrafficLights(scene, 'trafficLight');
    // LUCES: despues de tener calles, edificios y semaforos
    scene.pickBuildingLights();

    scene.setupUI();
    scene.draw(0);

    return 0;
}

main()