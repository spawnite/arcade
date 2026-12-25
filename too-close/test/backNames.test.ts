//  @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { readModel } from "../src/views/car/carFile";
import { bodies } from "../src/views/car/carsView";
import { readStrip, sizeName } from "../src/views/car/fitName";
import { soldTrucks } from "../src/views/car/trucks";

const free = Object.keys(bodies) as (keyof typeof bodies)[];
/** The code of the back window among the panes. */
const back = 2;
/** How far the back window reaches to its nearer side at a height. */
async function readHalf(address: string, high: number) {
    const path = decodeURIComponent(new URL(address, "file:///").pathname);
    const { position, make, index } = (await readModel(readFileSync(existsSync(path) ? path : resolve(`.${path.replace("/@fs", "")}`)) as never)).meshes.glass!;
    const across: number[] = [];
    for (let k = 0; k < index.length; k += 3) {
        const three = [index[k]!, index[k + 1]!, index[k + 2]!];
        if (make[three[0]! * 4] !== back) continue;
        for (const [a, b] of [[0, 1], [1, 2], [2, 0]].map(([one, other]) => [three[one!]!, three[other!]!] as const)) {
            const [low, top] = [position[a * 3 + 1]!, position[b * 3 + 1]!];
            if (low === top || (low - high) * (top - high) > 0) continue;
            const part = (high - low) / (top - low);
            across.push(position[a * 3]! * (1 - part) + position[b * 3]! * part);
        }
    }
    return Math.min(-Math.min(...across), Math.max(...across));
}
/** Capitals of the heaviest cut, in heights of their letters: about as wide as they come, but for a row of W. */
const readEms = (words: string) => [...words].length * 0.72;

it.each(free)("the %s has a name nearly as wide as its back window, and all of it on the glass", async (name) => {
    const { model, fit } = bodies[name];
    const { high, wide } = readStrip(fit.name);
    const letters = (wide / 2) * (452 / 512);
    for (const y of [high - 0.035, high, high + 0.03]) {
        const half = await readHalf(model, y);
        expect(letters).toBeLessThan(half - 0.05);
        expect(letters).toBeGreaterThan(half * 0.75);
    }
});
it.each(free)("the %s writes a guest's longest name as high as a short one, and squeezes it by a fifth at most", (name) => {
    const { spread, tall } = readStrip(bodies[name].fit.name);
    const longest = "FEARLESSRACCOON88";
    const { words, size } = sizeName(longest, readEms, { room: 452 * spread * 1.5, most: 104, least: 52 });
    expect([words, size]).toEqual([longest, 104]);
    expect((452 * spread) / (readEms(longest) * size)).toBeGreaterThan(0.8);
    //  A short name is as large as it was in the narrow strip.
    expect(tall).toBeCloseTo({ wagon: 0.46, pickup: 0.42, hatch: 0.4 }[name] * 0.228, 3);
});
it("leaves a sold truck's name on its own sign as it is", () => {
    for (const { fit } of Object.values(soldTrucks)) expect(readStrip(fit.name)).toEqual({ high: fit.name[0], wide: fit.name[1], tall: fit.name[1] * 0.228, spread: 1 });
});
