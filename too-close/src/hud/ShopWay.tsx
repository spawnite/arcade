import { Button, closeShop, openShop, takeInput } from "@spawnite/engine";
import { useEffect } from "react";

export const findShop = () => document.querySelector("dialog[data-standard-shop][open]");

/** Rests the driving keys while the shop is open, as the engine does behind its settings but not behind its shop. It
 *  tells nobody when it opens or closes, so its dialog is watched. */
export function restKeys() {
    let giveBack: (() => void) | undefined;
    const look = () => {
        const root = findShop();
        if (root) giveBack ??= takeInput({ root });
        else {
            giveBack?.();
            giveBack = undefined;
        }
    };
    const watch = new MutationObserver(look);
    watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
    look();
    return () => {
        watch.disconnect();
        giveBack?.();
    };
}

/** Stands as long as the lobby does, whichever way into the shop is drawn: the shop closes with it, so none is open in a
 *  match. */
export function ShopKeeper() {
    useEffect(() => {
        const giveBack = restKeys();
        return () => {
            closeShop();
            giveBack();
        };
    }, []);
    return null;
}

/** The one way into the shop, in the own truck's bar. */
export const ShopWay = () => (
    <Button className="shop-way" onPress={() => openShop()}>
        Shop
    </Button>
);
