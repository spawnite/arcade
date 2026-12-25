/** What a player picks for the own truck. An id is kept on players' devices and
 *  never changes. The order here is the order of the picker, and the index is
 *  what the room's record holds. */
export interface Item {
    readonly id: string;
    readonly kind: "body" | "paint";
    readonly name: string;
}

export interface BodyItem extends Item {
    readonly kind: "body";
    /** Its files under views/car/model. */
    readonly model: "wagon" | "pickup" | "hatch";
}

export interface PaintItem extends Item {
    readonly kind: "paint";
    readonly color: string;
    /** The panel that came off another car: 1 the front door, 2 the back one,
     *  3 the hood, ten more where that panel is pale. */
    readonly panel: number;
}

export const bodyItems: readonly BodyItem[] = [
    { id: "body.wagon", kind: "body", name: "Wagon", model: "wagon" },
    { id: "body.pickup", kind: "body", name: "Pickup", model: "pickup" },
    { id: "body.hatch", kind: "body", name: "Hatchback", model: "hatch" },
];

/** Strong enough to tell apart in dust. Computer drivers start at the third. */
export const paintItems: readonly PaintItem[] = [
    { id: "paint.red", kind: "paint", name: "Red", color: "#dd2a1b", panel: 0 },
    { id: "paint.orange", kind: "paint", name: "Orange", color: "#ff8420", panel: 11 },
    { id: "paint.blue", kind: "paint", name: "Blue", color: "#2475ea", panel: 3 },
    { id: "paint.yellow", kind: "paint", name: "Yellow", color: "#f5c211", panel: 1 },
    { id: "paint.teal", kind: "paint", name: "Teal", color: "#13ab93", panel: 0 },
    { id: "paint.bone", kind: "paint", name: "White", color: "#eae6dc", panel: 3 },
    { id: "paint.purple", kind: "paint", name: "Purple", color: "#a722cf", panel: 13 },
    { id: "paint.lime", kind: "paint", name: "Lime", color: "#93c91f", panel: 11 },
    { id: "paint.pink", kind: "paint", name: "Pink", color: "#ff7fb0", panel: 11 },
    { id: "paint.sky", kind: "paint", name: "Sky blue", color: "#39c8f2", panel: 0 },
    { id: "paint.rust", kind: "paint", name: "Brown", color: "#6b3517", panel: 12 },
    { id: "paint.tar", kind: "paint", name: "Black", color: "#3d3f45", panel: 11 },
];

/** On computer drivers alone, in a match with more trucks than the picker has paints. */
export const driverPaints: readonly PaintItem[] = [
    { id: "paint.forest", kind: "paint", name: "Forest green", color: "#1f5a33", panel: 0 },
    { id: "paint.navy", kind: "paint", name: "Navy", color: "#1d2f6f", panel: 0 },
    { id: "paint.mint", kind: "paint", name: "Mint", color: "#a5efc4", panel: 0 },
    { id: "paint.wine", kind: "paint", name: "Wine red", color: "#7a1230", panel: 0 },
];
/** Every paint a truck can wear: the picker's first. */
export const everyPaint: readonly PaintItem[] = [...paintItems, ...driverPaints];

/** The index of a kept id, or -1 for one this version does not have. */
export const findItem = (items: readonly Item[], id: unknown) => items.findIndex((item) => item.id === id);

const wrap = (index: number, count: number) => ((index % count) + count) % count;
export const readBodyItem = (body: number) => bodyItems[wrap(body, bodyItems.length)]!;
export const readPaintItem = (paint: number) => everyPaint[wrap(paint, everyPaint.length)]!;

const readColor = (paint: number) => [1, 3, 5].map((at) => parseInt(paintItems[paint]!.color.slice(at, at + 2), 16));
/** The picker's paint closest to this one that is none of those, itself first, or -1 with none left. */
export function findNearPaint(wanted: number, worn: readonly number[]) {
    const color = readColor(wanted);
    const farOf = (paint: number) => Math.hypot(...readColor(paint).map((part, at) => part - color[at]!));
    const free = [...paintItems.keys()].filter((paint) => !worn.includes(paint));
    return free.sort((a, b) => farOf(a) - farOf(b))[0] ?? -1;
}
