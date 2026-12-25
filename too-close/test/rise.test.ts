import { expect, it } from "vitest";
import { highest, isInside, makeRise, makeStand, readNearest, stepRise, stepStand } from "../src/views/camera/rise";

const picture = 1 / 60;

it("stays where it is through the count and for three seconds after the truck drives off", () => {
    const stand = makeStand();
    const drive = (pace: number, seconds: number) => Array.from({ length: Math.round(seconds / picture) }, () => stepStand(stand, pace, true, picture));
    expect(drive(0, 5)).not.toContain(false);
    expect(drive(20, 2.9)).not.toContain(false);
    expect(drive(20, 0.3).at(-1)).toBe(false);
    //  A blow that stops it for a moment changes nothing, a stand does.
    expect(drive(0, 0.5)).not.toContain(true);
    drive(20, 1);
    expect(drive(0, 1.5).at(-1)).toBe(true);
});

it("goes up over more than half a second, never fast, and no higher than its most", () => {
    const rise = makeRise();
    const highs = Array.from({ length: 180 }, () => stepRise(rise, 5, picture, 0.7));
    const first = highs.findIndex((high) => high > highest * 0.1);
    const last = highs.findIndex((high) => high > highest * 0.9);
    expect((last - first) * picture).toBeGreaterThan(0.6);
    expect(highs[0]).toBeLessThan(0.01);
    expect(Math.max(...highs)).toBeLessThanOrEqual(highest + 0.001);
    expect(highs.at(-1)).toBeCloseTo(highest, 1);
});

it("comes down slower than it went up", () => {
    const rise = { high: highest, speed: 0 };
    for (let at = 0; at < 60; at++) stepRise(rise, 0, picture, 0.7);
    expect(rise.high).toBeGreaterThan(highest * 0.6);
    for (let at = 0; at < 900; at++) stepRise(rise, 0, picture, 0.7);
    expect(rise.high).toBeLessThan(0.02);
});

it("sees who comes before they are there, and not who drives off", () => {
    expect(readNearest(0, 10, 0, -20)).toBeCloseTo(0);
    expect(readNearest(0, 10, 0, 20)).toBe(10);
    expect(readNearest(0, 30, 0, -10)).toBeCloseTo(23);
    expect(readNearest(4, 0, 0, 0)).toBe(4);
});

it("leaves a truck undrawn only while the eye is inside it", () => {
    const truck = { x: 0, y: 0, z: 0 };
    expect(isInside({ x: 0, y: 2, z: 2 }, truck, 0)).toBe(true);
    expect(isInside({ x: 2, y: 2, z: 0 }, truck, 0)).toBe(false);
    expect(isInside({ x: 2, y: 2, z: 0 }, truck, Math.PI / 2)).toBe(true);
    expect(isInside({ x: 0, y: 3, z: 0 }, truck, 0)).toBe(false);
});
