import { expect, it } from "vitest";
import { car, CarMode, makeCarState, restControls, stepCar } from "../src/car/drive";
import { loneStorm, makeStormMoment, readStorm } from "../src/storm/path";

const plan = { seed: 3, storms: [loneStorm] };
const from = 40;
const storm = makeStormMoment();

/** A car behind the storm, `far` metres off, its nose turned `nose` from away. */
function placeCar(far: number, nose: number, speed: number) {
    readStorm(plan, 0, from, storm);
    const pace = Math.hypot(storm.vx, storm.vz);
    const awayX = -storm.vx / pace;
    const awayZ = -storm.vz / pace;
    const yaw = Math.atan2(-awayX, -awayZ) + nose;
    const state = makeCarState(storm.x + awayX * far, storm.z + awayZ * far, yaw);
    state.velocity.set(-Math.sin(yaw) * speed, 0, -Math.cos(yaw) * speed);
    return state;
}

function drive(state: ReturnType<typeof placeCar>, seconds: number, input: Partial<typeof restControls>, isStormy = true) {
    for (let i = 1; i <= seconds * 60; i++) {
        const now = from + i / 60;
        stepCar(state, { ...restControls, ...input }, { now, plan, stormSeconds: isStormy ? now : -1, isHeld: false }, 1 / 60);
    }
    return Math.hypot(state.velocity.x, state.velocity.z);
}

it.each([
    [30, 0],
    [50, 0],
    [65, Math.PI / 2],
])("drives off again after rolling back %i m from the funnel, nose %f from away", (far, nose) => {
    expect(drive(placeCar(far, nose, -4), 1.5, { throttle: 1 })).toBeGreaterThan(8);
});

it("comes right round at top speed in under six seconds, and in four with the handbrake", () => {
    for (const [drift, most] of [
        [false, 6],
        [true, 4],
    ] as const) {
        const state = placeCar(400, 0, car.roadTopSpeed);
        let turned = 0;
        let was = Math.atan2(state.velocity.x, state.velocity.z);
        for (let i = 0; i < most * 60; i++) {
            drive(state, 1 / 60, { throttle: 1, steer: 1, drift }, false);
            const way = Math.atan2(state.velocity.x, state.velocity.z);
            turned += way - was - Math.PI * 2 * Math.round((way - was) / (Math.PI * 2));
            was = way;
        }
        expect(Math.abs(turned)).toBeGreaterThan(Math.PI * 2);
    }
});

it("gains no more from Boost in a jump than on the ground", () => {
    for (let index = 0; index < 60; index++) {
        const state = makeCarState(((index * 137) % 900) - 450, ((index * 311) % 900) - 450, index * 0.7);
        state.velocity.set(-Math.sin(state.yaw) * car.boostTopSpeed, 9, -Math.cos(state.yaw) * car.boostTopSpeed);
        state.position.y += 1;
        state.mode = CarMode.Air;
        expect(drive(state, 6, { throttle: 1, boost: true }, false)).toBeLessThan(car.boostTopSpeed + 1);
    }
    //  From a slower start a jump still carries the push.
    const state = makeCarState(110, 110, 0);
    state.velocity.set(0, 9, -20);
    state.position.y += 1;
    state.mode = CarMode.Air;
    expect(drive(state, 0.8, { throttle: 1, boost: true }, false)).toBeGreaterThan(28);
});

it("lets a slam that is asked for all the time go once in three and a half seconds, however it is asked", () => {
    const state = placeCar(400, 0, 20);
    const pressed: number[] = [];
    for (let i = 1; i <= 12 * 60; i++) {
        const before = state.slamAt;
        const now = from + i / 60;
        stepCar(state, { ...restControls, throttle: 1, slamRight: i % 2 === 0, slamLeft: i % 7 === 0 }, { now, plan, stormSeconds: -1, isHeld: false }, 1 / 60);
        if (state.slamAt !== before) pressed.push(now);
    }
    expect(pressed.length).toBeGreaterThan(2);
    for (const [index, at] of pressed.slice(1).entries()) expect(at - pressed[index]!).toBeGreaterThan(3.5);
});
