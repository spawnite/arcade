import { afterEach, expect, it, vi } from "vitest";
import { readLit } from "../src/royale/fire";
import { pickLand } from "../src/royale/rules";
import { readJoin, readStorms } from "../src/storm/path";
import { stepMeeting } from "../src/views/effects/meeting";
import { shown } from "../src/views/scene";
import { stormUniforms } from "../src/views/storm/atmosphere";
import { meetsAt } from "../src/views/storm/join";

const flies = vi.hoisted(() => ({ puff: vi.fn(), spark: vi.fn() }));
vi.mock("../src/views/effects/particles", async (load) => ({ ...(await load<object>()), ...flies }));

const kept = { plan: shown.plan, stormClock: shown.stormClock, isMatch: shown.isMatch, storms: shown.storms };
afterEach(() => void Object.assign(shown, kept));

const plan = pickLand(() => 11);
const lit = readLit(plan);
const debris = { tear: vi.fn(), flush: vi.fn() } as unknown as Parameters<typeof stepMeeting>[0];
/** What flew while the clock ran from one moment to another. */
const run = (from: number, to: number, step = 1 / 60) => {
    vi.clearAllMocks();
    for (let stormClock = from; stormClock <= to; stormClock += step) {
        Object.assign(shown, { plan, stormClock, isMatch: true, storms: readStorms(plan, stormClock, []) });
        const { x, z } = shown.storms[plan.storms.findIndex(({ into }) => into < 0)]!;
        stormUniforms.eye.value.set(x + 60, 4, z);
        stepMeeting(debris);
    }
    return [flies.puff.mock.calls.length > 0, vi.mocked(debris.tear).mock.calls.length > 0, flies.spark.mock.calls.length > 0];
};

it("throws the ground out and strikes sparks as the last two meet, and not a moment before", () => {
    expect(run(lit - 1, lit + meetsAt - 0.02)).toEqual([false, false, false]);
    expect(run(lit + meetsAt - 0.05, lit + meetsAt + 1)).toEqual([true, true, true]);
    expect(run(lit + meetsAt + 1.1, lit + meetsAt + 3)).toEqual([false, false, false]);
});

it("throws nothing for a page that comes in after", () => {
    expect(run(lit - 1, lit + 4, 5)).toEqual([false, false, false]);
});

it("strikes no fire before the last two", () => {
    const first = Math.min(...plan.storms.map(({ into }, own) => (into < 0 ? Infinity : readJoin(plan, own))));
    if (first < lit) expect(run(first, first + 2)[2]).toBe(false);
});
