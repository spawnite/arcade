// @vitest-environment jsdom
import { takeInput, useCursor, useLoading, useMenu, useSettings } from "@spawnite/engine";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { keepMouse, takeMouse } from "../src/hud/keepMouse";

/** A stand-in for desktop Chrome and the engine's menu. A press lasts until a screen is filled with it. A mouse the browser
 *  took needs a press to come back, one the page let go needs none, and none is given for 1.25 s after an Escape. */
const now = { held: false, isFull: false, isPressed: false, byPage: false, escapedAt: -Infinity, asks: 0, fills: 0 };
const canvas = document.createElement("canvas");
const dialog = document.createElement("dialog");
/** What the engine draws its menu in: it keeps who listens there by a method of its own. */
const menu = document.createElement("div");
const button = document.createElement("button");
const lose = () => {
    if (!now.held) return;
    [now.held, now.byPage] = [false, false];
    //  A mouse lost in play reads as an Escape.
    if (!useMenu.getState().open) useMenu.setState({ open: true });
};
/** A key of a hand on the keyboard: a press to the browser, where a key held on is not one. */
const key = (code: string, { on = window as EventTarget, repeat = false } = {}) => {
    if (!repeat) now.isPressed = true;
    on.dispatchEvent(new KeyboardEvent("keydown", { code, repeat, bubbles: true }));
};
/** The engine's own Resume, for a game that steers its own camera. */
const play = () => {
    useMenu.setState({ open: false });
    if (!useSettings.getState().fullscreenOnPlay || now.isFull || !now.isPressed) return;
    now.isPressed = false;
    now.fills++;
    setTimeout(() => {
        now.isFull = true;
        lose();
    }, 60);
};
const escape = () => {
    [now.held, now.isFull, now.byPage, now.escapedAt] = [false, false, false, Date.now()];
    useMenu.setState({ open: true });
};
/** What a press or a move was made with, as the browser says it: "" for a key. */
const by = (type: string, pointerType: string, on: EventTarget = window) => on.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { pointerType, detail: pointerType ? 1 : 0 }));
/** Over the open menu the page hears nothing: the engine keeps it for who listens on the menu. */
const onMenu: [string, (event: Event) => void][] = [];
const overMenu = (type: string, pointerType: string) => {
    for (const [of, hear] of onMenu) if (of === type) hear(Object.assign(new Event(type), { pointerType }));
};
/** Whether the engine draws its controls for thumbs here. */
let thumbs = false;
const press = (pointerType = "mouse") => {
    now.isPressed = true;
    if (pointerType) overMenu("pointerdown", pointerType);
    by("click", pointerType, button);
};
const isWhole = () => now.held && !useMenu.getState().open;

let wants = true;
let stop = () => {};
const start = (isWanted = true) => (stop = keepMouse(() => isWanted, () => ({ isAvailable: true, isFullscreen: now.isFull })));
beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(now, { held: false, isFull: false, isPressed: false, byPage: false, escapedAt: -Infinity, asks: 0, fills: 0 });
    thumbs = false;
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("coarse") ? thumbs : true }));
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    Object.defineProperty(document, "pointerLockElement", { configurable: true, get: () => (now.held ? canvas : null) });
    Object.defineProperty(document, "exitPointerLock", { configurable: true, value: () => ([now.held, now.byPage] = [false, true]) });
    //  No hand has been on the page yet.
    const end = keepMouse(() => false, () => ({ isAvailable: true, isFullscreen: false }));
    by("pointermove", "");
    end();
    Object.defineProperty(navigator, "userActivation", { configurable: true, get: () => ({ isActive: now.isPressed }) });
    Object.defineProperty(navigator, "userAgentData", { configurable: true, value: {} });
    Object.defineProperty(Element.prototype, "requestPointerLock", { configurable: true, writable: true, value: () => {} });
    canvas.requestPointerLock = (async () => {
        now.asks++;
        if (Date.now() - now.escapedAt < 1250) throw new DOMException("immediately after the user has exited", "SecurityError");
        if (!now.isPressed && !now.byPage) throw new DOMException("a user gesture is required", "NotAllowedError");
        now.held = true;
    }) as never;
    onMenu.length = 0;
    const listen = menu.addEventListener.bind(menu);
    menu.addEventListener = ((type: string, hear: (event: Event) => void, how: boolean) => (type.startsWith("pointer") ? onMenu.push([type, hear]) : listen(type, hear, how))) as never;
    button.dataset["menuFirst"] = "true";
    button.addEventListener("click", play);
    dialog.append(button);
    menu.append(dialog);
    document.body.append(menu);
    useCursor.setState({ canvas, freed: false });
    useSettings.setState({ fullscreenOnPlay: true });
    useMenu.setState({ open: true, settingsOpen: false });
});
afterEach(async () => {
    stop();
    //  A Resume still under way ends here, and not in the next test.
    await vi.advanceTimersByTimeAsync(5000);
    button.removeEventListener("click", play);
    menu.remove();
    Reflect.deleteProperty(navigator, "userAgentData");
    Reflect.deleteProperty(Element.prototype, "requestPointerLock");
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    frames();
    useMenu.setState({ open: false, settingsOpen: false });
    useCursor.setState({ canvas: null });
});

it.each([
    ["long after an Escape from the filled screen", 3000, true],
    ["just after an Escape from the filled screen", 300, true],
    ["long after an Escape in a window", 3000, false],
    ["just after an Escape in a window", 300, false],
])("resumes whole with one press %s", async (_, after, fills) => {
    useSettings.setState({ fullscreenOnPlay: fills });
    start();
    escape();
    await vi.advanceTimersByTimeAsync(after);
    press();
    await vi.advanceTimersByTimeAsync(2500);
    expect([isWhole(), now.isFull, now.fills]).toEqual([true, fills, fills ? 1 : 0]);
});

it("resumes whole on a screen still filled, as after another window had the mouse", async () => {
    now.isFull = true;
    start();
    press();
    await vi.advanceTimersByTimeAsync(300);
    expect([isWhole(), now.isFull, now.fills]).toEqual([true, true, 0]);
});

//  Every query for a mouse says yes here, as on a phone that claims a pen: only the press itself tells.
it.each(["touch", "pen"])("takes no mouse with a %s's press on Resume, and goes on to the game", async (pointerType) => {
    thumbs = true;
    start();
    press(pointerType);
    await vi.advanceTimersByTimeAsync(3000);
    expect([now.asks, now.held, useMenu.getState().open, now.isFull]).toEqual([0, false, false, true]);
});

it.each([
    ["was a mouse's", "mouse", true, true],
    ["was a finger's", "touch", true, false],
    ["was a finger's on a computer", "touch", false, false],
    ["was none, on a computer", "", false, true],
    ["was none, on a phone", "", true, false],
])("resumes by a key, as the hand before it %s", async (_, pointerType, isPhone, isHeld) => {
    useSettings.setState({ fullscreenOnPlay: false });
    thumbs = isPhone;
    start();
    overMenu("pointermove", pointerType);
    press("");
    await vi.advanceTimersByTimeAsync(3000);
    expect([now.held, useMenu.getState().open]).toEqual([isHeld, false]);
});

it.each([true, false])("holds the mouse with its own press on Resume after a finger was in the game (thumbs: %s)", async (isPhone) => {
    thumbs = isPhone;
    start();
    by("pointerdown", "touch");
    press("mouse");
    await vi.advanceTimersByTimeAsync(3000);
    expect(isWhole()).toBe(true);
});

it("goes by the press on Resume itself where nothing was heard before it", async () => {
    thumbs = true;
    start();
    by("pointerdown", "touch");
    now.isPressed = true;
    by("click", "mouse", button);
    await vi.advanceTimersByTimeAsync(3000);
    expect(isWhole()).toBe(true);
});

it("takes no mouse on a phone as a match begins, nor at a key", async () => {
    thumbs = true;
    useMenu.setState({ open: false });
    start();
    by("pointerdown", "touch");
    begin(true);
    key("KeyW");
    await vi.advanceTimersByTimeAsync(3000);
    expect([now.asks, now.held]).toEqual([0, false]);
});

it.each([
    ["a phone", true, false],
    ["a computer with a touch screen, where it would open the menu", false, true],
])("lets a held mouse go as a finger lands on %s: %s", (_, isPhone, isHeld) => {
    thumbs = isPhone;
    start();
    useMenu.setState({ open: false });
    now.held = true;
    by("pointerdown", "touch");
    expect(now.held).toBe(isHeld);
});

it("asks no more once a finger lands on the menu", async () => {
    thumbs = true;
    start();
    escape();
    press();
    await vi.advanceTimersByTimeAsync(200);
    const { asks } = now;
    overMenu("pointerdown", "touch");
    await vi.advanceTimersByTimeAsync(3000);
    expect([asks > 0, now.asks - asks <= 1, now.held, useMenu.getState().open]).toEqual([true, true, false, false]);
});

it("asks no more once a finger lands while the screen fills", async () => {
    thumbs = true;
    start();
    press();
    await vi.advanceTimersByTimeAsync(80);
    const { asks } = now;
    by("pointerdown", "touch");
    await vi.advanceTimersByTimeAsync(3000);
    expect([asks, now.asks, now.held, now.fills]).toEqual([1, 1, false, 1]);
});

it("lets a mouse go that lands after a finger did", async () => {
    thumbs = true;
    let land = () => {};
    canvas.requestPointerLock = (() => new Promise<void>((done) => (land = () => ((now.held = true), document.dispatchEvent(new Event("pointerlockchange")), done())))) as never;
    start();
    press();
    overMenu("pointerdown", "touch");
    land();
    expect(now.held).toBe(false);
    await vi.advanceTimersByTimeAsync(3000);
    expect([now.held, useMenu.getState().open]).toEqual([false, false]);
});

it("takes two quick presses as one", async () => {
    start();
    escape();
    press();
    await vi.advanceTimersByTimeAsync(100);
    press();
    await vi.advanceTimersByTimeAsync(3000);
    expect([isWhole(), now.fills]).toEqual([true, 1]);
});

it.each([
    ["gives none", () => Promise.reject(new DOMException("no", "InvalidStateError"))],
    ["never answers", () => new Promise(() => {})],
    ["says later each time", () => Promise.reject(new DOMException("not now", "SecurityError"))],
])("goes on to the game with no mouse where the browser %s", async (_, answer) => {
    canvas.requestPointerLock = answer as never;
    start();
    press();
    await vi.advanceTimersByTimeAsync(2500);
    expect([now.held, useMenu.getState().open, now.isFull]).toEqual([false, false, true]);
    //  And the menu works the next time, in sight.
    [now.isFull, now.isPressed] = [false, false];
    useMenu.setState({ open: true });
    expect(dialog.style.opacity).toBe("");
    press();
    await vi.advanceTimersByTimeAsync(2500);
    expect(useMenu.getState().open).toBe(false);
});

it("has the menu out of sight from the press on, and fills no screen while the browser holds the mouse back", async () => {
    start();
    escape();
    await vi.advanceTimersByTimeAsync(300);
    press();
    expect(dialog.style.opacity).toBe("0");
    await vi.advanceTimersByTimeAsync(800);
    expect([dialog.style.opacity, now.fills]).toEqual(["0", 0]);
    await vi.advanceTimersByTimeAsync(400);
    expect([dialog.style.opacity, now.fills]).toEqual(["", 1]);
});

it("leaves the press alone where nothing wants the mouse", () => {
    start(false);
    press();
    expect([now.asks, useMenu.getState().open, now.fills]).toEqual([0, false, 1]);
});

it.each([
    ["may not give the mouse back", () => navigator, "userAgentData"],
    ["has no way to hold a mouse", () => Element.prototype, "requestPointerLock"],
] as const)("leaves the press alone in a browser that %s", (_, owner, name) => {
    Reflect.deleteProperty(owner(), name);
    start();
    press();
    expect([now.asks, useMenu.getState().open, now.fills]).toEqual([0, false, 1]);
});

it.each([
    ["I am out", () => (wants = false)],
    ["the menu opens", () => useMenu.setState({ open: true })],
    ["a panel wants the mouse", () => useCursor.setState({ freed: true })],
])("lets a mouse go that lands just after %s, with no menu of its own", async (_, change) => {
    useSettings.setState({ fullscreenOnPlay: false });
    const isMenu = change.toString().includes("open: true");
    let [isTold, asks] = [true, 0];
    canvas.requestPointerLock = (async () => {
        const isLast = ++asks > 1;
        await new Promise((done) => setTimeout(done, 20));
        now.held = true;
        if (!isLast) return;
        //  The engine hears of the change with the next picture. Until then a mouse let go reads to it as an Escape.
        setTimeout(() => (isTold = false), 30);
    }) as never;
    Object.defineProperty(document, "exitPointerLock", {
        configurable: true,
        value: () => {
            [now.held, now.byPage] = [false, true];
            if (asks > 1 && isTold) useMenu.setState({ open: true });
        },
    });
    wants = true;
    stop = keepMouse(() => wants, () => ({ isAvailable: true, isFullscreen: false }));
    press();
    await vi.advanceTimersByTimeAsync(85);
    expect([asks, now.held]).toEqual([2, false]);
    change();
    await vi.advanceTimersByTimeAsync(400);
    expect([now.held, useMenu.getState().open]).toEqual([false, isMenu]);
});

it.each([40, 160, 420])("takes the mouse again when the browser drops it %i ms after it gave it, as one let go of just before", async (after) => {
    now.isFull = true;
    start();
    const ask = canvas.requestPointerLock.bind(canvas);
    canvas.requestPointerLock = (async () => {
        await ask();
        if (now.asks === 2) setTimeout(() => ([now.held, now.byPage] = [false, true]), after);
    }) as never;
    press();
    await vi.advanceTimersByTimeAsync(2000);
    expect([isWhole(), now.asks]).toEqual([true, 3]);
});

it("lets the first mouse go also where the browser says yes a moment before it holds it", async () => {
    start();
    const ask = canvas.requestPointerLock.bind(canvas);
    canvas.requestPointerLock = (async () => {
        await ask();
        now.held = false;
        setTimeout(() => (now.held = true), 25);
    }) as never;
    press();
    await vi.advanceTimersByTimeAsync(2500);
    expect([isWhole(), now.isFull, now.fills]).toEqual([true, true, 1]);
});

it("asks no more once the menu is open again", async () => {
    now.isFull = true;
    start();
    press();
    await vi.advanceTimersByTimeAsync(150);
    const { asks } = now;
    escape();
    await vi.advanceTimersByTimeAsync(2000);
    expect([now.asks, now.held, useMenu.getState().open]).toEqual([asks, false, true]);
});

it("leaves the browser time to be done with the mouse let go of, which else takes the next one with it and opens the menu", async () => {
    now.isFull = true;
    start();
    Object.defineProperty(document, "exitPointerLock", {
        configurable: true,
        value: () => {
            [now.held, now.byPage] = [false, true];
            setTimeout(lose, 30);
        },
    });
    press();
    await vi.advanceTimersByTimeAsync(2000);
    expect([isWhole(), now.asks]).toEqual([true, 2]);
});

/** The pages this one stands in, from its own parent out. */
function frames(...origins: string[]) {
    if (origins.length === 0) Reflect.deleteProperty(location, "ancestorOrigins");
    else Object.defineProperty(location, "ancestorOrigins", { configurable: true, value: origins });
}
/** A match begins: nothing is held, and no press is left. */
const begin = (byPage = false) => {
    Object.assign(now, { isFull: true, byPage });
    useMenu.setState({ open: false });
    let isOn = true;
    const end = takeMouse(() => isOn);
    const before = stop;
    stop = () => (end(), before());
    return () => ((isOn = false), end());
};

it("holds the mouse as the next match begins on the same page, with no press at all", async () => {
    begin(true);
    await vi.advanceTimersByTimeAsync(50);
    expect([isWhole(), now.asks]).toEqual([true, 1]);
});

it("holds the mouse with the first key the truck is driven with, where a match opened a new page", async () => {
    begin();
    await vi.advanceTimersByTimeAsync(150);
    expect(now.held).toBe(false);
    key("KeyW");
    await vi.advanceTimersByTimeAsync(50);
    expect(isWhole()).toBe(true);
    const { asks } = now;
    key("KeyA");
    await vi.advanceTimersByTimeAsync(50);
    expect(now.asks).toBe(asks);
});

it("asks again with a later key where the browser was not ready, and not with every beat of a held one", async () => {
    begin();
    now.escapedAt = Date.now();
    key("KeyW");
    for (let beat = 0; beat < 20; beat++) {
        await vi.advanceTimersByTimeAsync(33);
        key("KeyW", { repeat: true });
    }
    expect([now.held, now.asks <= 4]).toEqual([false, true]);
    await vi.advanceTimersByTimeAsync(1300);
    key("KeyD");
    await vi.advanceTimersByTimeAsync(50);
    expect(isWhole()).toBe(true);
});

it("leaves the mouse alone with any other key", async () => {
    begin();
    await vi.advanceTimersByTimeAsync(200);
    const { asks } = now;
    for (const code of ["Tab", "Escape", "KeyM", "Enter"]) {
        key(code);
        await vi.advanceTimersByTimeAsync(200);
    }
    expect([now.asks, now.held]).toEqual([asks, false]);
});

const field = document.createElement("input");
it.each<[string, () => void, () => void, EventTarget?]>([
    ["in a field", () => document.body.append(field), () => field.remove(), field],
    ["over the menu", () => useMenu.setState({ open: true }), () => useMenu.setState({ open: false })],
    ["over the settings", () => useMenu.setState({ settingsOpen: true }), () => useMenu.setState({ open: false, settingsOpen: false })],
    ["for a panel that frees the pointer", () => useCursor.setState({ freed: true }), () => useCursor.setState({ freed: false })],
    ["under the loading screen", () => useLoading.setState({ covered: true }), () => useLoading.setState({ covered: false })],
    ["while another window or a panel round the game is in front", () => vi.mocked(document.hasFocus).mockReturnValue(false), () => vi.mocked(document.hasFocus).mockReturnValue(true)],
])("leaves the mouse alone %s, and takes it after", async (_, open, close, on) => {
    begin();
    await vi.advanceTimersByTimeAsync(200);
    const { asks } = now;
    open();
    key("KeyW", on ? { on } : {});
    await vi.advanceTimersByTimeAsync(200);
    const { asks: later } = now;
    close();
    expect(later).toBe(asks);
    key("KeyW");
    await vi.advanceTimersByTimeAsync(50);
    expect(now.held).toBe(true);
});

it("leaves the mouse to a panel that takes the keys as the match begins", async () => {
    const giveBack = takeInput({ onKey: () => false });
    begin(true);
    await vi.advanceTimersByTimeAsync(200);
    giveBack();
    expect([now.asks, now.held]).toEqual([0, false]);
    key("KeyW");
    await vi.advanceTimersByTimeAsync(50);
    expect(now.held).toBe(true);
});

it("leaves the mouse alone once the match is over", async () => {
    const end = begin();
    await vi.advanceTimersByTimeAsync(200);
    const { asks } = now;
    end();
    key("KeyW");
    await vi.advanceTimersByTimeAsync(200);
    expect(now.asks).toBe(asks);
});

it.each([
    ["on Spawnite", ["https://spawnite.com"], true],
    ["in a post on X, whose frame refuses each ask and has the platform tell the player so", ["https://spawnite.com", "https://x.com"], false],
])("asks for the mouse as it can be had: %s", async (_, origins, asks) => {
    frames(...origins);
    begin();
    key("KeyW");
    await vi.advanceTimersByTimeAsync(300);
    key("KeyW");
    await vi.advanceTimersByTimeAsync(300);
    expect([now.asks > 0, now.held]).toEqual([asks, asks]);
});

it("leaves Resume to the engine in a post on X", async () => {
    frames("https://spawnite.com", "https://x.com");
    start();
    escape();
    await vi.advanceTimersByTimeAsync(3000);
    press();
    await vi.advanceTimersByTimeAsync(2500);
    expect([now.asks, useMenu.getState().open, now.isFull]).toEqual([0, false, true]);
});

it.each([
    ["another browser", () => Reflect.deleteProperty(navigator, "userAgentData")],
    ["a browser a program drives", () => void Object.defineProperty(navigator, "webdriver", { configurable: true, get: () => true })],
    ["a screen with no mouse", () => vi.stubGlobal("matchMedia", () => ({ matches: false }))],
])("asks for nothing in %s", async (_, be) => {
    be();
    begin();
    key("KeyW");
    await vi.advanceTimersByTimeAsync(300);
    key("KeyW");
    await vi.advanceTimersByTimeAsync(300);
    Reflect.deleteProperty(navigator, "webdriver");
    expect(now.asks).toBe(0);
});

it("lets a mouse go that comes after the match is over", async () => {
    const end = begin();
    await vi.advanceTimersByTimeAsync(200);
    const ask = canvas.requestPointerLock.bind(canvas);
    canvas.requestPointerLock = (async () => {
        await new Promise((done) => setTimeout(done, 80));
        await ask();
    }) as never;
    key("KeyW");
    await vi.advanceTimersByTimeAsync(20);
    end();
    await vi.advanceTimersByTimeAsync(70);
    expect(now.held).toBe(true);
    await vi.advanceTimersByTimeAsync(400);
    expect(now.held).toBe(false);
});

it("does not take the mouse in the middle of a Resume, which loses it as the screen fills", async () => {
    start();
    begin();
    now.isFull = false;
    escape();
    await vi.advanceTimersByTimeAsync(2000);
    press();
    for (let beat = 0; beat < 40; beat++) {
        await vi.advanceTimersByTimeAsync(50);
        key("KeyW");
        now.isPressed = true;
    }
    expect([isWhole(), now.isFull, now.fills]).toEqual([true, true, 1]);
});
