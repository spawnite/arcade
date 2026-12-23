//  The storm's path: where the funnel stands at each moment of a round. A
//  pure function of the round's seed and its clock, so the room, every
//  page and every replay hold the same funnel with nothing sent.

import { makePlot, readPlot } from "../world/fields";

/** How many storms there are: a round's seed is a whole number below this. */
export const storms = 9973;
/** Half the width of the land the storm wanders over, metres. */
export const landHalf = 560;
/** Seconds between two samples of the path. */
const sampleSeconds = 0.1;
/** The longest a path runs, seconds. */
const pathSeconds = 260;

export interface StormMoment {
    x: number;
    z: number;
    /** Metres a second. */
    vx: number;
    vz: number;
    /** Where the funnel's top stands off its foot, metres: it leans the way
     *  it will turn before it turns. */
    leanX: number;
    leanZ: number;
}

function makeRandom(seed: number) {
    let state = (seed * 2654435761) >>> 0 || 1;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
}

interface Path {
    x: Float64Array;
    z: Float64Array;
}

const paths = new Map<number, Path>();

/** Where the storm's round opens. */
export const stormStart = { x: 0, z: -40 };

/** Early in a round, and again in its middle, the storm goes through a farm:
 *  seconds from and to. Nothing shows what it is as a barn coming apart. */
const farmTimes = [
    [13, 32],
    [70, 140],
] as const;
const plot = makePlot();
const crossesFarm = ({ x, z }: Path, from: number, to: number) => {
    for (let index = from / sampleSeconds; index < to / sampleSeconds; index += 4)
        if (readPlot(x[index] ?? 0, z[index] ?? 0, plot).yard > 14) return true;
    return false;
};

/** The path of `seed`, or nothing as soon as it misses a farm. */
function buildPath(seed: number): Path | undefined {
    const count = Math.ceil(pathSeconds / sampleSeconds) + 2;
    const x = new Float64Array(count);
    const z = new Float64Array(count);
    const random = makeRandom(seed);
    let px = stormStart.x;
    let pz = stormStart.z;
    //  Off down the road, away from the cars.
    let heading = -Math.PI / 2 + (random() - 0.5) * 0.5;
    let turn = 0;
    let turnTarget = 0;
    let speed = 6;
    let speedTarget = 17;
    let nextTurnAt = 7;
    for (let index = 0; index < count; index++) {
        x[index] = px;
        z[index] = pz;
        for (const [from, to] of farmTimes)
            if (index === to / sampleSeconds && !crossesFarm({ x, z }, from, to)) return undefined;
        const seconds = index * sampleSeconds;
        if (seconds >= nextTurnAt) {
            //  A new curve every 5 to 10 s, either way, and a new speed.
            const sharp = 0.11 + random() * 0.2;
            turnTarget = random() < 0.5 ? -sharp : sharp;
            if (random() < 0.25) turnTarget *= 0.15;
            speedTarget = 15.5 + random() * 5.5;
            nextTurnAt = seconds + 5 + random() * 5;
        }
        //  Past 60% of the land it bends home.
        const reach = Math.sqrt(px * px + pz * pz) / landHalf;
        if (reach > 0.55) {
            const homeX = -px;
            const homeZ = -pz;
            const side =
                Math.cos(heading) * homeZ - Math.sin(heading) * homeX;
            turnTarget = (side > 0 ? 1 : -1) * 0.38;
            const facing =
                (Math.cos(heading) * homeX + Math.sin(heading) * homeZ) /
                (reach * landHalf);
            if (facing > 0.8) turnTarget *= 0.1;
        }
        turn += (turnTarget - turn) * 0.05;
        speed += (speedTarget - speed) * 0.02;
        heading += turn * sampleSeconds;
        px += Math.cos(heading) * speed * sampleSeconds;
        pz += Math.sin(heading) * speed * sampleSeconds;
    }
    return { x, z };
}

/** The first of the seed's own paths that meets its farms: about one in
 *  twelve does. */
function findPath(seed: number) {
    for (let attempt = 0; ; attempt++) {
        const path = buildPath(seed + attempt * 7919);
        if (path) return path;
    }
}

function readPath(seed: number) {
    let path = paths.get(seed);
    if (!path) {
        if (paths.size > 8) paths.clear();
        path = findPath(seed);
        paths.set(seed, path);
    }
    return path;
}

function sample(values: Float64Array, seconds: number) {
    const at = Math.min(
        values.length - 2,
        Math.max(0, seconds / sampleSeconds),
    );
    const index = Math.floor(at);
    const from = values[index] ?? 0;
    const to = values[index + 1] ?? from;
    return from + (to - from) * (at - index);
}

/** How far ahead the funnel's top leans, seconds of its own path. */
const leanSeconds = 1.5;

/** Writes the storm at `seconds` of the round of `seed` into `into`. */
export function readStorm(
    seed: number,
    seconds: number,
    into: StormMoment,
): StormMoment {
    const path = readPath(seed);
    into.x = sample(path.x, seconds);
    into.z = sample(path.z, seconds);
    into.vx = (sample(path.x, seconds + 0.2) - into.x) / 0.2;
    into.vz = (sample(path.z, seconds + 0.2) - into.z) / 0.2;
    into.leanX = (sample(path.x, seconds + leanSeconds) - into.x) * 0.9;
    into.leanZ = (sample(path.z, seconds + leanSeconds) - into.z) * 0.9;
    return into;
}

export function makeStormMoment(): StormMoment {
    return { x: 0, z: 0, vx: 0, vz: 0, leanX: 0, leanZ: 0 };
}
