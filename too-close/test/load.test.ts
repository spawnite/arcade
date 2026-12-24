// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { stalledSeconds, readFile } from "../src/views/load/file";

/** What the next worker does with its messages. */
let act: (worker: FakeWorker, message: [number, string, unknown[]]) => void = () => {};
const made: FakeWorker[] = [];
class FakeWorker {
    onmessage?: (event: { data: unknown[] }) => void;
    onerror?: (event: { message: string }) => void;
    onmessageerror?: () => void;
    isEnded = false;
    asked = 0;
    constructor() {
        made.push(this);
    }
    postMessage(message: [number, string, unknown[]]) {
        this.asked++;
        act(this, message);
    }
    terminate() {
        this.isEnded = true;
    }
}
vi.mock("../src/views/load/load.worker?worker&inline", () => ({ default: FakeWorker }));
const doJob = vi.hoisted(() => vi.fn(async (name: string) => `${name} by the page`));
vi.mock("../src/views/load/work", () => ({ doJob }));

let startJob: (name: "noise" | "fields" | "leaves") => Promise<unknown>;
let silentSeconds: number;
beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("Worker", FakeWorker);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.resetModules();
    made.length = 0;
    const jobs = await import("../src/views/load/jobs");
    startJob = jobs.startJob as unknown as typeof startJob;
    silentSeconds = jobs.silentSeconds;
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    doJob.mockClear();
});

it("takes a worker's answer, and ends it once nothing is left", async () => {
    act = (worker, [id, name]) => queueMicrotask(() => worker.onmessage?.({ data: [id, `${name} by the worker`] }));
    expect(await Promise.all([startJob("noise"), startJob("fields")])).toEqual(["noise by the worker", "fields by the worker"]);
    expect(made).toHaveLength(1);
    expect(made[0]!.isEnded).toBe(true);
    await vi.advanceTimersByTimeAsync(silentSeconds * 2000);
    expect(doJob).not.toHaveBeenCalled();
});

it("does the work on the page when a worker stays silent", async () => {
    act = () => {};
    const both = Promise.all([startJob("noise"), startJob("fields")]);
    await vi.advanceTimersByTimeAsync(silentSeconds * 1000 - 10);
    expect(made[0]!.isEnded).toBe(false);
    await vi.advanceTimersByTimeAsync(20);
    expect(await both).toEqual(["noise by the page", "fields by the page"]);
    expect(made[0]!.isEnded).toBe(true);
    //  What comes after does not wait for another one.
    expect(await startJob("leaves")).toBe("leaves by the page");
    expect(made).toHaveLength(1);
});

it("does not take a new question for a sign of life", async () => {
    act = () => {};
    const first = startJob("noise");
    await vi.advanceTimersByTimeAsync(silentSeconds * 900);
    const second = startJob("fields");
    await vi.advanceTimersByTimeAsync(silentSeconds * 110);
    expect(await Promise.all([first, second])).toEqual(["noise by the page", "fields by the page"]);
});

it("counts the silence from the last answer", async () => {
    const ids: number[] = [];
    act = (_, [id]) => void ids.push(id);
    const [first, second] = [startJob("noise"), startJob("fields")];
    await vi.advanceTimersByTimeAsync(silentSeconds * 900);
    made[0]!.onmessage?.({ data: [ids[0], "first"] });
    expect(await first).toBe("first");
    await vi.advanceTimersByTimeAsync(silentSeconds * 900);
    made[0]!.onmessage?.({ data: [ids[1], "second"] });
    expect(await second).toBe("second");
    expect(doJob).not.toHaveBeenCalled();
});

const failing: [string, typeof act][] = [
    ["says it could not", (worker, [id]) => queueMicrotask(() => worker.onmessage?.({ data: [id, undefined, "no canvas"] }))],
    ["sends an error", (worker) => queueMicrotask(() => worker.onerror?.({ message: "refused" }))],
    ["sends an answer that cannot be read", (worker) => queueMicrotask(() => worker.onmessageerror?.())],
    [
        "cannot take the message",
        () => {
            throw new Error("DataCloneError");
        },
    ],
];
for (const [what, does] of failing)
    it(`does the work on the page at once when a worker ${what}`, async () => {
        act = does;
        expect(await startJob("leaves")).toBe("leaves by the page");
        expect(made[0]!.isEnded).toBe(true);
    });

it("does the work on the page when no worker starts", async () => {
    vi.doMock("../src/views/load/load.worker?worker&inline", () => ({
        default: class {
            constructor() {
                throw new Error("SecurityError");
            }
        },
    }));
    vi.resetModules();
    const jobs = await import("../src/views/load/jobs");
    expect(await jobs.startJob("noise")).toBe("noise by the page");
    vi.doMock("../src/views/load/load.worker?worker&inline", () => ({ default: FakeWorker }));
});

/** An answer in parts, each after so many seconds: a line that goes dead and comes back. */
const answer = (parts: [seconds: number, bytes: number[]][], signal?: AbortSignal | null) =>
    new Response(
        new ReadableStream<Uint8Array>({
            async start(to) {
                signal?.addEventListener("abort", () => to.error(signal.reason));
                for (const [seconds, bytes] of parts) {
                    await new Promise((done) => setTimeout(done, seconds * 1000));
                    if (signal?.aborted) return;
                    to.enqueue(new Uint8Array(bytes));
                }
                to.close();
            },
        }),
    );
/** Answers each request in turn with the next of `answers`, and keeps what each asked. */
function serve(...answers: (Parameters<typeof answer>[0] | "fails")[]) {
    const asked: RequestInit[] = [];
    vi.stubGlobal("fetch", async (_: string, options: RequestInit) => {
        const next = answers[asked.push(options) - 1];
        if (!next || next === "fails") throw new TypeError("Failed to fetch");
        return answer(next, options.signal);
    });
    return asked;
}
const never = 1e6;

it("reads a file that comes slowly in one go", async () => {
    const asked = serve([[5, [1]], [7, [2]], [7, [3]]]);
    const file = readFile("a.bin");
    await vi.advanceTimersByTimeAsync(20_000);
    expect([...(await file)!]).toEqual([1, 2, 3]);
    expect(asked).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
});

it("asks a second time for a file that stalls, and takes the one that is whole first", async () => {
    const asked = serve([[0, [1, 2]], [never, [3]]], [[1, [1, 2, 3]]]);
    const file = readFile("a.bin");
    await vi.advanceTimersByTimeAsync((stalledSeconds + 2) * 1000);
    expect([...(await file)!]).toEqual([1, 2, 3]);
    expect(asked).toHaveLength(2);
    //  The browser's store would hold the second until the first is whole.
    expect(asked[1]!.cache).toBe("no-store");
    expect(asked[0]!.signal!.aborted).toBe(true);
});

it("goes on with the first request where the second is slower", async () => {
    serve([[0, [1]], [20, [2]]], [[never, [9]]]);
    const file = readFile("a.bin");
    await vi.advanceTimersByTimeAsync(21_000);
    expect([...(await file)!]).toEqual([1, 2]);
});

it("waits as long as it takes once the first request has failed", async () => {
    serve("fails", [[20, [1]], [20, [2]]]);
    const file = readFile("a.bin");
    await vi.advanceTimersByTimeAsync(41_000);
    expect([...(await file)!]).toEqual([1, 2]);
});

it("gives nothing, and throws nothing, for a file that is not there", async () => {
    serve("fails", "fails");
    expect(await readFile("a.bin")).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
});

it("counts no silence while the page is put away", async () => {
    const page = { hidden: true };
    vi.stubGlobal("document", page);
    act = () => {};
    const noise = startJob("noise");
    await vi.advanceTimersByTimeAsync(silentSeconds * 3000);
    expect(made[0]!.isEnded).toBe(false);
    page.hidden = false;
    await vi.advanceTimersByTimeAsync(silentSeconds * 1000);
    expect(await noise).toBe("noise by the page");
});
