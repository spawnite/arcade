// @vitest-environment jsdom
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { readFileSync } from "node:fs";
import { beginTrip, readBrowser } from "../src/hud/keptTrip";
import { arrivals, keepArrival } from "../src/hud/arrival";
import { toTenths, tripBrowsers, writeTrip } from "../src/round/tripLine";

let now = 0;
/** A page that opens at this second, `loaded` seconds into its load as its code runs. */
const open = (second: number, loaded = 0) => {
    now = second * 1000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    vi.spyOn(performance, "now").mockReturnValue(loaded * 1000);
    return beginTrip();
};
beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    delete document.documentElement.dataset["arrival"];
    return () => vi.restoreAllMocks();
});

it("tells of itself alone on a first visit", () => {
    const page = open(100, 2);
    now = 104_300;
    page.mark("place");
    expect(writeTrip(page.read())).toEqual({ kind: "tooclose-arrival", way: "first", step: "place", seconds: 6.3, navigation: "unknown", browser: "other", device: "computer" });
});

it("tells how far the page before it came that died as it loaded, and that it said no goodbye", () => {
    document.documentElement.dataset["arrival"] = JSON.stringify(arrivals.royale);
    const died = open(100, 1);
    now = 105_000;
    died.mark("place");
    delete document.documentElement.dataset["arrival"];
    const { last, way } = writeTrip(open(112, 2).read());
    expect(way).toBe("first");
    expect(last).toEqual({ way: "royale", step: "place", seconds: 6, closed: false, hidden: false, sameTab: true, gap: 5 });
});

/** The browser's own word that the page is hidden or shows. */
const hide = (isHidden: boolean) => {
    vi.spyOn(document, "hidden", "get").mockReturnValue(isHidden);
    document.dispatchEvent(new Event("visibilitychange"));
};

const script = readFileSync("public/arrival.js", "utf8");
/** A page whose files are not here yet: its script in the head alone has run. */
const beginPage = (second: number) => {
    now = second * 1000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    vi.spyOn(performance, "now").mockReturnValue(0);
    (0, eval)(script);
};
/** The browser takes the page away, and what stood in it. */
const leave = () => {
    window.dispatchEvent(new Event("pagehide"));
    for (const each of ["trip", "arrival"]) delete document.documentElement.dataset[each];
};

it("tells a page whose files never came, and how long somebody waited for them", () => {
    open(10).mark("shown");
    beginPage(100);
    now = 152_000;
    leave();
    beginPage(160);
    expect(writeTrip(open(160).read()).last).toEqual({ way: "first", step: "page", seconds: 52, closed: true, hidden: false, sameTab: true, gap: 8 });
});

it("tells a phone that was locked as its files came, whether it was closed then or died", () => {
    for (const isClosed of [true, false]) {
        beginPage(100);
        now = 105_000;
        hide(true);
        now = 152_000;
        if (isClosed) {
            window.dispatchEvent(new Event("pagehide"));
            hide(true);
        }
        for (const each of ["trip", "arrival"]) delete document.documentElement.dataset[each];
        vi.restoreAllMocks();
        beginPage(160);
        expect(writeTrip(open(160).read()).last).toMatchObject({ step: "page", seconds: isClosed ? 52 : 5, closed: isClosed, hidden: true });
        delete document.documentElement.dataset["trip"];
    }
});

it("tells of itself where the browser keeps nothing, and is no hindrance", () => {
    for (const each of ["getItem", "setItem", "removeItem"] as const)
        vi.spyOn(Storage.prototype, each).mockImplementation(() => {
            throw new Error("denied");
        });
    beginPage(100);
    expect(writeTrip(open(102, 2).read())).toMatchObject({ step: "game", seconds: 2 });
    leave();
});

it("tells which match the page was on its way to", () => {
    vi.spyOn(Date, "now").mockReturnValue(99_500);
    keepArrival(arrivals.chase);
    beginPage(100);
    leave();
    beginPage(160);
    expect(writeTrip(open(160).read()).last).toMatchObject({ way: "chase", step: "page" });
});

it("goes on where the page's script began, and tells of the page before both", () => {
    open(10).mark("shown");
    beginPage(100);
    const page = open(103, 3);
    expect(writeTrip(page.read())).toMatchObject({ step: "game", seconds: 3, last: { step: "shown", sameTab: true } });
    //  The script's own goodbye is the game's by now.
    leave();
    expect(writeTrip(open(110).read()).last).toMatchObject({ step: "game", closed: true });
});

it("tells when the files came, by their first time alone, and the page after it tells that once", () => {
    const page = open(100);
    now = 112_000;
    page.note("files");
    now = 114_000;
    page.note("files");
    expect(writeTrip(page.read())).toMatchObject({ files: 12 });
    leave();
    const next = open(120);
    expect(writeTrip(next.read()).last).toMatchObject({ step: "game", files: 12 });
    expect(writeTrip(next.read())).not.toHaveProperty("files");
    leave();
    expect(writeTrip(open(130).read()).last).not.toHaveProperty("files");
});

it("knows a page that closed from one that died: every browser hides a page once it said goodbye", () => {
    open(100);
    window.dispatchEvent(new Event("pagehide"));
    hide(true);
    vi.restoreAllMocks();
    expect(writeTrip(open(101).read()).last).toMatchObject({ step: "game", closed: true, hidden: false });
});

it("knows one that died behind a locked phone", () => {
    open(100);
    hide(true);
    vi.restoreAllMocks();
    expect(writeTrip(open(101).read()).last).toMatchObject({ closed: false, hidden: true });
});

it("knows the page of another tab, which may still be open", () => {
    open(100);
    sessionStorage.clear();
    expect(writeTrip(open(101).read()).last).toMatchObject({ closed: false, sameTab: false });
});

it("opens where the browser keeps nothing", () => {
    for (const each of ["getItem", "setItem"] as const)
        vi.spyOn(Storage.prototype, each).mockImplementation(() => {
            throw new Error("denied");
        });
    const page = open(100);
    page.mark("shown");
    expect(writeTrip(page.read())).toMatchObject({ step: "shown" });
});

it("names a search that was under way, and each way", () => {
    for (const [name, arrival] of Object.entries(arrivals)) {
        document.documentElement.dataset["arrival"] = JSON.stringify(arrival);
        const page = open(100);
        page.mark("next");
        expect(writeTrip(page.read())).toMatchObject({ way: name, step: "next" });
    }
});

it.each(["{", "7", '{"way":9,"step":1}', '{"way":"x","step":2,"began":1,"saidAt":2}'])("reads no nonsense of the device: %s", (kept) => {
    localStorage.setItem("too-close-trip", kept);
    expect(writeTrip(open(100).read()).last).toBeUndefined();
});

it.each([
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/159.0 Mobile/15E148 Safari/604.1", "safari"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15", "safari"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0", "firefox"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0", "chrome"],
])("knows the browser of %s", (agent, name) => expect(tripBrowsers[readBrowser(agent)]).toBe(name));

it("keeps every number inside what the command takes", () => {
    expect([toTenths(-3), toTenths(0.26), toTenths(1e9), toTenths(Number.NaN)]).toEqual([0, 3, 36_000, 0]);
});

it("prints nothing but the words it knows", () => {
    onTestFinished(() => localStorage.clear());
    const words = JSON.stringify(writeTrip(open(100).read()));
    expect(words).not.toMatch(/http|localhost|Mozilla|jsdom|room|player/i);
});
