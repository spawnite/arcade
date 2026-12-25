import {
    addTrait,
    isPageLoaded,
    readControlled,
    readGameSeconds,
    readPagesLoaded,
    readPlayers,
    setTrait,
    type AuthoritativeStep,
    type Entity,
} from "@spawnite/engine/core";
import { isHeld } from "./maker";
import { HoldTrait, LoadTrait, StandingTrait, waitsForPage } from "./roundRecord";

/** A page that is up within this many seconds never reads as loading. */
export const quickLoad = 1;
/** Seconds the word stays at the least, so that it never blinks. */
export const sayAtLeast = 0.8;
/** Seconds with nobody to wait for, after which the start waits anew for whoever comes next. */
export const calm = 5;

interface Load {
    loadsSince: number;
    saidAt: number;
    isLoading: boolean;
}

export function decideLoading({ loadsSince, saidAt, isLoading }: Load, isLoaded: boolean, now: number): Load {
    const since = isLoaded ? 0 : loadsSince || now;
    const says = isLoaded ? isLoading && now - saidAt < sayAtLeast : isLoading || now - since >= quickLoad;
    return { loadsSince: since, saidAt: says && !isLoading ? now : saidAt, isLoading: says };
}

interface Hold {
    since: number;
    calmSince: number;
}

/** One wait for all the friends together, however they follow each other. */
export function decideHold({ since, calmSince }: Hold, isWaitedFor: boolean, now: number): { hold: Hold; isHeldUp: boolean } {
    if (isWaitedFor) {
        const from = since || now;
        return { hold: { since: from, calmSince: 0 }, isHeldUp: now - from < waitsForPage };
    }
    const from = since && (calmSince || now);
    return { hold: from && now - from < calm ? { since, calmSince: from } : { since: 0, calmSince: 0 }, isHeldUp: false };
}

/** Keeps every person's word of their page, and answers whether Start waits for one. The
 *  maker's own page is not waited for: nobody else may press while they are here. */
export function stepLoading(step: AuthoritativeStep, round: Entity, maker: number) {
    const now = readGameSeconds(step);
    const tooLate = new Set<Entity>(readPagesLoaded(step, { timeoutSeconds: waitsForPage }).timedOutPlayers);
    let isWaitedFor = false;
    for (const player of readPlayers(step.world)) {
        const [car] = readControlled(step.world, player, StandingTrait);
        const standing = car?.get(StandingTrait);
        if (!car || !standing?.isPerson) continue;
        const was = car.get(LoadTrait);
        if (!was) addTrait(step, car, LoadTrait);
        const { loadsSince = 0, saidAt = 0 } = was ?? {};
        const next = decideLoading({ loadsSince, saidAt, isLoading: standing.isLoading }, isPageLoaded(step, player), now);
        if (next.loadsSince !== loadsSince || next.saidAt !== saidAt) setTrait(step, car, LoadTrait, { loadsSince: next.loadsSince, saidAt: next.saidAt });
        if (next.isLoading !== standing.isLoading) setTrait(step, car, StandingTrait, { isLoading: next.isLoading });
        isWaitedFor ||= next.isLoading && !tooLate.has(player) && !isHeld(player) && standing.seat !== maker;
    }
    const was = round.get(HoldTrait);
    if (!was) addTrait(step, round, HoldTrait);
    const { since = 0, calmSince = 0 } = was ?? {};
    const { hold, isHeldUp } = decideHold({ since, calmSince }, isWaitedFor, now);
    if (hold.since !== since || hold.calmSince !== calmSince) setTrait(step, round, HoldTrait, hold);
    return isHeldUp;
}
