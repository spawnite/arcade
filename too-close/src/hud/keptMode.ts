//  "too-close-mode" is from before the battle royale was what Play starts, and is read no more: whoever kept the chase there
//  opens on the battle royale once, and their next choice is kept here.
const at = "too-close-plays";
let own: boolean | undefined;

/** Whether this device opens on the battle royale: as chosen last here, else yes. */
export function readKeptRoyale() {
    if (own !== undefined) return own;
    let kept: string | null = null;
    try {
        kept = localStorage.getItem(at);
    } catch {
        //  Nothing kept.
    }
    return kept !== "chase";
}

/** Only what its player pressed, never what a link or a friend's phone made of it. */
export function keepRoyale(isRoyale: boolean) {
    own = isRoyale;
    try {
        localStorage.setItem(at, isRoyale ? "royale" : "chase");
    } catch {
        //  Kept by the page alone.
    }
}
