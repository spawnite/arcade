import { isPageLoaded, PlayerTrait, readMatch, readPlayerId, readPlayers, readTrait, Role, type AuthoritativeStep } from "@spawnite/engine/core";
import { gatherSeconds, othersSeconds } from "./roundRecord";

/** Whom a quick match waits for: the people it began with, so one the queue sends
 *  later never holds the start. With all of those gone, whoever is here. */
export function pickFirst(here: readonly string[], groups: readonly { members: readonly { playerId: string; isBackfill: boolean }[] }[] | undefined) {
    if (!groups) return here;
    const began = new Set(groups.flatMap(({ members }) => members.filter(({ isBackfill }) => !isBackfill).map(({ playerId }) => playerId)));
    const first = here.filter((id) => began.has(id));
    return first.length > 0 ? first : here;
}

/** Whom the platform sends to a match: everybody it has named for it, but for those it has given up on. */
export function readSent(match: { assembled: { missingPlayerIds?: readonly string[] } | null; groups: readonly { members: readonly { playerId: string }[] }[] } | null | undefined): string[] {
    const isGivenUp = new Set(match?.assembled?.missingPlayerIds);
    return (match?.groups ?? []).flatMap(({ members }) => members.map(({ playerId }) => playerId)).filter((id) => !isGivenUp.has(id));
}

/** Whether a quick match's count begins now. */
export function decideStart({ since, sinceShown, isAssembled, isAllShown }: {
    /** Seconds since its first player came. */
    since: number;
    /** Seconds since the first of their pages showed the road, 0 before one has. */
    sinceShown: number;
    /** The platform waits for nobody else. */
    isAssembled: boolean;
    isAllShown: boolean;
}) {
    return (isAssembled && isAllShown) || sinceShown >= othersSeconds || since >= gatherSeconds;
}

/** How far the people a quick match waits for have come: their seats, and their pages. */
export function readGathered(step: AuthoritativeStep) {
    const match = readMatch(step);
    const people = readPlayers(step.world).filter((player) => readTrait(player, PlayerTrait)?.role !== Role.Bot);
    const first = pickFirst(people.map(readPlayerId), match?.groups);
    const awaited = people.filter((player) => first.includes(readPlayerId(player)));
    const shown = awaited.filter((player) => isPageLoaded(step, player)).length;
    return { isAssembled: !match || match.assembled !== null, isShown: shown > 0, isAllShown: shown === awaited.length };
}
