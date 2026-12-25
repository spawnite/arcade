import type { ShownCar } from "../../scene";
import { schoolBus } from "./bus";
import { farmPickup } from "./farm";
import { littleHouse } from "./house";
import { iceCreamTruck } from "./icecream";
import type { Place, SoldTruck } from "./kind";

/** By the key each is sold under, which never changes. */
const trucks = { littleHouse, farmPickup, iceCreamTruck, schoolBus };
export type TruckName = keyof typeof trucks;
export const soldTrucks: Record<TruckName, SoldTruck> = trucks;
export const isSold = (name: string | undefined): name is TruckName => name !== undefined && Object.hasOwn(trucks, name);

const readDev = (car: ShownCar) => (import.meta.env?.DEV && typeof window !== "undefined" ? (window as unknown as { shellDev?: Record<string, string> }).shellDev?.[car.name] : undefined);
/** The sold truck its driver wears. One this version does not know is none. */
export const readShell = (car: ShownCar) => {
    const worn = readDev(car) ?? car.shell;
    return isSold(worn) ? worn : undefined;
};
/** The mouth of its chimney, which comes down with the top that its own driver sees lower. */
export const mouthOf = ({ smoke, top }: SoldTruck, isLow: boolean): Place | undefined =>
    smoke && isLow && top?.own ? [smoke[0], top.at[1] + (smoke[1] - top.at[1]) * top.own, smoke[2]] : smoke;
