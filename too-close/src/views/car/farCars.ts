import { CarMode } from "../../car/drive";
import { isPhone } from "../phone";
import type { ShownCar } from "../scene";

//  What a phone leaves out of the trucks that are far off, of the 32 a battle
//  royale can hold: how they ride on their springs is worked out less often.
//  They are carried along by their own way every picture, so none is seen to jump.

/** Whether this page leaves it out: a phone does, and a computer never, not at its lowest level either. */
export const leaves = { out: isPhone };

/** Metres from the lens past which it is so. */
const farFrom = 45;
/** Seconds at the most from one time to the next, and the longest step a truck's springs are given: from 0.095 on the
 *  stiffest of them would shake it (carsView.ts). */
const rarely = 0.06;
export const springs = 0.07;
/** Seconds after a blow in which a truck is always worked out: its marks and sparks count from a single picture. */
const calm = 1.5;

type Rider = Pick<ShownCar, "isMine" | "isOut" | "isBoosting" | "isTumbling" | "mode" | "above" | "shovedAge" | "blowAge" | "struckAge" | "slamAge" | "landedAge" | "wallAge">;

/** Whether nothing happens to a truck but that it drives. */
const isPlain = (car: Rider) =>
    !car.isMine && !car.isOut && !car.isBoosting && !car.isTumbling && car.mode === CarMode.Ground && !(car.above > 0.02) &&
    Math.min(car.shovedAge, car.blowAge, car.struckAge, car.slamAge, car.landedAge, car.wallAge) > calm;

/** Whether a truck may be carried on as it stood, `rested` seconds after it was last worked out. */
export const mayRest = (car: Rider, isSeen: boolean, reach: number, rested: number) => rested < rarely && (!isSeen || reach > farFrom ** 2) && isPlain(car);

/** Metres from the lens to which another truck raises all its dust, and past which it raises none: from there it is a
 *  few dots, and the tornado's own dust lies before it. */
const dusts = { from: 40, to: 110 };
/** Metres behind the lens past which it raises none, for it cannot blow into the picture. */
const behind = 12;
/** The dust all the others raise together, in trucks: the picture holds so many puffs, and more would only take the place of younger ones. */
const mostRaise = 6;
/** The share of its dust that another truck raises, `reach` metres from the lens and `ahead` metres before it. */
export const readRaise = (reach: number, ahead: number) =>
    ahead < -behind ? 0 : Math.max(0, Math.min(1, (dusts.to - reach) / (dusts.to - dusts.from)));

/** Metres to which a truck's dust is never thinned for the sake of the others', and past which it may be. */
const spares = { from: 20, to: 40 };
const readSpared = (reach: number) => Math.max(0, Math.min(1, (spares.to - reach) / (spares.to - spares.from)));
/** What is left of the dust past there when many trucks raise it at once: at least this share. */
const least = 0.25;

/** Fits what the others raise into `mostRaise`: the nearest keep theirs whole, and those past them share what is left. */
export function shareRaise(raised: { reach: number; share: number }[]) {
    let near = 0;
    let rest = 0;
    for (const { reach, share } of raised) {
        const spared = readSpared(reach);
        near += share * spared;
        rest += share * (1 - spared);
    }
    if (near + rest <= mostRaise) return;
    const left = Math.max(least, Math.min(1, (mostRaise - near) / rest));
    for (const one of raised) one.share *= left + (1 - left) * readSpared(one.reach);
}
