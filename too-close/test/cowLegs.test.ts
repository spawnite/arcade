import { expect, it, vi } from "vitest";
vi.mock("three/tsl", async (real) => ({ ...(await real<object>()), ...(await import("./numbers")).tsl }));
vi.mock("../src/views/storm/across", () => ({}));
vi.mock("../src/views/storm/near", () => ({}));
vi.mock("../src/views/storm/atmosphere", () => ({ stormUniforms: {} }));
vi.mock("../src/views/storm/nearest", () => ({}));
vi.mock("../src/views/scene", () => ({ shown: {} }));
vi.mock("../src/views/effects/particles", () => ({ particleClock: tsl.uniform(0) }));
import { tsl } from "./numbers";

const { bendTo } = await import("../src/views/land/flight");

//  A thrown cow goes head over heels, so the way down passes over her back, right against the way her legs stand.
it("swings what hangs past the far side without a jump", () => {
    const every = 0.02;
    for (const beside of [0.01, 0.1, 0.3]) {
        let was: number[] | undefined;
        for (let turn = 0; turn < Math.PI * 2; turn += every) {
            const down = tsl.normalize(tsl.vec3(beside, -Math.cos(turn), Math.sin(turn)));
            const foot: number[] = bendTo(tsl.vec3(0, -1, 0), down, tsl.float(1.2), 1.15)(tsl.vec3(0, -1, 0)).read();
            if (was) expect(Math.hypot(...foot.map((one, at) => one - was![at]!)), `${beside} aside at ${turn.toFixed(2)}`).toBeLessThan(0.15);
            was = foot;
        }
    }
});
