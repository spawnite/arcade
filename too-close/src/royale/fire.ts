import { makeStormMoment, readJoin, readStorm, type StormPlan } from "../storm/path";

//  The storm of the last round burns, and so does the ground it went over: a strip behind its foot where a truck is slow
//  and earns nothing. The room and every page work it out from the storm's path and the clock, so nothing of it is sent,
//  and what is drawn as burning is what slows.

export const fire = {
    /** Off, the last round is as plain as the first. */
    isOn: true,
    /** Metres to each side of where the foot went. */
    half: 9,
    /** Seconds after the foot that a spot catches, and goes out: it begins under the storm's own middle, where nobody sees it begin. */
    catches: 0,
    ends: 6,
    /** Metres a second a truck does in it at the most, and how fast it comes down to that. */
    topSpeed: 13,
    slows: 14,
};

/** The storm's clock from which its last storm burns: as the last two become one. */
export function readLit(plan: StormPlan) {
    if (!fire.isOn || plan.storms.length < 2) return Infinity;
    return Math.max(...plan.storms.map(({ into }, storm) => (into < 0 ? 0 : readJoin(plan, storm))));
}

/** Seconds a storm takes to grow after a join. */
const growsFor = 2.5;
/** How many times a storm grew by a clock, with part of the last time while it still grows: once for each that joined it. */
export function readGrowth(plan: StormPlan, storm: number, clock: number) {
    let grown = 0;
    for (const [other, { into }] of plan.storms.entries()) {
        if (into !== storm) continue;
        const share = Math.min(1, Math.max(0, (clock - readJoin(plan, other)) / growsFor));
        grown += share * share * (3 - 2 * share);
    }
    return grown;
}

/** Where the foot went while the ground there still burns, the oldest first. */
export interface Trail {
    count: number;
    x: number[];
    z: number[];
    /** Seconds since the foot was there. */
    age: number[];
}
export const makeTrail = (): Trail => ({ count: 0, x: [], z: [], age: [] });

/** Seconds of the storm's clock between two points: 4 m of a way that bends by centimeters in that. */
const every = 0.25;
/** The most points a trail has. */
export const mostPoints = Math.ceil((fire.ends - fire.catches) / every) + 2;
const foot = makeStormMoment();

/** Writes the strip that burns at a clock into `into`: none of it before the last storm is lit. */
export function readTrail(plan: StormPlan, clock: number, into: Trail): Trail {
    into.count = 0;
    const from = Math.max(readLit(plan), clock - fire.ends);
    const to = clock - fire.catches;
    if (!(to > from)) return into;
    const last = plan.storms.findIndex((row) => row.into < 0);
    const put = (at: number) => {
        readStorm(plan, last, at, foot);
        into.x[into.count] = foot.x;
        into.z[into.count] = foot.z;
        into.age[into.count++] = clock - at;
    };
    put(from);
    for (let step = Math.floor(from / every) + 1; step * every < to; step++) put(step * every);
    put(to);
    return into;
}

/** Seconds that a spot has burned, or -1 where nothing burns. */
export function readBurn({ count, x: xs, z: zs, age }: Trail, x: number, z: number) {
    //  The youngest pass counts, where the way crosses itself.
    for (let index = count - 1; index > 0; index--) {
        const [ax, az] = [xs[index - 1]!, zs[index - 1]!];
        const [alongX, alongZ] = [xs[index]! - ax, zs[index]! - az];
        const long = alongX * alongX + alongZ * alongZ;
        const share = long > 0 ? Math.min(1, Math.max(0, ((x - ax) * alongX + (z - az) * alongZ) / long)) : 0;
        const [offX, offZ] = [x - ax - alongX * share, z - az - alongZ * share];
        if (offX * offX + offZ * offZ <= fire.half * fire.half) return age[index - 1]! + (age[index]! - age[index - 1]!) * share - fire.catches;
    }
    return -1;
}

/** How far round from straight behind the storm a truck this near its middle is clear of the strip, radians: 0 before it burns. */
export const readClearOf = ({ count }: Trail, metres: number) => (count > 1 ? Math.asin(Math.min(1, (fire.half + 5) / metres)) : 0);
