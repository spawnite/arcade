import type { Look } from "../../products";
import { sellsRoof } from "../../shop/onRoof";
import type { GearName } from "./gear";

/** How each piece for the roof is drawn. */
const pieces: Record<Look, GearName> = { tubeMan: "dancer" };

/** The pieces a truck here can wear: no other is fetched. */
export const worn = sellsRoof ? Object.values(pieces) : [];

export const readPiece = (look: string): GearName | undefined => (sellsRoof && Object.hasOwn(pieces, look) ? pieces[look as Look] : undefined);
