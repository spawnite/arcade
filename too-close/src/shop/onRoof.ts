import { tubeMan } from "./tubeMan";

/** Whether the pieces for the roof are in the shop. False takes them out. True needs their pictures back from ./unsold in
 *  public/shop, and views/car/gear.ts to load them in a build too. */
export const sellsRoof: boolean = false;
/** The pieces for the roof this game can draw. */
export const pieces = { tubeMan };
