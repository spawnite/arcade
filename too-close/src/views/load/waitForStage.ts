import { useLoadingHold } from "@spawnite/engine";
import { useEffect, useState } from "react";
import { afterShown } from "./shown";

/** Seconds the lobby waits for the trucks alone, whose files a weak line can hold: a late one then drives in. */
export const truckSeconds = 4;

/** Holds the lobby for what other threads read and draw, so its stage never stands empty. It asks
 *  what that is once, for the first scene. */
export function useWaitForStage(readReady: () => { land: Promise<unknown>; trucks: Promise<unknown> }) {
    const [isLandIn, setLandIn] = useState(false);
    const [areTrucksIn, setTrucksIn] = useState(false);
    useEffect(() => {
        let callOff = () => {};
        const { land, trucks } = readReady();
        void trucks.then(() => setTrucksIn(true));
        void land.then(() => {
            setLandIn(true);
            callOff = afterShown(truckSeconds, () => setTrucksIn(true));
        });
        return () => callOff();
    }, []);
    useLoadingHold("the fields and the leaves", !isLandIn, { limitSeconds: 45 });
    useLoadingHold("the trucks", !areTrucksIn, { limitSeconds: 45 });
}
