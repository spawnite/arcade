import { readGameSeconds, type World } from "@spawnite/engine/core";
import { readClock } from "../round/calls";
import { findRound, isFilling, readRound } from "../round/roundRecord";
import { WarmTrait } from "../round/warm";

/** The one line over a match that fills. */
export function readWaitWords(wait: { shownAt: number; endsAt: number; missing: number } | undefined, now: number) {
    if (!wait || wait.shownAt === 0) return "";
    if (wait.missing > 0) return "Waiting for players";
    return `Match starts in ${readClock(Math.max(1, Math.ceil(wait.endsAt - now)))}`;
}

/** The same of the match on this page, "" while none fills. */
export function readWait(world: World) {
    const entity = findRound(world);
    const round = readRound(entity);
    const wait = entity?.get(WarmTrait);
    return isFilling(round) && wait?.of === round!.phaseAt ? readWaitWords(wait, readGameSeconds(world)) : "";
}
