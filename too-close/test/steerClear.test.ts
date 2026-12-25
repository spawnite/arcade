import { expect, it } from "vitest";
import { steerClear } from "../src/bots/steerClear";
import { makeBody } from "../src/car/bodies";
import { car, makeCarState, restControls, stepCar } from "../src/car/drive";
import { meetLand } from "../src/car/walls";
import { PropKind, props } from "../src/world/props";
import { isClearOfHeavies, isHeavyAt } from "../src/world/solids";

const seconds = 1 / 60;
const turn = (angle: number) => angle - Math.PI * 2 * Math.round(angle / (Math.PI * 2));

/** A driver that wants through a thing's middle to the far side of it: the speed the walls cost it, how near it came to
 *  the place it wanted, and the longest it stood still. Nothing where that place is in the next house's yard: a truck at
 *  full speed only circles there. */
function driveTo(index: number, way: number, off: number) {
    const prop = props[index]!;
    const state = makeCarState(prop.x + Math.sin(way) * 70 + Math.cos(way) * off, prop.z + Math.cos(way) * 70 - Math.sin(way) * off, way);
    state.velocity.set(-Math.sin(way) * car.topSpeed, 0, -Math.cos(way) * car.topSpeed);
    const goal = { x: prop.x - Math.sin(way) * 60, z: prop.z - Math.cos(way) * 60 };
    if (!isClearOfHeavies(goal.x, goal.z, 15)) return undefined;
    const body = makeBody();
    let still = 0;
    let stood = 0;
    let lost = 0;
    let nearest = Infinity;
    for (let tick = 0; tick < 600; tick++) {
        const dx = goal.x - state.position.x;
        const dz = goal.z - state.position.z;
        nearest = Math.min(nearest, Math.hypot(dx, dz));
        if (nearest < 15) break;
        const steer = Math.max(-1, Math.min(1, -turn(Math.atan2(-dx, -dz) - state.yaw) * 2.6));
        stepCar(state, steerClear(state, { ...restControls, throttle: 1, steer }, () => true), { now: tick * seconds, plan: { seed: 1, storms: [] }, stormSeconds: -1, isHeld: false }, seconds);
        const { position, velocity } = state;
        Object.assign(body, { x: position.x, y: position.y, z: position.z, vx: velocity.x, vz: velocity.z, yaw: state.yaw, mode: state.mode });
        state.held = meetLand(body, { isStanding: isHeavyAt, burst: () => undefined }, seconds, state.held, state.steer, true).held;
        lost += Math.max(0, Math.hypot(velocity.x, velocity.z) - Math.hypot(body.vx, body.vz));
        Object.assign(position, { x: body.x, z: body.z });
        Object.assign(velocity, { x: body.vx, z: body.vz });
        state.yaw = body.yaw;
        still = Math.hypot(body.vx, body.vz) < 2 ? still + seconds : 0;
        stood = Math.max(stood, still);
    }
    return { lost, nearest, stood };
}

it("takes a computer driver round a house, a silo and a water tower to where it was going", () => {
    let hits = 0;
    let runs = 0;
    for (const kind of [PropKind.House, PropKind.Silo, PropKind.Bin, PropKind.Tower])
        for (const [index, prop] of props.entries()) {
            if (prop.kind !== kind || Math.max(Math.abs(prop.x), Math.abs(prop.z)) > 420) continue;
            for (let side = 0; side < 6; side++) {
                const drive = driveTo(index, side * 1.05, (side % 3) * 2 - 2);
                if (!drive) continue;
                const { lost, nearest, stood } = drive;
                runs++;
                if (lost > 3) hits++;
                expect(nearest, `${PropKind[kind]} ${index} side ${side}`).toBeLessThan(15);
                expect(stood, `${PropKind[kind]} ${index} side ${side} stands`).toBeLessThan(1);
            }
        }
    console.log(`${hits} of ${runs} ways round met a wall`);
    expect(runs).toBeGreaterThan(150);
    expect(hits / runs).toBeLessThan(0.08);
});

it("leaves a driver alone whose way is free, and one in the air", () => {
    const state = makeCarState(0, 60, 0);
    state.velocity.set(0, 0, -20);
    const wanted = { ...restControls, throttle: 1, steer: 0.3 };
    expect(steerClear(state, { ...wanted }, () => false)).toEqual(wanted);
});
