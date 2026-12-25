/** What a car's brake lamps go by: how hard it slows, in metres a second each second, eased. */
export interface Brakes {
    slowing: number;
    isBraking: boolean;
    /** Seconds the lamps still burn whatever it does: a tap of the brake is seen, not a flicker. */
    held: number;
}

/** Rolling free it slows by 4.5, on the handbrake by about 9 and in a match's fire by 14: only the brake itself, 19, gets past `on`. */
const lamps = { on: 15, off: 6, ease: 10, holds: 0.2 };

/** A rival's speed comes in steps, one for each word of the room, so the rate is eased and the lamps hold between them.
 *  `isDriving` is false in the air and right after a blow, which stop a car with no foot on the brake. */
export function stepBrakes(brakes: Brakes, was: number, speed: number, isDriving: boolean, seconds: number) {
    if (!isDriving) {
        brakes.slowing = 0;
        brakes.isBraking = false;
        brakes.held = 0;
        return;
    }
    const rate = (Math.abs(was) - Math.abs(speed)) / Math.max(seconds, 0.004);
    brakes.slowing += (rate - brakes.slowing) * (1 - Math.exp(-seconds * lamps.ease));
    if (brakes.slowing > lamps.on) brakes.held = lamps.holds;
    else brakes.held -= seconds;
    brakes.isBraking = brakes.held > 0 || (brakes.isBraking && brakes.slowing > lamps.off);
}
