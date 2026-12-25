// @vitest-environment node
import { expect, it } from "vitest";
import { birth, glowTop, stepBirth } from "../src/views/storm/birth";
import { meetsAt } from "../src/views/storm/join";

const take = () => Array.from({ length: 600 }, (_, at) => (stepBirth(at / 60 - 1), { ...birth }));

it("pulses once and no more, since a flicker can harm who sees it", () => {
    const seen = take().map(({ pulse }) => pulse);
    const peaks = seen.filter((pulse, at) => pulse > 0.05 && pulse > (seen[at - 1] ?? 0) && pulse >= (seen[at + 1] ?? 0));
    expect(peaks).toHaveLength(1);
});

it("darkens as the two close, and is lit in the instant they meet and not before", () => {
    stepBirth(meetsAt);
    expect(birth).toMatchObject({ hush: 1, pulse: 0, glow: 0, height: 0 });
    stepBirth(meetsAt + 0.15);
    expect(birth.pulse).toBeGreaterThan(0.9);
    expect(birth.glow).toBeGreaterThan(0.3);
    expect(birth.height).toBeGreaterThan(10);
});

it("keeps a flame in its foot from the blow till the fire that climbs stands by itself", () => {
    take().forEach(({ foot, glow, height }) => {
        if (glow > 0.45 && height < 50) expect(foot).toBeGreaterThan(0.5);
    });
    expect(birth.foot).toBe(0);
});

it("glows from the foot up, never less than before, and stays", () => {
    const seen = take();
    seen.forEach(({ glow, height }, at) => {
        expect(glow).toBeGreaterThanOrEqual(seen[at - 1]?.glow ?? 0);
        expect(height).toBeGreaterThanOrEqual(seen[at - 1]?.height ?? 0);
    });
    expect(seen.at(-1)).toMatchObject({ glow: 1, height: glowTop, hush: 0 });
    expect(seen[0]).toMatchObject({ glow: 0, height: 0, pulse: 0 });
});
