import { afterEach, expect, it } from "vitest";
import { readLit } from "../src/royale/fire";
import { pickLand } from "../src/royale/rules";
import { shown } from "../src/views/scene";
import { birth } from "../src/views/storm/birth";
import { fire, stepFire } from "../src/views/storm/fire";
import { meetsAt } from "../src/views/storm/join";
import { storms } from "../src/views/storm/storms";

const kept = { plan: shown.plan, stormClock: shown.stormClock, isMatch: shown.isMatch };
afterEach(() => {
    Object.assign(shown, kept);
    stepFire();
});

const land = pickLand(() => 11);
const lit = readLit(land);
const standAt = (stormClock: number, isMatch = true) => {
    Object.assign(shown, { plan: land, stormClock, isMatch });
    stepFire();
    return [storms.isBurning, fire.heat.value];
};

it("draws the last storm of a match on fire from when the rule lights it, and catches over some seconds", () => {
    expect(standAt(lit - 0.3)).toEqual([false, 0]);
    expect(birth.hush).toBe(0);
    expect(standAt(lit)[0]).toBe(true);
    expect(land.storms[fire.own]!.into).toBeLessThan(0);
    //  The day darkens as the two close, and only their meeting lights it.
    expect(standAt(lit + meetsAt - 0.05)).toEqual([true, 0]);
    expect(birth.hush).toBeGreaterThan(0.5);
    const [, early] = standAt(lit + meetsAt + 0.2);
    expect(early).toBeGreaterThan(0);
    expect(standAt(lit + 5)[1]).toBeGreaterThan(early as number);
    expect(standAt(lit + 20)).toEqual([true, 1]);
    expect(land.storms[fire.own]!.into).toBeLessThan(0);
});

it("never burns outside a match", () => {
    expect(standAt(lit + 20, false)).toEqual([false, 0]);
    expect(birth).toMatchObject({ hush: 0, pulse: 0, glow: 0, height: 0 });
});
