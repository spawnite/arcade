import { defineProducts } from "@spawnite/engine/core";
import { farmPickup } from "./shop/farmPickup";
import { iceCreamTruck } from "./shop/iceCreamTruck";
import { littleHouse } from "./shop/littleHouse";
import { pieces, sellsRoof } from "./shop/onRoof";
import { schoolBus } from "./shop/schoolBus";

//  Everything the game sells. A name, a price and whether it is for Plus alone stand in its own file under shop/. A look
//  changes nothing in a round. A key is kept for good once it was published: whoever owns the look owns it by that key.

/** What stands on the roof, and what is worn in place of the whole truck: one of each at a time. */
export const roof = "roof";
export const whole = "body";

/** The whole trucks, worn over the free car a driver chose, which stands there again once this one is gone. */
export const trucks = { littleHouse, farmPickup, iceCreamTruck, schoolBus };
export type Shell = keyof typeof trucks;
export const shells = Object.keys(trucks) as Shell[];
export type Look = keyof typeof pieces;

/** What is in the shop. */
export const products = defineProducts({ ...(sellsRoof ? pieces : {}), ...trucks });
