// @vitest-environment node
//  The chase's final board in a private room, by the buttons the page draws.
import { WorldProvider } from "@spawnite/engine";
import { readGameSeconds, readPlayerName, requirePlayerId, sendCommand, setTrait } from "@spawnite/engine/core";
import { startTestRoom, type TestPage } from "@spawnite/room/testing";
import { act, cleanup, render } from "@testing-library/react";
// @ts-expect-error It comes with vitest's own page, without its types.
import { JSDOM } from "jsdom";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { game } from "../src/game";
import { AfterRound } from "../src/hud/AfterRound";
import { findRound, Line, readRound, RoundPhase, RoundTrait, StandingTrait, stormSeconds } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

const openDocument = () => {
    const { window } = new JSDOM("<!doctype html>", { url: "http://localhost/", pretendToBeVisual: true });
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    for (const name of ["document", "navigator", "localStorage", "HTMLElement", "HTMLButtonElement", "HTMLIFrameElement", "SVGElement", "Element", "Node", "Event", "MouseEvent", "KeyboardEvent", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "MutationObserver", "DocumentFragment", "matchMedia"])
        vi.stubGlobal(name, window[name]);
    vi.stubGlobal("window", window);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
};

it("begins the next round with both at the host's own button, where the friend has none", async () => {
    const room = await startTestRoom({ game, kind: "lobby", privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const pages = await room.joinPages([{ name: "Ada" }, { name: "Bea" }]);
    const round = () => readRound(findRound(room.world))!;
    await room.play(0.5);
    await room.playUntil(sendCommand(pages[0]!.world, rounds.commands.start, {}));
    await room.playUntil(() => round().phase === RoundPhase.Storm, { maxSeconds: 20 });
    await room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { startedAt: readGameSeconds(step) - stormSeconds + 0.2 }));
    await room.playUntil(() => round().phase === RoundPhase.Over, { maxSeconds: 5 });
    openDocument();
    const show = (page: TestPage) =>
        render(<WorldProvider world={page.world}><AfterRound isTouch={false} /></WorldProvider>, { container: document.body.appendChild(document.createElement("div")) }).container;
    const [ada, bea] = pages.map(show);
    const play = (seconds: number) => act(async () => void (await room.play(seconds)));
    await play(0.5);
    const buttons = (screen: HTMLElement) => [...screen.querySelectorAll("button")].map((each) => each.textContent);
    expect([buttons(ada!), buttons(bea!)]).toEqual([["Play again"], []]);
    await act(async () => ada!.querySelector("button")!.click());
    await play(0.5);
    expect(round()).toMatchObject({ phase: RoundPhase.Ready, line: Line.Off });
    await act(async () => void (await room.playUntil(() => round().phase === RoundPhase.Storm, { maxSeconds: 8 })));
    const people = room.world.query(StandingTrait).map((car) => car.get(StandingTrait)!).filter(({ isPerson }) => isPerson);
    expect(people.map(({ name }) => name).sort()).toEqual(pages.map(({ player }) => readPlayerName(player)).sort());
}, 120_000);
