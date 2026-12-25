//  Every message of a match of the royale, by its moment: here and nowhere else. The middle of the picture is one slot and
//  has one of them at a time: matchWords.ts says which and when, chaseHud.ts and OutCard.tsx draw it. `big` is what a
//  driver reads at a glance, and `small` the one thing to know beside it: only for one who is out or at the end. A driver
//  reads one sentence at a time (`readSlot`).

import { royale } from "../royale/numbers";
import { readGoOnOf } from "../royale/rules";

export interface Says {
    big: string;
    small: string;
}

/** What going on is called, everywhere: one makes it. */
export const readNext = (round: number, rounds: number) => (round + 2 >= rounds ? "the final" : `round ${round + 2}`);

export const says = {
    /** The count before the first round. */
    start: { big: "Drive to your tornado", small: "" } as Says,
    /** One comes in while the round runs. */
    cameIn: "You are in",
    tookOver: (place: string) => `You take over ${place} place`,
    cameBack: (place: string) => `Back in ${place} place`,
    tooLate: "Too late for this match. You are in the next",
    /** The last seconds pay more. */
    pays: (times: number, seconds: number) => `Points count ${times > 2 ? "triple" : "double"} for ${seconds} seconds`,
    /** The round is over and I go on, to this one. How many are left stands beside the clock. */
    through: (number: number): Says => ({ big: `You made round ${number}`, small: "" }),
    throughToFinal: { big: "You made the final", small: "" } as Says,
    /** Then the tornadoes join. They touch some seconds later, so it says what comes and not what is. */
    joining: { big: "Tornadoes are merging", small: "" } as Says,
    /** I came to a tornado that pays me nothing: my own mark says where mine is. */
    alien: { big: "No points from this tornado", small: "" } as Says,
    /** I am out. */
    out: (place: string, trucks: number): Says => ({ big: `You finished ${place}`, small: `out of ${trucks} trucks` }),
    outLine: (place: string, trucks: number) => `You finished ${place}${trucks > 0 ? ` of ${trucks}` : ""}`,
    outWhy: (place: string, goOn: number, next: string) => `${place} at your tornado. The top ${goOn} made ${next}.`,
};

/** What a match is about, in one breath, for whoever is on the way into it: of its first round, the only one a newcomer
 *  gets a truck in. The final has nobody go on. */
export const goals = {
    royale: `Stay near your tornado. The top ${readGoOnOf(0)} of ${royale.onAStorm} go on.`,
    chase: "The 3 closest to the tornado score.",
};

/** The one line under the clock, beside my place: the same words all the round. */
export const line = {
    rule: (goOn: number, next: string) => `Top ${goOn} make ${next}`,
    /** In its place, to one who is too far off to score. */
    far: "Get closer to score",
};
