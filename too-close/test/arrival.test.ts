// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";
import { After, Mode, QuickState } from "../src/round/roundRecord";
import { arrivals, decideArrival, forgetArrival, keepArrival, readSaid } from "../src/hud/arrival";
import { goals } from "../src/hud/says";
import { score } from "../src/round/leader";
import { royale } from "../src/royale/numbers";
import { LegKind, readGoOnOf, readLegAt, readLegs } from "../src/royale/rules";

const script = readFileSync("public/arrival.js", "utf8");
const [name, line, label] = ["Too Close", "32 trucks, four tornadoes.", "Loading the game"];

/** The next page in the same tab: its script runs in the head, before the engine's first screen is there. */
const open = async (loadedFor = 0) => {
    document.documentElement.innerHTML = "<head></head><body></body>";
    delete document.documentElement.dataset["arrival"];
    vi.spyOn(performance, "now").mockReturnValue(loadedFor);
    (0, eval)(script);
    document.body.innerHTML = `<div id="spawnite-loading"><h1 data-loading-name>${name}</h1><p data-loading-tagline>${line}</p>
        <div data-loading-mark aria-valuetext="${label}"></div><p data-loading-words>${label}</p></div>`;
    await Promise.resolve();
    const read = (part: string) => document.querySelector(`[data-loading-${part}]`)!.textContent;
    expect(document.querySelector("[data-loading-mark]")!.getAttribute("aria-valuetext")).toBe(read("words"));
    return [read("name"), read("tagline"), read("words")];
};
beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: 1_000_000 });
    sessionStorage.clear();
    return () => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    };
});

const at = { isQuick: false, quick: QuickState.Open as string, after: After.None, isRoyale: true, homeIn: Infinity };
const inMatch = { ...at, isQuick: true, quick: QuickState.None as string };
it.each([
    ["a lobby that searches for nothing", at, undefined],
    ["the lobby's search, whose match can come in the step that moves its players", { ...at, quick: QuickState.Searching }, arrivals.royale],
    ["the lobby's search the queue has not answered yet", { ...at, quick: QuickState.Asking }, arrivals.royale],
    ["the lobby's match of the battle royale", { ...at, quick: QuickState.Found }, arrivals.royale],
    ["the lobby's match of the chase", { ...at, quick: QuickState.Found, isRoyale: false }, arrivals.chase],
    ["a search somebody takes back", { ...at, quick: QuickState.Stopping }, undefined],
    ["a search that failed", { ...at, quick: QuickState.Failed }, undefined],
    ["a private match, which stays in the lobby's own room", { ...at, after: After.Home }, undefined],
    ["a match somebody drives in", inMatch, undefined],
    ["Play again that still waits for a friend", { ...inMatch, after: After.Waits }, undefined],
    ["Play again", { ...inMatch, after: After.Searching }, arrivals.royale],
    ["Play again in the chase, found", { ...inMatch, after: After.Found, isRoyale: false }, arrivals.chase],
    ["the way back to the lobby", { ...inMatch, after: After.Home }, arrivals.lobby],
    ["the board's last second, for whoever chose nothing", { ...inMatch, homeIn: 1 }, arrivals.lobby],
    ["the board before it", { ...inMatch, homeIn: 2 }, undefined],
    ["the board's last second, for whoever looks for another match", { ...inMatch, homeIn: 1, after: After.Searching }, arrivals.royale],
    ["the board's last second, for whoever waits for a friend", { ...inMatch, homeIn: 1, after: After.Waits }, undefined],
    ["a way back the lobby refused", { ...inMatch, after: After.Refused }, undefined],
])("knows where the next page goes: %s", (_, from, to) => expect(decideArrival(from)).toBe(to));

it("says nothing new on a first visit, with the game's own words", async () => {
    expect(await open()).toEqual([name, line, label]);
    expect(readSaid()).toBeUndefined();
});

it("says the match from the page's first picture, and hands the game's own words on", async () => {
    keepArrival(arrivals.royale);
    expect(await open()).toEqual(["Match found", "Battle royale\nStay near your tornado. The top 4 of 8 go on.", "Loading your match"]);
    expect(readSaid()).toEqual({ ...arrivals.royale, name, tagline: line });
});

it("promises what holds in the round a newcomer drives in: they get a truck in the first alone", () => {
    const last = readLegs()[readLegAt(royale.takesUntil)]!;
    expect([last.kind, last.round]).toEqual([LegKind.Round, 0]);
    expect(goals.royale).toBe(`Stay near your tornado. The top ${readGoOnOf(0)} of ${royale.onAStorm} go on.`);
});

it("counts as many as the chase pays", () => {
    expect(goals.chase).toBe(`The ${score.shares.length} closest to the tornado score.`);
});

it("sets the goal on a line of its own, from the first picture on", () => {
    expect(readFileSync("src/styles.css", "utf8")).toMatch(/\[data-loading-tagline\] \{\s*white-space: pre-line;/);
});

it("says the lobby, over the game's own line", async () => {
    keepArrival(arrivals.lobby);
    expect(await open()).toEqual(["Back to the lobby", line, "Loading the lobby"]);
});

it("says it once: a refresh of the match's page has the first words again", async () => {
    keepArrival(arrivals.chase);
    expect((await open())[1]).toBe("Chase\nThe 3 closest to the tornado score.");
    expect(await open()).toEqual([name, line, label]);
});

it("believes no old note: whoever comes later has the first words, and the note is gone", async () => {
    keepArrival(arrivals.royale);
    vi.setSystemTime(1_003_000);
    expect(await open()).toEqual([name, line, label]);
    expect(sessionStorage.getItem("too-close-arrival")).toBeNull();
});

it("has the first words on a page refreshed as it searched", async () => {
    keepArrival(arrivals.royale);
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type: "reload" } as unknown as PerformanceEntry]);
    expect(await open()).toEqual([name, line, label]);
});

it("counts to where the page's own load began, however long its files take", async () => {
    keepArrival(arrivals.royale);
    vi.setSystemTime(1_021_000);
    expect((await open(20_000))[0]).toBe("Match found");
});

it("forgets a match that never came", async () => {
    keepArrival(arrivals.royale);
    forgetArrival();
    expect((await open())[0]).toBe(name);
});

it.each(["", "null", "7", "{}", '{"at":1000000}', "[]", '{"at":"x","title":3}'])("reads no nonsense: %s", async (note) => {
    sessionStorage.setItem("too-close-arrival", note);
    expect(await open()).toEqual([name, line, label]);
});

it("opens where the browser keeps nothing", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("denied");
    });
    keepArrival(arrivals.royale);
    expect(await open()).toEqual([name, line, label]);
});

it("runs before the page is painted: a plain script of our own in the head, which the site's policy allows", () => {
    const head = /<head>[\s\S]*<\/head>/.exec(readFileSync("index.html", "utf8"))![0];
    expect(head).toMatch(/<script src="\/arrival\.js"><\/script>/);
    expect(head).not.toMatch(/<script(?![^>]*\bsrc=)/);
});
