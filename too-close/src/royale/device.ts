import { addTrait, createQuery, defineTrait, Reach, readEach, setTrait, type AuthoritativeStep, type PlayerEntity, type World } from "@spawnite/engine/core";

/** What a page said of itself, on its player, so a change of truck or room record loses nothing. */
export const DeviceTrait = defineTrait("royaleDevice", { isPhone: false }, { reach: Reach.Everyone });
const devices = createQuery(DeviceTrait);
/** A page says it is a phone as it comes. */
export function hearDevice(step: AuthoritativeStep, player: PlayerEntity, isPhone: boolean) {
    if (player.has(DeviceTrait)) setTrait(step, player, DeviceTrait, { isPhone });
    else addTrait(step, player, DeviceTrait, { isPhone });
}

/** Whether somebody here plays on a phone, which this match is too large for yet. */
export function hasPhone(world: World) {
    let has = false;
    readEach(world, devices, ([{ isPhone }]) => void (has ||= isPhone));
    return has;
}
