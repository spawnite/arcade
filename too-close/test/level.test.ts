import { QualityLevel } from "@spawnite/engine";
import { afterEach, expect, it, vi } from "vitest";
import { keepHeld, leastSharp, pickStart, readFirst, readHeld, readLevel, readSharpening, rungs, slowed } from "../src/views/level";

const angle = (card: string) => `ANGLE (${card} Direct3D11 vs_5_0 ps_5_0, D3D11)`;

it.each([
    ["a desktop card", angle("NVIDIA, NVIDIA GeForce RTX 3060"), [2, 2, 2, 1, 1]],
    ["AMD's", angle("AMD, AMD Radeon RX 7800 XT"), [2, 2, 2, 1, 1]],
    ["a laptop's card", angle("NVIDIA, NVIDIA GeForce RTX 4070 Laptop GPU"), [2, 1, 1, 1, 1]],
    ["AMD's for a laptop", angle("AMD, AMD Radeon RX 6600M"), [2, 1, 1, 1, 1]],
    ["the smallest of its kind", angle("NVIDIA, NVIDIA GeForce RTX 3050"), [2, 1, 1, 1, 1]],
    ["AMD's smallest", angle("AMD, AMD Radeon RX 6500 XT"), [2, 1, 1, 1, 1]],
    ["Intel's own card", angle("Intel, Intel(R) Arc(TM) A770 Graphics"), [2, 2, 2, 1, 1]],
    ["Intel's graphics inside a processor", angle("Intel, Intel(R) Arc(TM) Graphics"), [1, 1, 1, 1, 1]],
    ["their next", angle("Intel, Intel(R) Arc(TM) 140V GPU (16GB)"), [1, 1, 1, 1, 1]],
    ["the one after, with a card's number", angle("Intel, Intel(R) Arc(TM) B390 GPU"), [1, 1, 1, 1, 1]],
    ["Intel's card for a laptop", angle("Intel, Intel(R) Arc(TM) A370M Graphics"), [2, 1, 1, 1, 1]],
    ["Intel's newer card", angle("Intel, Intel(R) Arc(TM) B580 Graphics"), [2, 2, 2, 1, 1]],
    ["Apple's larger ones", "ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)", [2, 2, 2, 1, 1]],
    ["a name nobody gives", "", [2, 2, 2, 1, 1]],
])("starts %s in the middle on a screen it can fill, else a rung lower", (_, name, expected) => {
    expect([2.1, 3.7, 5, 5.9, 8.3].map((dots) => pickStart(dots, true, name))).toEqual(expected);
});

it("starts a computer without a card a rung lower on every screen, and none on a phone's", () => {
    expect([2.1, 3.7, 5, 8.3].map((dots) => pickStart(dots, false, angle("Intel, Intel(R) Iris(R) Xe Graphics")))).toEqual([1, 1, 1, 1]);
});

it("a computer that fell behind on Low draws less of all that costs, with the programs it has", () => {
    const low = readLevel(QualityLevel.Low);
    const less = slowed(low);
    expect(less).toMatchObject({ isBare: low.isBare, hasFineGround: low.hasFineGround, isCoarse: low.isCoarse, sunMap: low.sunMap, cars: low.cars });
    for (const key of ["sky", "plants", "whole", "bits", "clods"] as const) expect(less[key], key).toBeLessThan(low[key]);
    expect(less.storm[0]).toBeLessThan(low.storm[0]);
});

it("the game's own drawing begins at the level the engine began at", () => {
    const first = (active: QualityLevel, isTouch = false) => readFirst({ held: undefined, active, isTouch });
    expect([QualityLevel.Minimum, QualityLevel.Low, QualityLevel.Medium, QualityLevel.High].map((level) => first(level))).toEqual([0, 1, 2, 2]);
    expect(first(QualityLevel.Medium, true)).toBe(0);
});

it("the picture is drawn less sharp only under Automatic, on Low and under it, and never for a level chosen by hand", () => {
    const all = rungs.map((_, rung) => [true, false].map((isAutomatic) => readSharpening({ rung, isAutomatic, isTouch: false }).enabled));
    expect(all).toEqual([
        [true, false],
        [true, false],
        [false, false],
        [false, false],
    ]);
    expect(readSharpening({ rung: 0, isAutomatic: true, isTouch: true }).enabled).toBe(false);
});

it("it begins to give way under 28 pictures a second, never at an even 30, and stops at seven tenths of a side", () => {
    const { targetFrameRate, minimumScale } = readSharpening({ rung: 1, isAutomatic: true, isTouch: false });
    //  The engine lowers it under 85% of what it aims at.
    expect(targetFrameRate! * 0.85).toBeCloseTo(28, 1);
    expect(minimumScale).toBe(leastSharp);
});

afterEach(() => vi.unstubAllGlobals());

it.each([
    ["a computer", "", false, 1],
    ["a recording", "?steady", false, undefined],
    ["the speed test", "?probe", false, undefined],
    ["a tablet whose keyboard is off", "", true, undefined],
])("what was found on the last visit, for %s", (_, search, isTouch, expected) => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) });
    vi.stubGlobal("location", { search });
    vi.stubGlobal("matchMedia", () => ({ matches: isTouch }));
    keepHeld(1);
    expect(readHeld()).toBe(expected);
});
