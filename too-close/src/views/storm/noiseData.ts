//  The bytes of the storm's noise (noise.ts). No three.js here: a worker
//  runs this (load/load.worker.ts).

export const size = 64;

function hash(x: number, y: number, z: number, seed: number) {
    let mixed =
        Math.imul(x, 374761393) ^
        Math.imul(y, 668265263) ^
        Math.imul(z, 2147483647 - 1274126177) ^
        Math.imul(seed, 1597334677);
    mixed = Math.imul(mixed ^ (mixed >>> 13), 1274126177);
    mixed ^= mixed >>> 16;
    return (mixed >>> 0) / 4294967296;
}
const ease = (value: number) => value * value * (3 - 2 * value);

//  Whole cube at once: a page waits for this before its lobby, seconds on a
//  phone. What is the same for a whole row of it is worked out once.

/** Smooth noise that repeats after `period` cells, added to `sum` times `share`. */
function addValueNoise(sum: Float64Array, size: number, period: number, seed: number, share: number) {
    const heights = new Float64Array(period ** 3);
    for (let z = 0, at = 0; z < period; z++) for (let y = 0; y < period; y++) for (let x = 0; x < period; x++) heights[at++] = hash(x, y, z, seed);
    const low = new Uint8Array(size);
    const high = new Uint8Array(size);
    const near = new Float64Array(size);
    const far = new Float64Array(size);
    for (let index = 0; index < size; index++) {
        const at = (index / size) * period;
        low[index] = Math.floor(at);
        high[index] = (Math.floor(at) + 1) % period;
        far[index] = ease(at - Math.floor(at));
        near[index] = 1 - (far[index] ?? 0);
    }
    let at = 0;
    for (let z = 0; z < size; z++)
        for (let y = 0; y < size; y++) {
            const z0 = (low[z] ?? 0) * period;
            const z1 = (high[z] ?? 0) * period;
            const y0 = low[y] ?? 0;
            const y1 = high[y] ?? 0;
            const rows = [(z0 + y0) * period, (z0 + y1) * period, (z1 + y0) * period, (z1 + y1) * period] as const;
            const ny = near[y] ?? 0;
            const fy = far[y] ?? 0;
            const nz = near[z] ?? 0;
            const fz = far[z] ?? 0;
            for (let x = 0; x < size; x++) {
                const a = low[x] ?? 0;
                const b = high[x] ?? 0;
                const nx = near[x] ?? 0;
                const fx = far[x] ?? 0;
                const value =
                    (heights[rows[0] + a] ?? 0) * nx * ny * nz +
                    (heights[rows[0] + b] ?? 0) * fx * ny * nz +
                    (heights[rows[1] + a] ?? 0) * nx * fy * nz +
                    (heights[rows[1] + b] ?? 0) * fx * fy * nz +
                    (heights[rows[2] + a] ?? 0) * nx * ny * fz +
                    (heights[rows[2] + b] ?? 0) * fx * ny * fz +
                    (heights[rows[3] + a] ?? 0) * nx * fy * fz +
                    (heights[rows[3] + b] ?? 0) * fx * fy * fz;
                sum[at] = (sum[at] ?? 0) + value * share;
                at++;
            }
        }
}

/** How near the closest of the points strewn one to a cell is, 1 on it. */
function makeWorley(size: number, period: number, seed: number) {
    const points = new Float32Array(period ** 3 * 3);
    for (let index = 0; index < period ** 3; index++) for (let axis = 0; axis < 3; axis++) points[index * 3 + axis] = hash(index, axis, 7, seed);
    const near = new Float64Array(size ** 3);
    //  A cell at a time: its own point and the 26 about it are gathered once
    //  for every spot inside it.
    const wide = size / period;
    const px = new Float64Array(27);
    const py = new Float64Array(27);
    const pz = new Float64Array(27);
    const offZ = new Float64Array(27);
    for (let cell = 0; cell < period ** 3; cell++) {
        const cx = cell % period;
        const cy = Math.floor(cell / period) % period;
        const cz = Math.floor(cell / period ** 2);
        for (let index = 0; index < 27; index++) {
            const x = cx + (index % 3) - 1;
            const y = cy + (Math.floor(index / 3) % 3) - 1;
            const z = cz + Math.floor(index / 9) - 1;
            const from = (((x + period) % period) + period * (((y + period) % period) + period * ((z + period) % period))) * 3;
            px[index] = x + (points[from] ?? 0);
            py[index] = y + (points[from + 1] ?? 0);
            pz[index] = z + (points[from + 2] ?? 0);
        }
        for (let iz = cz * wide; iz < (cz + 1) * wide; iz++) {
            for (let index = 0; index < 27; index++) {
                const dz = (pz[index] ?? 0) - (iz / size) * period;
                offZ[index] = dz * dz;
            }
            for (let iy = cy * wide; iy < (cy + 1) * wide; iy++) {
                const y = (iy / size) * period;
                for (let ix = cx * wide; ix < (cx + 1) * wide; ix++) {
                    const x = (ix / size) * period;
                    let best = 9;
                    for (let index = 0; index < 27; index++) {
                        const dx = (px[index] ?? 0) - x;
                        const dy = (py[index] ?? 0) - y;
                        const off = dx * dx + dy * dy + (offZ[index] ?? 0);
                        if (off < best) best = off;
                    }
                    near[(iz * size + iy) * size + ix] = 1 - Math.min(1, Math.sqrt(best));
                }
            }
        }
    }
    return near;
}

/** Four bytes a spot, the whole cube. */
export function makeNoise() {
    const data = new Uint8Array(size ** 3 * 4);
    const smooths = new Float64Array(size ** 3);
    addValueNoise(smooths, size, 4, 1, 0.5);
    addValueNoise(smooths, size, 8, 2, 0.3);
    addValueNoise(smooths, size, 16, 3, 0.2);
    const w4 = makeWorley(size, 4, 11);
    const w8 = makeWorley(size, 8, 23);
    const w16 = makeWorley(size, 16, 37);
    for (let index = 0, at = 0; index < size ** 3; index++) {
        const smooth = smooths[index] ?? 0;
        const b = w8[index] ?? 0;
        const c = w16[index] ?? 0;
        const worley = (w4[index] ?? 0) * 0.6 + b * 0.28 + c * 0.12;
        const billow = smooth * 0.45 + worley * 0.55;
        data[at++] = Math.min(255, Math.max(0, (billow - 0.22) * 1.75 * 255));
        data[at++] = b * 255;
        data[at++] = c * 255;
        data[at++] = Math.min(255, Math.max(0, (smooth - 0.2) * 1.66 * 255));
    }
    return data;
}
