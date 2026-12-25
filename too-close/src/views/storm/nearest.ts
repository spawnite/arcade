import { shown } from "../scene";
import { canBeMany, storms } from "./storms";

//  The land is drawn by the two storms nearest to the eye, whatever a round has: what a third does to a field is too far
//  off to see, so four cost the land what two do.

/** Metres farther off a storm counts that is not there at all: what it does to the land sets in as it comes. */
export const unborn = 400;
/** Metres by which the third must be farther than the second for the second to count whole. */
const clearlySecond = 60;

export interface Seen {
    x: number;
    z: number;
    /** How much of it there is, 0 to 1. */
    share: number;
}

/** Two places, each with the storm in it by its number, or -1, and how much of it counts, 0 to 1. */
export interface Slot {
    own: number;
    weight: number;
}

/** Puts the two nearest into `slots`. One that stays keeps its place, so nothing that goes round it changes storm, and one
 *  that another takes the place of counted for nothing by then: the land never jumps. A storm alone is always in the first. */
export function placeNearest(storms: readonly Seen[], eye: { x: number; z: number }, slots: readonly [Slot, Slot]) {
    const seen = storms
        .map(({ x, z, share }, own) => ({ own, share, away: Math.hypot(x - eye.x, z - eye.z) + (1 - share) * unborn }))
        .filter(({ share }) => share > 0)
        .sort((a, b) => a.away - b.away);
    const third = seen[2]?.away ?? Infinity;
    const picked = seen.slice(0, 2);
    const [first, second] = slots;
    if (picked.length === 2 && (second.own === picked[0]!.own || first.own === picked[1]!.own)) picked.reverse();
    for (const [at, slot] of slots.entries()) {
        const one = picked[at];
        slot.own = one?.own ?? -1;
        const clear = one ? Math.min(1, Math.max(0, (third - one.away) / clearlySecond)) : 0;
        slot.weight = one ? one.share * clear * clear * (3 - 2 * clear) : 0;
    }
}

/** The storm the sky, the air and the ground go by first: the round's own, so the picture never jumps to another. A page
 *  that draws one alone, as every page does until the programs for more are built, has the one its truck is on, or a
 *  truck would be thrown by a storm nobody sees. */
export const readFirst = () => (canBeMany && storms.areReady ? 0 : shown.on);

/** The places of this picture's two. */
export const slots: [Slot, Slot] = [{ own: 0, weight: 1 }, { own: -1, weight: 0 }];
export const stepNearest = (storms: readonly Seen[], eye: { x: number; z: number }) => {
    if (canBeMany) placeNearest(storms, eye, slots);
    else slots[0].own = readFirst();
};
