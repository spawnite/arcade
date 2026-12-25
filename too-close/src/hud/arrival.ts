import { After, QuickState } from "../round/roundRecord";
import { tripWays } from "../round/tripLine";
import { isOpen } from "../round/way";
import { goals } from "./says";

//  Every move between the lobby and a match opens the page anew, on the engine's loading screen. The page that leaves
//  keeps a note of where it goes, in this tab alone, and public/arrival.js shows it before the new page is painted.

/** What the loading screen says in place of the game's name, its line and the load's phase. */
export interface Arrival {
    title: string;
    /** The mode, and on a line of its own what it is about. The game's own where left out. */
    line?: string;
    label: string;
}

const match = { title: "Match found", label: "Loading your match" };
export const arrivals = {
    royale: { ...match, line: `Battle royale\n${goals.royale}` },
    chase: { ...match, line: `Chase\n${goals.chase}` },
    lobby: { title: "Back to the lobby", label: "Loading the lobby" },
} satisfies Record<string, Arrival>;

/** Where this page's player goes if the page goes now. A search counts: the match can be found and its players moved in
 *  one step, which no page hears of before. */
export function decideArrival({ isQuick, quick, after, isRoyale, homeIn }: {
    /** In a match of the queue, whose people go ways of their own. */
    isQuick: boolean;
    /** The lobby's search. */
    quick: string;
    after: After;
    isRoyale: boolean;
    /** Seconds until the board of such a match sends home whoever chose nothing. */
    homeIn: number;
}): Arrival | undefined {
    const isNext = isQuick
        ? after === After.Asking || after === After.Searching || after === After.Found
        : quick === QuickState.Asking || quick === QuickState.Searching || quick === QuickState.Found;
    if (isNext) return isRoyale ? arrivals.royale : arrivals.chase;
    return isQuick && (after === After.Home || (homeIn <= 1 && isOpen(after))) ? arrivals.lobby : undefined;
}

/** On from the press on Leave: this page's player goes to a lobby of their own, whatever the others search for. */
export const leaving = { isOn: false };
/** On from the press on Lobby after a match until the room answers: it ends a search that may still run. */
export const goingHome = { isOn: false };

/** The press on the way back. The lobby may still stand and take its player in a tenth of a second, so it is kept at once. */
export function keepHome() {
    goingHome.isOn = true;
    keepArrival(arrivals.lobby);
}

/** public/arrival.js reads it by this name. */
const at = "too-close-arrival";

/** Its place among the ways the log tells (round/tripLine.ts), 0 for a page nobody was moved to. */
export const readTripWay = (arrival: Pick<Arrival, "title" | "line"> | undefined) =>
    Math.max(0, tripWays.findIndex((way) => way !== "first" && arrivals[way].title === arrival?.title && (arrivals[way] as Arrival).line === arrival.line));

/** Said again as long as it holds: a note some seconds old is of a move that never came, or of a page that was left. */
export function keepArrival(arrival: Arrival) {
    try {
        sessionStorage.setItem(at, JSON.stringify({ ...arrival, way: readTripWay(arrival), at: Date.now() }));
    } catch {
        //  The next page opens on the game's own words.
    }
}

export function forgetArrival() {
    try {
        sessionStorage.removeItem(at);
    } catch {
        //  Nothing kept.
    }
}

/** What this page's loading screen says since its first picture, with the game's own name and line. */
export function readSaid(): (Arrival & { name: string; tagline: string }) | undefined {
    const said = document.documentElement.dataset["arrival"];
    return said ? JSON.parse(said) : undefined;
}
