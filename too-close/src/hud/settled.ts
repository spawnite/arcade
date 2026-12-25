import type { Match } from "./match";

//  The match as the board shows it now, for whatever else tells a place: the board stands a moment before its places are
//  read again, and a word beside it that ran ahead would contradict it.

let seat = -1;
let match: Match | undefined;

export const keepSettled = (from: number, now: Match | undefined) => void ((seat = from), (match = now));
/** Nothing where the board is another truck's. */
export const readSettled = (of: number) => (of === seat ? match : undefined);
