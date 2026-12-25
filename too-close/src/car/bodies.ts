import { CarMode } from "./drive";

//  Cars as boxes that keep out of each other. One solver for the room, the
//  driver's own page and the picture, so all three agree on who stands where.

/** Half a car's width at the sills, and half its length, bumper to bumper. */
export const halfWide = 0.95;
export const halfLong = 2.2;
/** Metres of height between two cars before one is over the other. */
const tall = 1.35;
/** How often a step goes over all pairs: a pack of four settles in these. */
const passes = 6;
/** Metres a step may move one car aside beyond what the blow itself stops: more
 *  is seen as a jump, so a deep meeting parts over a few steps. */
const aside = 0.07;
const gravity = 21;
/** Seconds two cars may lean on each other before they bounce apart, and the
 *  metres a second each leaves with. */
const leanSeconds = 2;
const leanPush = 4;
/** The share of the closing speed two cars give back as they meet. */
const bounce = 0.1;

export interface Body {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    yaw: number;
    yawRate: number;
    mode: number;
    /** What it gives way with: 1 for a car, 0 for one nothing moves. */
    gives: number;
    /** Thrown by a storm and not down yet: nothing on the land stops it. */
    isThrown: boolean;
    /** A truck that is out of a match: it and one that is still in go through each other. */
    isGhost: boolean;
    /** Seconds it has leaned on another car. */
    leans: number;
    isLeaning: boolean;
    /** Metres it may still be moved in this step. */
    left: number;
}

export const makeBody = (): Body => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, yawRate: 0, mode: CarMode.Ground, gives: 1, isThrown: false, isGhost: false, leans: 0, isLeaning: false, left: 0 });

type Place = Pick<Body, "x" | "z" | "yaw">;

/** The way out of `b` for `a`, set by `readDepth`. */
export const out = { x: 0, z: 0 };

/** Metres one box stands in the other, by the shortest way out, or minus the
 *  gap between them. */
export function readDepth(a: Place, b: Place) {
    const dx = a.x - b.x;
    const dz = a.z - b.z;
    const turn = a.yaw - b.yaw;
    const c = Math.abs(Math.cos(turn));
    const s = Math.abs(Math.sin(turn));
    const long = halfLong + halfLong * c + halfWide * s;
    const wide = halfWide + halfLong * s + halfWide * c;
    let depth = Infinity;
    for (const { yaw } of [a, b]) {
        const fx = -Math.sin(yaw);
        const fz = -Math.cos(yaw);
        const along = dx * fx + dz * fz;
        const across = dz * fx - dx * fz;
        if (long - Math.abs(along) < depth) {
            depth = long - Math.abs(along);
            const way = along < 0 ? -1 : 1;
            out.x = fx * way;
            out.z = fz * way;
        }
        if (wide - Math.abs(across) < depth) {
            depth = wide - Math.abs(across);
            const way = across < 0 ? -1 : 1;
            out.x = -fz * way;
            out.z = fx * way;
        }
    }
    return depth;
}

const mean = (low: number, high: number) => Math.max(-1, Math.min(1, (low + high) / 2 / halfLong));

/** Where along `a`, tail -1 to nose 1, `b` lies on it. */
function readArm(a: Place, b: Place) {
    const along = (b.x - a.x) * -Math.sin(a.yaw) - (b.z - a.z) * Math.cos(a.yaw);
    const turn = a.yaw - b.yaw;
    const spans = halfLong * Math.abs(Math.cos(turn)) + halfWide * Math.abs(Math.sin(turn));
    return mean(Math.max(-halfLong, along - spans), Math.min(halfLong, along + spans));
}

/** A blow off the middle turns a car: at its nose one way, at its tail the other. */
function knock(car: Body, arm: number, x: number, z: number, give: number) {
    const across = x * Math.cos(car.yaw) - z * Math.sin(car.yaw);
    car.yawRate -= across * arm * Math.min(give, 6) * 0.09;
}

/** Puts every two cars that stand in each other side by side, and takes the
 *  speed they bring into each other. `most` is the metres a step moves one. */
export function partBodies(bodies: readonly Body[], count: number, seconds: number, most = aside) {
    for (let each = 0; each < count; each++) {
        const body = bodies[each]!;
        body.left = most;
        body.isLeaning = false;
    }
    for (let pass = 0; pass < passes; pass++) {
        let isMet = false;
        for (let i = 0; i < count; i++)
            for (let j = i + 1; j < count; j++) if (meet(bodies[i]!, bodies[j]!, seconds, pass === 0)) isMet = true;
        if (!isMet) break;
    }
    for (let each = 0; each < count; each++) {
        const body = bodies[each]!;
        body.leans = body.isLeaning ? body.leans + seconds : Math.max(0, body.leans - seconds * 2);
    }
}

function meet(a: Body, b: Body, seconds: number, isFirst: boolean) {
    if (a.isGhost !== b.isGhost || a.mode === CarMode.Lifted || b.mode === CarMode.Lifted) return false;
    const dx = a.x - b.x;
    const dz = a.z - b.z;
    const over = Math.abs(a.y - b.y) - tall;
    if (over > 0) {
        if (isFirst) driftClear(a.y > b.y ? a : b, a.y > b.y ? b : a, over, seconds);
        return false;
    }
    if (dx * dx + dz * dz >= 4 * (halfLong * halfLong + halfWide * halfWide)) return false;
    const depth = readDepth(a, b);
    if (depth <= 0.001) return false;
    const { x, z } = out;
    const all = a.gives + b.gives;
    if (all === 0) return false;
    const mine = a.gives / all;
    const into = (a.vx - b.vx) * x + (a.vz - b.vz) * z;
    if (into < 0) {
        //  What the blow stops was this step's own way, so it is no jump.
        a.left -= into * seconds * mine;
        b.left -= into * seconds * (1 - mine);
        const give = -into * (1 + bounce);
        a.vx += x * give * mine;
        a.vz += z * give * mine;
        b.vx -= x * give * (1 - mine);
        b.vz -= z * give * (1 - mine);
        knock(a, readArm(a, b), x, z, give * mine);
        knock(b, readArm(b, a), -x, -z, give * (1 - mine));
    }
    if (isFirst) {
        a.isLeaning = b.isLeaning = true;
        if (Math.min(a.leans, b.leans) > leanSeconds) {
            a.leans = b.leans = 0;
            a.vx += x * leanPush;
            a.vz += z * leanPush;
            b.vx -= x * leanPush;
            b.vz -= z * leanPush;
        }
    }
    const moveA = Math.min(depth * mine, a.left);
    const moveB = Math.min(depth * (1 - mine), b.left);
    a.left -= moveA;
    b.left -= moveB;
    a.x += x * moveA;
    a.z += z * moveA;
    b.x -= x * moveB;
    b.z -= z * moveB;
    return true;
}

/** Past this, squared, neither of a box's two ways can bring it within the 0.15 m kept free. */
const farthest = 2 * (2 * (halfLong + halfWide) + 0.15) * (2 * (halfLong + halfWide) + 0.15);
const later = { x: 0, z: 0, yaw: 0 };
const there = { x: 0, z: 0, yaw: 0 };

/** `high` comes down where `low` will be: it drifts aside all the way, so it
 *  lands beside it. */
function driftClear(high: Body, low: Body, over: number, seconds: number) {
    const up = high.vy - low.vy;
    const lands = (up + Math.sqrt(up * up + 2 * gravity * over)) / gravity;
    later.x = high.x + high.vx * lands;
    later.z = high.z + high.vz * lands;
    later.yaw = high.yaw + high.yawRate * lands;
    there.x = low.x + low.vx * lands;
    there.z = low.z + low.vz * lands;
    there.yaw = low.yaw + low.yawRate * lands;
    //  Too far for any turn of the two to meet: most pairs of a large match.
    if ((later.x - there.x) * (later.x - there.x) + (later.z - there.z) * (later.z - there.z) > farthest) return;
    const depth = readDepth(later, there) + 0.15;
    if (depth <= 0) return;
    const move = Math.min(high.left, (depth * seconds) / Math.max(lands, seconds)) * high.gives;
    high.left -= move;
    high.x += out.x * move;
    high.z += out.z * move;
}
