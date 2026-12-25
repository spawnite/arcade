import { expect, it } from "vitest";
import { halfLong, halfWide, makeBody } from "../src/car/bodies";
import { car, CarMode, makeCarState, restControls, stepCar } from "../src/car/drive";
import { meetLand, readWall, wayOut } from "../src/car/walls";
import { landEdge } from "../src/world/land";
import { PropKind, props } from "../src/world/props";
import { clearOfHeavies, isHeavyAt, readCost, readNear, solids, type Solid } from "../src/world/solids";

const seconds = 1 / 60;
const wall = (put: Partial<Solid>): Solid => ({ prop: 0, x: 0, z: 0, yaw: 0, wide: 0, long: 0, round: 0, top: 9, isThin: false, ...put });
const at = (x: number, z: number, yaw = 0) => ({ x, z, yaw });

/** A truck at full speed and full gas straight through the middle of a thing, from 30 m off. */
function driveThrough(index: number, speed: number = car.topSpeed) {
    const prop = props[index]!;
    //  Along its length, where it is long.
    const { yaw } = prop;
    const state = makeCarState(prop.x + Math.sin(yaw) * 30, prop.z + Math.cos(yaw) * 30, yaw);
    state.velocity.set(-Math.sin(yaw) * speed, 0, -Math.cos(yaw) * speed);
    const body = makeBody();
    const broken = new Map<number, number>();
    let tick = 0;
    let least = Infinity;
    let atTouch = -1;
    for (; tick < 180; tick++) {
        stepCar(state, { ...restControls, throttle: 1 }, { now: tick * seconds, plan: { seed: 1, storms: [] }, stormSeconds: -1, isHeld: false }, seconds);
        const { position, velocity } = state;
        Object.assign(body, { x: position.x, y: position.y, z: position.z, vx: velocity.x, vz: velocity.z, yaw: state.yaw, mode: state.mode });
        const before = Math.hypot(velocity.x, velocity.z);
        meetLand(body, { isStanding: (each) => each === index && !broken.has(each), burst: (each) => broken.set(each, tick) }, seconds, 0, 0, true);
        velocity.x = body.vx;
        velocity.z = body.vz;
        const after = Math.hypot(velocity.x, velocity.z);
        if (after < before) atTouch = 1 - after / before;
        least = Math.min(least, after);
    }
    return { broken: broken.size, atTouch, least, end: Math.hypot(state.velocity.x, state.velocity.z) };
}
const find = (kind: PropKind) => props.findIndex((prop) => prop.kind === kind && Math.max(Math.abs(prop.x), Math.abs(prop.z)) < landEdge - 60);

it("measures a truck against a wall and a trunk from every side", () => {
    const house = wall({ wide: 4, long: 6 });
    expect(readWall(at(0, 6 + halfLong - 0.3), house)).toBeCloseTo(0.3);
    expect([wayOut.x, wayOut.z]).toEqual([expect.closeTo(0), expect.closeTo(1)]);
    expect(readWall(at(-4 - halfWide - 0.5, 0), house)).toBeCloseTo(-0.5);
    const trunk = wall({ round: 0.4 });
    expect(readWall(at(0.6, halfLong + 0.2), trunk)).toBeCloseTo(0.2);
    //  Off its corner, the way out is off to the side too.
    expect(readWall(at(halfWide + 0.2, halfLong + 0.2), trunk)).toBeCloseTo(0.4 - Math.hypot(0.2, 0.2));
    expect(wayOut.x).toBeCloseTo(Math.SQRT1_2);
    //  A trunk within it: out by the nearer side.
    expect(readWall(at(0.5, 0), trunk)).toBeCloseTo(0.4 + halfWide - 0.5);
    expect(wayOut.x).toBeCloseTo(1);
    for (let turn = 0; turn < 12; turn++) {
        const yaw = turn * 0.5;
        const x = 3.1 * Math.cos(turn);
        const z = 3.1 * Math.sin(turn);
        for (const solid of [house, trunk]) {
            const deep = readWall(at(x, z, yaw), solid);
            if (deep <= 0) continue;
            const out = { ...wayOut };
            expect(readWall(at(x + out.x * (deep + 0.001), z + out.z * (deep + 0.001), yaw), solid)).toBeLessThan(0.001);
        }
    }
});

it("finds in one square every solid a truck there could touch", () => {
    for (const [index, solid] of solids.entries()) {
        if (index % 7) continue;
        const reach = (solid.round || Math.hypot(solid.wide, solid.long)) + 2.3;
        for (let turn = 0; turn < 8; turn++) expect(readNear(solid.x + Math.cos(turn * 0.785) * reach, solid.z + Math.sin(turn * 0.785) * reach)).toContain(index);
    }
});

it("bursts what is light at the touch, once, for a little speed that comes back", () => {
    for (const kind of [PropKind.Barn, PropKind.Shed, PropKind.Tank, PropKind.Pump, PropKind.Pole, PropKind.Bale, PropKind.Fence]) {
        const index = find(kind);
        expect(isHeavyAt(index)).toBe(false);
        const { broken, atTouch, least, end } = driveThrough(index);
        expect(broken).toBe(1);
        expect(atTouch).toBeCloseTo(readCost(props[index]!), 1);
        expect(least).toBeGreaterThan(car.topSpeed * 0.62);
        expect(end).toBeGreaterThan(car.topSpeed * 0.9);
    }
});

it("costs a slow truck nothing, so nobody is held in the boards", () => {
    expect(driveThrough(find(PropKind.Barn), 8)).toMatchObject({ broken: 1 });
    const body = { ...makeBody(), ...at(props[find(PropKind.Barn)]!.x, props[find(PropKind.Barn)]!.z), vz: 6, mode: CarMode.Ground, y: props[find(PropKind.Barn)]!.y };
    meetLand(body, { isStanding: () => true, burst: () => undefined }, seconds, 0, 0, true);
    expect(body.vz).toBe(6);
});

/** A truck on the gas at a thing's middle from every side, `off` metres beside it, for some seconds. */
function driveAt(index: number, way: number, off: number, lasts = 6, steer = 0) {
    const prop = props[index]!;
    const state = makeCarState(prop.x + Math.sin(way) * 32 + Math.cos(way) * off, prop.z + Math.cos(way) * 32 - Math.sin(way) * off, way);
    state.velocity.set(-Math.sin(way) * car.topSpeed, 0, -Math.cos(way) * car.topSpeed);
    const body = makeBody();
    const own = solids.filter((solid) => solid.prop === index);
    let [deepest, stood, longest, jump] = [0, 0, 0, 0];
    for (let tick = 0; tick < lasts * 60; tick++) {
        const isIn = Math.hypot(state.position.x - prop.x, state.position.z - prop.z) < 14;
        stepCar(state, { ...restControls, throttle: 1, steer: isIn ? steer : 0 }, { now: tick * seconds, plan: { seed: 1, storms: [] }, stormSeconds: -1, isHeld: false }, seconds);
        const { position, velocity } = state;
        Object.assign(body, { x: position.x, y: position.y, z: position.z, vx: velocity.x, vz: velocity.z, yaw: state.yaw, mode: state.mode });
        state.held = meetLand(body, { isStanding: (each) => each === index, burst: () => undefined }, seconds, state.held, state.steer, true).held;
        jump = Math.max(jump, Math.hypot(body.x - position.x, body.z - position.z) - Math.hypot(velocity.x, velocity.z) * seconds);
        position.x = body.x;
        position.z = body.z;
        velocity.x = body.vx;
        velocity.z = body.vz;
        state.yaw = body.yaw;
        for (const solid of own) if (!solid.isThin) deepest = Math.max(deepest, readWall(at(position.x, position.z, state.yaw), solid));
        stood = Math.hypot(velocity.x, velocity.z) < 2 ? stood + seconds : 0;
        longest = Math.max(longest, stood);
    }
    return { deepest, longest, jump, far: Math.hypot(state.position.x - prop.x, state.position.z - prop.z), end: Math.hypot(state.velocity.x, state.velocity.z) };
}

it("stops at what is heavy or runs along it, never stands inside it and is never kept there", () => {
    for (const kind of [PropKind.House, PropKind.Silo, PropKind.Bin, PropKind.Tower, PropKind.Elevator, PropKind.Church]) {
        const index = find(kind);
        expect(isHeavyAt(index)).toBe(true);
        for (let side = 0; side < 8; side++)
            for (const off of [0, 1.5, -2.6, 4]) {
                const met = driveAt(index, props[index]!.yaw + side * (Math.PI / 4), off);
                const what = `${PropKind[kind]} side ${side} off ${off}`;
                expect(met.deepest, what).toBeLessThan(0.35);
                //  The corner a lean-to makes with its tower is the longest way out.
                expect(met.longest, what).toBeLessThan(1.6);
                expect(met.jump, what).toBeLessThan(0.31);
                expect(met.end, what).toBeGreaterThan(15);
                expect(met.far, what).toBeGreaterThan(14);
            }
    }
});

it("turns a truck that stands square to a wall the way its driver steers", () => {
    const index = find(PropKind.Silo);
    const left = driveAt(index, 0, 0, 3, -1);
    const right = driveAt(index, 0, 0, 3, 1);
    expect(Math.min(left.end, right.end)).toBeGreaterThan(9);
});

it("moves a throw's landing out of every wall", () => {
    for (const [index, { x, z }] of props.entries()) {
        if (!isHeavyAt(index)) continue;
        const place = clearOfHeavies({ x: x + 1, z }, 4);
        for (const solid of solids) if (isHeavyAt(solid.prop) && !solid.isThin) expect(readWall({ ...place, yaw: index }, solid)).toBeLessThan(0.8);
    }
});
