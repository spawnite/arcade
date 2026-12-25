// @vitest-environment node
import { expect, it, vi } from "vitest";
import { makeTrail, readBurn, readLit, readTrail } from "../src/royale/fire";
import { liftRadius } from "../src/car/drive";
import { pickLand, readMatchEnd } from "../src/royale/rules";
import { makeStormMoment, readStorm } from "../src/storm/path";
import { shown } from "../src/views/scene";
import { readBlack, readBurnAt, readBurningLand, readStrip, stepFire } from "../src/views/storm/fire";
import { meetsAt } from "../src/views/storm/join";
import { Numbers } from "./numbers";

vi.mock("three/tsl", async () => (await import("./numbers")).tsl);
vi.mock("../src/views/storm/noise", () => ({ readStormNoise: () => undefined }));
//  It would bring the whole engine, whose own drawing wants more than these numbers.
vi.mock("../src/views/level", () => ({ drawing: { isBare: false } }));

const land = pickLand(() => 11);
const spot = (x: number, z: number) => new Numbers([x, z]);

it("draws the ground black where the rule slows a truck, and nowhere else", () => {
    let [slow, free] = [0, 0];
    for (let clock = readLit(land) + 2; clock < readMatchEnd(); clock += 17.3) {
        Object.assign(shown, { plan: land, stormClock: clock, isMatch: true });
        stepFire();
        const trail = readTrail(land, clock, makeTrail());
        const last = land.storms.findIndex(({ into }) => into < 0);
        //  Spots over the strip and well past its sides and both its ends.
        for (let back = -1.5; back < 9; back += 0.31) {
            const { x, z, vx, vz } = readStorm(land, last, clock - back, makeStormMoment());
            const pace = Math.hypot(vx, vz);
            for (let off = -14; off <= 14; off += 0.83) {
                const at = [x - (vz / pace) * off, z + (vx / pace) * off] as const;
                const strip = readStrip(spot(...at));
                //  The edge is frayed by half a metre at the most: what is nearer to it than that may be either.
                if (Math.abs(strip.x.value) < 0.5) continue;
                const isSlow = readBurn(trail, ...at) >= 0;
                isSlow ? slow++ : free++;
                const where = `${clock.toFixed(1)} s, ${back.toFixed(1)} s behind, ${off.toFixed(1)} m aside`;
                for (const grain of [0, 1]) expect(readBlack(strip, new Numbers([grain])).value, where).toBe(isSlow ? 1 : 0);
                //  What the soil keeps of its own color, looked at from a truck's camera.
                const soil = readBurningLand(spot(...at), new Numbers([0.6, -0.5, 0.6]), new Numbers([0.5]), new Numbers([0.5]), new Numbers([clock]));
                if (isSlow) expect(soil.w.value, where).toBeLessThan(0.06);
                else expect(soil.w.value, where).toBeGreaterThan(0.06);
            }
        }
    }
    expect(slow).toBeGreaterThan(500);
    expect(free).toBeGreaterThan(500);
});

it("shows nothing of the burning ground before the blow lights the storm, and all of it from then", () => {
    for (let round = 0; round < 12; round++) {
        const plan = pickLand(() => round);
        const lit = readLit(plan);
        const last = plan.storms.findIndex(({ into }) => into < 0);
        const foot = readStorm(plan, last, lit, makeStormMoment());
        const look = (clock: number) => {
            Object.assign(shown, { plan, stormClock: clock, isMatch: true });
            stepFire();
            const soil = readBurningLand(spot(foot.x, foot.z), new Numbers([0.6, -0.5, 0.6]), new Numbers([0.5]), new Numbers([0.5]), new Numbers([clock]));
            return { left: soil.w.value, light: soil.x.value, burns: readBurnAt(foot.x, foot.z) >= 0 };
        };
        for (const since of [-1, 0, 0.1, 0.4, meetsAt - 0.01]) expect(look(lit + since)).toEqual({ left: 1, light: 0, burns: false });
        expect(look(lit + meetsAt + 0.2)).toMatchObject({ left: expect.closeTo(0.04, 2), burns: true });
        //  What slows meanwhile lies where the storm has any truck that comes there.
        const now = readStorm(plan, last, lit + meetsAt, makeStormMoment());
        expect(Math.hypot(now.x - foot.x, now.z - foot.z)).toBeLessThan(liftRadius);
    }
});
