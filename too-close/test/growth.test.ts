import { afterEach, expect, it } from "vitest";
import { readLit } from "../src/royale/fire";
import { pickLand } from "../src/royale/rules";
import { shown } from "../src/views/scene";
import { stepOthers } from "../src/views/storm/others";
import { areMany, storms } from "../src/views/storm/storms";

const kept = { plan: shown.plan, stormClock: shown.stormClock, isMatch: shown.isMatch };
afterEach(() => void Object.assign(shown, kept));

const land = pickLand(() => 11);
const lit = readLit(land);

it("grows a storm at each joining, and draws one that grew by the programs for many when it is alone too", () => {
    const news = shown.news.storms;
    Object.assign(shown, { plan: land, isMatch: true, stormClock: lit - 1 });
    shown.news.storms = [{ x: 0, z: 0, share: 1 } as (typeof news)[number]];
    storms.areReady = true;
    stepOthers();
    const before = [...storms.growth];
    shown.stormClock = lit + 10;
    stepOthers();
    expect(Math.max(...storms.growth)).toBeGreaterThan(Math.max(...before));
    expect(areMany()).toBe(true);
    shown.isMatch = false;
    stepOthers();
    expect(storms.growth.every((each) => each === 0)).toBe(true);
    shown.news.storms = news;
    storms.areReady = false;
});
