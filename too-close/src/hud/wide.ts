type Turns = { orientation?: { lock?: (to: "landscape") => Promise<void> } };

/** Asks the browser to hold a phone's picture wide, and says whether it does. Refused, as it is while the screen is not filled, there is nothing to undo. */
export async function askWide() {
    try {
        const { orientation } = screen as Turns;
        if (!orientation?.lock) return false;
        await orientation.lock("landscape");
        return true;
    } catch {
        return false;
    }
}

/** CSS pixels across a phone at most, on its short side: a tablet has more. */
const widestPhone = 599;
/** ms a phone may take to turn before the game starts all the same. */
const longestTurn = 700;

const isUpright = () => matchMedia("(orientation: portrait)").matches;
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Turns a phone held upright as the game's script starts, while the page around the game still covers it: later the turn falls
 *  into the middle of the loading screen. Over once the phone has turned and had time to draw itself wide: a page at work leaves
 *  the browser its upright picture, and gray beside it. Refused, the game starts at once and HoldWide asks when the screen is filled. */
export async function turnEarly() {
    if (!matchMedia("(pointer: coarse)").matches || !isUpright() || Math.min(screen.width, screen.height) > widestPhone) return;
    const until = performance.now() + longestTurn;
    if (!(await Promise.race([askWide(), wait(longestTurn)]))) return;
    while (isUpright() && performance.now() < until) await wait(16);
    //  Two pictures' time.
    await wait(34);
}
