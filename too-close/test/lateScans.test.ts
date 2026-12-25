import { afterEach, expect, it, vi } from "vitest";

/** What waits for the loading screen to go. */
const waiting: (() => void)[] = [];
vi.mock("@spawnite/engine", async (load) => ({ ...(await load<object>()), runAfterLoadingScreen: (call: () => void) => (waiting.push(call), () => {}) }));
vi.mock("../src/views/phone", () => ({ isPhone: true }));
const startJob = vi.hoisted(() => vi.fn(async (_name: string, _packed: ArrayBuffer, width: number, height: number) => new Uint8ClampedArray(width * height * 4).fill(7)));
vi.mock("../src/views/load/jobs", () => ({ startJob }));
const readScan = vi.hoisted(() => vi.fn(async (_packed: ArrayBuffer, width: number, height: number) => new Uint8ClampedArray(width * height * 4)));
vi.mock("../src/views/land/scanRead", () => ({ readScan }));

afterEach(() => void vi.unstubAllGlobals());

it("reads a phone's late ground on another thread, once the loading screen has gone", async () => {
    const asked: string[] = [];
    //  The engine reads its own page as it loads, so it comes before this one is made up.
    await import("@spawnite/engine");
    vi.stubGlobal("createImageBitmap", () => {});
    vi.stubGlobal("document", {});
    vi.stubGlobal("fetch", async (address: string) => (asked.push(/land-[\w-]+/.exec(address)![0]), { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }));
    await import("../src/views/land/scans");
    await vi.waitFor(() => expect(readScan).toHaveBeenCalledTimes(2));
    expect(asked.splice(0).sort()).toEqual(["land-build", "land-ground-small"]);
    expect(startJob).not.toHaveBeenCalled();
    waiting.splice(0).forEach((call) => call());
    await vi.waitFor(() => expect(startJob).toHaveBeenCalledTimes(2));
    expect(asked.sort()).toEqual(["land-build-detail", "land-ground-detail-small"]);
    expect(startJob.mock.calls.map(([name, , width, height]) => [name, width, height]).sort()).toEqual([["scan", 512, 3072], ["scan", 512, 3584]]);
    expect(readScan).toHaveBeenCalledTimes(2);
});
