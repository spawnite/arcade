import { mostStorms } from "../../round/roundRecord";
import { drawsSecond } from "../../round/second";
import { isFilm } from "../film";

//  The storms a picture draws beside the round's own, and how finely each is walked through.

const search = new URLSearchParams(typeof location === "object" ? location.search : "");
const takesAsks = !!(import.meta.env as Partial<ImportMetaEnv> | undefined)?.["VITE_ASKS"];
/** Whether a chase of this page brings a second storm, or the speed test may, so what draws and sounds one is made
 *  whatever the lobby is set to. */
const bringsSecond: boolean = drawsSecond || search.has("probe") || (takesAsks && search.has("second"));
/** Whether this page may meet a second storm at all: a phone's too, since it plays the battle royale. The programs hold
 *  what the land needs for one, which is little, since they are made before the lobby is set. The costly rest waits for
 *  `mayCome`. */
//  ponytail: always true. The branches for a page that never could go once no other branch has these files open.
export const canBeMany: boolean = true;

export { mostStorms };

export interface DrawnStorm {
    /** Its own number, 1 and up; the round's own storm is 0. It never changes. */
    own: number;
    x: number;
    z: number;
    leanX: number;
    leanZ: number;
    /** How grown it is, 0 to 1 and over. */
    grown: number;
    /** Its dust, as light it gives back, and how much of it is of that color and not the round's own brown, 0 to 1. */
    dust: [r: number, g: number, b: number, share: number];
}

export const storms: {
    /** Whether more than one may come on this page: from the load on in a public match's room, and from the start of a
     *  match in a lobby's. It never goes back. The costly parts, the sky's program, the veil's and the sounds, are made
     *  only from then on. */
    mayCome: boolean;
    /** Whether the programs that draw more than one are built. Until then the others are not drawn: a round with one
     *  storm keeps its own, plainer ones, and a lobby builds no other (StormViews.tsx). */
    areReady: boolean;
    /** Whether that build failed: the page goes on and draws the round's first storm alone. */
    hasFailed: boolean;
    others: DrawnStorm[];
    /** The dust of the round's own storm: with a share of 0 it is as ever. */
    dust: DrawnStorm["dust"];
    /** Whether one burns: it is drawn by the programs for many, alone too. */
    isBurning: boolean;
    /** How many times each has grown by a joining, by its number. One that has is drawn by the programs for many too. */
    growth: number[];
} = { mayCome: bringsSecond, areReady: false, hasFailed: false, others: [], dust: [0, 0, 0, 0], isBurning: false, growth: [] };
/** Whether this picture is drawn by the programs for more than one storm. */
export const areMany = () => storms.areReady && (storms.others.length > 0 || storms.isBurning || (storms.growth[0] ?? 0) > 0);

/** Whether the programs that draw more than one are built in this picture. They hold the page for a few long pictures, so it
 *  is behind the loading screen, or else behind the dust over the start of a match: at the latest after a second. */
export const mayBuildMany = (hasPlayed: boolean, cover: number, waited: number) => !hasPlayed || cover >= 1 || waited >= 1;

/** Whether they are on their way: the dust over a match's start stays for them, for as long as it stays for the trucks. */
export const isBuildingMany = () => storms.mayCome && !storms.areReady && !storms.hasFailed;

/** Metres from the eye: whole up to the first, lean from the second on. */
export const wholeUntil = 230;
export const leanFrom = 380;
/** How much farther the next one must be for the nearest to be whole wherever it is, in metres. */
const clearlyNearest = 120;

const smooth = (value: number) => {
    const share = Math.min(1, Math.max(0, value));
    return share * share * (3 - 2 * share);
};

/** How finely the storm at `rank` is drawn, 1 whole and 0 lean, from how far off each is, the
 *  nearest first. It never steps: not as one comes near, nor as two change places. */
export function detailOf(aways: readonly number[], rank: number) {
    if (isFilm) return 1;
    const byPlace = smooth((leanFrom - aways[rank]!) / (leanFrom - wholeUntil));
    if (rank > 0) return byPlace;
    return Math.max(byPlace, smooth(((aways[1] ?? Infinity) - aways[0]!) / clearlyNearest));
}
