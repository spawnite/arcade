import { sendCommand, useWorld, useWorldRead } from "@spawnite/engine";
import { useEffect } from "react";
import { trucks } from "../car/trucks";
import { readMyCar, readMyStanding } from "../round/roundRecord";
import { readKeptTruck } from "./keptTruck";

/** Asks for the truck its player chose last with each car this page gets: a quick match is another room, and so is
 *  the lobby again, and who comes back late has a new car on the same world. A paint somebody has there is refused,
 *  and the free one the room gave stays. */
export function KeepTruck() {
    const world = useWorld();
    const car = useWorldRead(readMyCar);
    useEffect(() => {
        const mine = car && readMyStanding(world);
        if (!mine) return;
        const { body, paint } = readKeptTruck();
        if (body >= 0 && body !== mine.body) void sendCommand(world, trucks.commands.chooseBody, { body });
        if (paint >= 0 && paint !== mine.paint) void sendCommand(world, trucks.commands.choosePaint, { paint });
    }, [car, world]);
    return null;
}
