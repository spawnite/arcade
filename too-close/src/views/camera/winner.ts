import { Crop, makePlot, measureCreek, readPlot } from "../../world/fields";
import { readHeight } from "../../world/land";
import { readNear, readReach, solids } from "../../world/solids";

//  The last picture of a match, which people share: its first three trucks side by side where it ended, facing the eye,
//  the storm large behind them and nothing before them. It follows from what the room told every page alone, so everybody
//  sees the same. topThree.ts sets it up once behind the dust, and the trucks, the camera, the light and the words read it.

export interface Spot {
    x: number;
    z: number;
}
/** Where a truck stands, and which way its nose points. */
export interface Stand extends Spot {
    yaw: number;
}

export const winnerStage = {
    isUp: false,
    /** The winner's seat. */
    seat: -1,
    /** Where each of the first trucks stands, by its seat. */
    stands: new Map<number, Stand>(),
    /** The storm's second that the picture stands at: the match's last. */
    until: Infinity,
    /** The middle of the three, and the way from the storm through it to the eye, radians. */
    middle: { x: 0, z: 0 },
    way: 0,
    /** Seconds it has stood. */
    age: 0,
    /** The seats that are not drawn: here everybody but the three, and while driving a truck as long as the camera is inside it. */
    cleared: new Set<number>(),
    /** Where its light hangs: on the eye's side, high and to the left. */
    light: { x: 0, y: 0, z: 0 },
};
export function clearStage() {
    winnerStage.isUp = false;
    winnerStage.seat = -1;
    winnerStage.until = Infinity;
    winnerStage.age = 0;
    winnerStage.stands.clear();
    winnerStage.cleared.clear();
}

/** The first in the middle and nearer, the second left of it, the third right: metres to the right and toward the eye, and
 *  how far it is turned so that its side has a shape. The two outer noses point in, at the eye. */
export const places = [
    { right: 0, near: 2, turn: 0.24 },
    { right: -3.7, near: -1.3, turn: 0.36 },
    { right: 3.7, near: -1.3, turn: -0.36 },
] as const;
/** Metres from the storm's middle to the three, the best first. */
const fars = [58, 68, 50, 80];
/** Ways round the storm that are tried. */
const ways = 24;
/** Metres before the three that must be free: an upright phone looks from this far. */
export const looksFrom = 30;

export const at = (middle: Spot, way: number, right: number, near: number): Spot => ({
    x: middle.x + Math.cos(way) * right + Math.sin(way) * near,
    z: middle.z - Math.sin(way) * right + Math.cos(way) * near,
});
/** The three places round a middle, the way from the storm being `way`. */
export const standAt = (middle: Spot, way: number): Stand[] => places.map(({ right, near, turn }) => ({ ...at(middle, way, right, near), yaw: way + Math.PI + turn }));

const isFree = ({ x, z }: Spot, free: number) => readNear(x, z).every((index) => Math.hypot(solids[index]!.x - x, solids[index]!.z - z) > readReach(solids[index]!) + free);
const plot = makePlot();
/** Whether grain or green rows stand there: they hide a truck to its lamps. Theirs is a small part of a spot, so any clear
 *  one goes first, and a house or a tree is never taken for them. */
const isTall = (x: number, z: number) => {
    const { edge, field } = readPlot(x, z, plot);
    return edge > -0.5 && (field?.crop === Crop.Wheat || field?.crop === Crop.Rows);
};
const tallPart = 0.01;
/** The land's end, metres from its middle, less what the eye needs. */
const edge = 760;

/** How many spots of that place are not fit, up to `most`: a house, a tree, a pole, water, fire or a rise under a truck, or before it as
 *  far as the eye may be. `isBurning` is for what the storm has lit. */
export function countBlocked(middle: Spot, way: number, isBurning: (x: number, z: number) => boolean, most = Infinity) {
    let blocked = 0;
    const high = readHeight(middle.x, middle.z);
    for (const { right, near } of places) {
        const stand = at(middle, way, right, near);
        const heights = [[0, 0], [2, 0], [-2, 0], [0, 2.4], [0, -2.4]].map(([across, along]) => {
            const { x, z } = at(stand, way, across!, along!);
            return readHeight(x, z);
        });
        if (!isFree(stand, 3)) blocked += 4;
        if (Math.max(...heights) - Math.min(...heights) > 0.6 || Math.abs(heights[0]! - high) > 0.6) blocked += 2;
        if (measureCreek(stand.x, stand.z) < 10 || isBurning(stand.x, stand.z)) blocked += 4;
        if (isTall(stand.x, stand.z)) blocked += tallPart * 4;
        if (blocked >= most) return blocked;
    }
    for (let near = 4; near <= looksFrom; near += 2.5) {
        //  The eye looks out of one spot: what it sees is narrower toward it.
        const wide = 6 * (1 - near / looksFrom) + 1.5;
        for (let right = -wide; right <= wide + 0.01; right += wide / 2) {
            const spot = at(middle, way, right, near);
            const rise = readHeight(spot.x, spot.z) - high;
            if (!isFree(spot, 1.6) || measureCreek(spot.x, spot.z) < 7 || isBurning(spot.x, spot.z) || rise > 0.5 || rise < -1.6) blocked++;
            else if (isTall(spot.x, spot.z)) blocked += tallPart;
            if (blocked >= most) return blocked;
        }
    }
    const eye = at(middle, way, 0, looksFrom);
    return blocked + (Math.max(Math.abs(eye.x), Math.abs(eye.z)) > edge ? 20 : 0);
}

/** Where the three stand: at the storm on the winner's side of it, or the nearest place round it where nothing is in the way. With no
 *  such place, the one with the least. The winner's side is taken in steps, since each page has that truck a little elsewhere. */
export function findStage(storm: Spot, winner: Spot, isBurning: (x: number, z: number) => boolean = () => false) {
    const first = Math.round((Math.atan2(winner.x - storm.x, winner.z - storm.z) / (Math.PI * 2)) * ways);
    let best = { middle: { x: storm.x, z: storm.z + fars[0]! }, way: 0, blocked: Infinity };
    for (let step = 0; step < ways; step++) {
        const way = ((first + (step % 2 ? 1 : -1) * Math.ceil(step / 2)) / ways) * Math.PI * 2;
        for (const far of fars) {
            const middle = { x: storm.x + Math.sin(way) * far, z: storm.z + Math.cos(way) * far };
            const blocked = countBlocked(middle, way, isBurning, best.blocked);
            if (blocked < best.blocked) best = { middle, way, blocked };
            if (blocked === 0) return best;
        }
    }
    return best;
}

/** Metres before the middle that the eye stands: near on a wide picture, and far enough on an upright one for all three. */
export const lens = 46;
/** Seconds after it comes up that a flash shows the three. */
export const flashesAt = 0.35;
/** Seconds after it comes up that each is named, by their place: the third first and the winner last. */
export const namedAt = [0, 1.25, 0.9, 0.6] as const;
/** Seconds after it comes up that the match's list stands beside them. */
export const listedAt = 2;
/** Metres from the middle to the far edge of an outer truck, turned as it is. */
const widest = -places[1].right + 1.8;
export function readEyeFar(aspect: number) {
    const half = Math.tan((lens * Math.PI) / 360) * aspect;
    return Math.min(looksFrom - 1, Math.max(10.6, (widest / (half * (aspect < 1 ? 0.97 : 0.55))) + places[1].near));
}
/** How far right of the picture's middle the three stand, of its half: the match's list has the left. An upright one has it over them. */
const aside = 0.33;
export const readAside = (aspect: number) => (aspect < 1 ? 0 : Math.atan(aside * aspect * Math.tan((lens * Math.PI) / 360)));
/** Metres from the middle that the eye is at so many seconds after it came: it comes closer for the first few. */
export const readEyeAt = (aspect: number, age: number) => Math.min(looksFrom, readEyeFar(aspect) * (1 + 0.4 * Math.exp(-age * 1.1)));

/** The winner's leap as that truck is named: metres it goes up, and seconds until its wheels are down again. */
export const leap = { high: 0.75, seconds: 0.62 };
/** The two fountains of gold at the winner's rear corners: metres to the right of the three's middle, in the gaps to the trucks beside.
 *  Each spark starts within `wide` of it and leaves at `up` m/s, so that none rises to a name. The storm draws them to the left, and
 *  `lean` holds against it. */
export const fountains = { rights: [-1.4, 1.3], near: 0, wide: 0.12, up: [6.5, 9.4], spread: 0.35, lean: 0.95, lives: [0.5, 0.75] } as const;
const cheer = { up: 0, nose: 0, isLit: false };
/** What a truck of the last picture does at `age`, by its place: its lamps come on as it is named and stay on, and the winner's leaps, nose first,
 *  and dips on its springs as it lands. */
export function readCheer(place: number, age: number) {
    const since = age - (namedAt[place] ?? Infinity);
    const share = since / leap.seconds;
    const landed = since - leap.seconds;
    const leaps = place === 1 && since >= 0;
    cheer.isLit = since >= 0;
    cheer.up = leaps && share < 1 ? 4 * leap.high * share * (1 - share) : 0;
    cheer.nose = !leaps ? 0 : share < 1 ? 0.17 * Math.sin(share * Math.PI) : -0.075 * Math.exp(-landed * 4.5) * Math.sin(landed * 13);
    return cheer;
}
