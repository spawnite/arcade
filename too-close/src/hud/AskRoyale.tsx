import { sendCommand, useLoading, useWorld, useWorldRead } from "@spawnite/engine";
import { readLocalPlayer } from "@spawnite/engine/core";
import { useEffect } from "react";
import { rounds } from "../round/rounds";

/** `?royale` in a play link's address goes straight into a match. Only a build made with VITE_ASKS has this. */
export function AskRoyale({ search = location.search }: { search?: string }) {
    const world = useWorld();
    const player = useWorldRead(readLocalPlayer);
    const isBuilt = useLoading((state) => state.shadersCompiled);
    useEffect(() => {
        if (!isBuilt || !player || !new URLSearchParams(search).has("royale")) return;
        void sendCommand(world, rounds.commands.mode, { isRoyale: true });
        void sendCommand(world, rounds.commands.start, {});
    }, [isBuilt, player, search, world]);
    return null;
}
