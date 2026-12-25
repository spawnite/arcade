import { shells, trucks, type Shell } from "../products";
import { bodyItems, readBodyItem } from "./items";

//  What the arrows on Home go through, and what `chooseBody` takes: the free bodies, then every truck of the shop. The
//  free ones stay a list of their own, for the computer drivers draw theirs from all of it.

export const rowLength = bodyItems.length + shells.length;
export const shellAt = (place: number): Shell | undefined => shells[place - bodyItems.length];
export const readRowName = (place: number) => {
    const shell = shellAt(place);
    return shell ? trucks[shell].name : readBodyItem(place).name;
};
/** Where a truck stands in the row. A shop's truck this version does not know is the free car under it. */
export function placeOf({ body, shell }: { body: number; shell?: string }) {
    const at = shells.findIndex((key) => key === shell);
    return at < 0 ? body : bodyItems.length + at;
}
