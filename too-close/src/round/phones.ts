import { readTrait, type Entity, type World } from "@spawnite/engine/core";
import { isQueueRoom, phonesPlayRoyale } from "../room";
import { DeviceTrait, hasPhone } from "../royale/device";

/** Whether this player's phone may not play the battle royale. */
export const isKeptOut = (player: Entity) => !phonesPlayRoyale && !!readTrait(player, DeviceTrait)?.isPhone;

/** Whether somebody of this lobby may not: then it plays the chase. A match of the queue has nobody to ask. */
export const isPhoneKeptOut = (world: World) => !phonesPlayRoyale && !isQueueRoom(world) && hasPhone(world);
