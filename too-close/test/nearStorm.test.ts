import { afterEach, expect, it, vi } from "vitest";
import { shown } from "../src/views/scene";
import { readStormBy } from "../src/views/storm/near";
import { areMany, storms, type DrawnStorm } from "../src/views/storm/storms";

const kept = shown.storms;
afterEach(() => {
    shown.storms = kept;
    Object.assign(storms, { areReady: false, others: [] });
});

it("draws a round with the programs for more than one storm only while there is another, and once they are built", () => {
    expect(areMany()).toBe(false);
    storms.areReady = true;
    expect(areMany()).toBe(false);
    storms.others = [{} as DrawnStorm];
    expect(areMany()).toBe(true);
    storms.areReady = false;
    expect(areMany()).toBe(false);
});

it("lets the storm nearer to a thing take it, and none that is not down", () => {
    const [first, second] = [{ ...kept[0]!, x: 0, z: 0, isUp: true }, { ...kept[0]!, x: 300, z: 0, isUp: true }];
    shown.storms = [first, second];
    expect(readStormBy(100, 0)).toBe(first);
    expect(readStormBy(200, 0)).toBe(second);
    second.isUp = false;
    expect(readStormBy(200, 0)).toBe(first);
});

it.each([
    ["a phone's page", true, "", false],
    ["a play link that asks for a second storm", true, "?second", true],
    ["a computer's page", false, "", false],
    ["the speed test", false, "?probe", true],
])("draws every storm there is, and makes the costly part ahead only where one is sure to come: %s", async (_, isPhone, search, mayCome) => {
    vi.stubEnv("VITE_ASKS", search === "?second" ? "1" : "");
    vi.stubGlobal("location", { search });
    vi.doMock("../src/views/phone", () => ({ isPhone }));
    vi.resetModules();
    const read = await import("../src/views/storm/storms");
    expect([read.canBeMany, read.storms.mayCome]).toEqual([true, mayCome]);
    vi.doUnmock("../src/views/phone");
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

it("makes the costly parts of more storms only once the lobby is set to the battle royale, and keeps them", async () => {
    vi.resetModules();
    const page = await import("../src/views/storm/storms");
    const { stepOthers } = await import("../src/views/storm/others");
    const { shown: seen } = await import("../src/views/scene");
    seen.news.storms = [{ x: 0, z: 0, share: 1 } as (typeof seen.news.storms)[number]];
    stepOthers();
    expect(page.storms.mayCome).toBe(false);
    seen.isMatch = true;
    stepOthers();
    expect(page.storms.mayCome).toBe(true);
    seen.isMatch = false;
    stepOthers();
    expect(page.storms.mayCome).toBe(true);
});

it.each([
    ["a phone's page", true],
    ["a computer's page", false],
])("keeps the round's first storm first, once all can be drawn, in the sky and on the ground, wherever my truck is, on %s", async (_, isPhone) => {
    vi.doMock("../src/views/phone", () => ({ isPhone }));
    vi.resetModules();
    const { shown: seen } = await import("../src/views/scene");
    const { readFirst, slots, stepNearest } = await import("../src/views/storm/nearest");
    const { storms: many } = await import("../src/views/storm/storms");
    //  Its truck is at the third of three.
    seen.on = 2;
    stepNearest([0, 300, 600].map((x) => ({ x, z: 0, share: 1 })), { x: 10, z: 0 });
    //  Until more than one can be drawn, the one drawn is the one that may throw it.
    expect(readFirst()).toBe(2);
    many.areReady = true;
    expect(readFirst()).toBe(0);
    expect(slots.map(({ own }) => own)).toEqual([0, 1]);
    vi.doUnmock("../src/views/phone");
    vi.resetModules();
});
