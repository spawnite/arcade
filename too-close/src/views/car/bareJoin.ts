import { axleFront, axleRear, litCode } from "./carShape";
import type { PackedMesh } from "./carFile";
import type { Fit } from "./carSkin";
import { readStrip } from "./fitName";

//  A whole truck's corners in one list, for bareCar.ts. No three.js here: a
//  worker runs this (load/load.worker.ts).

/** What a triangle is part of; the four wheels follow from `wheel` on. */
export const is = { skin: 0, bolted: 1, pane: 2, wheel: 3 } as const;
/** What is written at a corner: nothing, the number, the plate's, the name. */
export const ink = { none: 0, number: 1, plate: 2, name: 3 } as const;

const ease = (from: number, to: number, value: number) => {
    const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
    return t * t * (3 - 2 * t);
};
/** Where mud flies, for a car that wears all of it (carSkin.ts, readMud). */
function readPlume(x: number, y: number, z: number) {
    const plume = (axle: number) => {
        const back = z - axle;
        return Math.exp(-((back / (back > 0 ? 0.85 : 0.34)) ** 2)) * Math.exp(-((Math.max(0, y - 0.42 - Math.max(0, back) * 0.22) / 0.36) ** 2));
    };
    void x;
    return Math.max(plume(axleFront) * 0.95, plume(axleRear) * 0.95, ease(0.92, 0.36, y) * 0.8, ease(1.7, 2.1, z) * ease(1.35, 0.5, y) * 0.85);
}
/** The dark inside an arch (carSkin.ts, readShut). */
const readShut = (x: number, y: number, z: number) => 1 - ease(0.54, 0.5, Math.min(Math.hypot(y - 0.45, z - axleFront), Math.hypot(y - 0.45, z - axleRear))) * ease(0.9, 0.86, Math.abs(x)) * 0.86;

type Foot = readonly [number, number, number];

export interface BarePiece {
    mesh: PackedMesh;
    /** This nearness's triangles of the mesh. */
    order: Uint16Array<ArrayBuffer>;
    part: number;
}

/** One shape of all the pieces, with only the corners they use. */
function joinPieces(pieces: readonly BarePiece[], fit: Fit, foot: Foot) {
    const lists = { position: [] as number[], normal: [] as number[], uv: [] as number[], tone: [] as number[], make: [] as number[], ink: [] as number[] };
    const order: number[] = [];
    const strip = readStrip(fit.name);
    let made = 0;
    for (const { mesh, order: array, part } of pieces) {
        const { position: place, normal, uv: sheet, tone, make } = mesh;
        const known = new Map<number, number>();
        for (let k = 0; k < array.length; k += 3) {
            //  The dirt's sheet is laid on from one side for a whole triangle.
            const three = [array[k]!, array[k + 1]!, array[k + 2]!] as const;
            const all = [0, 0, 0];
            for (const c of three) {
                all[0]! += normal[c * 3]!;
                all[1]! += normal[c * 3 + 1]!;
                all[2]! += normal[c * 3 + 2]!;
            }
            const wide = all.map(Math.abs) as [number, number, number];
            const face = wide[0] >= Math.max(wide[1], wide[2]) ? 0 : wide[1] >= wide[2] ? 1 : 2;
            for (const c of three) {
                const key = c * 3 + face;
                let at = known.get(key);
                if (at === undefined) {
                    known.set(key, (at = made++));
                    const x = place[c * 3]!;
                    const y = place[c * 3 + 1]!;
                    const z = place[c * 3 + 2]!;
                    const code = Math.round((make[c * 4]! / 255) * 255);
                    const rig = Math.round((make[c * 4 + 2]! / 255) * 255);
                    const u = sheet[c * 2]!;
                    const v = sheet[c * 2 + 1]!;
                    lists.position.push(x, y, z);
                    lists.normal.push(normal[c * 3]!, normal[c * 3 + 1]!, normal[c * 3 + 2]!);
                    const dirt = face === 0 ? [z + Math.sign(x) * 0.41, -y] : face === 1 ? [z, x] : [x + 0.31, y + 0.17];
                    lists.uv.push(u, v, dirt[0]! / 1.15, dirt[1]! / 1.15);
                    let shade = (tone[c * 4 + 3]! / 255);
                    let mud = readPlume(x, y, z);
                    let gloss = 0.04;
                    let write: number[] = [0, 0, 0];
                    let kind: number = ink.none;
                    const shut = readShut(x, y, z);
                    if (part === is.skin) {
                        const down = v * 4.4;
                        const isEnd = down >= 2.45;
                        gloss = 1;
                        shade = (shade * 0.6 + 0.4) * (normal[c * 3]! * Math.sign(x) <= 0.3 && y <= 0.93 ? shut : 1);
                        if (isEnd && z > 0 && fit.gate[1] > 0) {
                            kind = ink.number;
                            write = [x / fit.gate[1] + 0.5, (y - fit.gate[0]) / fit.gate[1] + 0.5, 0];
                        } else if (down < 1.45) {
                            kind = ink.number;
                            write = [((z - fit.number[0]) * -Math.sign(x)) / fit.number[2] + 0.5, (y - fit.number[1]) / fit.number[2] + 0.5, 0];
                        }
                    } else if (part === is.bolted) {
                        const isOutside = Math.max(Math.abs(x) - 0.8, y - fit.out[0], Math.abs(z) - 1.95) > 0 || (z >= fit.out[1] && y >= 0.64);
                        const wears = code < 1.5 ? 1 : code < 3.5 ? 0 : code < 5.5 ? 0.35 : code < 9.5 ? 0 : code === litCode ? 0 : code > 12.5 ? 1 : 0.6;
                        mud *= Math.max(isOutside ? 1 : 0, ease(0.75, 0.5, y)) * wears * ease(0.1, 0.5, shade);
                        shade = (0.35 + 0.65 * ease(0.05, 0.5, shade)) * shut;
                        gloss = code === 9 ? 1 : code === 1 ? 0.45 : code === 4 || code === 5 ? 0.3 : (1 - (make[c * 4 + 3]! / 255)) * 0.18;
                        if (code === 10) {
                            kind = ink.plate;
                            write = [x / 0.2 + 0.5, (y - fit.plate) / 0.125 + 0.5, 0];
                        }
                        //  What stands on the instrument's foot turns about it.
                        if (rig > 3.5 && rig < 8.5) write = [x - foot[0], y - foot[1], z - foot[2]];
                    } else if (part === is.pane) {
                        mud *= 0.4;
                        shade = 1;
                        gloss = 1;
                        if (code === 2) {
                            kind = ink.name;
                            write = [x / strip.wide + 0.5, (y - strip.high) / strip.tall + 0.5, 0];
                        }
                    } else {
                        const far = Math.hypot(y, z);
                        mud = 0.42 + ease(0.24, 0.42, far) * 0.38;
                        gloss = code === 1 ? 0.2 : 0.02;
                    }
                    lists.tone.push(tone[c * 4]! / 255, tone[c * 4 + 1]! / 255, tone[c * 4 + 2]! / 255, shade);
                    lists.make.push(code / 255, Math.min(1, mud), rig / 255, gloss);
                    lists.ink.push(write[0]!, write[1]!, write[2]!, part + kind * 8);
                }
                order.push(at);
            }
        }
    }
    const bytes = (list: number[]) => Uint8Array.from(list, (n) => Math.round(Math.min(1, Math.max(0, n)) * 255));
    return {
        position: new Float32Array(lists.position),
        normal: new Float32Array(lists.normal),
        uv: new Float32Array(lists.uv),
        tone: bytes(lists.tone),
        make: bytes(lists.make),
        ink: new Float32Array(lists.ink),
        order: made < 65536 ? new Uint16Array(order) : new Uint32Array(order),
    };
}

/** A truck near and far off, each one list. */
export const joinTruck = (sizes: readonly (readonly BarePiece[])[], fit: Fit, foot: Foot) => sizes.map((pieces) => joinPieces(pieces, fit, foot));
