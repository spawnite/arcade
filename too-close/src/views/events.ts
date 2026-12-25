import type { CallTone } from "../round/calls";
import type { Prop } from "../world/props";

//  What happens in the chase, told once each as it is drawn: the interface
//  reads it, and a sound hangs on each.

export enum ChaseEvent {
    /** A car heaves over to slam. */
    WindUp = "wind-up",
    /** A slam landed: `by` on `seat`. */
    Slammed = "slammed",
    /** `by` lunged and `seat` answered: `by` goes over. Told once. */
    Clashed = "clashed",
    /** The funnel took `seat`, put in by `by` or -1. */
    Lifted = "lifted",
    Landed = "landed",
    /** `seat` is the closest car now. */
    Lead = "lead",
    /** `seat` sounds its horn. */
    Honked = "honked",
    /** `seat` came to the line in another truck. */
    Changed = "changed",
    /** Something came apart. */
    Broke = "broke",
    /** The round calls a second out: `tone` says which kind. */
    Called = "called",
}

export interface ChaseNote {
    kind: ChaseEvent;
    seat: number;
    by: number;
    /** A whole wall gave way, not a board or two. */
    isWall?: boolean;
    prop?: Prop;
    tone?: CallTone;
    /** Seconds left of the round as it is called. */
    left?: number;
    /** Whether the picture shows it happen. */
    isSeen?: boolean;
}

type Hear = (note: ChaseNote) => void;
const hearers = new Set<Hear>();

export function hear(hearer: Hear) {
    hearers.add(hearer);
    return () => {
        hearers.delete(hearer);
    };
}

export function emit(note: ChaseNote) {
    for (const hearer of hearers) hearer(note);
}
