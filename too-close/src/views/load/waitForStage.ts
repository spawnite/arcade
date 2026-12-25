import { useLoadingHold } from "@spawnite/engine";
import { useEffect, useState } from "react";

/** Holds the lobby for what other threads read and draw, so its stage never stands empty and
 *  nobody drives a truck they cannot see. It asks what that is once, for the first scene. */
export function useWaitForStage(readReady: () => { land: Promise<unknown>; trucks: Promise<unknown> }) {
    const [isLandIn, setLandIn] = useState(false);
    const [areTrucksIn, setTrucksIn] = useState(false);
    useEffect(() => {
        const { land, trucks } = readReady();
        void land.then(() => setLandIn(true));
        //  Trucks that fail hold nobody: that is told where they are loaded.
        const letGo = () => setTrucksIn(true);
        trucks.then(letGo, letGo);
    }, []);
    useLoadingHold("the fields and the leaves", !isLandIn, { limitSeconds: 45 });
    useLoadingHold("the trucks", !areTrucksIn, { limitSeconds: 45 });
}
