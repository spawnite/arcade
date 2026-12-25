import { useWorldRead } from "@spawnite/engine";
import { readWait } from "./waitWords";
import "./chaseHud.css";
import "./waitLine.css";

/** While a match fills: when it starts, in the place where its clock stands then. */
export function WaitLine({ isTouch }: { isTouch: boolean }) {
    const words = useWorldRead(readWait);
    if (!words) return null;
    return (
        <div className={`chase wait${isTouch ? " is-touch" : ""}`}>
            <div className="wait-line">
                <div className="wait-words">{words}</div>
            </div>
        </div>
    );
}
