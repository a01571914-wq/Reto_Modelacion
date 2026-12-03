/*
 * Heatmaps of visits and transitions of the cars.
 *
 * - Visit: a car enters a cell (a car that appears in a cell also counts).
 *   A car that waits in the same cell (red light, traffic) does NOT add
 *   visits, so waiting does not inflate the map.
 * - Transition: a car moves from one cell to a neighbouring one. It is
 *   counted in the origin cell, by direction, and also as a pair
 *   origin -> destination (used for the CSV).
 *
 * recordStep() is called once per simulation step with /getAgents.
 */

'use strict';

import { type Color } from './color.ts';

export type HeatMode = 'off' | 'visitas' | 'todas' | 'Up' | 'Down' | 'Left' | 'Right';

type Cell = { x: number, z: number };

const cellKey = (x: number, z: number): string => `${x},${z}`;

// One counter per cell and map type. 'todas' = transitions in any direction.
export const counts: Record<Exclude<HeatMode, 'off'>, Map<string, number>> = {
    visitas: new Map(),
    todas: new Map(),
    Up: new Map(),
    Down: new Map(),
    Left: new Map(),
    Right: new Map(),
};

// Highest value of each map (to normalize the colors)
export const peaks: Record<Exclude<HeatMode, 'off'>, number> = {
    visitas: 0, todas: 0, Up: 0, Down: 0, Left: 0, Right: 0,
};

// "x1,z1>x2,z2" -> how many times a car made that move
const pairs = new Map<string, number>();

// Last cell seen for each car id
const lastCell = new Map<string, Cell>();

function bump(mode: Exclude<HeatMode, 'off'>, key: string): void {
    const value = (counts[mode].get(key) ?? 0) + 1;
    counts[mode].set(key, value);
    if (value > peaks[mode]) peaks[mode] = value;
}

export function recordStep(positions: { id: any, x: number, z: number }[]): void {
    const seen = new Set<string>();

    for (const p of positions) {
        const id = String(p.id);
        seen.add(id);
        const prev = lastCell.get(id);
        const here = cellKey(p.x, p.z);

        if (prev === undefined) {
            bump('visitas', here);                  // new car: first visit
        } else if (prev.x !== p.x || prev.z !== p.z) {
            bump('visitas', here);                  // it entered a new cell

            const dx = p.x - prev.x;
            const dz = p.z - prev.z;
            if (Math.abs(dx) + Math.abs(dz) === 1) {
                // In the grid, Up is +z (same as the server)
                const dir = dx > 0 ? 'Right' : dx < 0 ? 'Left' : dz > 0 ? 'Up' : 'Down';
                const from = cellKey(prev.x, prev.z);
                bump(dir, from);
                bump('todas', from);
                const pair = `${from}>${here}`;
                pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
            }
        }
        lastCell.set(id, { x: p.x, z: p.z });
    }

    // Forget the cars that are gone
    for (const id of [...lastCell.keys()]) {
        if (!seen.has(id)) lastCell.delete(id);
    }
}

export function resetHeatmap(): void {
    for (const mode of Object.keys(counts) as Exclude<HeatMode, 'off'>[]) {
        counts[mode].clear();
        peaks[mode] = 0;
    }
    pairs.clear();
    lastCell.clear();
}

/*
 * Value 0..1 -> blue, cyan, green, yellow, red.
 * The square root makes the cells with few visits visible.
 */
export function heatColor(t: number): Color {
    const stops = [[0, 0, 1], [0, 1, 1], [0, 1, 0], [1, 1, 0], [1, 0, 0]];
    const s = Math.min(Math.max(Math.sqrt(t), 0), 1) * (stops.length - 1);
    const i = Math.min(Math.floor(s), stops.length - 2);
    const f = s - i;
    const a = stops[i];
    const b = stops[i + 1];
    return [a[0] + (b[0] - a[0]) * f,
            a[1] + (b[1] - a[1]) * f,
            a[2] + (b[2] - a[2]) * f, 1.0];
}

function download(filename: string, text: string): void {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
}

// Two files: visitas.csv and transiciones.csv
export function exportHeatmapCSV(): void {
    let visitsCsv = 'x,z,visitas\n';
    for (const [key, value] of counts.visitas) {
        visitsCsv += `${key},${value}\n`;
    }
    download('visitas.csv', visitsCsv);

    let transCsv = 'x_origen,z_origen,x_destino,z_destino,conteo\n';
    for (const [key, value] of pairs) {
        const [from, to] = key.split('>');
        transCsv += `${from},${to},${value}\n`;
    }
    // Some browsers block two downloads at the same time
    setTimeout(() => download('transiciones.csv', transCsv), 300);
}

/* ------------------------------------------------------------------ *
 * PNG images of the heatmaps (drawn on a 2D canvas and downloaded)
 * ------------------------------------------------------------------ */

// Cells of the static map, as [x, z]. Used to draw the city as background.
export type MapLayout = {
    buildings: [number, number][],
    roads: [number, number][],
    destinations: [number, number][],
};

const CELL = 22;            // pixels per grid cell
const MARGIN_TOP = 44;
const MARGIN_RIGHT = 110;

const css = (c: Color): string =>
    `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;

// Canvas with the title and the city (buildings, roads, destinations).
// z grows upwards in the image, so "Up" really points up.
function baseCanvas(layout: MapLayout, title: string) {
    const all = [...layout.buildings, ...layout.roads, ...layout.destinations];
    const width = Math.max(...all.map((c) => c[0])) + 1;
    const height = Math.max(...all.map((c) => c[1])) + 1;

    const canvas = document.createElement('canvas');
    canvas.width = width * CELL + MARGIN_RIGHT;
    canvas.height = height * CELL + MARGIN_TOP;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(title, 10, 28);

    // Left x and top y of a cell
    const px = (x: number) => x * CELL;
    const py = (z: number) => MARGIN_TOP + (height - 1 - z) * CELL;

    const paint = (cells: [number, number][], color: string) => {
        ctx.fillStyle = color;
        for (const [x, z] of cells) ctx.fillRect(px(x), py(z), CELL, CELL);
    };
    paint(layout.buildings, '#9a9aa3');
    paint(layout.roads, '#3a3a3a');
    paint(layout.destinations, '#2e9e4f');

    // Thin grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= width; x++) {
        ctx.beginPath(); ctx.moveTo(px(x), MARGIN_TOP);
        ctx.lineTo(px(x), MARGIN_TOP + height * CELL); ctx.stroke();
    }
    for (let z = 0; z <= height; z++) {
        ctx.beginPath(); ctx.moveTo(0, MARGIN_TOP + z * CELL);
        ctx.lineTo(width * CELL, MARGIN_TOP + z * CELL); ctx.stroke();
    }

    return { canvas, ctx, px, py, width, height };
}

// Color scale on the right side: red = maximum, blue = minimum
function colorBar(ctx: CanvasRenderingContext2D, x: number, peak: number,
                  label: string): void {
    const top = MARGIN_TOP + 20;
    const h = 240;
    for (let i = 0; i < h; i++) {
        ctx.fillStyle = css(heatColor(1 - i / h));
        ctx.fillRect(x, top + i, 22, 1);
    }
    ctx.strokeStyle = '#000000';
    ctx.strokeRect(x, top, 22, h);
    ctx.fillStyle = '#000000';
    ctx.font = '13px sans-serif';
    ctx.fillText(String(peak), x + 28, top + 10);
    ctx.fillText(String(Math.round(peak / 2)), x + 28, top + h / 2 + 4);
    ctx.fillText('0', x + 28, top + h);
    ctx.fillText(label, x - 4, top - 8);
}

// Visits: every cell colored by how many times a car entered it
export function renderVisitsCanvas(layout: MapLayout): HTMLCanvasElement {
    const { canvas, ctx, px, py, width } = baseCanvas(
        layout, 'Mapa de calor: visitas por celda');
    const peak = peaks.visitas;

    for (const [key, value] of counts.visitas) {
        const [x, z] = key.split(',').map(Number);
        ctx.fillStyle = css(heatColor(value / peak));
        ctx.fillRect(px(x), py(z), CELL, CELL);
    }
    colorBar(ctx, width * CELL + 20, peak, 'visitas');
    return canvas;
}

// Transitions: every move between two neighbouring cells is an arrow
// colored by how many cars made that move.
export function renderTransitionsCanvas(layout: MapLayout): HTMLCanvasElement {
    const { canvas, ctx, px, py, width } = baseCanvas(
        layout, 'Mapa de calor: transiciones entre celdas');

    let peak = 0;
    for (const value of pairs.values()) peak = Math.max(peak, value);

    // Least used first, so the busiest arrows are drawn on top
    const sorted = [...pairs.entries()].sort((a, b) => a[1] - b[1]);
    for (const [key, value] of sorted) {
        const [from, to] = key.split('>');
        const [x1, z1] = from.split(',').map(Number);
        const [x2, z2] = to.split(',').map(Number);

        const ax = px(x1) + CELL / 2, ay = py(z1) + CELL / 2;
        const bx = px(x2) + CELL / 2, by = py(z2) + CELL / 2;
        const color = css(heatColor(value / peak));

        // Line from cell center to cell center
        ctx.strokeStyle = color;
        ctx.lineWidth = 6;
        ctx.lineCap = 'butt';
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();

        // Arrow head showing the direction of the move
        const dx = bx - ax, dy = by - ay;
        const len = Math.hypot(dx, dy);
        const ux = dx / len, uy = dy / len;
        const tipX = bx - ux * 2, tipY = by - uy * 2;
        ctx.fillStyle = color;
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX - ux * 9 - uy * 6, tipY - uy * 9 + ux * 6);
        ctx.lineTo(tipX - ux * 9 + uy * 6, tipY - uy * 9 - ux * 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
    }
    colorBar(ctx, width * CELL + 20, peak, 'veces');
    return canvas;
}

function savePNG(filename: string, canvas: HTMLCanvasElement, delay: number): void {
    setTimeout(() => {
        canvas.toBlob((blob) => {
            if (!blob) return;
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            link.click();
            URL.revokeObjectURL(url);
        }, 'image/png');
    }, delay);
}

// Generates and downloads the two images
export function exportHeatmapPNG(layout: MapLayout): void {
    if (peaks.visitas === 0) {
        alert('Todavia no hay datos: deja correr la simulacion unos pasos.');
        return;
    }
    savePNG('mapa_calor_visitas.png', renderVisitsCanvas(layout), 0);
    savePNG('mapa_calor_transiciones.png', renderTransitionsCanvas(layout), 400);
}