import { sendCommand, useWorld, useWorldRead } from "@spawnite/engine";
import { readLocalPlayer } from "@spawnite/engine/core";
import { useEffect } from "react";
import { rounds } from "../round/rounds";
import { isPhone } from "../views/phone";

/** Tells each room this page comes to that it is a phone (round/phones.ts). */
export function SayPhone() {
    const world = useWorld();
    const player = useWorldRead(readLocalPlayer);
    useEffect(() => {
        if (isPhone && player) void sendCommand(world, rounds.commands.device, { isPhone });
    }, [player, world]);
    return null;
}
