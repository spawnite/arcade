// @vitest-environment node
import { QualityLevel } from "@spawnite/engine";
import { Vector3 } from "three";
import { expect, it } from "vitest";
import { CarMode } from "../src/car/drive";
import { readPedal } from "../src/hud/byFinger";
import { isAimedAt, readSlamSide } from "../src/views/duel";
import { readDense, readFirst, readFull, sharpness } from "../src/views/level";
import { readFirstSharp, readSharpRatio } from "../src/views/sharp";
import type { ShownCar } from "../src/views/scene";

const car = (x: number, z: number, more: Partial<ShownCar> = {}) => ({ position: new Vector3(x, 0, z), yaw: 0, mode: CarMode.Ground, isOut: false, ...more }) as ShownCar;

it("drives by itself, and brakes only on a stick pulled well back", () => {
    expect(readPedal({ x: 0, y: 0 })).toBe(1);
    expect(readPedal({ x: -1, y: 0 })).toBe(1);
    expect(readPedal({ x: 0.2, y: 0.9 })).toBe(1);
    expect(readPedal({ x: 0, y: -0.3 })).toBe(1);
    expect(readPedal({ x: 0, y: -1 })).toBe(-1);
    //  A thumb hard over that sags a little still only steers.
    expect(readPedal({ x: -0.8, y: -0.6 })).toBe(1);
});

it("slams to the side of the rival beside it", () => {
    //  A car at yaw 0 drives toward -z, with +x on its right.
    const mine = car(0, 0);
    expect(readSlamSide(mine, [mine, car(4, 0)])).toBe(1);
    expect(readSlamSide(mine, [mine, car(-4, 1)])).toBe(-1);
    //  One alongside comes before one closer by but dead ahead.
    expect(readSlamSide(mine, [mine, car(1.2, -4.8), car(-4.6, 0)])).toBe(-1);
    //  Turned round, its right is the other way.
    const back = car(0, 0, { yaw: Math.PI });
    expect(readSlamSide(back, [back, car(4, 0)])).toBe(-1);
    //  Who is up in the wind is nobody to hit.
    expect(readSlamSide(mine, [mine, car(-3, 0, { mode: CarMode.Lifted }), car(9, 0)])).toBe(1);
    //  Nor who is out of the match, which goes through who is in.
    expect(readSlamSide(mine, [mine, car(3, 0, { isOut: true }), car(-4, 0)])).toBe(-1);
    //  Alone there is still a side.
    expect(readSlamSide(mine, [mine])).toBe(1);
});

it("tells of a lunge that can land, and of none that goes through", () => {
    const at = (x: number, isOut: boolean) => car(x, 0, { velocity: new Vector3(), slamAge: 0.05, slamSide: 1, isOut });
    for (const isOut of [true, false]) {
        expect(isAimedAt(at(0, isOut), at(3, isOut))).toBe(true);
        expect(isAimedAt(at(0, isOut), at(3, !isOut))).toBe(false);
    }
});

it("begins a phone on the plainest, and a computer at the level the engine began at", () => {
    expect(readFirst({ held: undefined, active: QualityLevel.Low, isTouch: true })).toBe(0);
    expect(readFirst({ held: undefined, active: QualityLevel.Minimum, isTouch: true })).toBe(0);
    expect(readFirst({ held: undefined, active: QualityLevel.Low, isTouch: false })).toBe(1);
    expect(readFirst({ held: 3, active: QualityLevel.Low, isTouch: true })).toBe(3);
});

it("draws a phone's own lines up to 900, and never under 540", () => {
    for (const short of [320, 360, 393, 430]) {
        expect(Math.round(readDense(sharpness[0], short) * short)).toBeGreaterThan(890);
        expect(Math.round(readDense(sharpness.at(-1)!, short) * short)).toBeGreaterThan(530);
    }
    //  A screen of fewer dots begins where the next step down would show.
    expect([1440, 1080, 900, 899.9, 750, 480].map(readFull)).toEqual([0, 0, 0, 0, 1, 3]);
});

it("keeps every size of a phone's picture on one side of the engine's line, so no step down covers the round", () => {
    //  At 2 and more the engine draws with other shaders: across it lies its
    //  "Updating graphics" cover, and the controls rest for that while.
    for (const short of [320, 360, 375, 390, 393, 412, 430])
        for (const many of sharpness) expect(readSharpRatio(sharpness.indexOf(many), short)).toBeLessThan(2);
    expect(readSharpRatio(3, 390)).toBe(1.38);
});

it("begins at a size whose next step down shows, whatever the phone's screen", () => {
    for (const short of [320, 360, 375, 390, 393, 412, 430])
        for (const dots of [2, 2.6, 3]) {
            const first = readFirstSharp(short, dots);
            if (first < sharpness.length - 1) expect(readSharpRatio(first + 1, short)).toBeLessThan(readSharpRatio(first, short));
        }
    expect([readFirstSharp(390, 3), readFirstSharp(360, 3)]).toEqual([0, 1]);
});
