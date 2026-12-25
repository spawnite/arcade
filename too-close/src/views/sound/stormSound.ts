import type { StormNews } from "../../storm/news";

export type StormCue = "rift" | "touchdown" | "confluence";

function recent(age: number) {
    return age >= 0 && age < 0.65;
}

/** Catch a missed picture without replaying a warning on a late join.
 * At most one split per round, so a clock correction can't repeat a cue.
 * A storm that stood there from the start was never announced, and never lands. */
export function readStormCue(frame: StormNews, heard?: StormCue): StormCue | undefined {
    if (heard === "confluence") return;
    if (frame.joinedAge !== null && frame.joinedAge >= 0)
        return recent(frame.joinedAge) ? "confluence" : undefined;
    if (heard === "touchdown") return;
    const other = frame.storms[1];
    if (other && other.age >= 0) return frame.announced && recent(other.age) ? "touchdown" : undefined;
    if (!heard && frame.announced && recent(frame.announced.age)) return "rift";
}

/** Both winds spend one storm's power. Squaring the relative proximity
 * keeps the far one audible in the middle and quiet beside the near one. */
export function readWindMix(first: number, second: number, age: number, share: number, out: { first: number; second: number }) {
    const u = Math.min(1, Math.max(0, age / 1.1));
    const relative = second / first;
    const ratio = share * u * u * (3 - 2 * u) * relative * relative;
    out.first = 1 / Math.sqrt(1 + ratio * ratio);
    out.second = ratio * out.first;
    return out;
}
