import { sendCommand, useLoading, useWorld } from "@spawnite/engine";
import { useEffect } from "react";
import { rounds } from "../round/rounds";
import { comesFrom } from "../round/second";

/** What a play link's address asks for: `?second` is a second storm in every round, `?second=55` one at that second of
 *  it. Nothing for any other address. */
export function readAsked(search: string) {
    const said = new URLSearchParams(search).get("second");
    if (said === null) return undefined;
    const at = Number(said);
    return at >= 1 && at <= comesFrom[1] ? Math.round(at) : 0;
}

/** Tells the room of it. Only a build made with VITE_ASKS has this, and only a room started with TAKE_ASKS listens. */
export function AskSecond({ search = location.search }: { search?: string }) {
    const world = useWorld();
    const isBuilt = useLoading((state) => state.shadersCompiled);
    useEffect(() => {
        const from = readAsked(search);
        if (isBuilt && from !== undefined) void sendCommand(world, rounds.commands.askSecond, { from });
    }, [isBuilt, search, world]);
    return null;
}
