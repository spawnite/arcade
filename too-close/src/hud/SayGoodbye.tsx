import { sendCommand, useWorld } from "@spawnite/engine";
import { useEffect } from "react";
import { goodbye } from "../round/goodbye";

/** Tells the room that this page closes, so a room nobody comes back to ends soon. Not as the page is only hidden: whoever
 *  goes to send the invite comes back. */
export function SayGoodbye() {
    const world = useWorld();
    useEffect(() => {
        //  The browser hides a page right after this, and the engine sends what waits at that moment: no frame comes any
        //  more. A page that was hidden before says nothing, and its room waits the platform's minute.
        const say = (event: PageTransitionEvent) => {
            if (!event.persisted) void sendCommand(world, goodbye.commands.say, {});
        };
        window.addEventListener("pagehide", say);
        return () => window.removeEventListener("pagehide", say);
    }, [world]);
    return null;
}
