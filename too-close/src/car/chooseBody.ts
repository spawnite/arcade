import { core, sendCommand, type World } from "@spawnite/engine/core";
import { whole } from "../products";
import { shellAt } from "./row";
import { trucks } from "./trucks";

/** Seconds without a press until the last choice is told to the engine too, which hears only four a second. */
const settles = 0.3;
/** Each page's last press, until a newer choice takes its place. */
const last = new WeakMap<World, object>();

/** An Equip pressed since is the newer choice: what is still to be told of an earlier one is not. */
export const dropRepeat = (world: World) => void last.delete(world);

/** Asks the room for a place in the arrows' row, and says how it answered. An Equip pressed in the shop may still wait for
 *  the room to hear of the purchase, and only a later word to the engine itself takes its place. */
export async function chooseBody(world: World, body: number) {
    const press = {};
    last.set(world, press);
    const { status } = await sendCommand(world, trucks.commands.chooseBody, { body });
    if (status !== "accepted") return status;
    const shell = shellAt(body);
    //  Async, so that a world that is gone by then is caught too.
    const tell = async () => (shell ? sendCommand(world, core.commands.equipProduct, { key: shell }) : sendCommand(world, core.commands.unequipProductSlot, { slot: whole }));
    setTimeout(() => last.get(world) === press && void tell().catch(() => undefined), settles * 1000);
    return status;
}
