import { expect, it, vi } from "vitest";
vi.mock("three/tsl", async (real) => {
    const { tsl } = await import("./numbers");
    return { ...(await real<object>()), ...tsl, cameraPosition: tsl.vec3(60, 3, 0) };
});
//  One storm that stands still at the middle, upright, and an eye on the ground 60 m from it.
vi.mock("../src/views/storm/across", () => ({ readAcross: () => tsl.vec2(0, 0) }));
vi.mock("../src/views/storm/near", () => ({ readFootBy: () => tsl.vec2(0, 0) }));
vi.mock("../src/views/storm/atmosphere", () => ({ stormUniforms: {} }));
vi.mock("../src/views/storm/nearest", () => ({ readFirst: () => 0 }));
vi.mock("../src/views/scene", () => ({ shown: { storms: [{ x: 0, z: 0, leanX: 0, leanZ: 0 }], news: { storms: [{ age: 50 }] } } }));
vi.mock("../src/views/effects/particles", () => ({ particleClock: tsl.uniform(100) }));
import { tsl } from "./numbers";

const { flyFrom, noteFeet } = await import("../src/views/land/flight");
noteFeet(0);
/** The funnel's dust at its foot, metres from its middle: it is wider above. */
const dust = 8.6;
const read = (given: any): number[] => given.read();

it.each([["a building's", true], ["a tree's", false]])("never lets %s piece vanish in the open: its end is in the funnel's dust, in the land, or never", (_, isKept) => {
    const ends = { inDust: 0, inLand: 0, lies: 0 };
    for (let one = 0; one < 240; one++) {
        const [seed, own] = [(one * 0.618) % 1, (one * 0.377) % 1];
        const [high, out, side] = [own * 14, 14 + ((one * 0.73) % 1) * 22, one * 1.7];
        const taken = one % 2;
        const start = tsl.vec4(Math.cos(side) * out, high, Math.sin(side) * out, high);
        const push = tsl.vec3(Math.cos(side) * 6, 4 + own * 8, Math.sin(side) * 6);
        let last = 1;
        for (let age = 0.1; age < 30; age += 0.1) {
            const { place, kept, rest } = flyFrom(start, push, tsl.float(age), tsl.float(seed), tsl.float(taken), tsl.float(6.5 + seed * 6), tsl.float(0.6), tsl.float(0.6 + own * 0.4), isKept, tsl.float(own < 0.24 ? 1 : 0));
            const [x, y, z] = read(place) as [number, number, number];
            const now = read(kept)[0]!;
            const isInDust = Math.hypot(x, z) < dust;
            const isInLand = y < -2 && read(rest)[0]! === 1;
            if (now < last - 1e-6) expect(isInDust || isInLand, `piece ${one} at ${age.toFixed(1)} s, ${Math.hypot(x, z).toFixed(0)} m from the middle, ${y.toFixed(0)} m up`).toBe(true);
            if (last > 0 && now === 0) ends[isInDust ? "inDust" : "inLand"]++;
            last = now;
        }
        if (last > 0) ends.lies++;
    }
    expect(ends).toEqual(isKept ? { inDust: 120, inLand: 0, lies: 120 } : { inDust: 120, inLand: 120, lies: 0 });
});
