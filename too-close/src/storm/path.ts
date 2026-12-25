//  The storm's path: where the funnel stands at each moment of a round. A
//  pure function of the round's seed and its clock, so the room, every
//  page and every replay hold the same funnel with nothing sent.

import { makePlot, readPlot } from "../world/fields";

/** How many storms there are: a round's seed is a whole number below this. */
export const seeds = 9973;
/** Half the width of the land the storm wanders over, metres. */
export const landHalf = 560;
/** Seconds between two samples of the path. */
const sampleSeconds = 0.1;
/** The longest a path runs, seconds. */
const pathSeconds = 300;

/** One storm of a round, as the round's record holds it. No row ever changes, and one that is
 *  added turns no storm before the clock it joins at: a page never has to take back a path. */
export interface StormRow {
    /** The middle of the land it wanders over, and how far it goes from there, metres. */
    x: number;
    z: number;
    reach: number;
    /** The storm's clock as it touches down: 0 for one the round opens with. */
    from: number;
    /** The storm before it in the list that it turns for and joins, or -1, and the clock it turns at. */
    into: number;
    joinsAt: number;
    /** Which of its own ways it goes, as the room found it: a page that hears of it mid-round walks that one alone and
     *  does not look for it in the middle of the chase. -1 or nothing where whoever reads the row looks for itself. */
    way?: number;
    /** Seconds it stands where it touched down before it goes its way. */
    rests?: number;
}
/** What every storm of a round follows from: its record has both. */
export interface StormPlan {
    readonly seed: number;
    readonly storms: readonly Readonly<StormRow>[];
}

/** The storm that has the whole land to itself. */
export const loneStorm: StormRow = { x: 0, z: 0, reach: landHalf, from: 0, into: -1, joinsAt: 0, way: -1, rests: 0 };

const onlyStorm: readonly StormRow[] = [loneStorm];

/** A record's storms as everything reads them: the rows up to the first that is no storm, for a later one may join by its
 *  place in the list, and with none the one storm of a round. A good list comes back as it is. */
export function cleanStorms(rows: unknown): readonly Readonly<StormRow>[] {
    if (!Array.isArray(rows)) return onlyStorm;
    const bad = rows.findIndex((row: StormRow | null | undefined, index) => {
        if (!row || !Number.isInteger(row.into) || row.into < -1 || row.into >= index) return true;
        if (row.way !== undefined && !(Number.isInteger(row.way) && row.way >= -1 && row.way < tries)) return true;
        return ![row.x, row.z, row.reach, row.from, row.joinsAt, row.rests ?? 0].every(Number.isFinite) || row.reach <= 0 || row.from < 0 || row.joinsAt < 0 || (row.rests ?? 0) < 0;
    });
    if (bad < 0 && rows.length > 0) return rows;
    return bad > 0 ? rows.slice(0, bad) : onlyStorm;
}

export interface StormMoment {
    /** False before it touches down, and once it is part of another. */
    isUp: boolean;
    /** Whether another is part of it by now. */
    isJoined: boolean;
    x: number;
    z: number;
    /** Metres a second. */
    vx: number;
    vz: number;
    /** Where the funnel's top stands off its foot, metres: it leans the way
     *  it will turn before it turns. */
    leanX: number;
    leanZ: number;
}

function makeRandom(seed: number) {
    let state = (seed * 2654435761) >>> 0 || 1;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
}

interface Path {
    x: Float64Array;
    z: Float64Array;
}

/** Metres up the land from a storm's middle that it touches down. */
export const opensAhead = -40;
/** Two storms this close are one, metres between their middles. */
export const joinedWithin = 30;
/** Metres a second two storms drive at each other. */
const joinSpeed = 22;
/** How much harder a storm pulls that another joined, and how much more it pays, times one alone:
 *  no more of either. The rings where it pays and where it lifts are every storm's. */
export const joined: { pull: number; pay: number } = { pull: 1, pay: 1 };
/** Seconds what is left of a joined storm takes to the other's middle. */
export const closesIn = 2;

interface Walker {
    row: Readonly<StormRow>;
    random: () => number;
    path: Path;
    /** The samples of its path that are written. */
    walked: number;
    x: number;
    z: number;
    heading: number;
    turn: number;
    turnTarget: number;
    speed: number;
    speedTarget: number;
    nextTurnAt: number;
    /** The clock it became part of another, and how far off that one's middle it was. */
    joinedAt: number;
    offX: number;
    offZ: number;
}

const sampleCount = Math.ceil(pathSeconds / sampleSeconds) + 2;

function makeWalker(row: Readonly<StormRow>, seed: number): Walker {
    const random = makeRandom(seed);
    return {
        row,
        random,
        path: { x: new Float64Array(sampleCount), z: new Float64Array(sampleCount) },
        walked: 0,
        x: row.x,
        z: row.z + opensAhead,
        //  Off down the road, away from the cars.
        heading: -Math.PI / 2 + (random() - 0.5) * 0.5,
        turn: 0,
        turnTarget: 0,
        speed: 6,
        speedTarget: 17,
        nextTurnAt: 7,
        joinedAt: Infinity,
        offX: 0,
        offZ: 0,
    };
}

/** Its own way: a new curve every few seconds, and home from the edge of its land. */
function wander(storm: Walker, seconds: number, land: Readonly<StormRow>) {
    const { random } = storm;
    if (seconds >= storm.nextTurnAt) {
        //  A new curve every 5 to 10 s, either way, and a new speed.
        const sharp = 0.11 + random() * 0.2;
        storm.turnTarget = random() < 0.5 ? -sharp : sharp;
        if (random() < 0.25) storm.turnTarget *= 0.15;
        storm.speedTarget = 15.5 + random() * 5.5;
        storm.nextTurnAt = seconds + 5 + random() * 5;
    }
    //  Past 60% of the land it bends home.
    const homeX = land.x - storm.x;
    const homeZ = land.z - storm.z;
    const reach = Math.sqrt(homeX * homeX + homeZ * homeZ) / land.reach;
    if (reach > 0.55) {
        const side = Math.cos(storm.heading) * homeZ - Math.sin(storm.heading) * homeX;
        storm.turnTarget = (side > 0 ? 1 : -1) * 0.38;
        const facing = (Math.cos(storm.heading) * homeX + Math.sin(storm.heading) * homeZ) / (reach * land.reach);
        if (facing > 0.8) storm.turnTarget *= 0.1;
    }
    storm.turn += (storm.turnTarget - storm.turn) * 0.05;
    storm.speed += (storm.speedTarget - storm.speed) * 0.02;
}

/** Seconds after which two that turn for each other turn ever harder: at one pace they could
 *  circle just out of each other's reach for good. */
const turnsWide = 15;

/** Round to the storm it joins, and at it. */
function turnFor(storm: Walker, other: Walker, seconds: number) {
    const most = 0.5 + Math.max(0, seconds - turnsWide) * 0.1;
    const off = Math.atan2(other.z - storm.z, other.x - storm.x) - storm.heading;
    const turn = Math.atan2(Math.sin(off), Math.cos(off));
    storm.turn += (Math.max(-most, Math.min(most, turn)) - storm.turn) * 0.08;
    storm.speed += (joinSpeed - storm.speed) * 0.04;
}

function advance(storm: Walker) {
    storm.heading += storm.turn * sampleSeconds;
    storm.x += Math.cos(storm.heading) * storm.speed * sampleSeconds;
    storm.z += Math.sin(storm.heading) * storm.speed * sampleSeconds;
}

/** The clock a storm goes its way from. */
const readGoes = ({ from, rests = 0 }: Readonly<StormRow>) => from + rests;

const readEnd = (until: number) => Math.min(sampleCount, Math.ceil(until / sampleSeconds) + 1);

/** Walks a storm on to a clock, as if it joined none. */
function walkAlone(storm: Walker, until: number) {
    const { row, path } = storm;
    const end = readEnd(until);
    for (let index = storm.walked; index < end; index++) {
        path.x[index] = storm.x;
        path.z[index] = storm.z;
        const seconds = index * sampleSeconds - readGoes(row);
        if (seconds < 0) continue;
        wander(storm, seconds, row);
        advance(storm);
    }
    storm.walked = Math.max(storm.walked, end);
}

/** The clock a storm turns at for the one it joins, both of them down by then. Infinity where it joins none. */
const readTurn = (storms: StormPlan["storms"], { from, into, joinsAt }: Readonly<StormRow>) => (into < 0 ? Infinity : Math.max(joinsAt, from, storms[into]!.from));

/** Walks these storms through the whole round: each on its own, until it joins. */
function walkTogether(storms: readonly Walker[]) {
    const rows = storms.map(({ row }) => row);
    const turns = new Map(storms.map((storm) => [storm, readTurn(rows, storm.row)]));
    const readTurned = (storm: Walker) => turns.get(storm)!;
    const isJoined = (storm: Walker) => storm.joinedAt < Infinity;
    for (let index = 0; index < sampleCount; index++) {
        const clock = index * sampleSeconds;
        for (const storm of storms) {
            const { row, path } = storm;
            const other = storms[row.into];
            if (other && !isJoined(storm) && clock >= readTurned(storm) && Math.hypot(storm.x - other.x, storm.z - other.z) < joinedWithin) {
                storm.joinedAt = clock;
                storm.offX = storm.x - other.x;
                storm.offZ = storm.z - other.z;
            }
            if (other && isJoined(storm)) {
                //  A car it carries goes on with it, so what is left has a way of its own.
                const left = Math.max(0, 1 - (clock - storm.joinedAt) / closesIn) ** 2;
                storm.x = other.x + storm.offX * left;
                storm.z = other.z + storm.offZ * left;
            }
            path.x[index] = storm.x;
            path.z[index] = storm.z;
        }
        const isTurning = (storm: Walker) => clock >= readTurned(storm) && !isJoined(storm);
        for (const [each, storm] of storms.entries()) {
            const seconds = clock - readGoes(storm.row);
            if (seconds < 0 || isJoined(storm)) continue;
            const joining = isTurning(storm) ? storms[storm.row.into] : storms.find((other) => other.row.into === each && isTurning(other));
            if (joining) turnFor(storm, joining, clock - readTurned(joining.row.into === each ? joining : storm));
            //  Two storms that are one have the land to themselves, unless they are still to join a third.
            else wander(storm, seconds, storms.some((other) => other.row.into === each && isJoined(other)) && storm.row.into < 0 && !storms.some((other) => other.row.into === each && !isJoined(other)) ? loneStorm : storm.row);
        }
        for (const storm of storms) if (clock >= readGoes(storm.row) && !isJoined(storm)) advance(storm);
    }
}

/** Early in a storm's life, and again in its middle, it goes through a farm:
 *  seconds from and to. Nothing shows what it is as a barn coming apart. */
const farmTimes = [
    [13, 32],
    [70, 140],
] as const;
/** Metres two storms keep between them until they turn for each other, and the most they
 *  have between them as they do: from there they are one in about 13 s. */
export const keepsApart = 400;
const turnsWithin = 480;
/** A lone storm looks until its way crosses its farms, about one in twelve does. No seed needs near this many. */
const tries = 2000;
/** One that has others to keep off takes the best of these: it may find none that is good. */
const triesBeside = 150;
const plot = makePlot();
const crossesFarm = (path: Path, from: number, to: number) => {
    for (let index = Math.round(from / sampleSeconds); index < to / sampleSeconds; index += 4)
        if (readPlot(path.x[index] ?? 0, path.z[index] ?? 0, plot).yard > 14) return true;
    return false;
};
const readFar = (one: Path, other: Path, clock: number) => {
    const index = Math.round(clock / sampleSeconds);
    return Math.hypot((one.x[index] ?? 0) - (other.x[index] ?? 0), (one.z[index] ?? 0) - (other.z[index] ?? 0));
};
/** The least a path has between it and the others, metres, from one clock to another. It stops looking at `enough`. */
function readGap(path: Path, others: readonly Path[], from: number, to: number, enough: number) {
    let least = keepsApart;
    for (let index = Math.round(from / sampleSeconds); index < Math.min(sampleCount, to / sampleSeconds) && least > enough; index += 4)
        for (const other of others) least = Math.min(least, readFar(path, other, index * sampleSeconds));
    return least;
}

const seedOf = (seed: number, way: number) => seed + way * 7919;

/** A way is walked alone only for whoever asks where it goes alone: storms that join are walked together. */
function walkWay(row: Readonly<StormRow>, seed: number, way: number): Way {
    let path: Path | undefined;
    const read = () => {
        if (path) return path;
        const walker = makeWalker(row, seedOf(seed, way));
        walkAlone(walker, pathSeconds + 1);
        return (path = walker.path);
    };
    return { way, seed: seedOf(seed, way), read };
}

/** The first of a storm's own ways that keeps off the storms before it and crosses farms, or with none the
 *  best of them. A round waits on this in one step, so no way is walked farther than it is good. */
function findWay(row: Readonly<StormRow>, seed: number, before: readonly Path[]): Way {
    if (row.way !== undefined && row.way >= 0) return walkWay(row, seed, row.way);
    const until = row.into >= 0 ? Math.min(pathSeconds, row.joinsAt) : pathSeconds;
    const goes = readGoes(row);
    const times = farmTimes.filter(([, to]) => goes + to <= until);
    let best = 0;
    let most = -Infinity;
    for (let attempt = 0; attempt < (before.length > 0 ? triesBeside : tries); attempt++) {
        const walker = makeWalker(row, seedOf(seed, attempt));
        let gap = keepsApart;
        //  Not worth a look once it comes nearer than the best so far.
        const enough = Math.min(most, keepsApart - 0.01);
        for (let clock = row.from; before.length > 0 && clock < until && gap > enough; clock += 20) {
            walkAlone(walker, Math.min(until, clock + 20));
            gap = Math.min(gap, readGap(walker.path, before, clock, Math.min(until, clock + 20), enough));
        }
        //  Far off as it turns, it is long on its way.
        const late = row.into >= 0 && gap > enough ? Math.max(0, readFar(walker.path, before[row.into]!, row.joinsAt) - turnsWithin) : 0;
        const isGood =
            gap >= keepsApart &&
            late === 0 &&
            times.every(([from, to]) => {
                walkAlone(walker, goes + to);
                return crossesFarm(walker.path, goes + from, goes + to);
            });
        if (isGood || gap - late > most) {
            most = gap - late;
            best = attempt;
        }
        if (isGood) break;
    }
    return walkWay(row, seed, best);
}

/** One storm's own way, as if it joined none. */
interface Way {
    way: number;
    seed: number;
    read: () => Path;
}

interface Found extends StormPlan {
    ways: Way[];
    paths: Path[];
    joinedAt: number[];
}

/** The rows of one plan that another begins with. */
const countSame = (plan: StormPlan, other: StormPlan) => {
    if (plan.seed !== other.seed) return 0;
    const at = plan.storms.findIndex((row, index) => {
        const same = other.storms[index];
        return !same || row.x !== same.x || row.z !== same.z || row.reach !== same.reach || row.from !== same.from || row.into !== same.into || row.joinsAt !== same.joinsAt || (row.way ?? -1) !== (same.way ?? -1) || (row.rests ?? 0) !== (same.rests ?? 0);
    });
    return at < 0 ? plan.storms.length : at;
};

const seedOfStorm = (seed: number, index: number) => seed + index * 104729;

function findWays({ seed, storms }: StormPlan): Way[] {
    //  Rows that all name their ways are walked at once: the room looked for them before.
    if (storms.every(({ way }) => way !== undefined && way >= 0)) return storms.map((row, index) => walkWay(row, seedOfStorm(seed, index), row.way!));
    //  A storm that is added leaves the ways of those before it as they are, and keeps off where they really go.
    const index = storms.length - 1;
    const before = index > 0 ? readPaths({ seed, storms: storms.slice(0, index) }) : undefined;
    return [...(before?.ways ?? []), findWay(storms[index]!, seedOfStorm(seed, index), before?.paths ?? [])];
}

function findPaths({ seed, storms }: StormPlan): Found {
    const ways = findWays({ seed, storms });
    const kept = { seed, storms: storms.map((row) => ({ ...row })), ways };
    if (!storms.some(({ into }) => into >= 0)) return { ...kept, paths: ways.map(({ read }) => read()), joinedAt: storms.map(() => Infinity) };
    const walked = storms.map((row, each) => makeWalker(row, ways[each]!.seed));
    walkTogether(walked);
    return { ...kept, paths: walked.map(({ path }) => path), joinedAt: walked.map(({ joinedAt }) => joinedAt) };
}

/** The last read stands first: these are asked for many times a step. */
const plans: Found[] = [];
function readPaths(plan: StormPlan): Found {
    const at = plans.findIndex((each) => each.storms.length === plan.storms.length && countSame(each, plan) === plan.storms.length);
    if (at === 0) return plans[0]!;
    const found = at > 0 ? plans.splice(at, 1)[0]! : findPaths(plan);
    plans.unshift(found);
    plans.length = Math.min(plans.length, 8);
    return found;
}

function sample(values: Float64Array, seconds: number) {
    const at = Math.min(
        values.length - 2,
        Math.max(0, seconds / sampleSeconds),
    );
    const index = Math.floor(at);
    const from = values[index] ?? 0;
    const to = values[index + 1] ?? from;
    return from + (to - from) * (at - index);
}

/** How far ahead the funnel's top leans, seconds of its own path. */
const leanSeconds = 1.5;

/** Writes one storm at `seconds` of the round into `into`, up or not: a page
 *  draws it coming down before it is, and a car goes on with one that joined. */
export function readStorm(
    plan: StormPlan,
    storm: number,
    seconds: number,
    into: StormMoment,
): StormMoment {
    const { storms, paths, joinedAt } = readPaths(plan);
    const path = paths[storm];
    if (!path) throw new Error(`The round has no storm ${storm}.`);
    into.isUp = Math.max(0, seconds) >= storms[storm]!.from && seconds < joinedAt[storm]!;
    into.isJoined = storms.some((row, each) => row.into === storm && seconds >= joinedAt[each]!);
    into.x = sample(path.x, seconds);
    into.z = sample(path.z, seconds);
    into.vx = (sample(path.x, seconds + 0.2) - into.x) / 0.2;
    into.vz = (sample(path.z, seconds + 0.2) - into.z) / 0.2;
    into.leanX = (sample(path.x, seconds + leanSeconds) - into.x) * 0.9;
    into.leanZ = (sample(path.z, seconds + leanSeconds) - into.z) * 0.9;
    return into;
}

/** Writes every storm of the round, in the list's order. The first is always up. */
export function readStorms(plan: StormPlan, seconds: number, into: StormMoment[]) {
    for (let storm = 0; storm < plan.storms.length; storm++) readStorm(plan, storm, seconds, (into[storm] ??= makeStormMoment()));
    into.length = plan.storms.length;
    return into;
}

/** The storm's clock as that storm becomes part of another, Infinity where it never does. */
export const readJoin = (plan: StormPlan, storm: number) => readPaths(plan).joinedAt[storm] ?? Infinity;

/** Which of its own ways a storm goes, for its row. */
export const readWay = (plan: StormPlan, storm: number) => readPaths(plan).ways[storm]!.way;

/** Metres between the nearest two storms that are up and not turning for each other, from the clock the last of a plan
 *  touches down until the round `ends`: one that joins sends the two on another way, which can lead through a third. */
export function readClear(plan: StormPlan, ends: number) {
    const { storms, paths, joinedAt } = readPaths(plan);
    const isUp = (storm: number, clock: number) => clock >= storms[storm]!.from && clock < joinedAt[storm]!;
    let least = Infinity;
    for (let clock = storms.at(-1)!.from; clock < Math.min(ends, pathSeconds); clock += 0.5)
        for (const [one, row] of storms.entries())
            for (let other = 0; other < one; other++)
                if (isUp(one, clock) && isUp(other, clock) && !(row.into === other && clock >= readTurn(storms, row))) least = Math.min(least, readFar(paths[one]!, paths[other]!, clock));
    return least;
}

/** The land a storm wanders over. */
export type StormPlace = Pick<StormRow, "x" | "z" | "reach">;
/** When it comes, and which it joins. */
export type StormTimes = Omit<StormRow, keyof StormPlace | "way" | "rests">;

/** Where a storm may come mid-round: small lands by the edge, so that the others have the rest. */
const corners = Array.from({ length: 8 }, (_, index): StormPlace => ({ x: Math.round(Math.cos((index * Math.PI) / 4) * 420), z: Math.round(Math.sin((index * Math.PI) / 4) * 420), reach: 160 }));
/** The corners worth walking: with all eight, 7 rounds of 864 would have had over 10 m more. */
const cornersWalked = 3;

/** The corner for a storm that comes mid-round: the one that keeps it farthest from every storm of the plan, where each really goes,
 *  until the round `ends`. */
export function findPlace({ seed, storms }: StormPlan, times: StormTimes, ends: number): StormPlace {
    const { paths } = readPaths({ seed, storms });
    const until = times.into < 0 ? ends : times.joinsAt;
    const readFree = ({ x, z }: StormPlace) => {
        let least = Infinity;
        for (let index = Math.round(times.from / sampleSeconds); index < Math.min(sampleCount, until / sampleSeconds); index += 4)
            for (const path of paths) least = Math.min(least, Math.hypot(path.x[index]! - x, path.z[index]! - z));
        return least;
    };
    let best = corners[0]!;
    let most = -Infinity;
    for (const { place } of corners.map((place) => ({ place, free: readFree(place) })).sort((a, b) => b.free - a.free).slice(0, cornersWalked)) {
        const clear = readClear({ seed, storms: [...storms, { ...place, ...times }] }, ends);
        if (clear > most) [most, best] = [clear, place];
        if (clear >= keepsApart) break;
    }
    return best;
}

/** A storm a pack can choose: metres from the first as it touches down, a drive of 10 to 15 s, the least between the two
 *  after that, and the most on the average. */
const near = { down: 340, least: 300, mean: 400, reach: 160 };
/** Metres between two middles looked at, and how many of those next to each other are passed over: they fare alike. */
const placeStep = 40;
const placesAlike = 6;

/** Lands for a storm that a pack is to choose or leave, the best first: not far, never too near, and before the first storm
 *  rather than behind it, for there the pack looks. The caller asks which of them is safe. */
export function findNearPlaces(plan: StormPlan, { from, joinsAt }: StormTimes): StormPlace[] {
    const first = makeStormMoment();
    const way: { x: number; z: number }[] = [];
    for (let clock = from; clock <= joinsAt; clock += 1.5) {
        const { x, z } = readStorm(plan, 0, clock, first);
        way.push({ x, z });
    }
    const { x: fromX, z: fromZ, vx, vz } = readStorm(plan, 0, from, first);
    const ahead = Math.atan2(vz, vx);
    const most = landHalf - near.reach / 2;
    const places: (StormPlace & { cost: number })[] = [];
    for (let x = -most; x <= most; x += placeStep)
        for (let z = -most; z <= most; z += placeStep) {
            const [offX, offZ] = [x - fromX, z + opensAhead - fromZ];
            let least = Infinity;
            let sum = 0;
            for (const at of way) {
                const far = Math.hypot(x - at.x, z - at.z);
                least = Math.min(least, far);
                sum += far;
            }
            const turn = Math.atan2(offZ, offX) - ahead;
            const behind = Math.max(0, (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) * 180) / Math.PI - 45);
            const cost = Math.abs(Math.hypot(offX, offZ) - near.down) + 3 * Math.max(0, near.least - least) + 0.5 * Math.max(0, sum / way.length - near.mean) + 3 * behind;
            places.push({ x, z, reach: near.reach, cost });
        }
    return places
        .sort((one, other) => one.cost - other.cost)
        .filter((_, index) => index % placesAlike === 0)
        .map(({ x, z, reach }) => ({ x, z, reach }));
}

/** Which of the storms that are up is nearest to a place. */
export function findNearest(storms: readonly StormMoment[], x: number, z: number) {
    let nearest = 0;
    let least = Infinity;
    for (const [index, storm] of storms.entries()) {
        if (!storm.isUp) continue;
        const far = Math.hypot(storm.x - x, storm.z - z);
        if (far >= least) continue;
        least = far;
        nearest = index;
    }
    return nearest;
}

export function makeStormMoment(): StormMoment {
    return { isUp: true, isJoined: false, x: 0, z: 0, vx: 0, vz: 0, leanX: 0, leanZ: 0 };
}
