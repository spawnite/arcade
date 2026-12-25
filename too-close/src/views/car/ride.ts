import { Matrix4, Quaternion, Vector3 } from "three";
import { CarMode } from "../../car/drive";
import { measureRoad, readHeight, roadHalf } from "../../world/land";
import type { ShownCar } from "../scene";
import { axleFront, axleRear, tireRadius, wheelTrack } from "./carShape";

//  How a car stands: its body on its springs, each wheel on the ground as it
//  is drawn, and no part of it under that ground, whichever way up it lands.

/** The land's finest sheet has a corner each this many metres (landView.ts). */
const cell = 1.2;
//  A car asks for the same few corners some sixty times a picture, and asks
//  again the next one, so the last ones worked out are kept: a square of the
//  land 77 m wide, which wraps.
const kept = 64;
const heights = new Float64Array(kept * kept);
const columns = new Int32Array(kept * kept).fill(-1 << 30);
const rows = new Int32Array(kept * kept);
function readCorner(column: number, row: number) {
    const place = (column & (kept - 1)) + (row & (kept - 1)) * kept;
    if (columns[place] !== column || rows[place] !== row) {
        columns[place] = column;
        rows[place] = row;
        heights[place] = readHeight(column * cell, row * cell);
    }
    return heights[place] ?? 0;
}
/** The ground as drawn: flat between the sheet's corners. */
export function readDrawn(x: number, z: number) {
    const column = Math.floor(x / cell);
    const row = Math.floor(z / cell);
    const u = x / cell - column;
    const v = z / cell - row;
    const right = readCorner(column + 1, row);
    const under = readCorner(column, row + 1);
    if (u + v < 1) {
        const here = readCorner(column, row);
        return here + (right - here) * u + (under - here) * v;
    }
    const far = readCorner(column + 1, row + 1);
    return far + (under - far) * (1 - u) + (right - far) * (1 - v);
}

/** How far a spring lets its wheel go: up into the arch, and down. */
const bump = 0.09;
const droop = 0.17;
/** How far a tire goes into a field. */
const soft = 0.075;
/** How soft the ground is, 0 to 1: beside a road the bank is packed hard. */
export function readSoft(x: number, z: number) {
    const past = Math.min(measureRoad(x), measureRoad(z)) - roadHalf;
    return Math.min(1, Math.max(0, (past - 1.6) / 4));
}
/** The hub's height in the body's own space, at rest. */
const hubHeight = 0.43;
/** What of the body meets the ground first: bumpers, corners, roof, rack. */
const corners = [
    [-0.78, 0.45, -2.08], [0.78, 0.45, -2.08], [-0.78, 0.45, 2.08], [0.78, 0.45, 2.08],
    [-0.86, 0.95, -1.9], [0.86, 0.95, -1.9], [-0.86, 0.95, 1.95], [0.86, 0.95, 1.95],
    [-0.64, 1.62, -0.25], [0.64, 1.62, -0.25], [-0.62, 1.68, 1.1], [0.62, 1.68, 1.1],
] as const;
export const hubs = [
    [-wheelTrack, axleFront], [wheelTrack, axleFront], [-wheelTrack, axleRear], [wheelTrack, axleRear],
] as const;

export interface Ride {
    /** Each wheel under its place in the body, and how flat its tire is. */
    drops: [number, number, number, number];
    flats: [number, number, number, number];
    lift: number;
    /** The height it turns about: its middle in the air, its wheels on the ground. */
    pivot: number;
    /** Radians every wheel has turned, how fast, and how blurred that looks. */
    turned: number;
    rate: number;
    blur: number;
    isDown: boolean;
    ground: number;
    /** How deep it stands in soft ground. */
    sunk: number;
}
export const makeRide = (): Ride => ({ drops: [0, 0, 0, 0], flats: [0.02, 0.02, 0.02, 0.02], lift: 0, pivot: 0, turned: 0, rate: 0, blur: 0, isDown: true, ground: 0, sunk: 0 });

const spot = new Vector3();
const across = new Vector3();
const tilt = new Quaternion();
const xAxis = new Vector3(1, 0, 0);
const gaps = [0, 0, 0, 0];
const one = new Vector3(1, 1, 1);
/** Where the car first met the ground, once `standCar` says it came down. */
export const touch = new Vector3();

/** Places the car's body in `into`, turned by `turned` and `spare` metres off
 *  its wheels. Tells whether it came down on the ground this moment. */
export function standCar(car: ShownCar, ride: Ride, turned: Quaternion, spare: number, seconds: number, into: Matrix4) {
    //  Down by the rules, it may still be seen to fall the last of the way.
    const isGround = car.mode === CarMode.Ground && !(car.above > 0.02);
    ride.pivot = isGround ? ride.pivot * Math.exp(-seconds * 5) : 0.85;
    const { x, y, z } = car.position;
    if (isGround) {
        //  Its springs take up only so much of a rise: past that, it noses up.
        const c = Math.cos(car.yaw);
        const s = Math.sin(car.yaw);
        let front = 0;
        let rear = 0;
        for (const [side, along] of hubs) {
            const land = readDrawn(x + c * side + s * along, z - s * side + c * along);
            if (along < 0) front += land / 2;
            else rear += land / 2;
        }
        ride.ground = (front + rear) / 2;
        if (car.carriedAge >= car.carriedFor || car.carriedFor === undefined) {
            const steep = Math.asin(Math.max(-1, Math.min(1, spot.set(0, 0, -1).applyQuaternion(turned).y)));
            const off = steep - Math.atan2(front - rear, axleRear - axleFront);
            const most = 0.1;
            if (Math.abs(off) > most) turned.multiply(tilt.setFromAxisAngle(xAxis, Math.sign(off) * most - off));
        }
    } else ride.ground = readDrawn(x, z);
    spot.set(0, -ride.pivot, 0).applyQuaternion(turned);
    //  It sits a little lower than it was shaped, on its smaller tires.
    spot.x += x;
    spot.y += (isGround ? ride.ground : y) + ride.pivot + tireRadius - hubHeight;
    spot.z += z;
    into.compose(spot, turned, one);

    let need = -99;
    if (car.mode !== CarMode.Lifted)
        for (const corner of corners) {
            across.set(corner[0], corner[1], corner[2]).applyMatrix4(into);
            const deep = readDrawn(across.x, across.z) - across.y - 0.03;
            if (deep > need) {
                need = deep;
                touch.copy(across);
            }
        }
    hubs.forEach(([side, along], index) => {
        across.set(side, hubHeight, along).applyMatrix4(into);
        const land = readDrawn(across.x, across.z);
        const gap = (gaps[index] = across.y - tireRadius - land);
        if (car.mode !== CarMode.Lifted && -gap - bump > need) {
            need = -gap - bump;
            touch.set(across.x, land, across.z);
        }
    });
    //  Whatever would lie under the ground lifts the whole car, at once, and
    //  it settles again on its springs.
    ride.lift = Math.max(0, need, ride.lift * Math.exp(-seconds * (isGround ? 9 : 40)));
    const raised = ride.lift + (isGround ? spare : 0);
    ride.sunk += ((isGround ? soft * readSoft(x, z) : 0) - ride.sunk) * Math.min(1, seconds * 12);
    //  The whole car goes down by it, so its springs do not feel it.
    into.elements[13] = (into.elements[13] ?? 0) + raised - ride.sunk;
    const wasDown = ride.isDown;
    if (need > -0.04) ride.isDown = true;
    else if (need < -0.55 && !isGround) ride.isDown = false;

    for (let index = 0; index < 4; index++) {
        const gap = (gaps[index] ?? 0) + raised;
        if (isGround || ride.isDown) {
            const drop = Math.max(-bump, Math.min(droop, gap));
            //  A tire flattens under the weight its spring is pushed by.
            const load = gap > droop ? 0 : 0.02 + Math.max(0, -gap) * 0.36;
            const was = ride.flats[index] ?? 0;
            ride.flats[index] = was + (load - was) * Math.min(1, seconds * 30);
            ride.drops[index] = drop + (ride.flats[index] ?? 0);
        } else {
            const was = ride.drops[index] ?? 0;
            ride.drops[index] = was + (droop - was) * Math.min(1, seconds * 9);
            ride.flats[index] = 0;
        }
    }

    //  On the ground a wheel turns as fast as the car goes. In the air it
    //  runs on, and slows.
    if (isGround) ride.rate = car.speed / tireRadius;
    else ride.rate *= Math.exp(-seconds * 0.45);
    const step = ride.rate * seconds;
    //  Past a third of a turn of its spokes a picture would show them running
    //  backward. They blur instead, as they do to the eye.
    ride.turned = (ride.turned + Math.sign(step) * Math.min(Math.abs(step), 0.29)) % (Math.PI * 2);
    const fast = Math.min(1, Math.max(0, (Math.abs(ride.rate) - 9) / 26));
    ride.blur = fast * fast * (3 - 2 * fast);
    return !wasDown && ride.isDown;
}
/** A wheel's place in the body. */
export const placeWheel = (ride: Ride, index: number, into: Vector3) => into.set(hubs[index]?.[0] ?? 0, hubHeight - (ride.drops[index] ?? 0), hubs[index]?.[1] ?? 0);
