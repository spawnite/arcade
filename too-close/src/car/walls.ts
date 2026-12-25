import { halfLong, halfWide, type Body } from "./bodies";
import { CarMode } from "./drive";
import type { Standing } from "./gone";
import { props } from "../world/props";
import { isHeavyAt, readCost, readNear, solids, type Solid } from "../world/solids";

//  A truck against what stands on the land: both flat shapes, seen from above.

type Place = { x: number; z: number; yaw: number };

/** The way out of the solid for the truck, set by `readWall`. */
export const wayOut = { x: 0, z: 0 };

/** Metres a truck stands in a solid by the shortest way out, or minus the gap between them. */
export function readWall(car: Place, solid: Solid): number {
    const dx = car.x - solid.x;
    const dz = car.z - solid.z;
    return solid.round > 0 ? readRound(car, solid.round, dx, dz) : readBox(car, solid, dx, dz);
}

function readRound({ yaw }: Place, round: number, dx: number, dz: number) {
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    //  Its middle as the truck sees it, and the truck's point nearest to it.
    const along = -(dx * fx + dz * fz);
    const across = -(dz * fx - dx * fz);
    const nearAlong = Math.max(-halfLong, Math.min(halfLong, along));
    const nearAcross = Math.max(-halfWide, Math.min(halfWide, across));
    let offAlong = nearAlong - along;
    let offAcross = nearAcross - across;
    let far = Math.sqrt(offAlong * offAlong + offAcross * offAcross);
    let depth = round - far;
    if (far < 1e-6) {
        //  It stands in the truck: out by the nearer side.
        const byEnd = halfLong - Math.abs(along);
        const bySide = halfWide - Math.abs(across);
        offAlong = byEnd < bySide ? -(Math.sign(along) || 1) : 0;
        offAcross = byEnd < bySide ? 0 : -(Math.sign(across) || 1);
        far = 1;
        depth = round + Math.min(byEnd, bySide);
    }
    wayOut.x = (fx * offAlong - fz * offAcross) / far;
    wayOut.z = (fz * offAlong + fx * offAcross) / far;
    return depth;
}

function readBox(car: Place, solid: Solid, dx: number, dz: number) {
    const turn = car.yaw - solid.yaw;
    const c = Math.abs(Math.cos(turn));
    const s = Math.abs(Math.sin(turn));
    let depth = Infinity;
    const take = (reach: number, off: number, x: number, z: number) => {
        const left = reach - Math.abs(off);
        if (left >= depth) return;
        depth = left;
        const way = off < 0 ? -1 : 1;
        wayOut.x = x * way;
        wayOut.z = z * way;
    };
    for (const isCar of [true, false]) {
        const yaw = isCar ? car.yaw : solid.yaw;
        const fx = -Math.sin(yaw);
        const fz = -Math.cos(yaw);
        const [long, wide, otherLong, otherWide] = isCar ? [halfLong, halfWide, solid.long, solid.wide] : [solid.long, solid.wide, halfLong, halfWide];
        take(long + otherLong * c + otherWide * s, dx * fx + dz * fz, fx, fz);
        take(wide + otherLong * s + otherWide * c, dz * fx - dx * fz, -fz, fx);
    }
    return depth;
}

/** The same with the truck's ends round, for a leg it meets: off its middle it is thrown aside, not stopped. */
function readThin({ x, z, yaw }: Place, solid: Solid) {
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const along = Math.max(halfWide - halfLong, Math.min(halfLong - halfWide, (solid.x - x) * fx + (solid.z - z) * fz));
    const offX = x + fx * along - solid.x;
    const offZ = z + fz * along - solid.z;
    const far = Math.sqrt(offX * offX + offZ * offZ) || 1;
    wayOut.x = offX / far;
    wayOut.z = offZ / far;
    return solid.round + halfWide - far;
}

/** Below this speed, metres a second, going through a thing costs nothing: whoever has just lost its speed gets out. */
const freeBelow = 9;
/** The share of its speed into a wall a truck comes back with. */
const bounce = 0.12;
/** The most a wall moves a truck out of it in a step beyond what the blow itself stops, metres. */
const pushes = 0.3;
/** Radians a second a wall turns the nose along it, and how square a truck may stand to it before its own wheel says
 *  which way. */
const turns = 2.8;
const isSquare = 0.2;
/** Seconds a truck on the gas is held by walls before they let it through, and the speed that is not held. */
export const heldFor = 1;
const isFreeAt = 3;
/** Seconds held after which it is no single wall. */
const inCorner = 0.3;

/** One truck's step against the land. What is light goes, and takes its part of the speed. What is heavy stops the way
 *  into it, turns the nose along it and leaves the rest. `held` is the seconds it has stood against walls, and comes
 *  back with this step's. */
export function meetLand(car: Body, standing: Standing, seconds: number, held: number, steer: number, isOnGas: boolean) {
    meeting.isMoved = false;
    meeting.held = Math.max(0, held - seconds * 0.5);
    if (car.mode === CarMode.Lifted) return meeting;
    let isAgainst = false;
    for (const at of readNear(car.x, car.z)) {
        const solid = solids[at]!;
        const { prop } = solid;
        if (car.y > solid.top) continue;
        const deep = solid.isThin ? readThin(car, solid) : readWall(car, solid);
        if (deep <= 0 || !standing.isStanding(prop)) continue;
        if (!isHeavyAt(prop)) {
            standing.burst(prop);
            slow(car, readCost(props[prop]!));
            continue;
        }
        isAgainst = true;
        if (held >= heldFor || car.isThrown) continue;
        const { x, z } = wayOut;
        const into = -(car.vx * x + car.vz * z);
        if (into > 0) {
            car.vx += x * into * (1 + bounce);
            car.vz += z * into * (1 + bounce);
        }
        const move = Math.min(deep, pushes + Math.max(0, into) * seconds);
        car.x += x * move;
        car.z += z * move;
        if (car.mode === CarMode.Ground) turnAlong(car, solid, x, z, steer, seconds, held > inCorner);
        meeting.isMoved = true;
    }
    if (!isAgainst) meeting.held = held >= heldFor ? 0 : meeting.held;
    else if (held >= heldFor) meeting.held = held;
    else if (isOnGas && Math.sqrt(car.vx * car.vx + car.vz * car.vz) < isFreeAt) meeting.held = held + seconds;
    return meeting;
}
/** What `meetLand` did: whether it moved, slowed or turned the truck. */
const meeting = { isMoved: false, held: 0 };

function slow(car: Body, cost: number) {
    const pace = Math.sqrt(car.vx * car.vx + car.vz * car.vz);
    if (pace <= freeBelow || cost === 0) return;
    const left = Math.max(freeBelow, pace * (1 - cost)) / pace;
    car.vx *= left;
    car.vz *= left;
    meeting.isMoved = true;
}

/** A nose against a wall comes round to run along it: the way it already points, or square to it the way its driver
 *  steers, or to the nearer end. */
function turnAlong(car: Body, solid: Solid, x: number, z: number, steer: number, seconds: number, isCornered: boolean) {
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    const square = -(fx * x + fz * z);
    if (square <= 0.02) return;
    //  Along the wall, to the right of the way into it.
    const rightX = z;
    const rightZ = -x;
    const leans = fx * rightX + fz * rightZ;
    const off = (car.x - solid.x) * rightX + (car.z - solid.z) * rightZ;
    //  In a corner two walls would each turn it into the other: it goes on round one way.
    const side = isCornered ? (steer < 0 ? -1 : 1) : Math.abs(leans) > isSquare ? Math.sign(leans) : steer !== 0 ? Math.sign(steer) : Math.sign(leans * 4 + off) || 1;
    car.yaw -= side * Math.min(turns * seconds, Math.asin(Math.min(1, square)));
}
