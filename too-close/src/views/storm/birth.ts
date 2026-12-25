import { meetsAt } from "./join";

//  How the last storm catches fire, by the seconds since the last two joined: the day darkens as they close, and in the instant they meet
//  the blow lights it, a tongue thrown up from its foot, and from that the glow that stays climbs. Numbers alone, so any look of the glow can follow them.

/** Metres up that the blow throws the first tongue. */
const thrown = 32;
/** Metres up that the glow gets, and the seconds it takes from the blow: slow at first, since the wall up there is still two storms' that
 *  wind into one, and a light in it would hang there in long stripes. */
export const glowTop = 155;
const climbsIn = 3.6;

export const birth = {
    /** How dark and heavy the day is before it, 0 to 1. */
    hush: 0,
    /** The light deep in its foot, 0 to 1: up with the blow, slowly gone, and only once, since a flicker can harm who sees it. */
    pulse: 0,
    /** How strong the glow is that stays, 0 to 1. */
    glow: 0,
    /** The flame in its foot that the blow leaves, 0 to 1: it stands till the climbing fire is one, so what caught never goes out. */
    foot: 0,
    /** Metres up the storm it has got. */
    height: 0,
    /** Metres out over the land that its light has run. */
    reach: 0,
};

const smooth = (from: number, to: number, value: number) => {
    const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
    return share * share * (3 - 2 * share);
};
const beat = (age: number) => smooth(0, 0.14, age) * Math.exp(-1.7 * Math.max(0, age - 0.14));

export function stepBirth(since: number) {
    const age = since - meetsAt;
    birth.hush = smooth(-0.2, meetsAt, since) * (1 - smooth(0, 1.2, age));
    birth.pulse = beat(age);
    birth.glow = 0.45 * smooth(0, 0.16, age) + 0.55 * smooth(0.3, climbsIn, age);
    const up = Math.min(1, Math.max(0, age / climbsIn));
    birth.foot = smooth(0.05, 0.3, age) * (1 - smooth(1.3, 2.6, age));
    //  The tongue holds till the climb has come up to it.
    birth.height = thrown * smooth(0, 0.3, age) * (1 - up) + glowTop * (0.15 * up + 0.85 * up * up);
    birth.reach = age < 0 ? 0 : 50 + 160 * smooth(0, 0.7, age);
}
