//  Leaves, drawn once at load, eight pictures to a sheet. Red is a leaf's
//  shade, green its own hue, blue how it is tilted, alpha its cut.
//  No three.js here: a worker runs this (load/load.worker.ts).

export enum Spray {
    /** Small round leaves on long stalks. */
    Broad = 0,
    /** Smaller leaves packed close. */
    Dense = 1,
    /** One feathery plume of a cedar, rooted at its foot. */
    Plume = 2,
    /** One needled bough of a spruce, rooted at its foot. */
    Bough = 3,
    /** Thin leaves on hanging strands. */
    Willow = 4,
    /** A close mass of leaves, for the dark inside a crown. */
    Clump = 5,
    /** Long grass, dock and thistle, rooted at the foot. */
    Weeds = 6,
    /** A share of a far crown: many small masses with sky between. */
    Crown = 7,
}

const cell = 512;
export const columns = 4;
export const rows = 2;
const wide = cell * columns;
const high = cell * rows;

function draw() {
    //  In a worker first. An old browser's worker has no such canvas and throws, and the page draws it.
    let canvas: HTMLCanvasElement | OffscreenCanvas;
    if (typeof document === "undefined") canvas = new OffscreenCanvas(wide, high);
    else {
        canvas = document.createElement("canvas");
        canvas.width = wide;
        canvas.height = high;
    }
    const pen = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D | null;
    if (!pen) throw new Error("No canvas to draw the leaves on.");
    let state = 4242;
    const random = () => {
        state = (state * 16807) % 2147483647;
        return state / 2147483647;
    };
    const any = (spread: number) => (random() - 0.5) * 2 * spread;
    const paint = (shade: number, hue = random(), tilt = random()) => `rgb(${Math.max(2, Math.min(255, shade * 255))},${hue * 255},${tilt * 255})`;
    /** Two halves, one turned a little more to the light. */
    const leaf = (x: number, y: number, angle: number, long: number, broad: number, shade: number, belly = 0.4) => {
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const hue = random();
        const tilt = random();
        const at = (i: number, j: number) => [x + i * c - j * s, y + i * s + j * c] as const;
        const tip = at(long, 0);
        for (const side of [1, -1]) {
            const over = at(long * belly, broad * side);
            pen.fillStyle = paint(shade * (side > 0 ? 1.14 : 0.9), hue, tilt);
            pen.beginPath();
            pen.moveTo(x, y);
            pen.quadraticCurveTo(over[0], over[1], tip[0], tip[1]);
            pen.closePath();
            pen.fill();
        }
    };
    const line = (x0: number, y0: number, x1: number, y1: number, thick: number, shade: number, hue?: number, tilt?: number) => {
        pen.strokeStyle = paint(shade, hue, tilt);
        pen.lineWidth = thick;
        pen.beginPath();
        pen.moveTo(x0, y0);
        pen.lineTo(x1, y1);
        pen.stroke();
    };
    const twig = (x: number, y: number, angle: number, long: number, thick: number, curl: number, steps: number, on: (x: number, y: number, angle: number, share: number) => void) => {
        let heading = angle;
        for (let step = 0; step < steps; step++) {
            const nx = x + (Math.cos(heading) * long) / steps;
            const ny = y + (Math.sin(heading) * long) / steps;
            line(x, y, nx, ny, Math.max(1.2, thick * (1 - step / steps)), 0.2, 0.3, 0.5);
            x = nx;
            y = ny;
            heading += any(curl);
            on(x, y, heading, (step + 1) / steps);
        }
    };
    const middle = cell / 2;
    const up = -Math.PI / 2;
    const isIn = (x: number, y: number) => x > 10 && y > 10 && x < cell - 10 && y < cell - 6;
    /** A mass of leaves on twigs from its middle, ragged at its rim. */
    const mass = (layers: number, twigs: number, steps: number, each: number, size: number, broad: number) => {
        const lobes = Array.from({ length: 5 }, () => [1 + Math.floor(random() * 5), random() * 6.28, 0.05 + random() * 0.07] as const);
        const rim = (angle: number) => lobes.reduce((sum, [times, from, by]) => sum + Math.sin(angle * times + from) * by, 0.78) * cell * 0.5;
        for (let layer = 0; layer < layers; layer++)
            for (let index = 0; index < twigs; index++) {
                const angle = (index / twigs) * Math.PI * 2 + layer * 0.7 + any(0.3);
                const lift = layer / Math.max(1, layers - 1);
                twig(middle + any(26), middle + any(26), angle, rim(angle) * (0.62 + random() * 0.44), 3.4, 0.2, steps, (x, y, heading, share) => {
                    if (share < 0.14) return;
                    for (let bunch = 0; bunch < each; bunch++) {
                        const px = x + any(size * 1.05);
                        const py = y + any(size * 1.05);
                        const long = size * (0.72 + random() * 0.5);
                        //  Dark leaves behind, lit ones over them and out at the rim.
                        if (isIn(px, py)) leaf(px, py, heading + any(1.7), long, long * broad * (0.7 + random() * 0.5), 0.2 + lift * 0.2 + share * 0.1 + random() * 0.2);
                    }
                });
            }
    };
    const pictures: Record<Spray, () => void> = {
        [Spray.Broad]: () => mass(4, 13, 11, 3, 19, 0.62),
        [Spray.Dense]: () => mass(4, 15, 12, 4, 14.5, 0.46),
        [Spray.Clump]: () => mass(5, 20, 13, 5, 13, 0.55),
        [Spray.Plume]: () => {
            //  Cords of scales on open twigs: a stem, its sides, and theirs,
            //  all swept up, with the sky between them.
            const cord = (x: number, y: number, angle: number, long: number, depth: number, lift: number) => {
                const steps = Math.max(3, Math.round(long / 13));
                let heading = angle;
                for (let step = 0; step < steps; step++) {
                    const share = step / steps;
                    const nx = x + (Math.cos(heading) * long) / steps;
                    const ny = y + (Math.sin(heading) * long) / steps;
                    if (!isIn(nx, ny)) return;
                    line(x, y, nx, ny, depth === 0 ? 5 : 5.4 - share * 2.4, 0.1 + lift * 0.12 + (depth / 3) * 0.12 + share * 0.24 + random() * 0.14);
                    x = nx;
                    y = ny;
                    heading += any(0.16) + (up - heading) * 0.03;
                    if (depth >= 3) continue;
                    for (const side of [-1, 1])
                        if (random() < (depth === 0 ? 0.36 : 0.62)) cord(x, y, heading + side * (0.45 + random() * 0.45), (depth === 0 ? cell * 0.42 * (1.04 - share) ** 0.9 * Math.min(1, 0.4 + share * 3) : long * 0.4 * (1.1 - share)) * (0.45 + random() * 0.75) + 7, depth + 1, lift);
                }
            };
            for (let layer = 0; layer < 2; layer++) cord(middle + any(8), cell - 4, up + any(0.1), cell * (0.84 + random() * 0.09), 0, layer);
        },
        [Spray.Bough]: () => {
            const needles = (x: number, y: number, heading: number, long: number, shade: number) => {
                for (const side of [-1, 1])
                    for (let each = 0; each < 2; each++) {
                        const angle = heading + side * (0.4 + random() * 0.55);
                        const by = long * (0.7 + random() * 0.6);
                        line(x, y, x + Math.cos(angle) * by, y + Math.sin(angle) * by, 1.9, shade + random() * 0.16);
                    }
            };
            twig(middle, cell - 4, up + any(0.05), cell * 0.93, 6, 0.06, 21, (x, y, heading, share) => {
                needles(x, y, heading, 12, 0.1 + share * 0.3);
                for (const side of [-1, 1]) {
                    if (random() < 0.24) continue;
                    const long = cell * 0.5 * Math.min(1, 0.3 + share * 2.6) * (1.02 - share) ** 0.8 * (0.4 + random() * 0.75);
                    twig(x, y, heading + side * (0.52 + random() * 0.26), long, 2.2, 0.035, Math.max(3, Math.round(long / 5)), (a, b, way, out) => {
                        if (isIn(a, b)) needles(a, b, way, 9 * (1.2 - out * 0.75), 0.07 + out * 0.36);
                    });
                }
            });
        },
        [Spray.Willow]: () => {
            for (let each = 0; each < 34; each++)
                twig(cell * (0.08 + random() * 0.84), cell * (0.03 + random() * 0.26), Math.PI / 2 + any(0.3), cell * (0.4 + random() * 0.38), 2, 0.09, 20, (x, y, heading) => {
                    for (const side of [-1, 1]) for (let twin = 0; twin < 2; twin++) if (isIn(x, y)) leaf(x + any(3), y + any(3), heading + side * (0.3 + random() * 0.45), 23 + random() * 13, 4.4, 0.2 + (each / 34) * 0.22 + random() * 0.24);
                });
        },
        [Spray.Weeds]: () => {
            for (let each = 0; each < 150; each++) {
                const lift = each / 150;
                const x = middle + any(cell * 0.32);
                const tall = cell * (0.35 + random() * 0.58) * (1.06 - lift * 0.35);
                const swing = (x - middle) * 0.6 + any(cell * 0.2);
                const hue = random();
                const steps = 9;
                const at = (t: number) => [x + swing * t * t, cell + 3 - tall * t] as const;
                for (let step = 0; step < steps; step++) {
                    const [ax, ay] = at(step / steps);
                    const [bx, by] = at((step + 1) / steps);
                    if (isIn(bx, by)) line(ax, ay, bx, by, 2.4 * (1 - (step / steps) * 0.7), 0.16 + (step / steps) * 0.2 + lift * 0.12, hue);
                }
                //  One in three carries a head, one in six is a leafy weed.
                if (each % 3 === 0)
                    for (let grain = 0; grain < 22; grain++) {
                        const [gx, gy] = at(0.76 + (grain / 22) * 0.24);
                        if (isIn(gx, gy)) leaf(gx, gy, up + (grain % 2 ? 1 : -1) * (0.4 + random() * 0.5), 7 + random() * 5, 2, 0.32 + random() * 0.22);
                    }
                else if (each % 6 === 1)
                    for (let blade = 0; blade < 13; blade++) {
                        const [gx, gy] = at(0.1 + (blade / 13) * 0.62);
                        if (isIn(gx, gy)) leaf(gx, gy, up + (blade % 2 ? 1 : -1) * (0.7 + random() * 0.6), 38 * (1.1 - blade / 15), 8, 0.16 + random() * 0.22);
                    }
            }
        },
        [Spray.Crown]: () => {
            for (let lump = 0; lump < 15; lump++) {
                const angle = lump * 2.39996;
                const out = cell * 0.36 * Math.sqrt((14.5 - lump) / 15);
                const cx = middle + Math.cos(angle) * out + any(16);
                const cy = middle + Math.sin(angle) * out * 0.92 + any(16);
                const size = cell * (0.075 + random() * 0.06);
                for (let each = 0; each < 210; each++) {
                    const way = random() * 6.283;
                    const far = size * (random() ** 0.6 + (each % 7 === 0 ? 0.35 : 0));
                    const px = cx + Math.cos(way) * far * 1.25;
                    const py = cy + Math.sin(way) * far;
                    //  Lit from over it, each lump by itself.
                    const lit = 0.26 - ((py - cy) / size) * 0.09 + (each / 210) * 0.12;
                    if (isIn(px, py)) leaf(px, py, way + any(1), 9 + random() * 6, 5, lit + random() * 0.16);
                }
            }
        },
    };
    for (let spray = 0; spray < columns * rows; spray++) {
        pen.save();
        pen.beginPath();
        pen.rect((spray % columns) * cell, Math.floor(spray / columns) * cell, cell, cell);
        pen.clip();
        pen.translate((spray % columns) * cell, Math.floor(spray / columns) * cell);
        pen.lineCap = "round";
        pictures[spray as Spray]();
        pen.restore();
    }
    return pen.getImageData(0, 0, wide, high).data;
}

export type Level = { data: Uint8Array; width: number; height: number };

/** The sheet at every size. The card's own halving mixes the empty paper into
 *  the leaves, which rims them dark, and thins them out far off: here only
 *  leaves are mixed, and each size keeps the cover the first one has. */
function shrink(first: Uint8ClampedArray): Level[] {
    const levels: Level[] = [{ data: new Uint8Array(first), width: wide, height: high }];
    for (let from = levels[0]; from && (from.width > 1 || from.height > 1); from = levels[levels.length - 1]) {
        const width = Math.max(1, from.width >> 1);
        const height = Math.max(1, from.height >> 1);
        const data = new Uint8Array(width * height * 4);
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                let r = 0;
                let g = 0;
                let b = 0;
                let a = 0;
                for (let part = 0; part < 4; part++) {
                    const at = (Math.min(from.height - 1, y * 2 + (part >> 1)) * from.width + Math.min(from.width - 1, x * 2 + (part & 1))) * 4;
                    const share = from.data[at + 3] ?? 0;
                    r += (from.data[at] ?? 0) * share;
                    g += (from.data[at + 1] ?? 0) * share;
                    b += (from.data[at + 2] ?? 0) * share;
                    a += share;
                }
                const to = (y * width + x) * 4;
                if (a > 0) {
                    data[to] = r / a;
                    data[to + 1] = g / a;
                    data[to + 2] = b / a;
                }
                data[to + 3] = a / 4;
            }
        levels.push({ data, width, height });
    }
    //  Empty paper takes the color of the leaves about it.
    for (let index = levels.length - 2; index >= 0; index--) {
        const level = levels[index];
        const over = levels[index + 1];
        if (!level || !over) continue;
        for (let y = 0; y < level.height; y++)
            for (let x = 0; x < level.width; x++) {
                const at = (y * level.width + x) * 4;
                if (level.data[at + 3]) continue;
                const from = (Math.min(over.height - 1, y >> 1) * over.width + Math.min(over.width - 1, x >> 1)) * 4;
                for (let part = 0; part < 3; part++) level.data[at + part] = over.data[from + part] ?? 0;
            }
    }
    const [base] = levels;
    if (!base) return levels;
    for (let spray = 0; spray < columns * rows; spray++) {
        const visit = (level: Level, on: (at: number) => void) => {
            const across = level.width / columns;
            const down = level.height / rows;
            for (let y = Math.floor(spray / columns) * down; y < (Math.floor(spray / columns) + 1) * down; y++)
                for (let x = (spray % columns) * across; x < ((spray % columns) + 1) * across; x++) on((y * level.width + x) * 4 + 3);
        };
        let cover = 0;
        visit(base, (at) => (cover += (base.data[at] ?? 0) > 127 ? 1 : 0));
        //  A plume's cords close up far off, so some of the sky is kept in it.
        cover *= (spray === Spray.Plume ? 0.72 : 1) / (cell * cell);
        for (const level of levels.slice(1)) {
            if (level.width / columns < 4) break;
            const counts = new Uint32Array(256);
            visit(level, (at) => counts[level.data[at] ?? 0]++);
            let left = cover * (level.width / columns) * (level.height / rows);
            let cut = 255;
            while (cut > 1 && left > 0) left -= counts[cut--] ?? 0;
            visit(level, (at) => (level.data[at] = Math.min(255, ((level.data[at] ?? 0) * 127.5) / cut)));
        }
    }
    return levels;
}

/** The sheet and all its smaller sizes. */
export const paintLeaves = (): Level[] => shrink(draw());
