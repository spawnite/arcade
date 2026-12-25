import { runAfterLoadingScreen } from "@spawnite/engine";

/** Has the page's sound run once the loading screen has gone, at every load. The engine waits for a press inside the game's
 *  own frame, and on the store Play was pressed on the page around it, whose frame may sound already. A browser that
 *  still wants a press there keeps it silent until one, as before. Gives back what ends it. */
export function wakeSound(context: BaseAudioContext) {
    if (typeof AudioContext === "undefined" || !(context instanceof AudioContext)) return () => {};
    let stopWaiting = () => {};
    const ask = () => {
        if (context.state !== "suspended") return;
        stopWaiting();
        stopWaiting = runAfterLoadingScreen(() => {
            if (context.state === "suspended" && !document.hidden) context.resume().catch(() => {});
        });
    };
    //  The next load's screen suspends it again. A refused call changes nothing, so it is asked once.
    context.addEventListener("statechange", ask);
    document.addEventListener("visibilitychange", ask);
    ask();
    return () => {
        stopWaiting();
        context.removeEventListener("statechange", ask);
        document.removeEventListener("visibilitychange", ask);
    };
}
