// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { askWide, turnEarly } from "../src/hud/wide";

const lock = vi.fn((_: string) => Promise.resolve());
/** What the page is opened on: how it is held, by what it is pressed, and its screen in CSS pixels. */
const hold = ({ isFinger = true, isUpright = true, wide = 360, high = 800 } = {}) => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: (!query.includes("pointer: coarse") || isFinger) && (!query.includes("orientation: portrait") || isUpright) }));
    vi.stubGlobal("screen", { width: wide, height: high, orientation: { lock } });
};
const loose = vi.fn();
beforeEach(() => {
    lock.mockReset().mockResolvedValue(undefined);
    loose.mockReset();
    process.on("unhandledRejection", loose);
});
afterEach(() => {
    process.off("unhandledRejection", loose);
    vi.unstubAllGlobals();
});

it("asks for the turn as the page starts on a phone held upright", () => {
    hold();
    void turnEarly();
    expect(lock.mock.calls).toEqual([["landscape"]]);
});

it.each([
    ["a phone that lies sideways already", { isUpright: false, wide: 800, high: 360 }],
    ["a tablet held upright", { wide: 768, high: 1024 }],
    ["a small tablet held upright", { wide: 600, high: 960 }],
    ["a laptop with a touch screen", { isFinger: false, isUpright: false, wide: 1366, high: 768 }],
    ["a computer whose window is tall", { isFinger: false, wide: 1080, high: 1920 }],
    ["a small screen under a mouse", { isFinger: false }],
])("leaves %s as it was", (_, held) => {
    hold(held);
    void turnEarly();
    expect(lock).not.toHaveBeenCalled();
});

it.each<[string, () => Promise<void>]>([
    ["refuses", () => Promise.reject(new DOMException("not filled", "SecurityError"))],
    ["throws", () => {
        throw new TypeError("no lock here");
    }],
])("says nothing where the browser %s", async (_, answer) => {
    hold();
    //  A plain function: vi.fn answers a refusal itself, so a loose one would never show.
    let asked = 0;
    vi.stubGlobal("screen", { width: 360, height: 800, orientation: { lock: () => (asked++, answer()) } });
    const from = performance.now();
    await turnEarly();
    //  Nothing to wait for: the game starts as it always did.
    expect(performance.now() - from).toBeLessThan(400);
    await askWide();
    await new Promise((done) => setTimeout(done, 10));
    expect([asked, loose.mock.calls.length]).toEqual([2, 0]);
});

it.each([
    ["no lock, as on an iPhone", { width: 390, height: 844, orientation: {} }],
    ["no word of how it is held", { width: 390, height: 844 }],
])("says nothing where the browser has %s", async (_, screen) => {
    hold();
    vi.stubGlobal("screen", screen);
    const from = performance.now();
    await turnEarly();
    expect(performance.now() - from).toBeLessThan(400);
});

it("holds the game's heavy start back until the phone has turned and drawn itself wide", async () => {
    hold();
    let isOver = false;
    const turning = turnEarly().then(() => (isOver = true));
    await new Promise((done) => setTimeout(done, 150));
    expect(isOver).toBe(false);
    hold({ isUpright: false, wide: 800, high: 360 });
    await turning;
    expect(isOver).toBe(true);
});

it.each<[string, () => Promise<void>]>([
    ["never turns", () => Promise.resolve()],
    ["never answers", () => new Promise(() => {})],
])("starts the game all the same on a phone that %s", async (_, answer) => {
    hold();
    lock.mockImplementation(answer);
    const from = performance.now();
    await turnEarly();
    expect(performance.now() - from).toBeLessThan(2000);
});

it("turns before the game's page is drawn", async () => {
    hold();
    const order: string[] = [];
    lock.mockImplementation(async () => {
        await new Promise((done) => setTimeout(done, 50));
        order.push("turn");
        hold({ isUpright: false, wide: 800, high: 360 });
    });
    vi.doMock("@spawnite/engine", () => ({ createGameRoot: () => ({ render: () => order.push("page") }) }));
    vi.doMock("../src/app/app", () => ({ app: null }));
    await import("../src/main");
    expect(order).toEqual(["turn", "page"]);
    vi.doUnmock("@spawnite/engine");
    vi.doUnmock("../src/app/app");
});
