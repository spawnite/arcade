const at = "too-close-driven";

/** Whether a match has begun on this device: whoever drove one knows the keys. */
export function readHasDriven() {
    try {
        return localStorage.getItem(at) !== null;
    } catch {
        return false;
    }
}

export function keepDriven() {
    try {
        localStorage.setItem(at, "1");
    } catch {
        //  Told again on the next visit.
    }
}
