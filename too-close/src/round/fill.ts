import {
    BackfillRefusal,
    BackfillRequestedEvent,
    cancelAllBackfill,
    readBackfill,
    readEvents,
    readGameSeconds,
    readMatch,
    requestBackfill,
    type AuthoritativeStep,
    type World,
} from "@spawnite/engine/core";
import { mostPlayers } from "../room";
import { mostInRoyale, royale } from "../royale/numbers";
import { hasSaidGoodbye } from "./goodbye";
import { rehearsal } from "./maker";
import { findRound, isFilling, isRoyale, Line, readStormEnd, RoundPhase, readRound } from "./roundRecord";

/** With this many seconds left a storm takes nobody new. */
export const stopsAt = 60;
/** Seconds from the platform sending somebody to their page showing the road: whoever is asked for later comes too late
 *  for a truck of the royale. */
export const loadSeconds = 15;
/** Seconds before it asks again after a refusal that may pass, or cancels again. */
const restSeconds = 5;

export enum Fill {
    Ask = "ask",
    Wait = "wait",
    /** Take back what was asked. */
    Cancel = "cancel",
}

/** What a quick match does about its free places now. */
export function decideFill({ isRunning, left, free, isAsked, isResting, isCancelled, stops = stopsAt }: {
    /** A match of the queue, from the moment the platform waits for nobody else
     *  of it until its storm is over, with somebody in it. */
    isRunning: boolean;
    /** Seconds until the storm is over. */
    left: number;
    free: number;
    /** An ask is out. */
    isAsked: boolean;
    /** The last ask was refused, and it is too soon for another. */
    isResting: boolean;
    /** A cancel went out just now: one the platform refuses leaves the ask. */
    isCancelled: boolean;
    /** The seconds left from which it takes nobody new. */
    stops?: number;
}): Fill {
    if (!isRunning || left <= stops) return isAsked && !isCancelled ? Fill.Cancel : Fill.Wait;
    return isAsked || isResting || free < 1 ? Fill.Wait : Fill.Ask;
}

/** Seconds to leave the platform alone after a refusal: Infinity where every
 *  later ask of this match gets the same. */
export function readRest(reason: BackfillRefusal, retryAfterSeconds: number | null): number {
    switch (reason) {
        case BackfillRefusal.NoBackfill:
        case BackfillRefusal.MatchEnded:
        case BackfillRefusal.VersionRetired:
        case BackfillRefusal.MatchSpreadTooWide:
        case BackfillRefusal.InvalidExpiry:
            return Infinity;
        case BackfillRefusal.Flooded:
            return Math.max(restSeconds, retryAfterSeconds ?? 0);
        case BackfillRefusal.Cancelled:
            return 0;
        default:
            return restSeconds;
    }
}

/** The game second a room may ask again. */
const restsUntil = new WeakMap<World, number>();
/** The game second it may cancel again. */
const cancelsFrom = new WeakMap<World, number>();

/** Asks the queue for people from the wait on, so whoever presses Quick play
 *  then drives in this storm, in a computer driver's place. */
export function fillStorm(step: AuthoritativeStep, people: number) {
    const now = readGameSeconds(step);
    for (const { record } of readEvents(step, BackfillRequestedEvent))
        if (record.reason !== null) restsUntil.set(step.world, now + readRest(record.reason, record.retryAfterSeconds));
    const round = readRound(findRound(step.world));
    //  Before the count nobody knows when the storm begins.
    const startsAt = !round || round.line === Line.Waiting || isFilling(round) ? now : round.startedAt;
    const left = Number(rehearsal["TAKE_STORM"] ?? readStormEnd(round)) - (now - startsAt);
    //  People alone hold a place: a computer driver gives way.
    const free = (isRoyale(round) ? mostInRoyale : mostPlayers) - people;
    const stops = isRoyale(round) ? readStormEnd(round) - royale.takesUntil + loadSeconds : stopsAt;
    const next = decideFill({
        isRunning: !!round && round.phase !== RoundPhase.Over && people > 0 && !hasSaidGoodbye(step.world) && !!readMatch(step)?.assembled,
        left,
        free,
        stops,
        isAsked: readBackfill(step) !== null,
        isResting: now < (restsUntil.get(step.world) ?? 0),
        isCancelled: now < (cancelsFrom.get(step.world) ?? 0),
    });
    if (next === Fill.Cancel) {
        cancelAllBackfill(step);
        cancelsFrom.set(step.world, now + restSeconds);
    }
    //  It runs out by itself as it stops taking people.
    else if (next === Fill.Ask) requestBackfill(step, { seats: [{ count: free }], expiresInSeconds: Math.ceil(left - stops) });
}
