import { isInputTaken, useCursor, useLoading, useMenu, useSettings } from "@spawnite/engine";

/** Milliseconds between two asks while the browser gives no mouse, as it does for 1.25 s after an Escape. */
export const asksEvery = 150;
/** Milliseconds a filled screen is left to come to rest: a mouse held as it changes can be lost. */
export const restsFor = 200;
/** Milliseconds a screen that was to fill is waited for at most. */
export const fillsWithin = 1200;

/** Milliseconds an ask is waited on, so that a browser which says nothing leaves nobody at a dead button. */
export const answersWithin = 1000;

/** Milliseconds the press is held at most, a little longer than the browser's wait after an Escape. */
export const holdsFor = 1600;

/** Milliseconds the engine has to let a mouse go that landed too late. */
const letsGoAfter = 100;

/** Milliseconds the browser has to be done with a mouse let go of: one taken before that can go with it, and reads as an Escape. */
const freesWithin = 50;
/** Milliseconds a mouse must stay before it counts as kept: a browser still busy with the one let go before can drop it. */
const staysFor = 500;

/** Milliseconds between two asks of a key held on. */
const beatsFor = 400;
/** What the truck is driven with. A Shift is no press to the browser. */
const drives = /^(Key[WASD]|Arrow(Up|Down|Left|Right)|Space)$/;

/** The game stands in Spawnite's page and that in another site's, such as a post on X. Its frame refuses every ask, and at each
 *  one the platform opens a dialog over the drive that says the game needs the mouse. */
const isInPost = () => (location.ancestorOrigins?.length ?? 0) > 1;

/** Only where the mouse is known to come back with no press after the page let it go. */
const isKnown = () => "userAgentData" in navigator && "requestPointerLock" in Element.prototype && !navigator.webdriver && !isInPost();

/** What the hand on this page last pointed with, as the browser says it: "mouse", "touch" or "pen", and "" before the first.
 *  A phone can claim a pen that is not there, so no query for a mouse tells who presses. */
let hand = "";
/** Where the engine draws the thumbs' controls. A computer with a touch screen has none, and keeps its mouse. */
const hasThumbs = () => matchMedia("(pointer: coarse)").matches;
const isByThumbs = () => (hand === "touch" || hand === "pen") && hasThumbs();

/** Lets a held mouse go as the thumbs' controls are used, whoever took it: until then the page hears each finger at 0,0 and
 *  the engine's stick and buttons refuse their press. The engine is told by the same touch, so it opens no menu. */
const letGo = () => {
    if (isByThumbs() && document.pointerLockElement) document.exitPointerLock();
};
const move = ({ pointerType }: Event & { pointerType?: string }) => void (hand = pointerType ?? "");
const land = (event: Event) => {
    move(event);
    letGo();
};
const asHeard = { capture: true, passive: true };

/** Follows the hand over the game. Over the open menu the engine keeps it from the page (`find`). Gives back what ends it. */
function followHand() {
    window.addEventListener("pointermove", move, asHeard);
    window.addEventListener("pointerdown", land, asHeard);
    //  One asked for before the finger landed.
    document.addEventListener("pointerlockchange", letGo);
    return () => {
        window.removeEventListener("pointermove", move, asHeard);
        window.removeEventListener("pointerdown", land, asHeard);
        document.removeEventListener("pointerlockchange", letGo);
    };
}

/** A Resume is under way: it fills the screen first, and a mouse taken before that is lost. */
let isResuming = false;

/** The menu's first row: Resume, or Play before the first drive. */
const resumeRow = "dialog button[data-menu-first]";

const wait = (time: number) => new Promise((done) => setTimeout(done, time));

async function askFor(canvas: HTMLElement): Promise<"held" | "later" | "never"> {
    try {
        //  As the engine asks: without the system's own quickening, where there is such a thing.
        const asked = canvas.requestPointerLock({ unadjustedMovement: true }).catch((error: Error) => {
            if (error?.name !== "NotSupportedError") throw error;
            return canvas.requestPointerLock();
        });
        return await Promise.race([asked.then(() => "held" as const), wait(answersWithin).then(() => "never" as const)]);
    } catch (error) {
        return (error as Error)?.name === "SecurityError" ? "later" : "never";
    }
}

/** Has one press on Resume do all of it: the menu gone, the screen filled, the mouse held. The engine fills the screen in the
 *  press, which uses the press up, and a mouse held before that is lost as the screen changes, which reads as an Escape: the
 *  menu is back. So the press is kept a moment: the mouse is taken and let go by the page itself, after which the browser
 *  gives it with no press. Then the press goes on to the engine, and the mouse is taken once the screen has come to rest.
 *  Gives back what ends it.
 *  ponytail: the engine does the same for its own cameras alone. The release whose Resume takes the mouse for useCapturedCursor
 *  ends this file; until it is gone it asks for nothing where the engine holds the mouse already. */
export function keepMouse(isWanted: () => boolean, readScreen: () => { isAvailable: boolean; isFullscreen: boolean }) {
    const leaveHand = followHand();
    //  Elsewhere the press does what the engine makes of it.
    if (!isKnown()) return leaveHand;
    let [isOver, isKept, isPassing] = [false, false, false];
    const mayHold = () => {
        const { open, settingsOpen } = useMenu.getState();
        return !isOver && !isByThumbs() && !open && !settingsOpen && !useCursor.getState().freed && isWanted();
    };
    const resume = async (button: HTMLElement, canvas: HTMLElement) => {
        //  Out of sight at once, as the mouse can take a second: it closes for the engine when the press goes on.
        const pane = button.closest("dialog");
        pane?.style.setProperty("opacity", "0", "important");
        const until = Date.now() + holdsFor;
        let answer = await askFor(canvas);
        while (answer === "later" && !isByThumbs() && Date.now() < until && navigator.userActivation.isActive && useMenu.getState().open) {
            await wait(asksEvery);
            answer = await askFor(canvas);
        }
        //  Its yes can come a moment before it holds the mouse, and what is not held yet cannot be let go.
        for (let left = 20; left > 0 && answer === "held" && !document.pointerLockElement; left--) await wait(10);
        if (document.pointerLockElement) {
            document.exitPointerLock();
            for (let left = 20; left > 0 && document.pointerLockElement; left--) await wait(10);
            await wait(freesWithin);
        }
        isKept = false;
        //  Seen again once the engine has closed it, for the next time it opens.
        setTimeout(() => pane?.style.removeProperty("opacity"), 50);
        if (isOver || !useMenu.getState().open) return;
        const fills = useSettings.getState().fullscreenOnPlay && readScreen().isAvailable && !readScreen().isFullscreen;
        //  Whatever the browser said, the press always goes on: nobody is left at a dead button.
        isPassing = true;
        button.click();
        isPassing = false;
        if (answer !== "held") return;
        if (fills) {
            for (let left = fillsWithin; left > 0 && !readScreen().isFullscreen; left -= 50) await wait(50);
            await wait(restsFor);
        }
        const isHeld = () => document.pointerLockElement === canvas;
        for (let asks = 2; asks > 0 && !document.pointerLockElement && mayHold(); asks--) {
            await askFor(canvas);
            //  It can land just after I am out, over a card with buttons. The engine lets it go where it knows of it, and reads
            //  one the page lets go before that as an Escape.
            await wait(letsGoAfter);
            if (isHeld() && !mayHold()) return document.exitPointerLock();
            for (let left = staysFor; left > 0 && isHeld(); left -= 50) await wait(50);
        }
    };
    const hear = (event: Event) => {
        const button = event.target instanceof Element ? event.target.closest<HTMLElement>(resumeRow) : null;
        if (isPassing || isOver || !button) return;
        const { canvas, freed } = useCursor.getState();
        //  A key says nothing of the hand: it goes by what pointed last, and before that by whether there are controls for a thumb.
        const { pointerType } = event as PointerEvent;
        if (pointerType) hand = pointerType;
        const isByMouse = hand ? hand === "mouse" : !hasThumbs();
        //  With no press to go by, as from a gamepad, the browser gives none.
        const isMine = isByMouse && canvas && !freed && isWanted() && navigator.userActivation?.isActive && matchMedia("(any-pointer: fine)").matches;
        if (!isKept && !isMine) return;
        event.stopPropagation();
        if (isKept || !canvas) return;
        isKept = isResuming = true;
        void resume(button, canvas).finally(() => (isResuming = false));
    };
    //  The engine keeps the menu's presses from the page, and hands them to who listens on the element it draws the menu in: the
    //  one whose addEventListener is its own. Where there is none, Resume stays the engine's.
    const heard = new Set<Element>();
    let look: ReturnType<typeof setTimeout> | undefined;
    const find = () => {
        clearTimeout(look);
        if (isOver || !useMenu.getState().open) return;
        let menu = document.querySelector(resumeRow)?.parentElement;
        if (!menu) look = setTimeout(find, 30);
        while (menu && !Object.hasOwn(menu, "addEventListener")) menu = menu.parentElement;
        if (!menu || heard.has(menu)) return;
        heard.add(menu);
        menu.addEventListener("click", hear, true);
        menu.addEventListener("pointermove", move, asHeard);
        menu.addEventListener("pointerdown", land, asHeard);
    };
    const stopMenu = useMenu.subscribe(find);
    find();
    return () => {
        isOver = true;
        clearTimeout(look);
        stopMenu();
        leaveHand();
    };
}

/** Holds the mouse from a match's first moment, with no click on the picture, which is all the engine takes it with. Run it while
 *  the mouse is wanted. In the page of the match before, the browser gives it at once, as that match let it go itself. A match
 *  among strangers opens a page of its own, where the press on Play counts for nothing: there the first key that drives takes it.
 *  Gives back what ends it. */
export function takeMouse(isWanted: () => boolean) {
    if (!isKnown() || !matchMedia("(any-pointer: fine)").matches) return () => {};
    let [isOver, isAsking, askedAt] = [false, false, -Infinity];
    const mayHold = () => {
        //  The settings and the way out count as the menu open.
        return !isOver && !isResuming && !isByThumbs() && !useMenu.getState().open && !useCursor.getState().freed && !isInputTaken() && !useLoading.getState().covered && document.hasFocus() && isWanted();
    };
    const take = async (isBeat = false) => {
        const { canvas } = useCursor.getState();
        if (!canvas || isAsking || document.pointerLockElement || (isBeat && Date.now() - askedAt < beatsFor) || !mayHold()) return;
        [isAsking, askedAt] = [true, Date.now()];
        await askFor(canvas);
        await wait(letsGoAfter);
        isAsking = false;
        if (document.pointerLockElement === canvas && !mayHold()) document.exitPointerLock();
    };
    const hear = ({ code, target, repeat }: KeyboardEvent) => {
        if (!drives.test(code) || (target instanceof HTMLElement && target.closest("input, textarea, [contenteditable]"))) return;
        void take(repeat);
    };
    void take();
    window.addEventListener("keydown", hear);
    return () => {
        isOver = true;
        window.removeEventListener("keydown", hear);
    };
}
