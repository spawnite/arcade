const at = "too-close-steered";
let own = false;

/** Whether anybody ever steered by finger on this device. */
export function readSteered() {
    if (own) return true;
    try {
        return localStorage.getItem(at) !== null;
    } catch {
        return false;
    }
}

export function keepSteered() {
    if (own) return;
    own = true;
    try {
        localStorage.setItem(at, "1");
    } catch {
        //  Kept by the page alone.
    }
}
