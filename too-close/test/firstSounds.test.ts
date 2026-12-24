import { afterEach, expect, it, vi } from "vitest";

/** What waits for the loading screen to go. */
const waiting: (() => void)[] = [];
vi.mock("@spawnite/engine", async (load) => ({ ...(await load<object>()), runAfterLoadingScreen: (call: () => void) => (waiting.push(call), () => {}) }));
const { openHorns } = await import("./webAudio");
const { Mix } = await import("../src/views/sound/mix");

afterEach(() => void vi.unstubAllGlobals());

it("asks for the horn, the wind and the count with the page, and for all the rest after the loading screen", () => {
    const { sound } = openHorns();
    const asked: { name: string; priority?: string }[] = [];
    vi.stubGlobal("fetch", (address: string, { priority }: RequestInit) => {
        asked.push({ name: /([^/]+)\.ogg/.exec(address)![1]!, priority });
        return new Promise(() => {});
    });
    const mix = new Mix({ context: sound } as unknown as AudioNode, false);
    mix.loadCues();
    const kindsOf = (list: typeof asked) => [...new Set(list.map(({ name }) => name.split("-")[0]))];
    const first = asked.splice(0);
    expect(kindsOf(first)).toEqual(expect.arrayContaining(["hornstart", "hornhold", "hornend", "wind", "count", "go", "ignition", "launch"]));
    //  None of them waits behind the page's pictures.
    expect(first.every(({ priority }) => priority !== "low")).toBe(true);
    waiting.splice(0).forEach((call) => call());
    //  A boost's own come first of the rest.
    expect(kindsOf(asked).slice(0, 4).sort()).toEqual(["jet", "overrun", "sputter", "vent"]);
    const all = Object.keys(import.meta.glob("../src/assets/sounds/*.ogg")).map((path) => /([^/]+)\.ogg/.exec(path)![1]);
    expect([...first, ...asked].map(({ name }) => name).sort()).toEqual(all.sort());
});
