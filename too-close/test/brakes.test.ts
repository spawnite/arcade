//  @vitest-environment node
import { expect, it } from "vitest";
import { car } from "../src/car/drive";
import { fire } from "../src/royale/fire";
import { stepBrakes } from "../src/views/car/brakes";

/** Pictures in which the lamps burn, of a second at 60 a second, with a new speed every `each` pictures. */
function drive(rate: number, each: number, from = 25, isDriving = true) {
    const brakes = { slowing: 0, isBraking: false, held: 0 };
    let was = from;
    return Array.from({ length: 60 }, (_, picture) => {
        const heard = Math.floor((picture + 1) / each) * each;
        const speed = Math.max(0, from - (rate * heard) / 60);
        stepBrakes(brakes, was, speed, isDriving, 1 / 60);
        was = speed;
        return brakes.isBraking;
    });
}

//  My own car steps every picture. A rival's speed is heard ten or twenty times a second.
it.each([1, 3, 6])("burns on the brake without a flicker, its speed told every %i pictures", (each) => {
    const lit = drive(car.brake, each);
    const first = lit.indexOf(true);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(first).toBeLessThan(15);
    expect(lit.slice(first)).not.toContain(false);
});
it.each([1, 3, 6])("stays dark rolling free, on the handbrake and on the throttle, every %i pictures", (each) => {
    for (const rate of [car.coast, car.driftDrag, -car.push, 0]) expect(drive(rate, each, 25)).not.toContain(true);
});
it("stays dark while a match's fire slows it", () => {
    expect(drive(fire.slows, 1)).not.toContain(true);
});
it("goes dark soon after the brake is let go", () => {
    const brakes = { slowing: car.brake, isBraking: true, held: 0.2 };
    for (let picture = 0; picture < 20; picture++) stepBrakes(brakes, 10, 10, true, 1 / 60);
    expect(brakes.isBraking).toBe(false);
});
it("burns a fifth of a second for the shortest tap", () => {
    const brakes = { slowing: 0, isBraking: false, held: 0 };
    let speed = 25;
    const lit = Array.from({ length: 60 }, (_, picture) => {
        const was = speed;
        if (picture < 11) speed -= car.brake / 60;
        stepBrakes(brakes, was, speed, true, 1 / 60);
        return brakes.isBraking;
    });
    expect(lit.filter(Boolean).length).toBeGreaterThan(10);
    expect(lit.at(-1)).toBe(false);
});
it("stays dark in the air and in a blow", () => {
    expect(drive(60, 1, 25, false)).not.toContain(true);
});
