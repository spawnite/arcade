import {
    createQuery,
    defineTrait,
    findEntity,
    list,
    readControlled,
    readEach,
    readLocalPlayer,
    Reach,
    type Entity,
    type World,
} from "@spawnite/engine/core";
import { cleanStorms, loneStorm, type StormRow } from "../storm/path";
import { royale } from "../royale/numbers";
import { neverScored, readMatchEnd } from "../royale/rules";
import { score } from "./leader";

export enum RoundPhase {
    /** A public match fills: everybody drives about, no storm is there, and nobody is paid (round/warm.ts). */
    Warm = "warm",
    /** The cars wait on the road, engines on. */
    Ready = "ready",
    Storm = "storm",
    Over = "over",
}

/** What the group plays. */
export enum Mode {
    /** One storm for everybody, and now and then a second. */
    Chase = "chase",
    /** Several storms that become one: the best of each go on (royale/). */
    Royale = "royale",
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

/** Where a lobby goes once nobody of it is in its match any more. */
export enum Next {
    /** On to the match's last second, and then to the lobby. */
    None = "none",
    /** Straight into another match. */
    Match = "match",
    /** To the lobby at once. */
    Lobby = "lobby",
}

/** Where a person goes from a match of the queue, once out of it or at its board. */
export enum After {
    /** Not chosen: the board's own seconds decide. */
    None = "none",
    /** Another match pressed, and a friend here has not chosen yet. */
    Waits = "waits",
    /** The queue is asked, and has not answered yet. */
    Asking = "asking",
    Searching = "searching",
    /** No match came of it: the driver chooses again. */
    Failed = "failed",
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
/** The final board of the chase, before everybody goes back to the lobby. */
export const overSeconds = 12;
/** From the end of a battle royale among strangers to the way back, for whoever presses nothing. */
export const publicBoardSeconds = 60;
/** The same among friends in their own room, who all go back together. */
export const privateBoardSeconds = 20;
/** Into the public board, how long whoever pressed Play again waits for a friend who presses nothing. */
export const friendSeconds = 20;
/** Before it, a battle royale shows its winner. */
export const winnerSeconds = 3;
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

/** The most storms a round may hold, those that joined another with them. */
export const mostStorms = 6;

/** Who one storm pays: the seats, the closest first, -1 for nobody, and the game second each took its place. */
export interface PaidPlaces {
    seats: number[];
    since: number[];
}
export const paysNobody = (): PaidPlaces => ({ seats: score.shares.map(() => -1), since: score.shares.map(() => 0) });

/** The round: every page works out its storms from its seed, their rows and its start. */
export const RoundTrait = defineTrait(
    "round",
    {
        seed: 1,
        /** The first is up all through the round. A storm that comes later is added behind it. Whoever writes them
         *  writes whole metres and tenths of a second: the stream rounds the rest, and a page would walk another way. */
        storms: list((): StormRow => ({ ...loneStorm }), mostStorms),
        phase: RoundPhase.Ready as string,
        mode: Mode.Chase as string,
        /** How far a match of the royale is, by its place in royale/rules.ts, -1 before its trucks are dealt. It only
         *  goes up. */
        leg: -1,
        /** Trucks that start at each storm of the royale, as the room deals them. */
        onAStorm: 0,
        line: Line.Off as string,
        /** The seat that alone may press Start, or -1 where anybody may. */
        starter: -1,
        /** Start waits for a friend's page that still loads (round/loading.ts). */
        isHeldUp: false,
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
        /** Whom each storm pays, in the storms' order. */
        paid: list(paysNobody, mostStorms),
        /** Where whoever may press Start wants to go once no person is left in this match. */
        next: Next.None as string,
        /** The seat of who asked for the lobby. */
        nextBy: -1,
        /** The seat that won the last round. */
        winner: -1,
    },
    { reach: Reach.Everyone },
);

/** What a driver did that brought the group back to its lobby after a match. */
export enum BroughtBack {
    No = "",
    /** Chose the lobby for everybody, as the one who leads. */
    Chose = "chose",
    /** Somebody was ready for the next match, and this one was not. */
    Late = "late",
}

/** A car's standing in the round. */
export const StandingTrait = defineTrait(
    "standing",
    {
        seat: 0,
        name: "",
        /** Won as the closest car. */
        points: 0,
        /** The storm it is on, by its place in the round's list: the one that pays it. */
        storm: 0,
        /** The storm it was given at a match's start, by its place in the list, or -1. It never changes: what that storm is
         *  part of by now is `storm`. */
        own: -1,
        /** Metres from that storm's funnel. */
        distance: 999,
        throws: 0,
        /** What it wears, by their places in car/items.ts. No two trucks of a chase share a paint, and no two people anywhere. */
        paint: 0,
        body: 0,
        /** What stands on its roof: a key of products.ts, or an empty word. */
        look: "",
        /** The shop's truck it is drawn as in place of `body`: a key of products.ts, or an empty word. */
        shell: "",
        /** False for a computer driver. */
        isPerson: true,
        /** Their own page has not drawn the place yet, and says so for a while (round/loading.ts). */
        isLoading: false,
        /** In the royale: it did not go on, and is paid no more. */
        isOut: false,
        /** Its place at the end of the last round it was in, from 1, or 0. */
        place: 0,
        /** The round of the royale it went out after, or -1. */
        outAfter: -1,
        /** Its place among all trucks that were in at the last cut, those that go on first, from 1, or 0. */
        overall: 0,
        /** A number that people who came together share, or -1 for who came alone and for computer drivers. */
        party: -1,
        /** The game second it was first paid in this round. */
        scoredAt: neverScored,
        /** Its driver is ready for the next match. */
        isReady: false,
        /** Its driver was away, and has the truck again it had before. */
        isBack: false,
        /** Its driver is why the group stands in its lobby and in no next match, as the last one ended. */
        broughtBack: BroughtBack.No as string,
        after: After.None as string,
        /** The game second of that. */
        afterAt: 0,
    },
    { reach: Reach.Everyone },
);

/** Seconds that Start waits for friends' pages, in all and for each. After it the match goes on without
 *  them, and they come into it as a latecomer. A maker whose page takes longer gives the start to anybody. */
export const waitsForPage = 15;

/** What the room keeps of a page that loads. */
export const LoadTrait = defineTrait(
    "pageLoad",
    {
        /** The game second the page began to load, 0 while it is up. */
        loadsSince: 0,
        /** The game second its row began to say so. */
        saidAt: 0,
    },
    { reach: Reach.Authority },
);

/** What the room keeps of a start that waits for friends' pages. */
export const HoldTrait = defineTrait(
    "startHold",
    {
        /** The game second the wait began, 0 while there is none. */
        since: 0,
        /** The game second from which nobody is waited for, 0 while somebody is. */
        calmSince: 0,
    },
    { reach: Reach.Authority },
);

export const isRoyale = (round: { readonly mode: string } | undefined) => round?.mode === Mode.Royale;
/** From the end of the match to the way back: the board stands its whole time, after the winner's picture. */
export const readOverSeconds = (round: { readonly mode: string; readonly isQuick: boolean } | undefined) =>
    !isRoyale(round) ? overSeconds : round!.isQuick ? publicBoardSeconds : privateBoardSeconds;
/** Whether a match of the royale runs, from its count to its board. */
export const isMatchOn = (round: { readonly mode: string; readonly line: string } | undefined) => isRoyale(round) && round?.line === Line.Off;
/** Whether a public match waits for more people, who drive about until it starts. */
export const isFilling = (round: { readonly phase: string } | undefined) => round?.phase === RoundPhase.Warm;
/** Whether a driver has the wheel: while a match fills, and in the storm. */
export const canDriveIn = (phase: string | undefined) => phase === RoundPhase.Storm || phase === RoundPhase.Warm;
/** The storm's clock at which a round is over. */
export const readStormEnd = (round: { readonly mode: string } | undefined) => (isRoyale(round) ? readMatchEnd() + royale.endSeconds : stormSeconds);

/** The storm whose paid places a car on this storm competes for: its own. With 0 for every
 *  storm, all cars compete for one three. */
export const readPayer = (storm: number) => storm;

const nobody = paysNobody();
/** The seats a storm pays now, the closest first. */
export const readPaid = (round: { readonly paid: readonly { readonly seats: readonly number[] }[] }, storm: number) => (round.paid[readPayer(storm)] ?? nobody).seats;

export const roundQuery = createQuery(RoundTrait);

export function findRound(world: World) {
    return findEntity(world, roundQuery);
}

const isPaidRow = (row: { readonly seats: unknown; readonly since: unknown } | null | undefined) => Array.isArray(row?.seats) && Array.isArray(row.since);

/** The round's record, and the one way to read it: a row that is no storm, or says of nobody whom it pays, never stops
 *  a room or a page. */
export function readRound(round: Entity | undefined) {
    const record = round?.get(RoundTrait);
    if (!record) return undefined;
    const storms = cleanStorms(record.storms);
    const isPaidGood = Array.isArray(record.paid) && record.paid.every(isPaidRow);
    if (storms === record.storms && isPaidGood) return record;
    const paid: typeof record.paid = isPaidGood ? record.paid : Array.from(record.paid ?? [], (row) => (isPaidRow(row) ? row : paysNobody()));
    return { ...record, storms, paid };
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
