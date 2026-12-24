import {
    createQuery,
    defineTrait,
    findEntity,
    readControlled,
    readEach,
    readLocalPlayer,
    Reach,
    type World,
} from "@spawnite/engine/core";
import { score } from "./leader";

export enum RoundPhase {
    /** The cars wait on the road, engines on. */
    Ready = "ready",
    Storm = "storm",
    Over = "over",
}

/** The start line, where the group stands between its rounds. */
export enum Line {
    /** Nobody stands on it: the count runs, the storm or the board. */
    Off = "off",
    /** Until somebody presses Start. */
    Waiting = "waiting",
    /** The next round comes by itself: no room of the game does this now. */
    Next = "next",
}

/** The lobby's way to a storm with whoever comes. */
export enum QuickState {
    /** This room has none. */
    None = "none",
    Open = "open",
    /** Pressed, and not answered yet. */
    Asking = "asking",
    Searching = "searching",
    /** A match took the search: its room starts, then the platform moves
     *  everybody there. */
    Found = "found",
    /** Cancel pressed, and not answered yet. */
    Stopping = "stopping",
    /** The last search could not start, or ended without a match. */
    Failed = "failed",
}

/** From the press until the storm's room has everybody, or the way back. */
export const isQueued = (quick: string) =>
    quick === QuickState.Asking || quick === QuickState.Searching || quick === QuickState.Found || quick === QuickState.Stopping;

/** Where a driver goes from a quick match's final board. */
export enum After {
    /** Not chosen: the board's own seconds decide. */
    None = "none",
    /** Another match pressed, and not answered yet. */
    Asking = "asking",
    Searching = "searching",
    /** The platform is about to move them. */
    Found = "found",
    /** Back to the lobby they came from. */
    Home = "home",
    /** That way did not open: the driver chooses again, and nothing goes by itself. */
    Refused = "refused",
}

/** The count, 5 to 1. */
export const readySeconds = 5;
/** The longest a quick match waits for its players and their pages. */
export const gatherSeconds = 25;
/** Once one page shows the road, the longest it waits for the others. With the
 *  count after it, about one in seven of those who come together is not there as
 *  the storm begins: an estimate from 18 matches of version 8. */
export const othersSeconds = 10;
/** Between two rounds, the count in it. */
export const lineSeconds = 10;
export const stormSeconds = 180;
/** The final board, before everybody goes back to the lobby. */
export const overSeconds = 12;
/** What a second as the closest car is worth, at the least. */
export const pointsPerSecond = 50;
/** The nearer the funnel, the more a reading pays: metres, and times how
 *  much. */
export const paceSteps = [
    { within: 28, times: 3 },
    { within: 36, times: 2 },
] as const;
/** Judged on the whole metres the driver is shown. */
export const readPaceStep = (distance: number) => paceSteps.find((step) => Math.round(distance) <= step.within)?.times ?? 1;
/** Points a second for the closest car, this far off. */
export const readPace = (distance: number) => pointsPerSecond * readPaceStep(distance);

/** The round: every page works out the storm from its seed and its start. */
export const RoundTrait = defineTrait(
    "round",
    {
        seed: 1,
        phase: RoundPhase.Ready as string,
        line: Line.Off as string,
        /** The seat that alone may press Start, or -1 where anybody may. */
        starter: -1,
        /** Computer drivers take the open cars. A private lobby may do without. */
        hasDrivers: true,
        /** A room whose rounds start by themselves, with whoever came. */
        isQuick: false,
        quick: QuickState.None as string,
        /** The game second the group began its search, or a quick match's
         *  first player came. */
        searchedAt: 0,
        /** The game second the first page showed a quick match's road, 0 while none does. */
        shownAt: 0,
        /** The game second `quick` last changed. */
        quickAt: 0,
        /** The platform's list has held this search. */
        isListed: false,
        /** The game second the storm's own clock starts from. */
        startedAt: 0,
        /** The game second this phase began. */
        phaseAt: 0,
        /** The seat of the closest car, or -1. */
        leader: -1,
        /** The game second that car took the reading. */
        leaderAt: 0,
        /** The seats paid behind it, or -1, and since when. */
        second: -1,
        secondAt: 0,
        third: -1,
        thirdAt: 0,
        /** Metres from the funnel's middle to the closest car. */
        leaderDistance: 0,
        /** The seat that won the last round. */
        winner: -1,
    },
    { reach: Reach.Everyone },
);

/** A car's standing in the round. */
export const StandingTrait = defineTrait(
    "standing",
    {
        seat: 0,
        name: "",
        /** Won as the closest car. */
        points: 0,
        /** Metres from the funnel. */
        distance: 999,
        throws: 0,
        /** What it wears, by their places in car/items.ts. No two trucks share a paint. */
        paint: 0,
        body: 0,
        /** False for a computer driver. */
        isPerson: true,
        after: After.None as string,
        /** The game second of that. */
        afterAt: 0,
    },
    { reach: Reach.Everyone },
);

/** The seats that are paid now, the closest first. */
export const readPaid = (round: { leader: number; second: number; third: number }) =>
    [round.leader, round.second, round.third].slice(0, score.shares.length);

export const roundQuery = createQuery(RoundTrait);

export function findRound(world: World) {
    return findEntity(world, roundQuery);
}

export const standings = createQuery(StandingTrait);

/** This page's own standing, or nothing before it has a truck. */
export function readMyCar(world: World) {
    const player = readLocalPlayer(world);
    return player ? readControlled(world, player, StandingTrait)[0] : undefined;
}

export const readMyStanding = (world: World) => readMyCar(world)?.get(StandingTrait);

/** The paint of this page's own truck, or -1 before it has one. */
export const readMyPaint = (world: World) => readMyStanding(world)?.paint ?? -1;

export function readFreeSeat(world: World) {
    const taken = new Set<number>();
    readEach(world, standings, ([standing]) => {
        taken.add(standing.seat);
    });
    let seat = 0;
    while (taken.has(seat)) seat++;
    return seat;
}

/** Where a seat waits for the storm: side by side across the road, noses
 *  toward it, the first seats in the middle. */
export function readSlot(seat: number) {
    const side = seat % 2 === 0 ? -1 : 1;
    return { x: side * (2.3 + Math.floor(seat / 2) * 4.6), z: 105, yaw: 0 };
}
