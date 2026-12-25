// @vitest-environment node
import { expect, it, vi } from "vitest";
import { pickChase } from "../src/bots/think";
import { CarMode, liftRadius, liftSeconds, makeCarState, restControls, stepCar, windRadius } from "../src/car/drive";
import { cleanStorms, findNearest, findPlace, joinedWithin, keepsApart, loneStorm, makeStormMoment, readClear, readJoin, readStorm, readStorms, readWay, type StormMoment, type StormPlan, type StormRow, type StormTimes } from "../src/storm/path";
import { readBreakTimes } from "../src/world/props";

const turnsAt = 75;
/** Two storms from the start, each on its own half of the land, that join after 75 s. */
const pair: StormRow[] = [
    { x: -320, z: 0, reach: 320, from: 0, into: -1, joinsAt: 0 },
    { x: 320, z: 0, reach: 320, from: 0, into: 0, joinsAt: turnsAt },
];
/** The round's one storm, and one that comes at 60 s and joins it from 100 s on. */
const comer: StormRow[] = [loneStorm, { x: 360, z: 360, reach: 300, from: 60, into: 0, joinsAt: 100 }];
const seeds = Array.from({ length: 40 }, (_, index) => index * 31 + 1);
const frame = 1 / 60;
const at = (plan: StormPlan, storm: number, clock: number) => ({ ...readStorm(plan, storm, clock, makeStormMoment()) });
const far = (one: { x: number; z: number }, other: { x: number; z: number }) => Math.hypot(one.x - other.x, one.z - other.z);

it("keeps two storms apart until they turn for each other, and makes them one within half a minute", () => {
    let kept = 0;
    for (const seed of seeds) {
        const plan = { seed, storms: pair };
        let least = Infinity;
        for (let clock = 0; clock < turnsAt; clock += 0.5) least = Math.min(least, far(at(plan, 0, clock), at(plan, 1, clock)));
        if (least >= keepsApart - 5) kept++;
        expect(least).toBeGreaterThan(keepsApart * 0.75);
        const joins = readJoin(plan, 1);
        expect(joins).toBeGreaterThan(turnsAt);
        expect(joins).toBeLessThan(turnsAt + 30);
        const before = readStorms(plan, joins - frame, []);
        expect(before.map(({ isUp, isJoined }) => [isUp, isJoined])).toEqual([[true, false], [true, false]]);
        expect(far(before[0]!, before[1]!)).toBeLessThan(joinedWithin + 5);
        expect(readStorms(plan, joins + frame, []).map(({ isUp, isJoined }) => [isUp, isJoined])).toEqual([[true, true], [false, false]]);
    }
    expect(kept).toBeGreaterThan(seeds.length * 0.9);
});

it("moves no storm by a jump, as it turns, joins and after", () => {
    for (const seed of seeds.slice(0, 12))
        for (const storms of [pair, comer]) {
            const plan = { seed, storms };
            const joins = readJoin(plan, 1);
            for (const storm of [0, 1])
                for (let clock = 0, was = at(plan, storm, 0); clock < 180; clock += frame) {
                    const is = at(plan, storm, clock);
                    //  What is left of one that joined closes on the other, so it goes faster for a moment.
                    expect(far(is, was)).toBeLessThan((storm === 1 && clock > joins ? 55 : 24) * frame);
                    was = is;
                }
        }
});

it("leaves the storms of a round where they are when another is added, until one turns for it", () => {
    for (const seed of seeds) {
        const alone = { seed, storms: [loneStorm] };
        const both = { seed, storms: comer };
        for (let clock = 0; clock <= 98; clock += 0.7) expect(at(both, 0, clock)).toEqual(at(alone, 0, clock));
        expect(at(both, 1, 59.9).isUp).toBe(false);
        expect(at(both, 1, 60.1).isUp).toBe(true);
    }
});

it("gives a page that has just come the same storms as a room that saw each of them added", async () => {
    for (const storms of [[loneStorm], comer]) for (const clock of [0, 80]) readStorms({ seed: 77, storms }, clock, []);
    vi.resetModules();
    const fresh = await import("../src/storm/path");
    for (let clock = 0; clock < 180; clock += 1.3) expect(fresh.readStorms({ seed: 77, storms: comer }, clock, [])).toEqual(readStorms({ seed: 77, storms: comer }, clock, []));
    expect(fresh.readJoin({ seed: 77, storms: comer }, 1)).toBe(readJoin({ seed: 77, storms: comer }, 1));
});

it("leads the storms of a round the same way in a browser whose sines end in another digit", async () => {
    const plans = seeds.slice(0, 8).flatMap((seed) => [pair, comer].map((storms) => ({ seed, storms })));
    const clocks = Array.from({ length: 90 }, (_, index) => index * 2);
    const here = plans.map((plan) => clocks.map((clock) => readStorms(plan, clock, []).map((storm) => ({ ...storm }))));
    vi.resetModules();
    const other = await import("../src/storm/path");
    let calls = 0;
    for (const name of ["sin", "cos", "atan2", "hypot"] as const) {
        const real = Math[name] as (...values: number[]) => number;
        vi.spyOn(Math, name).mockImplementation((...values: number[]) => {
            calls++;
            const is = real(...values);
            return is * (1 + ((Math.abs(Math.trunc(is * 1e9)) % 3) - 1) * Number.EPSILON);
        });
    }
    const there = plans.map((plan) => clocks.map((clock) => other.readStorms(plan, clock, []).map((storm) => ({ ...storm }))));
    vi.restoreAllMocks();
    expect(calls).toBeGreaterThan(1000);
    for (const [plan, moments] of here.entries())
        for (const [clock, storms] of moments.entries())
            for (const [storm, { x, z, isUp }] of storms.entries()) {
                expect(far({ x, z }, there[plan]![clock]![storm]!)).toBeLessThan(0.001);
                expect(there[plan]![clock]![storm]!.isUp).toBe(isUp);
            }
});

it("takes a prop apart at the first storm that reaches it, and with none that is not down yet", () => {
    const both = readBreakTimes({ seed: 5, storms: comer }, 180);
    const alone = readBreakTimes({ seed: 5, storms: [loneStorm] }, 180);
    let more = 0;
    for (const [index, second] of both.entries()) {
        //  Past 100 s the first storm turns, and goes another way than alone.
        if ((alone[index] ?? 0) < 98) expect(second).toBeLessThanOrEqual(alone[index]!);
        if (second < 98 && second < alone[index]!) {
            more++;
            expect(second).toBeGreaterThanOrEqual(60);
        }
    }
    expect(more).toBeGreaterThan(5);
});

const step = (plan: StormPlan, state: ReturnType<typeof makeCarState>, clock: number) => stepCar(state, restControls, { now: clock, plan, stormSeconds: clock, isHeld: false }, frame);

it("pulls a car with every storm that is up, and not with one still to come", () => {
    const plan = { seed: 9, storms: comer };
    const pullAt = (clock: number) => {
        const storm = at(plan, 1, clock);
        const state = makeCarState(storm.x + liftRadius + 8, storm.z, 0);
        step(plan, state, clock);
        return Math.hypot(state.velocity.x, state.velocity.z);
    };
    expect(pullAt(59.5)).toBe(0);
    expect(pullAt(61)).toBeGreaterThan(0.05);
    //  Between two that are about to join, the middle is where they cancel along the line between them.
    const joining = { seed: 9, storms: pair };
    let clock = turnsAt;
    while (far(at(joining, 0, clock), at(joining, 1, clock)) > windRadius) clock += frame;
    const [one, other] = [at(joining, 0, clock), at(joining, 1, clock)];
    const state = makeCarState((one.x + other.x) / 2, (one.z + other.z) / 2, 0);
    step(joining, state, clock);
    const [wayX, wayZ] = [(one.x - other.x) / far(one, other), (one.z - other.z) / far(one, other)];
    expect(Math.abs(state.velocity.x * wayX + state.velocity.z * wayZ)).toBeLessThan(0.002);
});

it.each([
    ["the second storm alone", -20],
    ["one that joins while it has the car", -liftSeconds / 2],
    ["one that has just joined as it lets go", -liftSeconds + 0.1],
])("carries a car round %s with no jump, and throws it clear of every storm", (_, takenAt) => {
    for (const seed of seeds.slice(0, 15)) {
        const plan = { seed, storms: pair };
        const from = readJoin(plan, 1) + takenAt;
        const storm = at(plan, 1, from);
        const other = at(plan, 0, from);
        //  On the far side, so it is the second storm that takes it.
        const off = far(storm, other);
        const state = makeCarState(storm.x + ((storm.x - other.x) / off) * 20, storm.z + ((storm.z - other.z) / off) * 20, 0);
        step(plan, state, from);
        expect(state).toMatchObject({ mode: CarMode.Lifted, liftStorm: 1 });
        let clock = from;
        let was = state.position.clone();
        while (clock < from + 12) {
            clock += frame;
            step(plan, state, clock);
            expect(state.position.distanceTo(was)).toBeLessThan(75 * frame);
            was = state.position.clone();
            if (state.mode === CarMode.Ground) break;
        }
        expect(state.mode).toBe(CarMode.Ground);
        for (const each of readStorms(plan, clock, [])) if (each.isUp) expect(far(each, state.position)).toBeGreaterThan(40);
    }
});

const up = (...are: boolean[]): StormMoment[] => are.map((isUp) => ({ ...makeStormMoment(), isUp }));
it.each<[string, number, boolean, number[], StormMoment[], number]>([
    ["stays with one storm", 0, false, [8], up(true), 0],
    ["goes to a storm nobody chases", 0, false, [8, 0], up(true, true), 1],
    ["stays where the other has one car fewer", 0, false, [4, 3], up(true, true), 0],
    ["goes where the other has two fewer", 0, false, [5, 3], up(true, true), 1],
    ["stays where it is paid", 0, true, [8, 0], up(true, true), 0],
    ["does not go to one that is not down", 0, false, [8, 0], up(true, false), 0],
    ["goes to the nearest once its own is part of another", 1, true, [2, 4], up(true, false), 0],
    ["goes to the one with the fewest of three", 0, false, [6, 3, 1], up(true, true, true), 2],
])("a driver %s", (_, chases, isPaid, after, storms, expected) => {
    expect(pickChase(chases, isPaid, after, storms, findNearest(storms, 0, 0))).toBe(expected);
});

/** Metres between the nearest two storms that are up and not on their way to each other, from a clock to the round's end. */
const readNearest = (plan: StormPlan, from: number) => {
    let least = Infinity;
    for (let clock = from; clock < 180; clock += 0.5) {
        const storms = readStorms(plan, clock, []);
        for (const [one, row] of plan.storms.entries())
            for (let other = 0; other < one; other++)
                if (storms[one]!.isUp && storms[other]!.isUp && !(row.into === other && clock >= row.joinsAt)) least = Math.min(least, far(storms[one]!, storms[other]!));
    }
    return least;
};
const apart: StormRow[] = [pair[0]!, { ...pair[1]!, into: -1, joinsAt: 0 }];
const stays = { from: 60, into: -1, joinsAt: 0 };
const joins = { from: 60, into: 0, joinsAt: 100 };

//  The share of rounds that takes each: a mode is built on what nearly every round takes.
it.each<[string, StormRow[], StormTimes[], number]>([
    ["one, and one that stays", [loneStorm], [stays], 1],
    ["one, and one that joins it", [loneStorm], [joins], 1],
    ["two that join, and one that stays", [pair[0]!, { ...pair[1]!, joinsAt: 30 }], [stays], 1],
    ["one, one that stays and one that joins", [loneStorm], [{ ...stays, from: 30 }, joins], 0.9],
    ["two apart, and one that joins the first", apart, [joins], 0.75],
])("tells how near any two storms come before the round is over, with %s", (_, opens, asks, granted) => {
    let safe = 0;
    for (const seed of seeds) {
        let storms = opens;
        for (const ask of asks) storms = [...storms, { ...findPlace({ seed, storms }, ask, 180), ...ask }];
        const clear = readClear({ seed, storms }, 180);
        expect(clear).toBeCloseTo(readNearest({ seed, storms }, 60), 5);
        if (clear >= windRadius * 2) safe++;
    }
    expect(safe).toBeGreaterThanOrEqual(seeds.length * granted);
});

it("turns no storm for one that is not down yet", () => {
    for (const seed of seeds.slice(0, 10)) {
        const plan = { seed, storms: [loneStorm, { x: 420, z: 0, reach: 160, from: 120, into: -1, joinsAt: 0 }, { x: -420, z: 0, reach: 160, from: 45, into: 1, joinsAt: 60 }] };
        for (let clock = 45; clock < 120; clock += 1) expect(readStorms(plan, clock, []).map(({ isUp }) => isUp)).toEqual([true, false, true]);
        expect(readJoin(plan, 2)).toBeGreaterThan(120);
    }
});

it("walks no path past its end for a storm that turns far beyond it", () => {
    const plan = { seed: 5, storms: [loneStorm, { x: 420, z: 0, reach: 160, from: 60, into: 0, joinsAt: 4e9 }] };
    expect(readStorms(plan, 100, []).map(({ isUp }) => isUp)).toEqual([true, true]);
    expect(readClear(plan, Infinity)).toBeLessThan(1000);
});

const good = comer[1]!;
it.each<[string, unknown, StormRow[]]>([
    ["no list", undefined, [loneStorm]],
    ["an empty list", [], [loneStorm]],
    ["a row that is nothing", [null], [loneStorm]],
    ["a row without its numbers", [{}], [loneStorm]],
    ["a first row that joins itself", [{ ...loneStorm, into: 0 }], [loneStorm]],
    ["a second that joins one behind it", [loneStorm, { ...good, into: 2 }, good], [loneStorm]],
    ["a second that joins half a storm", [loneStorm, { ...good, into: 0.5 }], [loneStorm]],
    ["a second that never comes", [loneStorm, { ...good, from: Number.NaN }], [loneStorm]],
    ["a second that never turns", [loneStorm, { ...good, joinsAt: Infinity }], [loneStorm]],
    ["a second on a way nobody could have found", [loneStorm, { ...good, way: 1e9 }], [loneStorm]],
    ["a second on half a way", [loneStorm, { ...good, way: 1.5 }], [loneStorm]],
    ["a second with no land", [loneStorm, { ...good, reach: 0 }], [loneStorm]],
    ["a third that is nothing", [loneStorm, good, null], [loneStorm, good]],
])("reads a record with %s as the storms before it, or the one of today", (_, storms, expected) => {
    expect(cleanStorms(storms)).toEqual(expected);
});

it("reads a good record as it is, with nothing copied", () => {
    for (const storms of [[loneStorm], comer, pair]) expect(cleanStorms(storms)).toBe(storms);
});

it("joins every storm of three, which could circle just out of each other's reach for good", () => {
    const storms = [pair[0]!, { ...pair[1]!, joinsAt: 90 }];
    const ask = { from: 25, into: 0, joinsAt: 75 };
    for (const seed of [1281505947, 1535767908, 789465403]) {
        const plan = { seed, storms: [...storms, { ...findPlace({ seed, storms }, ask, 180), ...ask }] };
        for (const storm of [1, 2]) expect(readJoin(plan, storm)).toBeLessThan(plan.storms[storm]!.joinsAt + 35);
    }
});

it("walks the way the room wrote down just as it found it, and does not look for one", () => {
    for (const seed of seeds.slice(0, 12)) {
        const found = { seed, storms: comer };
        const told = { seed, storms: [comer[0]!, { ...comer[1]!, way: readWay(found, 1) }] };
        for (const storm of [0, 1]) for (let clock = 0; clock < 180; clock += 0.7) expect(at(told, storm, clock)).toEqual(at(found, storm, clock));
        expect(readJoin(told, 1)).toBe(readJoin(found, 1));
    }
    //  Another way is another storm: nothing is read from the list of ways but the number.
    const seed = seeds[0]!;
    const next = { seed, storms: [comer[0]!, { ...comer[1]!, way: readWay({ seed, storms: comer }, 1) + 1 }] };
    expect(far(at(next, 1, 80), at({ seed, storms: comer }, 1, 80))).toBeGreaterThan(1);
});
