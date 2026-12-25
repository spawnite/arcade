import { halfWide } from "../car/bodies";
import { CarMode, type Controls } from "../car/drive";
import { props } from "../world/props";
import { looksFor, visitHeavies } from "../world/solids";

//  Keeps a computer driver out of what stops a truck: a house, a silo, a leg of a water tower. What is light it goes
//  through like everybody. Pure.

interface Driven {
    position: { x: number; z: number };
    velocity: { x: number; z: number };
    yaw: number;
    mode: number;
}
/** Metres it leaves free beside a wall. */
const room = 1.6;
/** Metres beside that in which it does not turn toward a wall it is passing. */
const passes = 3;
/** Seconds ahead it looks at the least. */
const sees = 1.15;

/** What stands ahead of it: its left and right edge across the way it drives, its near side, and whether it is part of
 *  what blocks that way. Kept from step to step. */
interface Ahead {
    from: number;
    to: number;
    near: number;
    isIn: boolean;
}
const aheads: Ahead[] = [];

/** Changes what a driver wants where the way it drives leads into something that stands. */
export function steerClear(car: Driven, wanted: Controls, isStanding: (prop: number) => boolean) {
    if (car.mode !== CarMode.Ground) return wanted;
    const pace = Math.sqrt(car.velocity.x * car.velocity.x + car.velocity.z * car.velocity.z);
    const noseX = -Math.sin(car.yaw);
    const noseZ = -Math.cos(car.yaw);
    //  Slow, it goes where its nose points.
    const wayX = pace > 6 ? car.velocity.x / pace : noseX;
    const wayZ = pace > 6 ? car.velocity.z / pace : noseZ;
    const look = Math.min(looksFor, Math.max(9, pace * sees));
    let count = 0;
    visitHeavies(car.position.x, car.position.z, (solid) => {
        //  Between a tower's legs is no way through: it goes round them all.
        const middle = solid.isThin ? props[solid.prop]! : solid;
        const round = solid.isThin ? Math.sqrt((solid.x - middle.x) ** 2 + (solid.z - middle.z) ** 2) + solid.round : solid.round;
        const dx = middle.x - car.position.x;
        const dz = middle.z - car.position.z;
        const along = dx * wayX + dz * wayZ;
        const across = dz * wayX - dx * wayZ;
        const turn = solid.yaw - Math.atan2(-wayX, -wayZ);
        const c = Math.abs(Math.cos(turn));
        const s = Math.abs(Math.sin(turn));
        const wide = (round || solid.wide * c + solid.long * s) + halfWide + room;
        const long = round || solid.long * c + solid.wide * s;
        if (along + long < 0 || along - long > look || !isStanding(solid.prop)) return;
        const ahead = (aheads[count++] ??= { from: 0, to: 0, near: 0, isIn: false });
        ahead.from = across - wide;
        ahead.to = across + wide;
        ahead.near = Math.max(3, along - long);
        ahead.isIn = ahead.from < 0 && ahead.to > 0;
    });
    //  What it must pass to its left and to its right of, as slopes off its way. Two things with no way between them
    //  are one, or it would turn from the first into the second.
    let from = 0;
    let to = 0;
    let left = 0;
    let right = 0;
    let nearest = Infinity;
    for (let hasGrown = true; hasGrown; ) {
        hasGrown = false;
        for (let at = 0; at < count; at++) {
            const ahead = aheads[at]!;
            if (ahead.near < 0 || !(ahead.isIn || (nearest < Infinity && ahead.from < to && ahead.to > from))) continue;
            from = Math.min(from, ahead.from);
            to = Math.max(to, ahead.to);
            left = Math.max(left, -ahead.from / ahead.near);
            right = Math.max(right, ahead.to / ahead.near);
            nearest = Math.min(nearest, ahead.near);
            ahead.near = -1;
            hasGrown = true;
        }
    }
    if (nearest === Infinity) {
        //  Its way is free: it only does not turn into what it is passing.
        for (let at = 0; at < count; at++) {
            const ahead = aheads[at]!;
            if (ahead.from >= 0 && ahead.from < passes) wanted.steer = Math.min(0, wanted.steer);
            else if (ahead.to <= 0 && ahead.to > -passes) wanted.steer = Math.max(0, wanted.steer);
        }
        return wanted;
    }
    //  The shorter way round, and by a hair the side it steers to already.
    const side = left + Math.max(0, wanted.steer) * 0.15 <= right + Math.max(0, -wanted.steer) * 0.15 ? -1 : 1;
    const need = side < 0 ? left : right;
    wanted.steer = side * Math.max(Math.min(1, need * 2.6), wanted.steer * side);
    wanted.drift = false;
    if (side < 0) wanted.slamRight = false;
    else wanted.slamLeft = false;
    if (nearest < 14 && need > 0.45 && pace > 14) {
        wanted.boost = false;
        wanted.throttle = -1;
    }
    return wanted;
}
