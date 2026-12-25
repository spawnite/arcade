import { winnerSeconds } from "../../round/roundRecord";

//  Which moment of a round the picture shows, and the dust that lies over every change of it: the picture never flies
//  from one place to another. Pure: watch.ts reads the world for it, chase.ts and hud/Dust.tsx show it.

export enum Moment {
    /** One drives, or stands on the start line. */
    None = "",
    /** Just out, the storm takes my truck; or nobody is left to watch. */
    Out = "out",
    Watching = "watching",
    Winner = "winner",
    /** The final board, over the winner's picture. */
    Board = "board",
}

/** What it follows from, once a picture. */
export interface Now {
    isLined: boolean;
    /** People drive while the match fills. */
    isWarm: boolean;
    isOver: boolean;
    isMatch: boolean;
    isOut: boolean;
    /** The trucks stand where the round begins, and what draws its storms is built. */
    hasPack: boolean;
    /** The seats I may watch, the best first. */
    watchable: readonly number[];
    /** The truck I watch is still there. */
    hasWatched: boolean;
    /** And my own. */
    hasOwn: boolean;
}

/** Seconds: the dust closes, stays, and opens again. */
export const closesFor = 0.13;
const opensFor = 0.24;
const staysFor = 0.05;
/** The longest it stays while they are not there yet. */
const waitsFor = 0.6;
/** Seconds at one I watch that goes out. */
const seenOutFor = 1.8;
/** And at my own as the storm takes it: the room leaves it there a little longer (royale/numbers.ts, goneAfter). */
export const takenFor = 2.6;

enum Way {
    Clear,
    Closing,
    Closed,
    Opening,
}

export const makeDust = () => ({ way: Way.Clear, age: 0 });
type Dust = ReturnType<typeof makeDust>;

/** How much of the picture it covers, 0 to 1. */
export const readCover = ({ way, age }: Dust) => (way === Way.Clear ? 0 : way === Way.Closing ? Math.min(1, age / closesFor) : way === Way.Closed ? 1 : 1 - Math.min(1, age / opensFor));
export const isLeaving = ({ way }: Dust) => way === Way.Opening;
/** On the way to a truck that is watched the words stay: the match I look at goes on, and the picture alone changes. */
export const isUnderWords = ({ to }: Moments) => to === At.Watched;

/** Whether what is behind it changes now. The picture before has shown it wholly closed: the first of a new place is a long
 *  one, and would hold the dust half across the screen. */
function stepDust(dust: Dust, isReady: boolean, seconds: number) {
    if (dust.way === Way.Clear) return false;
    if (dust.way === Way.Closing && readCover(dust) === 1) {
        dust.way = Way.Closed;
        dust.age = 0;
        return true;
    }
    dust.age += seconds;
    if (dust.way === Way.Closed && dust.age >= staysFor && (isReady || dust.age >= waitsFor)) {
        dust.way = Way.Opening;
        dust.age = 0;
    } else if (dust.way === Way.Opening && dust.age >= opensFor) dust.way = Way.Clear;
    return false;
}

/** The places a picture can be at. */
enum At {
    Nowhere,
    Line,
    Warm,
    Truck,
    Taken,
    Out,
    Watched,
    Winner,
}

export const makeMoments = () => ({
    moment: Moment.None,
    dust: makeDust(),
    at: At.Nowhere,
    /** Seconds there. */
    age: 0,
    /** Where the dust leads. */
    to: At.Nowhere,
    /** The seat that is watched, or -1. */
    watched: -1,
    /** Seconds since that one was no more to be watched. */
    lostFor: 0,
    /** The picture stands still: the room has moved on from what it shows, and no picture has shown the dust closed yet. */
    isHeld: false,
    /** Goes up with every change of place, for a camera to be put down anew. */
    cuts: 0,
});
export type Moments = ReturnType<typeof makeMoments>;

function readWanted(state: Moments, now: Now) {
    if (now.isLined) return At.Line;
    if (now.isWarm) return At.Warm;
    if (now.isOver) return now.isMatch ? At.Winner : At.Truck;
    if (!now.isMatch || !now.isOut) return At.Truck;
    if (now.hasOwn && (state.at === At.Truck || (state.at === At.Taken && state.age < takenFor))) return At.Taken;
    return now.watchable.length > 0 || (state.at === At.Watched && now.hasWatched) ? At.Watched : At.Out;
}

function arrive(state: Moments, now: Now, at: At) {
    if (at === At.Watched) state.watched = now.watchable[0] ?? -1;
    else if (at !== At.Winner) state.watched = -1;
    state.lostFor = 0;
    state.at = state.to = at;
    state.age = 0;
    //  From my truck on the road to the same truck in the wind the camera goes along, and with nobody to watch it stays.
    if (at !== At.Taken && at !== At.Out) state.cuts++;
}

const closeDust = (state: Moments, to: At) => {
    state.to = to;
    state.dust = { way: Way.Closing, age: 0 };
};

export function stepMoments(state: Moments, now: Now, seconds: number) {
    state.age += seconds;
    const isFirst = state.at === At.Nowhere;
    const wanted = readWanted(state, now);
    if (stepDust(state.dust, now.hasPack, seconds)) arrive(state, now, wanted);
    else if (isFirst) {
        arrive(state, now, wanted);
        //  Who opens the page on the board has missed the winner's moment.
        if (wanted === At.Winner) state.age = winnerSeconds;
    } else if (state.dust.way !== Way.Closing) {
        if (wanted !== state.at) {
            if (wanted === At.Out || wanted === At.Taken) arrive(state, now, wanted);
            else closeDust(state, wanted);
        } else if (wanted === At.Watched && !now.watchable.includes(state.watched)) {
            state.lostFor += seconds;
            if (now.watchable.length > 0 && (state.lostFor >= seenOutFor || !now.hasWatched)) closeDust(state, wanted);
        }
    }
    state.isHeld = state.dust.way === Way.Closing && (state.at === At.Line || state.at === At.Warm || state.to === At.Line || (state.to === At.Truck && state.at !== At.Truck));
    state.moment =
        state.at === At.Winner ? (state.age < winnerSeconds ? Moment.Winner : Moment.Board)
        : state.at === At.Watched ? Moment.Watching
        : state.at === At.Out || state.at === At.Taken ? Moment.Out
        : Moment.None;
}

/** The seat after this one among them, or before it, by their numbers and round. */
export function pickNext(seat: number, by: 1 | -1, seats: readonly number[]) {
    const ring = [...seats].sort((a, b) => (a - b) * by);
    return ring.find((each) => (each - seat) * by > 0) ?? ring[0] ?? -1;
}

/** Another one to watch, at once: whoever pressed for it looks for it. */
export function turnWatched(state: Moments, by: 1 | -1, watchable: readonly number[]) {
    if (state.at !== At.Watched) return;
    const next = pickNext(state.watched, by, watchable);
    if (next < 0 || next === state.watched) return;
    state.watched = next;
    state.lostFor = 0;
    state.cuts++;
}
