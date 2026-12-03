/*
 * Functions to connect to an external API to get the coordinates of agents
 *
 * Gilberto Echeverria
 * 2026-09-04
 */


'use strict';

import { randomColor, type Color } from '../libs/color.ts';
import { Object3DProgram } from './object3d_multi_shader';
import { Scene } from '../libs/scene_multi_shader.js';
import { recordStep } from './heatmap';

// Define the agent server URI
const agent_server_uri = "http://localhost:8585/";

// Initialize arrays to store agents and obstacles
export const agents: Object3DProgram[] = [];
export const obstacles: Object3DProgram[] = [];
export const trafficLights: Object3DProgram[] = [];
// Paso 4: calles y destinos
export const roads: Object3DProgram[] = [];
export const destinations: Object3DProgram[] = [];

// Data from /update, shown in the GUI
export const stats = { currentStep: 0, activeCars: 0, arrived: 0, running: true };

// The server sends y = 1, but here the ground is y = 0
const GROUND_Y = 0;
const GREEN: Color = [0.1, 0.8, 0.2, 1];
const RED: Color = [0.9, 0.1, 0.1, 1];

// Y rotation in degrees. With M4.rotationY, 90 degrees sends +X to -Z,
// so "Up" (+Z) is 270. If the car goes backwards, add 180 to all of them.
const DIRECTION_DEG: Record<string, number> = {
    Right: 0, Down: 90, Left: 180, Up: 270,
};

function setHeading(object: Object3DProgram, direction: string): void {
    const deg = DIRECTION_DEG[direction] ?? 0;
    object.transforms.rd.y = deg;
    object.transforms.rr.y = deg * Math.PI / 180;
}

// Giro gradual: para cada auto se guarda el angulo de antes (from) y el
// de ahora (to), en radianes. traffic.ts gira de from a to mientras el
// auto avanza, usando el mismo t de la interpolacion de la posicion.
export const turns = new Map<string, { from: number, to: number }>();

// Angulo hacia donde se movio el auto. Con M4.rotationY el frente (+X)
// queda en (cos, 0, -sin), asi que: cos = dx, -sin = dz.
// Funciona tambien en diagonal (cambio de carril): da 45 grados.
function angleFromMove(dx: number, dz: number): number {
    return Math.atan2(-dz, dx);
}

async function fetchPositions(endpoint: string): Promise<any[]> {
    const response = await fetch(agent_server_uri + endpoint);
    if (!response.ok) return [];
    const result = await response.json();
    return result.positions ?? [];
}

// Aparicion de coches (sliders de la GUI). Al inicio: 1 coche por
// esquina (4) cada 10 steps.
export const simConfig = {
    spawnEvery: 10,     // cada cuantos steps aparecen coches
    carsPerSpawn: 4,    // cuantos coches aparecen (1 a 4, uno por esquina)
};

// Define the data object to send to the server
const initData = {
    NAgents: 20,
    width: 28,
    height: 28
};


/* FUNCTIONS FOR THE INTERACTION WITH THE MESA SERVER */

/*
 * Initializes the agents model by sending a POST request to the agent server.
 */
export async function initAgentsModel() {
    try {
        // Send a POST request to the agent server to initialize the model
        let response = await fetch(agent_server_uri + "init", {
            method: 'POST',
            headers: { 'Content-Type':'application/json' },
            body: JSON.stringify({ ...initData, ...simConfig })
        });

        // Check if the response was successful
        if (response.ok) {
            // Parse the response as JSON and log the message
            let result = await response.json();
            console.log(result.message);
        }

    } catch (error) {
        // Log any errors that occur during the request
        console.log(error);
    }
}

/*
 * Retrieves the current positions of all agents from the agent server.
 */
export async function getAgents(
    scene: Scene,
    name: string | string[],   // Uno o varios modelos de auto
) {
    try {
        const positions = await fetchPositions("getAgents");
        recordStep(positions);   // heatmaps: count visits and transitions
        const incoming = new Set<string>(positions.map((a: any) => String(a.id)));

        // Remove the cars that the server no longer sends
        for (let i = agents.length - 1; i >= 0; i--) {
            if (!incoming.has(agents[i].id)) {
                scene.removeObject('car' + agents[i].id);
                turns.delete(agents[i].id);
                agents.splice(i, 1);
            }
        }

        // Create the new ids and update the existing ones
        for (const a of positions) {
            const id = String(a.id);
            let car = agents.find((o) => o.id == id);

            if (car == undefined) {
                // Si hay varios modelos, se escoge uno al azar.
                // Sin color: la copia usa el color de su modelo base.
                // Siempre se guarda como 'car' + id para poder borrarlo.
                const model = Array.isArray(name)
                    ? name[Math.floor(Math.random() * name.length)]
                    : name;
                car = scene.duplicateObject('car' + id, model);
                car.id = id;
                car.setPosition(a.x, GROUND_Y, a.z);
                car.oldPosArray = car.posArray;     // new car: no interpolation
                agents.push(car);
                // Auto nuevo: mira hacia donde va su calle, sin girar
                setHeading(car, a.direction);
                const start = car.transforms.rr.y;
                turns.set(id, { from: start, to: start });
            } else {
                const turn = turns.get(id)!;
                const dx = a.x - car.transforms.t.x;
                const dz = a.z - car.transforms.t.z;
                car.oldPosArray = car.posArray;
                car.setPosition(a.x, GROUND_Y, a.z);

                // El giro empieza donde termino el anterior
                turn.from = turn.to;
                // Si se movio, mira hacia donde se movio. Si no, se queda igual.
                if (dx != 0 || dz != 0) {
                    turn.to = angleFromMove(dx, dz);
                }
            }
        }
    } catch (error) {
        console.log(error);
    }
}

/*
 * Paso 4: pide una lista de objetos fijos (calles o destinos) y crea
 * una copia del objeto base 'name' en cada posicion, a la altura y.
 */
async function getStaticObjects(
    scene: Scene,
    endpoint: string,
    name: string,
    list: Object3DProgram[],
    y: number,
) {
    try {
        const positions = await fetchPositions(endpoint);
        for (const p of positions) {
            const object = scene.duplicateObject(name + p.id, name);
            object.id = String(p.id);
            object.setPosition(p.x, y, p.z);
            // Las calles traen direccion: la loseta se gira a lo largo de ella
            if (p.direction) setHeading(object, p.direction);
            list.push(object);
        }
    } catch (error) {
        console.log(error);
    }
}

// La loseta ya trae su cara de arriba en y = 0 (ver loadTile)
export async function getRoads(scene: Scene, name: string) {
    await getStaticObjects(scene, "getRoads", name, roads, 0);
}

export async function getDestinations(scene: Scene, name: string) {
    await getStaticObjects(scene, "getDestinations", name, destinations, 0);
}

/*
 * Retrieves the traffic lights: green if state is true, red if false.
 */
export async function getTrafficLights(
    scene: Scene,
    name: string,
) {
    try {
        const positions = await fetchPositions("getTrafficLights");
        for (const p of positions) {
            const id = String(p.id);
            let light = trafficLights.find((o) => o.id == id);

            if (light == undefined) {
                light = scene.duplicateObject(name + id, name);
                light.id = id;
                light.setPosition(p.x, GROUND_Y, p.z);
                trafficLights.push(light);
            }
            light.color = p.state ? GREEN : RED;
        }
    } catch (error) {
        console.log(error);
    }
}

/*
 * Retrieves the current positions of all obstacles from the agent server.
 */
export async function getObstacles(
    scene: Scene,
    name: string | string[],   // Uno o varios modelos (p. ej. las 20 casas)
) {
    try {
        // Send a GET request to the agent server to retrieve the obstacle positions
        let response = await fetch(agent_server_uri + "getObstacles");

        // Check if the response was successful
        if (response.ok) {
            // Parse the response as JSON
            let result = await response.json();

            // Create new obstacles and add them to the obstacles array
            for (const obstacle of result.positions) {
                // Si hay varios modelos, se escoge uno al azar
                const model = Array.isArray(name)
                    ? name[Math.floor(Math.random() * name.length)]
                    : name;
                const newObstacle = scene.duplicateObject('building' + obstacle.id, model, randomColor());
                newObstacle.id = obstacle.id;
                newObstacle.setPosition(obstacle.x, obstacle.y, obstacle.z);
                obstacles.push(newObstacle);
            }
            // Log the obstacles array
            //console.log("Obstacles:", obstacles);
        }

    } catch (error) {
        // Log any errors that occur during the request
        console.log(error);
    }
}

/*
 * Updates the agent positions by sending a request to the agent server.
 */
export async function update(
    scene: Scene,
    carName: string | string[],
    lightName: string,
) {
    try {
        let response = await fetch(agent_server_uri + "update");

        if (response.ok) {
            const result = await response.json();
            stats.currentStep = result.currentStep;
            stats.activeCars = result.activeCars;
            stats.arrived = result.arrived;
            stats.running = result.running;

            await getAgents(scene, carName);
            await getTrafficLights(scene, lightName);
        }

    } catch (error) {
        console.log(error);
    }
}

/*
 * Manda la aparicion de coches al servidor sin reiniciar (POST /config).
 * Se llama cada vez que se mueve un slider de la GUI.
 */
export async function sendConfig() {
    try {
        await fetch(agent_server_uri + "config", {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(simConfig),
        });
    } catch (error) {
        console.log(error);
    }
}

/*
 * Reinicia la simulacion: crea un modelo nuevo en el servidor, borra
 * los coches de la escena y vuelve a pedir coches y semaforos.
 * El mapa (calles, edificios, destinos) no cambia, asi que se queda.
 */
export async function resetSimulation(
    scene: Scene,
    carName: string | string[],
    lightName: string,
) {
    await initAgentsModel();
    for (const car of agents) {
        scene.removeObject('car' + car.id);
    }
    agents.length = 0;
    turns.clear();
    stats.currentStep = 0;
    stats.activeCars = 0;
    stats.arrived = 0;
    stats.running = true;
    await getAgents(scene, carName);
    await getTrafficLights(scene, lightName);
}
