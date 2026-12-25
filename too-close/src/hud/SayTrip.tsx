import { sendCommand, useLoading, useWorld, useWorldRead, type World } from "@spawnite/engine";
import { readLocalPlayer } from "@spawnite/engine/core";
import { useEffect } from "react";
import { trip } from "../round/tripLine";
import { readTrip } from "./keptTrip";

/** Once a page each: its loading screen comes back after a lost connection or graphics card, which is no new arrival. */
const told = new Set<string>();
function tell(world: World, step: "place" | "shown") {
    readTrip().mark(step);
    if (told.has(step)) return;
    told.add(step);
    void sendCommand(world, trip.commands.say, readTrip().read());
}

/** Tells the room how this page came in: once it has its place, and once its picture shows. */
export function SayTrip() {
    const world = useWorld();
    const hasPlace = !!useWorldRead(readLocalPlayer);
    const areFilesIn = useLoading((state) => !state.loading);
    const isBuilt = useLoading((state) => state.shadersCompiled);
    const isShown = useLoading((state) => state.shadersCompiled && !state.covered);
    useEffect(() => {
        if (areFilesIn) readTrip().note("files");
    }, [areFilesIn]);
    useEffect(() => {
        if (hasPlace) tell(world, "place");
    }, [hasPlace, world]);
    useEffect(() => {
        if (hasPlace && isBuilt) readTrip().mark("built");
    }, [hasPlace, isBuilt]);
    useEffect(() => {
        if (hasPlace && isShown) tell(world, "shown");
    }, [hasPlace, isShown, world]);
    return null;
}
