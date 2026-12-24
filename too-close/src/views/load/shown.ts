/** Calls `then` once the page was shown and awake for so many seconds: none count while it is
 *  put away, and a frozen one comes back with one tick. Gives back how to call it off. */
export function afterShown(seconds: number, then: () => void) {
    let left = seconds;
    const timer = setInterval(() => {
        if (typeof document !== "undefined" && document.hidden) return;
        if (--left > 0) return;
        clearInterval(timer);
        then();
    }, 1000);
    return () => clearInterval(timer);
}
