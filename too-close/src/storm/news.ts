import { closesIn, readJoin, type StormMoment, type StormPlan } from "./path";

//  What a page tells its player of the round's storms, all of it worked out from the round's record and its
//  clock. So a page that comes late or was away knows how old each piece of news is, and need not tell it again.

/** Seconds before it touches down that a storm is told of, and in which it grows. */
export const toldAhead = 4;
/** Seconds after it touches down that it is still news. */
const staysNews = 4;

export interface StormNews {
    /** Every storm of the round, in its list's order. */
    storms: {
        x: number;
        z: number;
        /** Seconds since it touched down, below 0 before. */
        age: number;
        /** How much of it there is, 0 to 1: it grows before it touches down, and goes as it becomes part of another. */
        share: number;
    }[];
    /** The storm that is coming or just came: where, and seconds since it was told of. */
    announced: { x: number; z: number; age: number } | null;
    /** Seconds since two storms last became one. */
    joinedAge: number | null;
}

export const makeNews = (): StormNews => ({ storms: [], announced: null, joinedAge: null });

/** Writes the news at `clock` into `into`. `moments` are the plan's storms at that clock. */
export function readNews(plan: StormPlan, moments: readonly StormMoment[], clock: number, into: StormNews): StormNews {
    const { storms } = into;
    storms.length = plan.storms.length;
    into.announced = into.joinedAge = null;
    for (let index = 0; index < storms.length; index++) {
        const { x, z } = moments[index]!;
        const { from } = plan.storms[index]!;
        const age = clock - from;
        const since = clock - readJoin(plan, index);
        const storm = (storms[index] ??= { x, z, age, share: 0 });
        storm.x = x;
        storm.z = z;
        storm.age = age;
        //  The one a round opens with is there from the first picture on.
        const grown = from > 0 ? Math.max(0, Math.min(1, 1 + age / toldAhead)) : 1;
        storm.share = since > 0 ? Math.max(0, 1 - since / closesIn) : grown;
        if (from > 0 && age >= -toldAhead && age < staysNews) into.announced = { x, z, age: age + toldAhead };
        if (since >= 0) into.joinedAge = Math.min(since, into.joinedAge ?? Infinity);
    }
    return into;
}
