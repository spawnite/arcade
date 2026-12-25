import { useWorld, type World } from "@spawnite/engine";
import { readLocalPlayer } from "@spawnite/engine/core";
import { useEffect } from "react";
import { After, findRound, isRoyale, readRound, RoundPhase } from "../round/roundRecord";
import { readWay } from "../round/way";
import { readWays } from "../round/ways";
import { arrivals, decideArrival, forgetArrival, goingHome, keepArrival, leaving, type Arrival } from "./arrival";
import { readTrip } from "./keptTrip";

/** Where this page's player goes, as its room tells it. */
export function readArrival(world: World) {
    const round = readRound(findRound(world));
    if (!round || leaving.isOn) return undefined;
    const me = readLocalPlayer(world);
    const after = me ? readWay(me) : After.None;
    //  A match found in the same moment wins over the press.
    if (after === After.Home || after === After.Refused || after === After.Found) goingHome.isOn = false;
    if (goingHome.isOn) return arrivals.lobby;
    //  0 as well: this page's clock is ahead of its room's word.
    const homeIn = round.isQuick && round.phase === RoundPhase.Over ? (readWays(world)?.seconds ?? Infinity) : Infinity;
    return decideArrival({ isQuick: round.isQuick, quick: round.quick, after, isRoyale: isRoyale(round), homeIn });
}

/** Leaves the next page word of where this one's player goes. By a timer, since a page that is about to go may draw nothing. */
export function KeepArrival() {
    const world = useWorld();
    useEffect(() => {
        let kept: Arrival | undefined;
        let keptAt = 0;
        const timer = setInterval(() => {
            const arrival = readArrival(world);
            if (arrival && (arrival !== kept || Date.now() - keptAt >= 500)) {
                keepArrival(arrival);
                readTrip().mark("next");
                keptAt = Date.now();
            } else if (!arrival && kept) {
                forgetArrival();
                readTrip().mark("shown");
            }
            kept = arrival;
        }, 100);
        return () => clearInterval(timer);
    }, [world]);
    return null;
}
