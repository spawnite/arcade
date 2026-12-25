import { cleanStorms, opensAhead, readClear, readJoin, seeds, type StormPlan, type StormRow } from "../storm/path";
import { landKey, lands } from "./lands";
import { royale } from "./numbers";

//  The rules of the match, pure: the room and every page read the same second, storm and place from the round's record.

export enum LegKind {
    /** The storms pay. */
    Round = "round",
    /** Who is in stands, and the storms drive at each other. */
    Cut = "cut",
}

export interface Leg {
    kind: LegKind;
    /** Which round it is, or which one it comes after: from 0. */
    round: number;
    /** On the storm's clock. */
    from: number;
    to: number;
}

/** The match from the storm's first second to its last, in order. */
export function readLegs(): Leg[] {
    const legs: Leg[] = [];
    let from = 0;
    for (const round of royale.storms.keys()) {
        if (round > 0) legs.push({ kind: LegKind.Cut, round: round - 1, from, to: (from += royale.cutSeconds) });
        legs.push({ kind: LegKind.Round, round, from, to: (from += royale.roundSeconds[round]!) });
    }
    return legs;
}

/** How many go on from a round, of the trucks that start at a storm: a page reads that number from the round. */
export const readGoOn = (round: number, onAStorm = royale.onAStorm) => Math.ceil(onAStorm * royale.goOn) * royale.storms[round]!;
/** How many of the trucks that are counted together go on from a round. */
export const readGoOnOf = (round: number, onAStorm = royale.onAStorm) => (royale.pays === "own" ? readGoOn(round, onAStorm) / royale.storms[round]! : readGoOn(round, onAStorm));
export const readTrucks = () => royale.storms[0]! * royale.onAStorm;
export const readMatchEnd = () => readLegs().at(-1)!.to;

/** The leg of a clock: the last one from its end on. */
export function readLegAt(clock: number) {
    const legs = readLegs();
    const at = legs.findIndex(({ to }) => clock < to);
    return at < 0 ? legs.length - 1 : at;
}

/** How often by this clock the trucks have been made whole: once in every cut. */
export const readWhole = (clock: number) => readLegs().filter(({ kind, from }) => kind === LegKind.Cut && clock >= from + royale.wholeAfter).length;

export const isLastLeg = (leg: Leg) => leg.kind === LegKind.Round && leg.round === royale.storms.length - 1;

/** How many times its pace a storm pays at a clock: none in a cut, and none before the trucks are at their storms. */
export function readTimes(clock: number) {
    const leg = readLegs()[readLegAt(clock)]!;
    if (leg.kind === LegKind.Cut || clock >= leg.to || clock < royale.rests) return 0;
    return clock >= leg.to - royale.doubleSeconds ? (royale.lastTimes[leg.round] ?? 2) : 1;
}

/** Homes of the storms, metres. The feet of four are as far from the middle, where every truck starts. */
const homes: Record<number, readonly Pick<StormRow, "x" | "z" | "reach">[]> = {
    1: [{ x: 0, z: 0, reach: 560 }],
    2: [
        { x: -300, z: -opensAhead, reach: 300 },
        { x: 300, z: -opensAhead, reach: 300 },
    ],
    4: [
        { x: -290, z: -250 - opensAhead, reach: 160 },
        { x: 290, z: -250 - opensAhead, reach: 160 },
        { x: -290, z: 250 - opensAhead, reach: 160 },
        { x: 290, z: 250 - opensAhead, reach: 160 },
    ],
};

/** The storms of a match: each joins the neighbor before it, at the cut after the last round it has of its own. */
export function readRows(): StormRow[] {
    const cuts = readLegs().filter(({ kind }) => kind === LegKind.Cut);
    const places = homes[royale.storms[0]!];
    if (!places) throw new Error(`There is no land for ${royale.storms[0]} storms.`);
    return places.map((place, storm) => {
        //  Every second storm joins at the first cut, every second one of the rest at the next.
        const cut = storm === 0 ? undefined : cuts[storm % 2 === 1 ? 0 : 1];
        const row = { ...place, from: 0, rests: royale.rests };
        return cut ? { ...row, into: storm & (storm - 1), joinsAt: cut.from - royale.turnsBefore } : { ...row, into: -1, joinsAt: 0 };
    });
}

/** How well a match's storms go: 0 where each two become one within their cut, else the seconds they miss it by. */
export function readMiss(seed: number, keepsOff = apart, storms: StormPlan["storms"] = readRows()) {
    const [early, late] = royale.joinsWithin;
    let miss = 0;
    for (const [storm, { into, joinsAt }] of storms.entries()) {
        if (into < 0) continue;
        const after = readJoin({ seed, storms }, storm) - (joinsAt + royale.turnsBefore);
        miss = Math.max(miss, early - after, after - late);
    }
    //  Two that stay two never have a truck in the wind of both.
    return storms.length > 2 && readClear({ seed, storms }, readMatchEnd()) < keepsOff ? miss + 1000 : miss;
}
const apart = 230;

/** What the lands that were found before belong to. */
export const readLandKey = () => `${readRows().map((row) => Object.values(row).join(" "))},${readMatchEnd()},${royale.joinsWithin}`;

/** The seed and the storms of a match: one of those found before, for a search takes many steps' time. A table with none
 *  of its own looks at a few seeds here and takes the best. */
export function pickLand(draw: (below: number) => number): StormPlan {
    const storms = readRows();
    if (readLandKey() === landKey) {
        const [seed, ...ways] = lands[draw(lands.length)]!;
        return { seed: seed!, storms: storms.map((row, storm) => ({ ...row, way: ways[storm]! })) };
    }
    let best = draw(seeds);
    let least = readMiss(best);
    for (let tried = 1; least > 0 && tried < royale.waysTried; tried++) {
        const seed = draw(seeds);
        const miss = readMiss(seed);
        if (miss < least) [best, least] = [seed, miss];
    }
    return { seed: best, storms };
}

/** The storm of a round that one of the list is by then, whether or not the two are one yet. */
export function readStormOf(rows: readonly Readonly<StormRow>[], storm: number, round: number) {
    const from = readLegs().find((leg) => leg.kind === LegKind.Round && leg.round === round)!.from;
    const clean = cleanStorms(rows);
    //  A row's storm always joins one before it.
    while (clean[storm]!.into >= 0 && clean[storm]!.joinsAt < from) storm = clean[storm]!.into;
    return storm;
}

/** The storm that pays a truck at a clock, from the one it was given: that one until it is part of another, then the
 *  other, and in a round never one that was to join before it. */
export function readOwnAt(plan: StormPlan, own: number, clock: number) {
    let storm = readStormOf(plan.storms, own, readLegs()[readLegAt(clock)]!.round);
    while (clock >= readJoin(plan, storm)) storm = plan.storms[storm]!.into;
    return storm;
}

/** The trucks a truck is counted with in a round, by a number each such group has: those of its own storm, or everybody. */
export const readCrewOf = (rows: readonly Readonly<StormRow>[], own: number, round: number) => (royale.pays === "any" ? 0 : own >= 0 && own < rows.length ? readStormOf(rows, own, round) : -1);

/** A truck's row on the board. */
export interface Runner {
    seat: number;
    points: number;
    distance: number;
    /** The game second it was first paid in this round. */
    scoredAt: number;
}

/** The board's order: the most points, then the closer truck, then the one that scored first. */
export const compare = (a: Runner, b: Runner) => b.points - a.points || a.distance - b.distance || a.scoredAt - b.scoredAt || a.seat - b.seat;

/** Before a truck was paid at all. */
export const neverScored = 1e6;

/** Deals people over the storms, a place in the list for each. Friends stay together as far as a storm holds them, a larger group
 *  goes in even halves, and few people meet at few storms. */
export function drawCrews(groups: readonly number[], random: () => number): number[][] {
    const [storms, most] = [royale.storms[0]!, royale.onAStorm];
    const people = groups.reduce((sum, size) => sum + size, 0);
    const counts = Array.from({ length: storms }, () => 0);
    const used = Math.min(storms, Math.max(Math.ceil(people / most), Math.floor(people / royale.peopleAtAStorm)));
    //  Which storms is luck.
    const order = shuffle(counts.map((_, storm) => storm), random);
    const parts = groups.flatMap((size, group) => {
        const pieces = Math.max(1, Math.ceil(size / most));
        return Array.from({ length: pieces }, (_, piece) => ({ group, size: Math.floor(size / pieces) + (piece < size % pieces ? 1 : 0) }));
    });
    const dealt: { group: number; storm: number }[] = [];
    for (const part of parts.sort((a, b) => b.size - a.size)) {
        const isBeyond = (storm: number) => Number(order.indexOf(storm) >= used);
        const free = order.filter((storm) => counts[storm]! + part.size <= most).sort((a, b) => isBeyond(a) - isBeyond(b) || counts[a]! - counts[b]!);
        //  Groups that fit nowhere whole go where there is room, one by one.
        for (let left = part.size; left > 0; ) {
            const storm = free[0] ?? order.filter((each) => counts[each]! < most).sort((a, b) => counts[a]! - counts[b]!)[0];
            if (storm === undefined) break;
            const going = free[0] === undefined ? 1 : left;
            counts[storm]! += going;
            left -= going;
            for (let each = 0; each < going; each++) dealt.push({ group: part.group, storm });
        }
    }
    const alone = counts.indexOf(1);
    const company = counts.findIndex((count, storm) => storm !== alone && count > 0 && count < most);
    if (alone >= 0 && company >= 0) dealt.find(({ storm }) => storm === alone)!.storm = company;
    return groups.map((_, group) => dealt.filter((each) => each.group === group).map(({ storm }) => storm));
}

export function shuffle<T>(items: readonly T[], random: () => number): T[] {
    const left = [...items];
    return items.map(() => left.splice(Math.floor(random() * left.length), 1)[0]!);
}

/** A computer driver's truck that somebody new may take, by the storm it is at. */
export interface Offer extends Runner {
    storm: number;
}

/** The truck for somebody new: at the storm of their friends, else where people are and fewest of them, and there the
 *  one nearest the line between in and out. */
export function pickTruck<T extends Offer>(offers: readonly T[], all: readonly Offer[], people: readonly { storm: number; isFriend: boolean }[]): T | undefined {
    const count = (storm: number, isFriend: boolean) => people.filter((each) => each.storm === storm && (each.isFriend || !isFriend)).length;
    const storms = [...new Set(offers.map(({ storm }) => storm))];
    const storm = storms.sort((a, b) => count(b, true) - count(a, true) || Number(count(b, false) > 0) - Number(count(a, false) > 0) || count(a, false) - count(b, false) || a - b)[0];
    const placeOf = (offer: Offer) => all.filter((each) => (royale.pays === "any" || each.storm === offer.storm) && compare(each, offer) < 0).length;
    const line = readGoOnOf(0);
    return offers.filter((offer) => offer.storm === storm).sort((a, b) => Math.abs(placeOf(a) - line) - Math.abs(placeOf(b) - line) || a.seat - b.seat)[0];
}

/** Paints for the computer drivers of trucks that meet first: `worn` has each storm's people's. No two of one storm wear
 *  the same as far as the paints go, no two of storms that join next while there are enough for both, and none of them
 *  a person's while another is free. A truck keeps its paint to the match's end, so the final can have two alike. */
export function dealPaints(worn: readonly (readonly number[])[], onAStorm: number, all: readonly number[]): number[][] {
    let left = all.filter((paint) => !worn.some((each) => each.includes(paint)));
    return worn.map((people) =>
        Array.from({ length: onAStorm - people.length }, () => 0).reduce<number[]>((dealt) => {
            const isFree = (paint: number) => !people.includes(paint) && !dealt.includes(paint);
            if (!left.some(isFree)) left = all.filter((paint) => isFree(paint) && !worn.some((each) => each.includes(paint)));
            if (left.length === 0) left = all.filter(isFree);
            const paint = left.find(isFree) ?? all[dealt.length % all.length]!;
            left = left.filter((each) => each !== paint);
            return [...dealt, paint];
        }, []),
    );
}
