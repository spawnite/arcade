import { sendCommand, useWorld, useWorldRead } from "@spawnite/engine";
import { readLocalPlayer } from "@spawnite/engine/core";
import { useEffect } from "react";
import { quickMatch } from "../round/quick";
import { readKeptRoyale } from "./keptMode";

/** Tells each room this page comes to which mode it would open on. The room hears a lobby's host alone, once, and a
 *  link that names a mode before it. */
export function SayOpening() {
    const world = useWorld();
    const player = useWorldRead(readLocalPlayer);
    useEffect(() => {
        if (player) void sendCommand(world, quickMatch.commands.opens, { isRoyale: readKeptRoyale() });
    }, [player, world]);
    return null;
}
