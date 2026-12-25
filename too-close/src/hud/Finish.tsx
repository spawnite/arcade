import { useWorldRead } from "@spawnite/engine";
import type { CSSProperties } from "react";
import { ordinal } from "./matchWords";
import { metals } from "./outWords";
import { readOwnEnd } from "./ownEnd";
import "./finish.css";

/** My place of all, from the match's last second until the lobby: over the play, then over the final's list. It is one
 *  element all that while, so it goes from the one to the other and never leaves. The winner's is the grandest. */
export function Finish({ isTouch }: { isTouch: boolean }) {
    const end = useWorldRead(readOwnEnd);
    if (!end) return null;
    const { place, trucks, isOut, isHeld, rows } = end;
    const metal = isOut ? "" : (metals[place] ?? "");
    return (
        <div className={`finish${place === 1 ? " is-first" : ""}${isHeld ? " is-held" : ""}${isOut ? " is-out" : ""}${isTouch ? " is-touch" : ""}`} data-metal={metal} style={{ "--rows": rows } as CSSProperties}>
            {place === 1 && !isHeld ? <i className="finish-flash" /> : null}
            <div className="finish-place">
                {metal ? <i className="finish-rays" /> : null}
                <b>{ordinal(place)}</b>
                <span>of {trucks}</span>
            </div>
        </div>
    );
}
