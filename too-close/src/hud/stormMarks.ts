import { Vector3, type PerspectiveCamera } from "three";

//  Where the marks of a match's storms stand: beside each, or at the edge of the picture on its side. Pure.

export enum Side {
    In = "in",
    Left = "left",
    Right = "right",
}
export interface Marked {
    x: number;
    z: number;
    /** Metres from me. */
    far: number;
}
export interface Mark {
    side: Side;
    /** The way to it from the way I look, radians to the right: half a turn is behind me. */
    turn: number;
    /** The storm itself, in shares of the picture from the middle, up. */
    x: number;
    y: number;
    /** Its head, as `y`. */
    head: number;
    /** Metres into the picture. */
    away: number;
}

/** Up a funnel, metres, where it is narrow and stands clear of the trees. */
const markHeight = 46;
/** Metres up to its head, under the clouds. */
const headHeight = 115;
const place = new Vector3();

/** How far out in the picture a mark leaves its storm for the edge, by where it stands: it never trades places at every small turn. */
const edgeAt = (was: Side | undefined) => (was === undefined ? 0.9 : was === Side.In ? 0.92 : 0.84);

/** `was` is the side each stood on at the last picture. */
export function layMarks(camera: PerspectiveCamera, storms: readonly (Marked | undefined)[], was: readonly (Side | undefined)[] = []): (Mark | undefined)[] {
    return storms.map((storm, index): Mark | undefined => {
        if (!storm) return undefined;
        place.set(storm.x, markHeight, storm.z).applyMatrix4(camera.matrixWorldInverse);
        const away = -place.z;
        const turn = Math.atan2(place.x, away);
        const last = was[index];
        const isBehind = Math.abs(turn) > Math.PI - 0.15;
        const side = isBehind && last && last !== Side.In ? last : place.x < 0 ? Side.Left : Side.Right;
        place.applyMatrix4(camera.projectionMatrix);
        return { side: away < 1 || Math.abs(place.x) > edgeAt(last) ? side : Side.In, turn, x: place.x, y: place.y, head: place.y + ((headHeight - markHeight) * camera.projectionMatrix.elements[5]!) / Math.max(1, away), away };
    });
}

/** Mine by the last word, or the one it has joined since. */
export const readOwn = (storms: readonly { readonly into: number }[], mine: number, isUp: (index: number) => boolean) => (mine >= 0 && !isUp(mine) && (storms[mine]?.into ?? -1) >= 0 ? storms[mine]!.into : mine);

/** Metres from a storm that is not mine at which I am at it, and at which I have left it. */
const alienWithin = [100, 140] as const;

/** Which storm I am at that pays me nothing, or -1. `was` is the last answer. */
export function readAlien(storms: readonly (Marked | undefined)[], mine: number, was: number) {
    const own = storms[mine];
    if (!own) return -1;
    let nearest = -1;
    let least = own.far;
    for (const [index, storm] of storms.entries()) {
        if (!storm || index === mine || storm.far >= Math.min(least, alienWithin[index === was ? 1 : 0])) continue;
        nearest = index;
        least = storm.far;
    }
    return nearest;
}

/** Whether a storm that is not mine says so over itself: only where I could take it for mine. Farther off the map has it. */
export const isTellingOff = (far: number, mine: number) => far < Math.max(200, mine);

/** Whether a flag's point still means its storm: on that side of it, not over it, and no farther off than `reach`. All in page pixels from the storm. */
export const isPointing = ({ beside, off, half, reach }: { beside: number; off: number; half: number; reach: number }) => off * beside > half && off * beside - half < reach;

interface Box {
    left: number;
    half: number;
    foot: number;
}
/** Where my running points stand, wanted at `run` over my truck: clear of the board and the map. In page pixels, `left` the middle of each. */
export function clearRun(run: Box & { tall: number }, { board, map }: { board: Box; map: Box }, wide: number) {
    const top = run.foot - run.tall;
    const from = Math.max(run.half, top < board.foot ? board.left + board.half + run.half : 0);
    const to = Math.max(from, Math.min(wide, top < map.foot ? map.left - map.half : wide) - run.half);
    return Math.min(to, Math.max(from, run.left));
}

/** Metres from my storm at which its mark goes, and at which it comes back: between them it stays as it is. */
const atWithin = [72, 92] as const;
/** Whether I am at my storm, so nothing needs to point to it: the map has it. Never away from it while I am paid. */
export const isAtMine = (far: number, isPaid: boolean, was: boolean) => isPaid || far <= atWithin[was ? 1 : 0];

/** From how far across the picture a mark under the board would stand where I steer, in shares of its width. */
const middleFrom = [0.36, 0.3] as const;
/** Where my mark stands across a low picture, wanted at `x` on its storm: beside the board where it would go under it in the middle. `was` is
 *  whether it did at the last picture. */
export function passBoard(x: number, board: { left: number; half: number }, half: number, wide: number, was: boolean) {
    const clear = board.left + board.half + half;
    const isAside = x < clear && x > board.left - board.half - half && x > wide * middleFrom[was ? 1 : 0];
    return { x: isAside ? clear : x, isAside };
}
