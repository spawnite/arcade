//  The measures every car here shares. The rules, the camera and the hits use
//  them; model/parts.py shapes the bodies to the same ones. The nose is -z,
//  the ground y 0.

/** The tire as drawn; model/parts.py shapes it larger. */
export const tireRadius = 0.4;
export const tireShaped = 0.444;
export const axleFront = -1.36;
export const axleRear = 1.32;
export const wheelTrack = 0.875;

/** The storm instrument, measured from its foot on the rack as it lies folded
 *  (model/instrument.py): where the lids hinge, what turns about what, and
 *  how far each part climbs once it is open. What stands farther than `lamp` from the mast's middle is the cups' and
 *  hangs until they are up: the lamp under their hub never does. */
export const instrument = { half: 0.225, floor: 0.1, pivot: 0.13, cups: 0.27, lamp: 0.07, lift: [0.42, 0.88, 1.12] as const };
/** How far it opens on each of the three trucks that are paid, the closest first. */
export const opens = [1, 0.62, 0.4] as const;
/** How far it opens on a sold truck where another opens it to `open`: its second and third place stand higher there, so
 *  that its own driver sees the lamp clear of the truck's top. */
export const openOver = (open: number) => Math.min(open * 1.6, 0.4 + open * 0.6);
/** On a sold truck the folded instrument is out of sight: how far open it begins to show, and is whole. */
export const comesOut = [0.35, 0.6] as const;
/** How bright the lamp burns, 0 to 1, on an instrument that stands `open`: by the place it is paid for and not by how
 *  high it stands, so that the third is plainly lit too, on a sold truck as on a free one. Out of sight it is dark. */
export function readLit(open: number, isSold: boolean) {
    const place = Math.min(1, Math.max(0, isSold ? Math.max(open / 1.6, (open - 0.4) / 0.6) : open));
    const shows = isSold ? Math.min(1, Math.max(0, (open - comesOut[0]) / (comesOut[1] - comesOut[0]))) : 1;
    return place * (2 - place) * shows;
}
/** The foot on the wagon's rack, in the car's own space. */
export const instrumentFoot = [0, 1.803, 1.32] as const;

/** Where the light leaves the instrument's head, in the car's own space, with
 *  the instrument `open` (ShownCar.reading) and the head turned `turn` and
 *  tipped `tip`, on a body whose instrument stands at `foot` (carsView's
 *  `readHead`). */
export function readLightPoint(open: number, turn = 0, tip = 0, foot: readonly [number, number, number] = instrumentFoot) {
    const t = Math.min(1, Math.max(0, (open - 0.2) / 0.8));
    const small = 0.52 + 0.48 * Math.min(1, Math.max(0, (open - 0.05) / 0.35));
    const reach = 0.28 * small;
    return {
        x: foot[0] - Math.sin(turn) * Math.cos(tip) * reach,
        y: foot[1] + instrument.pivot * small + instrument.lift[1] * t * t * (3 - 2 * t) + Math.sin(tip) * reach,
        z: foot[2] - Math.cos(turn) * Math.cos(tip) * reach,
    };
}
/** The stuff code of ice cream, on a top and on the body it ran down. */
export const iceCode = 19;
/** The stuff code of a lit window on a sold truck, and how it burns over its own color. */
export const litCode = 20;
export const litGlow = 1.9;
