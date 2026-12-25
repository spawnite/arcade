import type { StormPlan } from "../storm/path";
import { PropKind, props, readBreakTimes, Tree, type Prop } from "./props";

//  What a truck runs into: every thing on the land as boxes and rounds, for the room, the driver's own page and the
//  picture alike. A heavy thing stands until a storm takes it, which its plan alone tells. A light one is gone at the
//  first touch.

/** One solid part of a thing, in the land's own metres. */
export interface Solid {
    prop: number;
    x: number;
    z: number;
    yaw: number;
    /** Half its width and half its length, or both 0 for a round one. */
    wide: number;
    long: number;
    /** A round one's radius. */
    round: number;
    /** The height above which a truck is over it. */
    top: number;
    /** A leg: it throws a truck off to the side, and only one that meets it dead ahead stops. */
    isThin: boolean;
}

/** The part of its speed a truck loses as it goes through, for what is light. What has none here is heavy. */
const costs: Partial<Record<PropKind, number>> = {
    [PropKind.Barn]: 0.34,
    [PropKind.Shed]: 0.2,
    [PropKind.Pump]: 0.1,
    [PropKind.Tank]: 0.12,
    [PropKind.Pole]: 0.08,
    [PropKind.Bale]: 0.05,
    [PropKind.Fence]: 0.015,
    [PropKind.Wash]: 0,
};
/** A grown tree of a broad kind has a trunk that costs a truck dear. It goes over all the same: a chase that stops dead
 *  at a tree is no chase. */
const isGrown = ({ look, size }: Prop) => size > 0.85 && look !== Tree.Cedar && look !== Tree.Willow;
export const isHeavy = ({ kind }: Prop) => kind !== PropKind.Tree && costs[kind] === undefined;
/** The part of its speed going through a thing takes. */
export const readCost = (prop: Prop) => (prop.kind === PropKind.Tree ? (isGrown(prop) ? 0.34 : 0.08) : (costs[prop.kind] ?? 0));

/** Parts in the thing's own frame: x, z, half its width, half its length, or x, z and a radius. */
type Part = readonly [x: number, z: number, wide: number, long: number] | readonly [x: number, z: number, round: number];
const shapes: Record<PropKind, { top: number; parts: readonly Part[]; isThin?: boolean }> = {
    [PropKind.Barn]: { top: 7, parts: [[0, 0, 5.1, 7.7]] },
    [PropKind.Silo]: { top: 12, parts: [[0, 0, 2.55]] },
    //  The house, and its porch.
    [PropKind.House]: { top: 7, parts: [[0, 0, 3.7, 4.8], [4.6, 0, 1.1, 3.9]] },
    [PropKind.Tree]: { top: 6, parts: [[0, 0, 0.4]] },
    [PropKind.Pole]: { top: 8, parts: [[0, 0, 0.16]] },
    [PropKind.Fence]: { top: 1.1, parts: [[0, 0, 0.08, 1.8]] },
    [PropKind.Bale]: { top: 1.5, parts: [[0, 0, 0.8, 0.85]] },
    //  Six legs, with room for a truck between two.
    [PropKind.Tower]: { top: 15, parts: Array.from({ length: 6 }, (_, leg): Part => [Math.cos((leg / 6) * Math.PI * 2) * 4.7, Math.sin((leg / 6) * Math.PI * 2) * 4.7, 0.4]), isThin: true },
    [PropKind.Pump]: { top: 9, parts: [[0, 0, 1.2, 1.2], [1.9, 0.6, 1.05]] },
    [PropKind.Shed]: { top: 3.4, parts: [[0, 0, 6, 3]] },
    [PropKind.Bin]: { top: 6, parts: [[0, 0, 2.9]] },
    [PropKind.Tank]: { top: 1.6, parts: [[0, 0, 1.85, 0.56]] },
    [PropKind.Wash]: { top: 1.9, parts: [[0, 0, 3.2, 0.45]] },
    [PropKind.Elevator]: { top: 20, parts: [[0, 0, 5.4, 5.4], [7, 0, 2.1, 4.1]] },
    [PropKind.Church]: { top: 8, parts: [[0, 0, 3.7, 6.7], [0, 7.3, 1.4, 1.4]] },
};

function place(prop: Prop, index: number): Solid[] {
    const { top, parts, isThin = false } = shapes[prop.kind];
    const c = Math.cos(prop.yaw) * prop.size;
    const s = Math.sin(prop.yaw) * prop.size;
    return parts.map(([x, z, wide, long]) => ({
        prop: index,
        x: prop.x + x * c + z * s,
        z: prop.z - x * s + z * c,
        yaw: prop.yaw,
        wide: long === undefined ? 0 : wide * prop.size,
        long: (long ?? 0) * prop.size,
        round: long === undefined ? wide * prop.size : 0,
        top: prop.y + top * prop.size,
        isThin,
    }));
}
export const solids: readonly Solid[] = props.flatMap(place);
const heavy = Uint8Array.from(props, (prop) => (isHeavy(prop) ? 1 : 0));
export const isHeavyAt = (index: number) => heavy[index] === 1;
/** Metres from its middle that a solid reaches. */
export const readReach = ({ round, wide, long }: Solid) => round || Math.sqrt(wide * wide + long * long);

/** A list of solids for each square of the land, so a truck asks one square alone. */
function sort(all: readonly Solid[], square: number, near: number) {
    const across = Math.ceil(1700 / square);
    const cellOf = (value: number) => Math.min(across - 1, Math.max(0, Math.floor((value + 850) / square)));
    const cells: number[][] = [];
    for (const [index, solid] of all.entries()) {
        const reach = readReach(solid) + near;
        for (let row = cellOf(solid.z - reach); row <= cellOf(solid.z + reach); row++)
            for (let column = cellOf(solid.x - reach); column <= cellOf(solid.x + reach); column++) (cells[row * across + column] ??= []).push(index);
    }
    const none: readonly number[] = [];
    return (x: number, z: number) => cells[cellOf(z) * across + cellOf(x)] ?? none;
}
/** The solids a truck at a place may touch: within its own length of it. */
export const readNear = sort(solids, 10, 3.2);
/** How far ahead a driver looks for what stops it, metres. */
export const looksFor = 34;
const heavies = solids.filter(({ prop }) => isHeavyAt(prop));
const readHeavies = sort(heavies, 40, looksFor);
/** Calls `visit` with every heavy solid within a driver's look of a place. */
export function visitHeavies(x: number, z: number, visit: (solid: Solid) => void) {
    for (const index of readHeavies(x, z)) visit(heavies[index]!);
}

/** Whether a place is `free` metres and more from all that is heavy, whether a storm has taken it by then or not. */
export function isClearOfHeavies(x: number, z: number, free: number) {
    let isClear = true;
    visitHeavies(x, z, (solid) => {
        const least = readReach(solid) + free;
        if ((x - solid.x) * (x - solid.x) + (z - solid.z) * (z - solid.z) < least * least) isClear = false;
    });
    return isClear;
}
/** The place itself where it is clear, or one of the nearest that is. */
export function clearOfHeavies(place: { x: number; z: number }, free: number) {
    for (let off = 0; off <= 40; off += 4)
        for (let turn = 0; turn < (off === 0 ? 1 : 12); turn++) {
            const x = place.x + Math.cos((turn * Math.PI) / 6) * off;
            const z = place.z + Math.sin((turn * Math.PI) / 6) * off;
            if (isClearOfHeavies(x, z, free)) return { x, z };
        }
    return place;
}

type Storm = StormPlan["storms"][number];
const isSame = (a: Storm, b: Storm) => a === b || (a.x === b.x && a.z === b.z && a.reach === b.reach && a.from === b.from && a.into === b.into && a.joinsAt === b.joinsAt && a.way === b.way);
interface Timed {
    seed: number;
    storms: StormPlan["storms"];
    until: number;
    times: Float64Array;
}
let timed: Timed | undefined;
/** The second of the round a storm takes each thing. Worked out once for a plan: the room, a page's own driving and its
 *  picture ask for the same one, each word of the room's with a new list of the same storms. A storm that is added takes
 *  nothing yet, so whoever `canWait` goes by the times before it, and the picture works out the new ones in its turn. */
export function readTimes({ seed, storms }: StormPlan, until: number, canWait = false) {
    const isKnown = timed && timed.seed === seed && timed.until === until && timed.storms.length <= storms.length && timed.storms.every((storm, index) => isSame(storm, storms[index]!));
    if (isKnown && (canWait || timed!.storms.length === storms.length)) return timed!.times;
    timed = { seed, storms, until, times: readBreakTimes({ seed, storms }, until) };
    return timed.times;
}
