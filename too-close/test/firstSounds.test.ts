import { afterEach, expect, it, vi } from "vitest";

/** What waits for the loading screen to go. */
const waiting: (() => void)[] = [];
vi.mock("@spawnite/engine", async (load) => ({ ...(await load<object>()), runAfterLoadingScreen: (call: () => void) => (waiting.push(call), () => {}) }));
const { openHorns } = await import("./webAudio");
const { Mix } = await import("../src/views/sound/mix");
const { storms } = await import("../src/views/storm/storms");

afterEach(() => {
    vi.unstubAllGlobals();
    storms.mayCome = false;
});

function openPage(answer: (name: string) => Promise<unknown>) {
    const { sound } = openHorns();
    Object.assign(sound, { decodeAudioData: async () => ({ duration: 1 }) });
    const asked: { name: string; priority?: string }[] = [];
    vi.stubGlobal("fetch", (address: string, { priority }: RequestInit) => {
        const name = /([^/]+)\.ogg/.exec(address)![1]!;
        asked.push({ name, priority });
        return answer(name);
    });
    vi.stubGlobal("requestIdleCallback", (run: () => void) => setTimeout(run));
    const mix = new Mix({ context: sound } as unknown as AudioNode, false);
    mix.loadCues();
    return { mix, asked, first: asked.splice(0), lift: () => waiting.splice(0).forEach((call) => call()) };
}
const kindOf = (name: string) => name.split("-")[0]!;
const kindsOf = (list: { name: string }[]) => [...new Set(list.map(({ name }) => kindOf(name)))];
const all = Object.keys(import.meta.glob("../src/assets/sounds/*.ogg")).map((path) => /([^/]+)\.ogg/.exec(path)![1]!);
const isIn = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) });

it("asks for the horn, the wind and the count with the page, and for all the rest after the loading screen", async () => {
    const { mix, asked, first, lift } = openPage(isIn);
    expect(kindsOf(first)).toEqual(expect.arrayContaining(["hornstart", "hornhold", "hornend", "wind", "count", "go", "ignition", "launch"]));
    //  None of them waits behind the page's pictures.
    expect(first.every(({ priority }) => priority !== "low")).toBe(true);
    lift();
    //  A second storm's own only once one may come.
    const missing = () => all.filter((name) => ![...first, ...asked].some((each) => each.name === name));
    await vi.waitFor(() => expect([...new Set(missing().map(kindOf))].sort()).toEqual(["confluence", "rift", "satellite", "touchdown"]));
    //  A boost's own come first of the rest.
    expect(kindsOf(asked).slice(0, 4).sort()).toEqual(["jet", "overrun", "sputter", "vent"]);
    //  Then one take of each blow, and only then the rest.
    const next = asked.filter(({ name }) => !["jet", "overrun", "sputter", "vent"].includes(kindOf(name))).slice(0, 7);
    expect(next.map(({ name }) => name).sort()).toEqual(["chassis-1", "clatter-1", "crumple-1", "fragments-1", "land-1", "nose-1", "panel-1"]);
    mix.loadSecond();
    storms.mayCome = true;
    mix.loadSecond();
    await vi.waitFor(() => expect(missing()).toEqual([]));
    expect(new Set(asked.map(({ name }) => name)).size).toBe(asked.length);
});

it("brings the rest a few at a time, what is wanted now first, and goes on past one that fails", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const open: ((answer: unknown) => void)[] = [];
    const { mix, asked, lift } = openPage(() => new Promise((resolve) => void open.push(resolve)));
    open.length = 0;
    lift();
    expect(asked.length).toBe(3);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(asked.length).toBe(3);
    mix.once("wall", { level: 1 });
    open[0]!(await isIn());
    await vi.waitFor(() => expect(asked.length).toBe(4));
    expect(asked[3]!.name).toBe("wall");
    open[1]!({ ok: false, status: 404 });
    await vi.waitFor(() => expect(asked.length).toBe(5));
    expect(said).toHaveBeenCalledTimes(1);
    mix.dispose();
    open[2]!(await isIn());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(asked.length).toBe(5);
    said.mockRestore();
});
