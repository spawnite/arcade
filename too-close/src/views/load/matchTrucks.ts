import { useLoadingHold, useWorldRead } from "@spawnite/engine";
import { readEach, type World } from "@spawnite/engine/core";
import { allCars } from "../../car/car";
import { readTrucks } from "../../royale/rules";
import { findRound, isFilling, isRoyale, Line, readRound } from "../../round/roundRecord";

/** Whether every truck of the match is in this page's world: they come over a few steps. */
export function hasAllTrucks(world: World) {
    let count = 0;
    readEach(world, allCars, () => void count++);
    return count >= readTrucks();
}

/** Whether a public match is still making its trucks, just after its first player came. */
export function isMakingTrucks(world: World) {
    const round = readRound(findRound(world));
    if (!round?.isQuick || !isRoyale(round) || !(round.line === Line.Waiting || isFilling(round))) return false;
    return !hasAllTrucks(world);
}

/** Holds the loading screen until the files of every sold truck in the room are in. Its shaders are then made with all the
 *  others, behind the screen: a hold for those too would keep them from being made. */
export function useWaitForSold(isFetching: () => boolean) {
    useLoadingHold("the sold trucks", useWorldRead(isFetching), { limitSeconds: 15 });
}

/** Holds the loading screen until every truck of the match stands there, so nobody sees one appear. */
export function useWaitForTrucks() {
    useLoadingHold("the trucks of the match", useWorldRead(isMakingTrucks), { limitSeconds: 5 });
}
