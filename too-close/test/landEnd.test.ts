import { describe, expect, it } from "vitest";
import { car, makeCarState, restControls, stepCar, type Controls } from "../src/car/drive";
import { landEdge } from "../src/world/land";

const seconds = 1 / 60;

/** Drives one car for `lasts` seconds, and reads its fastest, its farthest out
 *  and how it stands at the end. */
function drive(place: { x: number; z: number; yaw: number }, lasts: number, input: (state: ReturnType<typeof makeCarState>, clock: number) => Partial<Controls>) {
    const state = makeCarState(place.x, place.z, place.yaw);
    let fastest = 0;
    let farthest = 0;
    let longestOut = 0;
    let out = 0;
    for (let step = 0; step < lasts * 60; step++) {
        const clock = step * seconds;
        stepCar(state, { ...restControls, ...input(state, clock) }, { now: 100 + clock, plan: { seed: 1, storms: [] }, stormSeconds: -1, isHeld: false }, seconds);
        fastest = Math.max(fastest, Math.hypot(state.velocity.x, state.velocity.z));
        const reach = Math.max(Math.abs(state.position.x), Math.abs(state.position.z));
        farthest = Math.max(farthest, reach);
        out = reach > landEdge ? out + seconds : 0;
        longestOut = Math.max(longestOut, out);
    }
    return { state, fastest, farthest, longestOut };
}

/** Places all over the land, each with a heading of its own. */
const starts = Array.from({ length: 120 }, (_, index) => ({
    x: ((index * 137) % 1300) - 650,
    z: ((index * 311) % 1300) - 650,
    yaw: index * 0.7,
}));

describe("the land's end", () => {
    //  A phone's car drives by itself, so nobody at the wheel is ordinary play.
    it("never makes a car faster that drives on with nobody at the wheel", () => {
        for (const start of starts) {
            const { fastest, farthest } = drive(start, 60, () => ({ throttle: 1 }));
            expect(fastest).toBeLessThan(car.boostTopSpeed + 1);
            expect(farthest).toBeLessThan(landEdge + 30);
        }
    });

    it("holds with Boost held, with the wheel over, and in reverse", () => {
        for (const input of [{ throttle: 1, boost: true }, { throttle: 1, steer: 0.4 }, { throttle: 1, steer: -1, boost: true }, { throttle: -1 }, { throttle: 1, drift: true, steer: 1 }])
            for (const start of starts.filter((_, index) => index % 4 === 0)) {
                const { fastest, farthest } = drive(start, 45, () => input);
                expect(fastest).toBeLessThan(car.boostTopSpeed + 16);
                expect(farthest).toBeLessThan(landEdge + 30);
            }
    });

    it("turns the car round and sends it back over the land", () => {
        for (const [x, z, yaw] of [[-300, -690, 0], [690, 40, -Math.PI / 2], [-690, 12, Math.PI / 2 + 0.4], [690, 690, Math.PI + 0.78]] as const) {
            const { state, longestOut } = drive({ x, z, yaw }, 9, () => ({ throttle: 1 }));
            expect(longestOut).toBeLessThan(7);
            expect(Math.max(Math.abs(state.position.x), Math.abs(state.position.z))).toBeLessThan(landEdge);
            expect(Math.hypot(state.velocity.x, state.velocity.z)).toBeGreaterThan(15);
        }
    });
});
