// @vitest-environment node
import { afterEach, expect, it } from "vitest";
import { royale } from "../src/royale/numbers";
import { compare, drawCrews, LegKind, pickTruck, readCrewOf, readGoOn, readGoOnOf, readOwnAt, readStormOf, readLegAt, readLegs, readMatchEnd, readMiss, pickLand, readRows, readTimes, readTrucks, readWhole, dealPaints } from "../src/royale/rules";
import { lands } from "../src/royale/lands";
import { readClear, readJoin, readStorms } from "../src/storm/path";

const table = { ...royale };
afterEach(() => void Object.assign(royale, table));

/** Luck that is the same each time. */
const luck = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/** The old size: two storms and one cut. */
const small = { storms: [2, 1], roundSeconds: [75, 90] };

it("goes from round to cut to final on the seconds of the table", () => {
    expect(readLegs()).toEqual([
        { kind: LegKind.Round, round: 0, from: 0, to: 90 },
        { kind: LegKind.Cut, round: 0, from: 90, to: 102 },
        { kind: LegKind.Round, round: 1, from: 102, to: 177 },
        { kind: LegKind.Cut, round: 1, from: 177, to: 189 },
        { kind: LegKind.Round, round: 2, from: 189, to: 279 },
    ]);
    expect([readTrucks(), readMatchEnd()]).toEqual([32, 279]);
    expect([0, 89.99, 90, 101.99, 102, 188, 189, 500].map(readLegAt)).toEqual([0, 0, 1, 1, 2, 3, 4, 4]);
    //  Nothing while the trucks drive out to their storms.
    expect([0, 10.9, 11, 74.9, 75, 89.9, 90, 101, 102, 161, 162, 180, 263, 264, 279].map(readTimes)).toEqual([0, 0, 1, 1, 2, 2, 0, 0, 1, 1, 2, 0, 1, 3, 0]);
});

it("joins four storms in pairs, then the two that are left", () => {
    expect(readRows().map(({ into, joinsAt }) => [into, joinsAt])).toEqual([
        [-1, 0],
        [0, 85],
        [0, 172],
        [2, 85],
    ]);
    expect([0, 1].map((round) => readGoOn(round))).toEqual([16, 8]);
    expect([0, 1, 2, 3].map((storm) => [0, 1, 2].map((round) => readStormOf(readRows(), storm, round)))).toEqual([
        [0, 0, 0],
        [1, 0, 0],
        [2, 2, 0],
        [3, 2, 0],
    ]);
});

it("has a truck's own storm go over into the one it joins, at that very moment, and never later than the round", () => {
    const land = pickLand(() => 11);
    const joins = [1, 3, 2].map((storm) => readJoin(land, storm)) as [number, number, number];
    for (const [own, into, at] of [[1, 0, joins[0]], [3, 2, joins[1]], [2, 0, joins[2]], [3, 0, joins[2]]] as const) {
        expect(readOwnAt(land, own, at + 0.01)).toBe(into);
        expect(readOwnAt(land, own, at - 0.01)).not.toBe(into);
    }
    expect([0, 1, 2, 3].map((own) => readOwnAt(land, own, 3))).toEqual([0, 1, 2, 3]);
    //  Two that miss each other are one all the same as the next round begins.
    const late = { ...land, storms: land.storms.map((row, storm) => (storm === 1 ? { ...row, x: -5000 } : row)) };
    expect([readOwnAt(late, 1, 101.9), readOwnAt(late, 1, 102)]).toEqual([readJoin(late, 1) <= 101.9 ? 0 : 1, 0]);
});

it("lets the best four of each storm go on, or the best sixteen of all", () => {
    expect([0, 1].map((round) => readGoOnOf(round))).toEqual([4, 4]);
    expect([0, 1, 2, 3].map((own) => [0, 1, 2].map((round) => readCrewOf(readRows(), own, round)))).toEqual([[0, 0, 0], [1, 0, 0], [2, 2, 0], [3, 2, 0]]);
    royale.pays = "any";
    expect([0, 1].map((round) => readGoOnOf(round))).toEqual([16, 8]);
    expect([0, 1, 2, 3].map((own) => readCrewOf(readRows(), own, 0))).toEqual([0, 0, 0, 0]);
});

it("is a match of two storms, or of more trucks on each, by the table alone", () => {
    for (const [onAStorm, trucks, goOn] of [
        [12, 48, 24],
        [16, 64, 32],
    ] as const) {
        royale.onAStorm = onAStorm;
        expect([readTrucks(), readGoOn(0), readMatchEnd()]).toEqual([trucks, goOn, 279]);
    }
    Object.assign(royale, table, small);
    expect([readTrucks(), readGoOn(0), readMatchEnd()]).toEqual([16, 8, 177]);
    expect(readRows().map(({ into, joinsAt }) => [into, joinsAt])).toEqual([
        [-1, 0],
        [0, 70],
    ]);
});

it("orders by points, then the closer truck, then the one that scored first", () => {
    const at = { seat: 0, points: 5, distance: 30, scoredAt: 9 };
    const order = [{ ...at, seat: 1, distance: 31 }, { ...at, seat: 2 }, { ...at, seat: 3, scoredAt: 8 }, { ...at, seat: 4, points: 6, distance: 99 }, { ...at }].sort(compare);
    expect(order.map(({ seat }) => seat)).toEqual([4, 3, 0, 2, 1]);
});

const strangers = (count: number) => Array.from({ length: count }, () => 1);
it.each([
    ["one", [1]],
    ["two friends", [2]],
    ["five strangers", strangers(5)],
    ["six strangers", strangers(6)],
    ["nine strangers", strangers(9)],
    ["a lobby of eight", [8]],
    ["a lobby of twelve", [12]],
    ["five and one", [5, 1]],
    ["sixteen strangers", strangers(16)],
    ["thirty-two strangers", strangers(32)],
    ["groups that fill it", [12, 8, 7, 5]],
    ["groups that do not fit", [6, 6, 6, 6, 6, 2]],
])("deals %s: a place for each, friends together, nobody alone", (_, groups) => {
    for (let seed = 1; seed < 40; seed++) {
        const crews = drawCrews(groups, luck(seed));
        expect(crews.map(({ length }) => length)).toEqual(groups);
        const all = crews.flat();
        const counts = [0, 1, 2, 3].map((storm) => all.filter((crew) => crew === storm).length);
        expect(Math.max(...counts)).toBeLessThanOrEqual(8);
        if (all.length > 1) expect(counts).not.toContain(1);
        if (all.length < 8) expect(new Set(all).size).toBe(1);
        if (groups.length === 1 && groups[0]! <= 8) expect(new Set(all).size).toBe(1);
        if (groups[0] === 12 && groups.length === 1) expect(counts.sort()).toEqual([0, 0, 6, 6]);
        if (groups.length === 16) expect(counts).toEqual([4, 4, 4, 4]);
        if (groups.length === 32) expect(counts).toEqual([8, 8, 8, 8]);
    }
});

it("gives somebody new the truck nearest the line, with friends first and people next", () => {
    const all = Array.from({ length: 16 }, (_, seat) => ({ seat, storm: Math.floor(seat / 8), points: 100 - (seat % 8) * 10, distance: 30, scoredAt: 1 }));
    royale.onAStorm = 4;
    royale.storms = [2, 1];
    //  Two of the four at each storm go on: the third stands on the line.
    expect(pickTruck(all, all, [{ storm: 1, isFriend: true }])!.seat).toBe(10);
    //  Four of the one list go on: the second truck of each storm stands third and fourth in it.
    royale.pays = "any";
    expect(pickTruck(all, all, [{ storm: 1, isFriend: true }])!.seat).toBe(9);
    expect(pickTruck(all, all, [])!.seat).toBe(2);
    expect(pickTruck(all, all, [{ storm: 1, isFriend: false }])!.seat).toBe(9);
    expect(pickTruck(all, all, [{ storm: 1, isFriend: false }, { storm: 0, isFriend: true }])!.seat).toBe(2);
    expect(pickTruck(all.filter(({ seat }) => seat !== 2), all, [])!.seat).toBe(1);
    expect(pickTruck([], all, [])).toBeUndefined();
});

it("finds storms that are one within the cut, in most ways", () => {
    const missed = Array.from({ length: 40 }, (_, index) => readMiss(index * 211 + 5)).filter((miss) => miss > 0).length;
    expect(missed / 40).toBeLessThan(0.5);
});

const paints = Array.from({ length: 16 }, (_, paint) => paint);
it("paints two storms' trucks apart, as far as the paints go", () => {
    const [here, there] = dealPaints([[3, 15], [4]], 8, paints);
    expect([here!.length, there!.length]).toEqual([6, 7]);
    expect(new Set([3, 15, 4, ...here!, ...there!]).size).toBe(16);
    for (const onAStorm of [12, 16]) {
        const dealt = dealPaints([[3], []], onAStorm, paints);
        expect(new Set([3, ...dealt[0]!]).size).toBe(onAStorm);
        expect(new Set(dealt[1]).size).toBe(onAStorm);
    }
});

it("draws a land that was found before, whose storms keep apart and meet in time, at once", () => {
    expect(new Set(lands.map(([seed]) => seed)).size).toBe(512);
    for (let index = 0; index < lands.length; index += 7) {
        const land = pickLand(() => index);
        expect(readMiss(land.seed, 280, land.storms), `land ${index}`).toBe(0);
        expect(readClear(land, readMatchEnd())).toBeGreaterThanOrEqual(280);
    }
    //  The ways it names are those a search finds.
    const { seed, storms } = pickLand(() => 3);
    for (const clock of [0, 40, 80, 200]) expect(readStorms({ seed, storms }, clock, [])).toEqual(readStorms({ seed, storms: readRows() }, clock, []));
    const began = performance.now();
    for (let index = 100; index < 140; index++) readJoin(pickLand(() => index), 1);
    expect((performance.now() - began) / 40).toBeLessThan(16);
});

it("looks for a land of its own where the table is another one", () => {
    Object.assign(royale, small);
    const roll = luck(5);
    const { seed, storms } = pickLand((below) => Math.floor(roll() * below));
    expect(storms.map(({ way }) => way)).toEqual([undefined, undefined]);
    expect(seed).toBeLessThan(9973);
});

it("makes trucks whole once a cut, after those that are out are gone and before two storms can meet", () => {
    expect([-1, 0, 89.9, 90, 93.4, 93.5, 177, 180.4, 180.5, 279, 500].map(readWhole)).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 2, 2, 2]);
    expect(royale.wholeAfter).toBeGreaterThan(royale.goneAfter);
    expect(royale.wholeAfter).toBeLessThan(royale.joinsWithin[0]);
});
