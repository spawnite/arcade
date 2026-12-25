import { CommandStatus, sendCommand, type World } from "@spawnite/engine/core";
import { findNearPaint } from "../car/items";
import { trucks } from "../car/trucks";
import { readMyCar, readMyStanding, StandingTrait } from "../round/roundRecord";

/** Asks for this paint, or the nearest one no other person wears. The first ask is for the paint itself, worn or not, and
 *  also when this truck has it: a paint the room only gave somebody goes to whoever asks (car/trucks.ts). */
export async function askPaint(world: World, wanted: number) {
    const refused: number[] = [];
    for (let ask = 0; ask < 4; ask++) {
        const mine = readMyStanding(world);
        const car = readMyCar(world);
        if (!mine) return;
        const worn = world.query(StandingTrait).flatMap((each) => (each !== car && each.get(StandingTrait)!.isPerson ? [each.get(StandingTrait)!.paint] : []));
        const paint = ask === 0 ? wanted : findNearPaint(wanted, [...worn, ...refused]);
        if (paint < 0 || (ask > 0 && paint === mine.paint)) return;
        const answer = await sendCommand(world, trucks.commands.choosePaint, { paint });
        //  Its wearer asked for it too.
        if (answer.status !== CommandStatus.Refused || answer.reason !== "taken") return;
        refused.push(paint);
    }
}
