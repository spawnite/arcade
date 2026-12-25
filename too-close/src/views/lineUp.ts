//  The lobby's trucks as this page shows them: mine in the middle of the near row, and everybody else in a place of their
//  own beside it or further on. The room has them stand elsewhere (`readSlot`), and as a match starts they go there.

import { type Camera, Vector3 } from "three";
import { mostPlayers } from "../room";

/** Where the near row stands: across the road, before the storm. */
export const lineZ = 105;
/** Half the width of a place, half its length and the height of the tallest truck there is, metres. */
export const placeHalf = 1;
const placeLong = 2.2;
export const placeTall = 2.7;

/** How many places the picture holds: everybody's and one that is open, for the next friend. */
export const readPlaces = (people: number) => Math.max(people, Math.min(people + 1, mostPlayers));

/** The pages there are: higher than wide, wide, and wide but as low as a phone on its side. */
export type Shape = "up" | "wide" | "low";
export const readShape = (width = typeof innerWidth === "number" ? innerWidth : 1600, height = typeof innerHeight === "number" ? innerHeight : 900): Shape => (width < height ? "up" : height < 500 ? "low" : "wide");

/** Metres from the middle of one place in the near row to the next, and how far from that row the picture is taken: a row
 *  further on is wider by that, so its names stand as far apart on the page. Each row is `first` and then `more` farther.
 *  `many` is how many stand in a row, and the last two go on by turns for whoever a full match brings behind a party of
 *  twelve. In a wide page a row stands in the gaps of the one before it, upright it stands over that one's names. */
const rows: Record<Shape, { gap: number; from: number; first: number; more: number; many: readonly number[] }> = {
    up: { gap: 2.7, from: 18, first: 7, more: 3, many: [3, 3] },
    wide: { gap: 3, from: 10.5, first: 5.5, more: 0.9, many: [5, 4, 3] },
    low: { gap: 2.4, from: 10.5, first: 5.5, more: 0.9, many: [7, 4, 3] },
};
/** Metres from the middle to the last truck of a row: beyond that the road goes down into its ditch. */
const verge = 7.2;
const readMany = ({ many }: { many: readonly number[] }, row: number) => many[row] ?? many[many.length - 1 - ((row - many.length + 1) % 2)]!;

/** Where a place is. 0 is mine, and from there a row fills by turns, the right side first. */
export function readPlaceAt(place: number, shape: Shape) {
    const { gap, from, first, more } = rows[shape];
    let row = 0;
    let at = place;
    let many = readMany(rows[shape], 0);
    while (at >= many) {
        at -= many;
        many = readMany(rows[shape], ++row);
    }
    const column = many % 2 === 0 ? (at % 2 === 0 ? 1 : -1) * (Math.floor(at / 2) + 0.5) : (at % 2 === 1 ? 1 : -1) * Math.ceil(at / 2);
    const on = row * (first + row * more);
    return { x: column * Math.min((gap * (from + on)) / from, (2 * verge) / (many - 1)) || 0, z: lineZ - on };
}
const isNear = (z: number) => z > lineZ - 1;

/** Who stands in which place, for as long as they are here: nobody moves because another one came or went. */
const placeOf = new Map<unknown, number>();

/** Puts everybody who is in the lobby in a place. Whoever stands outside the picture comes into the place that is free in
 *  it, on their own side where they can. */
export function arrange(trucks: readonly unknown[], mine: unknown) {
    //  Another room's trucks go by the same names: whoever stood in my place there has none here.
    for (const [truck, place] of placeOf) if (place === 0 || truck === mine || !trucks.includes(truck)) placeOf.delete(truck);
    if (mine !== undefined) placeOf.set(mine, 0);
    const isTaken = (place: number) => [...placeOf.values()].includes(place);
    const findFree = (from: number, by: number) => {
        let place = from;
        while (isTaken(place)) place += by;
        return place;
    };
    for (const truck of trucks) if (!placeOf.has(truck)) placeOf.set(truck, findFree(1, 1));
    const inside = readPlaces(trucks.length);
    for (const [truck, place] of placeOf) {
        if (place < inside) continue;
        const beside = findFree(place % 2 === 1 ? 1 : 2, 2);
        const free = beside < inside ? beside : findFree(1, 1);
        if (free < inside) placeOf.set(truck, free);
    }
}

export const readPlace = (truck: unknown) => placeOf.get(truck) ?? 0;

/** Whether the ask for a friend leaves the road for its corner of the page: where the names of more rows than one leave it no
 *  room, which is in a low page and in a short upright one, or where its outline, `px` wide, is too small for a word. */
export const isAskCornered = (px: number, people: number, shape: Shape, height: number) => shape !== "wide" && (px < 56 || (readPlaces(people) > rows[shape].many[0]! && (shape === "low" || height < 800)));

/** The one place in the picture nobody stands in yet, or nothing once everybody is here. */
export function readOpen(people: number) {
    const taken = [...placeOf.values()];
    for (let place = 1; place < readPlaces(people); place++) if (!taken.includes(place)) return place;
    return undefined;
}

/** How the picture is taken. */
export interface Picture {
    /** Metres of the near row to show. */
    across: number;
    /** Metres over the road that must fit over my wheels: a truck, or in a low picture its name, and upright the names of
     *  the rows behind it too. */
    tall: number;
    /** Metres over the road that it is taken from at the least. */
    low: number;
    /** Metres of height for each metre away at the most: over the trucks, so that more rows than one are seen. */
    steep: number;
    /** Metres from the near row to the last one. */
    deep: number;
    /** Metres to the left of my truck, from where one row of trucks shows a side as well. */
    aside: number;
}

/** A little down on the trucks, with the tornado large behind them, and from higher for each row more:
 *  its names stand over the trucks before it. A low page has no room for that: its one row is seen from the road, or my name
 *  would stand on the title. In a tall page that is nearly square the trucks are so large that it takes more height. */
export function readPicture(people: number, shape: Shape, aspect = typeof innerWidth === "number" ? innerWidth / innerHeight : 1): Picture {
    const places = readPlaces(people);
    const deep = lineZ - readPlaceAt(Math.min(places, mostPlayers) - 1, shape).z;
    if (shape === "up") return { across: 2 * rows.up.gap + 2.45, tall: deep > 0 ? 2 * nameLow : 0, low: 1.7, steep: Math.min(0.5, 0.14 + deep * (0.014 + Math.max(0, aspect - 0.75) * 0.035)), deep, aside: 0 };
    const beside = Math.min(places, readMany(rows[shape], 0));
    return { across: 2 * Math.max(1, Math.ceil((beside - 1) / 2)) * rows[shape].gap + 5.2, tall: shape === "low" ? nameLow : placeTall, low: 1.05, steep: shape === "low" ? (deep > 0 ? 0.4 : 0) : Math.min(0.4, 0.2 + deep * 0.037), deep, aside: deep > 0 ? 0.4 : 1.5 };
}

export const nameLow = 2.2;
/** Metres over the road that a name stands: over the tallest truck where there is room, and with more rows, or in a low
 *  picture, right on its roof. A low picture with more rows has the near one's names on their windows, and the last row's
 *  stand higher, so that all are clear of each other. */
export function readNameHigh(people: number, shape: Shape, z: number) {
    if (readPicture(people, shape).deep === 0) return shape === "low" ? nameLow : placeTall;
    if (shape === "up") return z > lineZ - 40 ? nameLow : 3;
    return shape === "wide" ? nameLow : isNear(z) ? 1 : z > lineZ - 10 ? nameLow : 3.7;
}

/** How far down the page the wheels may stand, 0 to 1: a little over the menu's top, and never so high that a truck has no
 *  room over it. */
export const readWheels = (menuTop: number, height: number, shape: Shape) => Math.max(shape === "up" ? 0.4 : 0.32, menuTop / height - 0.012);

const corner = new Vector3();

/** What a truck in a place takes up across the picture, -1 to 1 from its left edge: its near end, and all of it with the
 *  side that shows. */
export function readAcross(camera: Camera, x: number, z = lineZ) {
    const across = (dx: number, dz: number) => corner.set(x + dx, camera.position.y, z + dz).project(camera).x;
    const left = across(-placeHalf, placeLong);
    const right = across(placeHalf, placeLong);
    return { near: (left + right) / 2, wide: right - left, middle: (Math.min(left, across(-placeHalf, -placeLong)) + Math.max(right, across(placeHalf, -placeLong))) / 2 };
}

/** From the middle of one place in a row to the next, in widths of the page. */
export const readApart = (camera: Camera, shape: Shape) => (readAcross(camera, rows[shape].gap).near - readAcross(camera, 0).near) / 2;

/** How far down the page a name may stand at the highest, 0 to 1: under the title, once a truck stands so far to the left
 *  that its name would lie on it, or the title reaches my own in the middle, as it does beside the platform's buttons. On a
 *  computer the title is out of the way. */
export function readRoof(title: { right: number; bottom: number }, width: number, height: number, shape: Shape, people: number) {
    const isClear = shape === "wide" || (shape === "low" && people < 3 && title.right < width / 2 - 40);
    return isClear ? 0.14 : (title.bottom + 18) / height;
}

/** What the lobby's picture and the page over it tell each other. */
export const footing: { wheels: number; roof: number; camera?: Camera } = {
    /** How far down the picture the wheels stand, 0 to 1: right over whatever the page lays along its foot (FriendPlace). */
    wheels: 0.6,
    /** How far down it the highest name may begin: under the title. */
    roof: 0.14,
};
