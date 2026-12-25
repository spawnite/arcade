import { readGameSeconds, useWorldRead, type World } from "@spawnite/engine";
import { findRound, isFilling, readRound } from "../round/roundRecord";
import { WarmTrait } from "../round/warm";
import { readWaitWords } from "./waitWords";
import "./chaseHud.css";
import "./waitLine.css";

/** While a match fills: when it starts, in the place where its clock stands then. */
const readWords = (world: World) => {
    const entity = findRound(world);
    const round = readRound(entity);
    const wait = entity?.get(WarmTrait);
    return isFilling(round) && wait?.of === round!.phaseAt ? readWaitWords(wait, readGameSeconds(world)) : "";
};

export function WaitLine({ isTouch }: { isTouch: boolean }) {
    const words = useWorldRead(readWords);
    if (!words) return null;
    return (
        <div className={`chase wait${isTouch ? " is-touch" : ""}`}>
            <div className="wait-line">
                <div className="wait-words">{words}</div>
            </div>
        </div>
    );
}
