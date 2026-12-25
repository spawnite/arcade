//  @vitest-environment node
import { expect, it } from "vitest";
import type { ShownCar } from "../src/views/scene";
import { car as drives } from "../src/car/drive";
import { schoolBus } from "../src/views/car/trucks/bus";
import type { Swing } from "../src/views/car/trucks/kind";

const still: Swing = [0, 0, 0, 20];
/** Some seconds of it, its speed changing by `gains` metres a second each second. */
const after = (much: Partial<ShownCar> & { isBroken?: boolean }, was: Swing, seconds: number, gains = 0) => {
    const car = { speed: 20, yawRate: 0, isTumbling: false, isBroken: false, ...much } as ShownCar & { isBroken: boolean };
    let now = was;
    for (let k = 0; k < Math.round(seconds * 60); k++) {
        car.speed = Math.max(0, car.speed + gains / 60);
        now = schoolBus.swing!(car, now, 1 / 60);
    }
    return now;
};

it("swings its STOP arm out on the brake, keeps it through a flicker, and folds it again", () => {
    expect(after({}, still, 1)[0]).toBe(0);
    const out = after({}, still, 0.7, -drives.brake);
    expect(out[0]).toBeGreaterThan(1.2);
    expect(after({ speed: 6.7 }, out, 0.4)[0]).toBeGreaterThan(1.4);
    expect(after({ speed: 6.7 }, out, 2)[0]).toBeLessThan(0.05);
});
it("keeps the arm folded off the gas, in a drift and off the line", () => {
    expect(after({}, still, 2, -drives.coast)[0]).toBe(0);
    expect(after({}, still, 1.5, -drives.driftDrag)[0]).toBe(0);
    expect(after({ speed: 0 }, [0, 0, 0, 0], 1.5, drives.push)[0]).toBe(0);
});
it("bursts its back door open in the air, and drives on with it hanging until it is mended", () => {
    const thrown = after({ isTumbling: true }, still, 0.3);
    expect(thrown[1]).toBeGreaterThan(1.8);
    const hangs = after({ isBroken: true }, thrown, 2);
    expect(hangs[1]).toBeCloseTo(1.6, 1);
    expect(after({ isBroken: true, yawRate: 9 }, hangs, 1)[1]).toBeLessThan(1.9);
    expect(after({}, hangs, 1)[1]).toBeLessThan(0.01);
});
