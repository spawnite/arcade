import { useFullscreen } from "@spawnite/engine";
import { useEffect } from "react";
import { askWide } from "./wide";

/** Holds a phone's picture wide while the game fills the screen, its own page's or
 *  the player app's around it, also where the phone itself is set to stay upright.
 *  An iPhone cannot, and a page that frames the game has to allow it: there the
 *  game plays however the phone is held. */
export function HoldWide({ isTouch }: { isTouch: boolean }) {
    const { isFullscreen } = useFullscreen();
    useEffect(() => {
        if (isTouch && isFullscreen) void askWide();
    }, [isTouch, isFullscreen]);
    return null;
}
