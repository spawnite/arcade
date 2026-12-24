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

/** The index of a kept id, or -1 for one this version does not have. */
export const findItem = (items: readonly Item[], id: unknown) => items.findIndex((item) => item.id === id);

const wrap = (index: number, count: number) => ((index % count) + count) % count;
export const readBodyItem = (body: number) => bodyItems[wrap(body, bodyItems.length)]!;
export const readPaintItem = (paint: number) => paintItems[wrap(paint, paintItems.length)]!;
