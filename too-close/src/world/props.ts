import { makeStormMoment, readStorm, type StormPlan } from "../storm/path";
import { Crop, creekX, creekZ, makePlot, readPlot, readSquare, vergeEnd } from "./fields";
import { measureRoad, readHeight, roadSpacing } from "./land";

//  What stands on the land, the same every round, and the second of a
//  round the storm reaches each: both plain arithmetic, so every page sees
//  the same barn go at the same moment.

export enum PropKind {
    Barn = 0,
    Silo = 1,
    House = 2,
    Tree = 3,
    Pole = 4,
    Fence = 5,
    Bale = 6,
    /** A town's water tower. */
    Tower = 7,
    /** A farm's wind pump. */
    Pump = 8,
    /** An open shed with a tractor in it. */
    Shed = 9,
    /** A round grain bin. */
    Bin = 10,
    /** A gas tank on legs. */
    Tank = 11,
    /** A line of washing. */
    Wash = 12,
    Elevator = 13,
    Church = 14,
}

/** The trees, by `look`. */
export enum Tree {
    Cottonwood = 0,
    Oak = 1,
    Cedar = 2,
    Dead = 3,
    Willow = 4,
}

export interface Prop {
    kind: PropKind;
    /** Which of its kind: a tree's species, or how a wall is painted. */
    look: number;
    x: number;
    y: number;
    z: number;
    yaw: number;
    size: number;
    /** Metres from its middle at which a car goes through it. */
    reach: number;
    /** Its place among its kind. */
    slot: number;
    /** 0 to 1, its own. */
    seed: number;
}

/** Metres from the funnel's middle where a kind comes apart. */
export const breakRadius: Record<PropKind, number> = {
    [PropKind.Barn]: 37,
    [PropKind.Silo]: 27,
    [PropKind.House]: 30,
    [PropKind.Tree]: 24,
    [PropKind.Pole]: 25,
    [PropKind.Fence]: 27,
    [PropKind.Bale]: 28,
    [PropKind.Tower]: 31,
    [PropKind.Pump]: 26,
    [PropKind.Shed]: 34,
    [PropKind.Bin]: 29,
    [PropKind.Tank]: 23,
    [PropKind.Wash]: 40,
    [PropKind.Elevator]: 24,
    [PropKind.Church]: 30,
};

function makeRandom(seed: number) {
    let state = seed;
    return () => {
        state = (state * 16807) % 2147483647;
        return state / 2147483647;
    };
}

/** Squares each way from the middle that are farmed for real. */
const squaresOut = 4;

function layOut(): Prop[] {
    const random = makeRandom(90210);
    const any = (spread: number) => (random() - 0.5) * 2 * spread;
    const props: Prop[] = [];
    const slots = new Map<PropKind, number>();
    const add = (kind: PropKind, x: number, z: number, yaw: number, size: number, reach: number, look = 0, seed = random()) => {
        const slot = slots.get(kind) ?? 0;
        slots.set(kind, slot + 1);
        props.push({ kind, look, x, y: readHeight(x, z), z, yaw, size, reach, slot, seed });
    };
    const plot = makePlot();
    const plant = (x: number, z: number, look: Tree, size: number) => {
        readPlot(x, z, plot);
        if (Math.min(measureRoad(x), measureRoad(z)) < 10.5 || plot.lane < 3.4 || plot.creek < 2.6) return;
        add(PropKind.Tree, x, z, random() * 6.28, size * (0.82 + random() * 0.42), 1.1, look);
    };
    //  A row planted at once has grown unevenly since: runs of it have died,
    //  what is left stands in and out of the line, and seedlings fill in. It
    //  has a chance of its own, so a row changed moves nothing else.
    const chance = makeRandom(4711);
    const plantInRow = (x: number, z: number, look: Tree, size: number, inX: number, inZ: number) => {
        const along = x * Math.abs(inZ) + z * Math.abs(inX);
        const across = x * Math.abs(inX) + z * Math.abs(inZ);
        const vigor = Math.sin(along * 0.083 + across + 0.9) + 0.6 * Math.sin(along * 0.21 + across * 1.7);
        const deep = chance() ** 1.6 * 4.2;
        const slip = (chance() - 0.5) * 3.4;
        const isGone = vigor < -0.95 || chance() < 0.08;
        const isSeeded = chance() < 0.34;
        const less = 0.34 + chance() * 0.26;
        const yaw = chance() * 6.28;
        const number = chance();
        const count = props.length;
        plant(x, z, look, size * (0.97 + vigor * 0.16));
        const grown = props[count];
        if (!grown) return;
        if (isGone) {
            props.pop();
            slots.set(PropKind.Tree, grown.slot);
        } else {
            grown.x += inX * deep + Math.abs(inZ) * slip;
            grown.z += inZ * deep + Math.abs(inX) * slip;
            grown.y = readHeight(grown.x, grown.z);
        }
        if (isSeeded) add(PropKind.Tree, x + inX * (2.4 - deep * 0.4) + Math.abs(inZ) * 2.7, z + inZ * (2.4 - deep * 0.4) + Math.abs(inX) * 2.7, yaw, less, 0.7, look === Tree.Dead ? Tree.Cedar : look, number);
    };

    for (let column = -squaresOut; column < squaresOut; column++)
        for (let row = -squaresOut; row < squaresOut; row++) {
            const square = readSquare(column, row);
            const ox = column * roadSpacing;
            const oz = row * roadSpacing;
            const { yard } = square;
            if (yard) {
                //  In the yard's own frame: `into` metres from its gate, `side`
                //  metres off the drive.
                const mx = (yard.x0 + yard.x1) / 2;
                const mz = (yard.z0 + yard.z1) / 2;
                const isLow = yard.isAlongX ? mx < roadSpacing / 2 : mz < roadSpacing / 2;
                const way = isLow ? 1 : -1;
                const facing = yard.isAlongX ? (way * Math.PI) / 2 : isLow ? 0 : Math.PI;
                const hand = yard.seed < 0.5 ? 1 : -1;
                const put = (kind: PropKind, into: number, side: number, yaw: number, size: number, reach: number, look = 0) => {
                    const u = into - 37;
                    const v = side * hand;
                    const x = ox + mx + (yard.isAlongX ? u * way : v);
                    const z = oz + mz + (yard.isAlongX ? v : u * way);
                    if (kind === PropKind.Tree) plant(x, z, look, size);
                    else add(kind, x, z, facing + yaw, size, reach, look);
                };
                const paint = yard.seed < 0.62 ? 0 : yard.seed < 0.82 ? 2 : 1;
                put(PropKind.Barn, 53, -13, random() < 0.5 ? Math.PI : Math.PI / 2, 0.98 + random() * 0.24, 7.5, paint);
                put(PropKind.Silo, 65, -23, 0, 0.95 + random() * 0.3, 3.4);
                if (random() < 0.5) put(PropKind.Silo, 65.5, -16, 0, 0.8 + random() * 0.2, 3.2);
                put(PropKind.House, 19, 15, hand > 0 ? -Math.PI / 2 : Math.PI / 2, 1, 5.5, random() < 0.6 ? 1 : 0);
                put(PropKind.Shed, 50, 18, Math.PI, 1, 5.2, random() < 0.5 ? 2 : 0);
                put(PropKind.Bin, 66, 3, random() * 6, 0.95 + random() * 0.15, 3.4);
                if (random() < 0.65) put(PropKind.Bin, 66, 10.5, random() * 6, 0.95 + random() * 0.15, 3.4);
                put(PropKind.Tank, 31, 25, Math.PI / 2, 1, 1.6);
                put(PropKind.Wash, 10, 25, 0.2 + any(0.3), 1, 2);
                if (random() < 0.7) put(PropKind.Pump, 32, -24, random() * 6, 0.95 + random() * 0.2, 1.8);
                for (let bale = 0; bale < 5; bale++) put(PropKind.Bale, 39 + (bale % 3) * 1.75, 25 + Math.floor(bale / 3) * 1.6, 0, 0.95, 1.5);
                //  Shade by the house, and a windbreak at the yard's back.
                put(PropKind.Tree, 8, 8, 0, 1.15, 1, Tree.Oak);
                put(PropKind.Tree, 29, 7 + random() * 3, 0, 1, 1, Tree.Oak);
                put(PropKind.Tree, 14, 29, 0, 1.1, 1, Tree.Cottonwood);
                if (random() < 0.5) put(PropKind.Tree, 12, -20, 0, 1, 1, random() < 0.3 ? Tree.Dead : Tree.Cottonwood);
                for (let each = 0; each < 11; each++) put(PropKind.Tree, 76 + any(1.2) + Math.sin(each * 2.4) * 1.5, -30 + each * 6 + any(1) + Math.sin(each * 4.1) * 1.4, 0, 0.95 + Math.sin(each * 1.9) * 0.2, 1, each % 3 === 1 ? Tree.Cottonwood : Tree.Cedar);
            }
            //  A windbreak along one side of some squares, behind the fence.
            if (random() < 0.5) {
                const isAlongZ = random() < 0.5;
                const line = random() < 0.5 ? vergeEnd + 1.5 : roadSpacing - vergeEnd - 1.5;
                const kind = random() < 0.4 ? Tree.Cedar : random() < 0.6 ? Tree.Cottonwood : Tree.Oak;
                const start = 24 + random() * 60;
                const end = start + 50 + random() * 90;
                for (let along = start; along < Math.min(end, roadSpacing - 22); along += kind === Tree.Cedar ? 5.4 : 8.6) {
                    if (random() < 0.12) continue;
                    const off = line + any(0.8);
                    const inward = line < roadSpacing / 2 ? 1 : -1;
                    plantInRow(ox + (isAlongZ ? off : along + any(1)), oz + (isAlongZ ? along + any(1) : off), random() < 0.06 ? Tree.Dead : kind, 1, isAlongZ ? inward : 0, isAlongZ ? 0 : inward);
                }
            }
            //  Trees left standing where fields meet.
            for (const lane of square.lanes) {
                if (Math.hypot(lane.x1 - lane.x0, lane.z1 - lane.z0) < 150) continue;
                const isAlongZ = lane.x0 === lane.x1;
                for (let along = 26; along < roadSpacing - 24; along += 13 + random() * 34) {
                    const off = (random() < 0.5 ? -1 : 1) * 4.4;
                    plant(ox + (isAlongZ ? lane.x0 + off : along), oz + (isAlongZ ? along : lane.z0 + off), random() < 0.62 ? Tree.Oak : random() < 0.3 ? Tree.Dead : Tree.Cottonwood, 1.02);
                }
            }
            for (const field of square.fields) {
                if (field.crop === Crop.Pasture && !field.round && random() < 0.55) {
                    const x = field.x0 + (field.x1 - field.x0) * (0.25 + random() * 0.5);
                    const z = field.z0 + (field.z1 - field.z0) * (0.25 + random() * 0.5);
                    plant(ox + x, oz + z, Tree.Oak, 1.3);
                    if (random() < 0.4) add(PropKind.Pump, ox + x + 16, oz + z + 9, random() * 6, 1, 1.8);
                }
                if (field.crop !== Crop.Hay) continue;
                //  Bales lie on their windrows.
                const wide = field.isAlongZ ? field.x1 - field.x0 : field.z1 - field.z0;
                const long = field.isAlongZ ? field.z1 - field.z0 : field.x1 - field.x0;
                for (let off = 10; off < wide - 8; off += 13.2)
                    for (let along = 10 + random() * 14; along < long - 10; along += 21 + random() * 17) {
                        const cross = Math.round(((field.isAlongZ ? field.x0 : field.z0) + off) / 6.6) * 6.6;
                        const x = ox + (field.isAlongZ ? cross : field.x0 + along);
                        const z = oz + (field.isAlongZ ? field.z0 + along : cross);
                        readPlot(x, z, plot);
                        if (plot.edge < 3 || plot.field !== field) continue;
                        add(PropKind.Bale, x, z, (field.isAlongZ ? 0 : Math.PI / 2) + any(0.35), 0.95 + random() * 0.2, 1.5);
                    }
            }
        }
    //  Trees and willows down both creeks.
    const edge = squaresOut * roadSpacing - 30;
    for (const isAcross of [true, false])
        for (let along = -edge; along < edge; along += 6.2 + random() * 5) {
            const bare = Math.sin(along * 0.021 + (isAcross ? 1 : 4)) + Math.sin(along * 0.057);
            if (bare > 1.05) continue;
            const middle = isAcross ? creekZ(along) : creekX(along);
            const off = (random() < 0.5 ? -1 : 1) * (4 + random() * 5.4);
            const roll = random();
            const look = roll < 0.44 ? Tree.Willow : roll < 0.8 ? Tree.Cottonwood : roll < 0.95 ? Tree.Oak : Tree.Dead;
            plant(isAcross ? along : middle + off, isAcross ? middle + off : along, look, 1);
        }
    for (let road = -3; road <= 3; road++)
        for (let along = -748; along <= 748; along += 44) {
            if (measureRoad(along) < 12) continue;
            add(PropKind.Pole, road * roadSpacing + 8.6, along, 0, 1, 0.7);
        }
    //  Fences run beside the roads with gaps where fields and drives open.
    for (let road = -3; road <= 3; road++)
        for (const side of [-1, 1])
            for (const isAlongZ of [true, false]) {
                let isOpen = random() < 0.4;
                for (let along = -700; along <= 700; along += 3.6) {
                    if (random() < 0.03) isOpen = !isOpen;
                    if (isOpen || measureRoad(along) < 15) continue;
                    const off = road * roadSpacing + side * 11.6;
                    const x = isAlongZ ? off : along;
                    const z = isAlongZ ? along : off;
                    readPlot(x, z, plot);
                    if (plot.lane < 5 || plot.creek < 4.4) continue;
                    add(PropKind.Fence, x, z, isAlongZ ? 0 : Math.PI / 2, 1, 1.9);
                }
            }
    //  Water towers: one down the road the storm opens on, the rest where
    //  they mark a way across the land.
    for (const [x, z] of [[27, -238], [-196, -88], [205, 126], [-190, 205], [262, 30]] as const)
        add(PropKind.Tower, x, z, random() * 1.5, 0.95 + random() * 0.2, 4.6);
    //  Small towns past the storm's reach, for the sky line.
    for (const [cx, cz] of [[-150, -735], [-700, -420], [420, -730], [745, -60], [610, 560], [-60, 740], [-650, 520], [-760, 40]] as const) {
        const isWide = Math.abs(cz) > Math.abs(cx);
        const put = (kind: PropKind, along: number, off: number, yaw: number, size: number, reach: number, look = 0) =>
            add(kind, cx + (isWide ? along : off), cz + (isWide ? off : along), yaw + (isWide ? 0 : Math.PI / 2), size, reach, look);
        put(PropKind.Tower, 44 + random() * 30, 20 + random() * 20, 0, 1.45, 6);
        put(PropKind.Elevator, -46, 8, 0, 1 + random() * 0.2, 9);
        for (let each = 0; each < 4; each++) put(PropKind.Bin, -28 + each * 7.6, 10, 0, 1.5, 5);
        put(PropKind.Church, 12 + random() * 10, -14, 0, 1.1, 6);
        for (let each = 0; each < 11; each++) put(each % 6 === 5 ? PropKind.Barn : PropKind.House, -90 + each * 17 + any(4), any(26), random() < 0.5 ? 0 : Math.PI / 2, 1 + random() * 0.25, 7, random() < 0.6 ? 1 : 0);
        for (let each = 0; each < 16; each++) add(PropKind.Tree, cx + (isWide ? any(120) : any(36)), cz + (isWide ? any(36) : any(120)), random() * 6, 1 + random() * 0.4, 1.1, each % 3);
    }
    return props;
}

export const props = layOut();

const cellSize = 40;
const cellKey = (x: number, z: number) =>
    Math.floor(x / cellSize) * 4096 + Math.floor(z / cellSize);
const cells = new Map<number, number[]>();
props.forEach((prop, index) => {
    const key = cellKey(prop.x, prop.z);
    const cell = cells.get(key);
    if (cell) cell.push(index);
    else cells.set(key, [index]);
});

/** Calls `visit` with each prop's index within a cell of `x`, `z`. */
export function visitProps(x: number, z: number, visit: (index: number) => void) {
    for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++)
            for (const index of cells.get(cellKey(x + dx * cellSize, z + dz * cellSize)) ?? [])
                visit(index);
}

const moment = makeStormMoment();

/** The second of the round each prop comes apart in, by the first storm that
 *  reaches it, or Infinity. */
export function readBreakTimes(plan: StormPlan, until: number): Float64Array {
    const times = new Float64Array(props.length).fill(Infinity);
    for (let storm = 0; storm < plan.storms.length; storm++)
        for (let clock = 0; clock <= until; clock += 0.2) {
            readStorm(plan, storm, clock, moment);
            if (!moment.isUp) continue;
            visitProps(moment.x, moment.z, (index) => {
                const prop = props[index];
                if (!prop || (times[index] ?? 0) <= clock) return;
                const away = Math.hypot(prop.x - moment.x, prop.z - moment.z);
                if (away < breakRadius[prop.kind]) times[index] = Math.min(times[index] ?? Infinity, clock + prop.seed * 0.35);
            });
        }
    return times;
}
