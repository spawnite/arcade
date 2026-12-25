import { expect, it, vi } from "vitest";
vi.mock("three/tsl", async (real) => ({ ...(await real<object>()), ...(await import("./numbers")).tsl, cameraPosition: (await import("./numbers")).tsl.vec3(0, 3, 0) }));
vi.mock("../src/views/air", () => ({}));
vi.mock("../src/views/sky", () => ({}));
vi.mock("../src/views/storm/atmosphere", () => ({ stormUniforms: {} }));
vi.mock("../src/views/storm/near", () => ({}));
vi.mock("../src/views/storm/noise", () => ({}));
vi.mock("../src/views/land/flight", () => ({}));
vi.mock("../src/views/land/scans", () => ({ Build: {}, Ground: {} }));
vi.mock("../src/views/effects/particles", () => ({ particleClock: {} }));
import { tsl } from "./numbers";

import { growTree, Shape } from "../src/views/land/trees";

const { isTreeBefore, mineAt, readClearing } = await import("../src/views/land/propMaterial");
/** How much is taken out at a place, with the lens 3 m up and the player's car `far` metres ahead of it. */
const at = (x: number, y: number, z: number, far = 12) => {
    mineAt.value.set(0, 1, far);
    return readClearing(tsl.vec3(x, y, z)).read()[0] as number;
};

it("takes what crosses the way from the lens to the truck out of the picture", () => {
    //  Leaves 8 m wide across the way, 2 m from the lens: what is before the truck goes, its far end stays.
    expect(at(0, 2.6, 2)).toBe(1);
    expect(at(1, 2.6, 2)).toBe(1);
    expect(at(4, 2.6, 2)).toBe(0);
});
it("leaves what is beside the way, or on the ground, and all of it when the lens is not on the truck", () => {
    expect(at(2.3, 2, 6)).toBe(0);
    expect(at(0, 0.3, 1)).toBe(0);
    expect(at(0, 2.6, 2, 60)).toBe(0);
});

/** How much of a tree's leaves and wood is thinned, the most at any corner and on average, with its trunk `aside` of the
 *  truck and `ahead` of it. */
function readTree(shape: Shape, aside: number, ahead: number, size = 1.2) {
    const corners = growTree(shape, false).getAttribute("position");
    mineAt.value.set(0, 1, 8);
    const isBefore = isTreeBefore(tsl.vec3(aside, 0, 8 + ahead)).read()[0] as number;
    //  Some 1500 corners spread over the whole of it.
    const every = Math.max(1, Math.floor(corners.count / 1500));
    let [most, sum, seen] = [0, 0, 0];
    for (let one = 0; one < corners.count; one += every) {
        const thin = at(aside + corners.getX(one) * size, corners.getY(one) * size, 8 + ahead + corners.getZ(one) * size, 8) * isBefore;
        most = Math.max(most, thin);
        sum += thin;
        seen++;
    }
    return { most, share: sum / seen };
}
const shapes = [Shape.Cottonwood, Shape.Oak, Shape.Elm, Shape.Cedar, Shape.Spruce, Shape.Willow, Shape.Dead];
it.each([[0, 3], [0, 6], [0, 12], [2.5, 6], [4, 0], [-4, 0], [3, 0]])("leaves a tree whole that stands %f m beside the truck and %f m ahead of it", (aside, ahead) => {
    expect(shapes.map((shape) => `${Shape[shape]} ${readTree(shape, aside, ahead).most.toFixed(2)}`)).toEqual(shapes.map((shape) => `${Shape[shape]} 0.00`));
});
it("thins the trunk and the leaves of one that stands between the lens and the truck, and leaves its crown", () => {
    expect(at(0, 2, 4, 8)).toBe(1);
    for (const shape of shapes) {
        const { most, share } = readTree(shape, 0, -4);
        expect(most, Shape[shape]).toBeGreaterThan(0.9);
        expect(share, Shape[shape]).toBeLessThan(0.5);
    }
});
