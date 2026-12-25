import { sendCommand, useWorld, useWorldRead } from "@spawnite/engine";
import type { World } from "@spawnite/engine/core";
import { useEffect } from "react";
import { trucks } from "../car/trucks";
import { findRound, Line, readMyCar, readMyStanding, readRound } from "../round/roundRecord";
import { askPaint } from "./askPaint";
import { keepSeen, readWantedTruck } from "./keptTruck";

const readIsLobby = (world: World) => {
    const round = readRound(findRound(world));
    return !!round && round.line === Line.Waiting && !round.isQuick;
};
const readSeen = (world: World) => {
    const mine = readIsLobby(world) ? readMyStanding(world) : undefined;
    return mine ? `${mine.body} ${mine.paint}` : "";
};

/** Asks for its player's truck with each car this page gets: a match is another room than the lobby, and so is the lobby
 *  again, and who comes back late has a new car on the same world. */
export function KeepTruck() {
    const world = useWorld();
    const car = useWorldRead(readMyCar);
    const seen = useWorldRead(readSeen);
    useEffect(() => {
        const mine = car && readMyStanding(world);
        if (!mine) return;
        const { body, paint } = readWantedTruck(readIsLobby(world));
        if (body >= 0 && body !== mine.body) void sendCommand(world, trucks.commands.keepBody, { body });
        if (paint >= 0) void askPaint(world, paint);
    }, [car, world]);
    //  After the ask, which reads what the last lobby showed.
    useEffect(() => {
        if (!seen) return;
        const [body, paint] = seen.split(" ").map(Number);
        keepSeen(body!, paint!);
    }, [seen]);
    return null;
}
