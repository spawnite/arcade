import { readClock } from "../round/calls";

/** The one line over a match that fills. */
export function readWaitWords(wait: { shownAt: number; endsAt: number; missing: number } | undefined, now: number) {
    if (!wait || wait.shownAt === 0) return "";
    if (wait.missing > 0) return "Waiting for players";
    return `Match starts in ${readClock(Math.max(1, Math.ceil(wait.endsAt - now)))}`;
}
