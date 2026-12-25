import { readySeconds, RoundPhase, stormSeconds } from "./roundRecord";

/** What the round calls out in the middle of the picture, each with its sound. */
export enum CallTone {
    /** The seconds before the storm. */
    Count = "count",
    /** The storm begins. */
    Go = "go",
    /** To one who comes while a round runs, as the storm comes into view. */
    Joined = "joined",
    /** A minute left, and half of one. */
    Left = "left",
    /** Another storm comes down in a few seconds. */
    Another = "another",
    /** The last ten seconds, one by one. */
    Last = "last",
}

export interface Call {
    tone: CallTone;
    words: string;
}

/** The seconds left that are called out. */
export const callsAt = [60, 30] as const;
/** How long such a call stands, and the start's word. */
const leftStands = 1.8;
const goStands = 0.9;
const joinedStands = 3;
const anotherStands = 3;
export const lastSeconds = 10;

export const readClock = (left: number) => `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, "0")}`;

/** The call that stands now. `until` is seconds to the storm's start, below 0 once it blows,
 *  `came` the seconds that were left as this page came into a storm under way, and `told` the
 *  seconds since another storm was told of. */
export function readCall(phase: string, until: number, came = Infinity, told = Infinity): Call | undefined {
    if (phase === RoundPhase.Ready)
        return until > 0 && until <= readySeconds ? { tone: CallTone.Count, words: String(Math.ceil(until)) } : undefined;
    if (phase !== RoundPhase.Storm) return undefined;
    if (-until < goStands) return { tone: CallTone.Go, words: "Go" };
    const left = stormSeconds + until;
    if (left <= 0) return undefined;
    if (left <= lastSeconds) return { tone: CallTone.Last, words: String(Math.ceil(left)) };
    if (left > came - joinedStands && left <= came) return { tone: CallTone.Joined, words: `Round running, ${readClock(left)} left` };
    if (told < anotherStands) return { tone: CallTone.Another, words: "Another tornado" };
    //  One line at a time: a call that began under that one is not taken up.
    for (const at of callsAt) if (at <= came - joinedStands && left <= at && left > at - leftStands) return { tone: CallTone.Left, words: `${at} seconds` };
    return undefined;
}
