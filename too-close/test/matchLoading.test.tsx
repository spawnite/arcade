// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LoadingProblemKind, LoadingStage } from "@spawnite/engine";
import type { ComponentType } from "react";
import { arrivals } from "../src/hud/arrival";

//  When the room has answered, a match that fills says when it starts (test/waitWords.test.ts).
let wait = "";
vi.mock("@spawnite/engine", async (load) => ({ ...(await load<object>()), useWorldRead: () => wait }));

const props = { value: 0.3, stage: LoadingStage.Page, label: "Joining the game", problem: null, retry: () => {} };
const own = { name: "Too Close", tagline: "32 trucks, four tornadoes." };
/** The app of a page that was moved, or was not. */
const load = async (said?: object) => {
    vi.resetModules();
    if (said) document.documentElement.dataset["arrival"] = JSON.stringify({ ...said, ...own });
    return (await import("../src/app/MatchLoading")).dress as { loadingScreen: ComponentType<typeof props>; sceneChangeScreen: ComponentType<typeof props>; menu: { title: string } };
};
const words = () => ["name", "tagline", "words"].map((part) => document.querySelector(`[data-loading-${part}]`)?.textContent);
afterEach(() => {
    cleanup();
    wait = "";
    delete document.documentElement.dataset["arrival"];
});

it("leaves the first load as the engine draws it", async () => expect(await load()).toEqual({}));

it("goes on with the words the page's first picture had, whatever the phase", async () => {
    const { loadingScreen: Screen } = await load(arrivals.royale);
    render(<Screen {...props} />);
    expect(words()).toEqual(["Match found", arrivals.royale.line, "Loading your match"]);
});

it("says when the match starts once the room has said so", async () => {
    wait = "Match starts in 0:21";
    const { loadingScreen: Screen } = await load(arrivals.royale);
    render(<Screen {...props} />);
    expect(words()).toEqual(["Match found", "Battle royale. Match starts in 0:21\nStay near your tornado. The top 4 of 8 go on.", "Loading your match"]);
});

it("says it as well where the page before was of a version that told no goal", async () => {
    wait = "Match starts in 0:21";
    const { loadingScreen: Screen } = await load({ ...arrivals.royale, line: "Battle royale" });
    render(<Screen {...props} />);
    expect(words()[1]).toBe("Battle royale. Match starts in 0:21");
});

it("finds no match where the game could not be joined, and keeps the way out", async () => {
    const { loadingScreen: Screen } = await load(arrivals.royale);
    render(<Screen {...props} problem={{ kind: LoadingProblemKind.Failure, title: "Couldn't join the game", detail: "" } as never} />);
    expect(words()[0]).toBe("Too Close");
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
});

it("gives the engine the game's own name back, for the screen of a game that stops later", async () => {
    document.body.insertAdjacentHTML("afterbegin", `<div id="spawnite-loading"><h1 data-loading-name>Match found</h1><p data-loading-tagline>Battle royale</p><p data-loading-words></p></div>`);
    const { loadingScreen: Screen } = await load(arrivals.royale);
    const { LoadingScreen } = await import("@spawnite/engine");
    const { rerender, unmount } = render(<Screen {...props} />);
    expect(document.getElementById("spawnite-loading")).toBeNull();
    //  What stands there is the move's word alone, also as the bar goes on.
    rerender(<Screen {...props} value={0.6} />);
    const seen = [...document.querySelectorAll("[data-loading-name] span:not([aria-hidden], :has(span)), [data-loading-name]:not(:has(span))")].map((each) => each.textContent);
    expect(seen).toEqual(["Match found"]);
    unmount();
    //  As the engine draws it over a game that threw.
    render(<LoadingScreen value={null} label="The game stopped with an error" />);
    expect(words().slice(0, 2)).toEqual([own.name, own.tagline]);
});

it("names the game, and no move, in the menu and on any later cover", async () => {
    const { sceneChangeScreen: Later, menu } = await load(arrivals.lobby);
    expect(menu.title).toBe("Too Close");
    render(<Later {...props} />);
    expect(words()).toEqual(["Too Close", own.tagline, "Joining the game"]);
});
