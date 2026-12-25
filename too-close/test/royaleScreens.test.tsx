// @vitest-environment node
import { WorldProvider } from "@spawnite/engine";
import { sendCommand, setTrait } from "@spawnite/engine/core";
import type { TestPage, TestRoom } from "@spawnite/room/testing";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
// @ts-expect-error It comes with vitest's own page, without its types.
import { JSDOM } from "jsdom";
import { afterEach, expect, it, vi } from "vitest";
import { AskRoyale } from "../src/hud/AskRoyale";
import { AfterRound } from "../src/hud/AfterRound";
import { NextWays } from "../src/hud/OutCard";
import { StartLine } from "../src/hud/StartLine";
import { Line, Mode, Next, RoundPhase, StandingTrait } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";
import { royale } from "../src/royale/numbers";
import { readLegs, readMatchEnd } from "../src/royale/rules";
import { open, putBack, reach, roundOf, skipTo, trucksOf } from "./royaleRoom";

//  Each case plays most of a match in a real room, which a busy machine does slowly.
vi.setConfig({ testTimeout: 120_000 });
vi.mock("@spawnite/engine", async (load) => ({ ...(await load<object>()), useLoading: (read: (state: { shadersCompiled: boolean }) => unknown) => read({ shadersCompiled: true }) }));
afterEach(() => {
    cleanup();
    putBack();
    vi.unstubAllGlobals();
});

/** The room under test wants Node, so the page's document comes up after it. */
const openDocument = () => {
    const { window } = new JSDOM("<!doctype html>", { url: "http://localhost/", pretendToBeVisual: true });
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    for (const name of ["document", "navigator", "localStorage", "HTMLElement", "HTMLButtonElement", "HTMLIFrameElement", "SVGElement", "Element", "Node", "Event", "MouseEvent", "KeyboardEvent", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "MutationObserver", "DocumentFragment", "matchMedia"])
        vi.stubGlobal(name, window[name]);
    vi.stubGlobal("window", window);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
};
const play = (room: TestRoom, seconds: number) => act(async () => void (await room.play(seconds)));
const show = (page: TestPage) =>
    render(
        <WorldProvider world={page.world}>
            <StartLine isTouch={false} />
            <AfterRound isTouch={false} />
            <NextWays isTouch={false} />
        </WorldProvider>,
        { container: document.body.appendChild(document.createElement("div")) },
    );
type Screen = ReturnType<typeof show>;
const press = async (room: TestRoom, screen: Screen, name: RegExp) => {
    await act(async () => void fireEvent.click(screen.getByRole("button", { name })));
    await play(room, 0.4);
};
const has = (screen: Screen, name: RegExp) => screen.queryByRole("button", { name }) !== null;

/** Ada, who leads the lobby, and Bea in the second round, one of them out. */
const second = async (out: "Ada" | "Bea" | "both") => {
    const { room, pages } = await reach(readLegs()[0]!.to - 5);
    await room.runAuthoritativeSystem((step) => {
        for (const car of step.world.query(StandingTrait)) {
            const { isPerson, name } = car.get(StandingTrait)!;
            if (isPerson) setTrait(step, car, StandingTrait, { points: out === "both" || out === name ? 0 : 1e5 });
        }
    });
    openDocument();
    const [ada, bea] = [show(pages[0]!), show(pages[1]!)];
    await play(room, 6);
    return { room, ada, bea };
};

it("offers the next match to who is out and leads the lobby, and says whom it waits for", async () => {
    const { room, ada, bea } = await second("Ada");
    expect(trucksOf(room.world).filter(({ isPerson }) => isPerson).map(({ name, isOut }) => [name, isOut]).sort()).toEqual([["Ada", true], ["Bea", false]]);
    expect([has(ada, /Play again/), bea.container.textContent]).toEqual([true, ""]);
    expect(ada.container.textContent).toBe("Play againOnce Bea is outLobby");
    await press(room, ada, /Play again/);
    expect(ada.container.textContent).toBe("You're readyWaiting for 1 friend still drivingLobby");
    await press(room, ada, /You're ready/);
    expect([has(ada, /Play again/), roundOf(room.world).next]).toEqual([true, Next.None]);
    await press(room, ada, /Lobby/);
    //  She sees the lobby at once, and the match goes on for Bea.
    expect(ada.container.textContent).toContain("Private match");
    expect([has(ada, /Play again/), bea.container.textContent]).toEqual([false, ""]);
    expect(roundOf(room.world).next).toBe(Next.Lobby);
});

it("lets who is out and leads nobody say they are ready, and shows it to the others", async () => {
    const { room, ada, bea } = await second("both");
    expect(bea.container.textContent).toBe("Ready for next matchStarts when all are readyLobby");
    await press(room, bea, /ready/i);
    expect([bea.container.querySelector(".is-on") !== null, ada.container.textContent]).toEqual([true, "Play againBea is readyLobby"]);
    await press(room, bea, /ready/i);
    expect([bea.container.querySelector(".is-on"), ada.container.textContent]).toEqual([null, "Play againStarts the next matchLobby"]);
    //  Nobody comes into the next match without a press of their own, and it starts with the last one.
    await press(room, ada, /Play again/);
    expect([ada.container.textContent, bea.container.textContent]).toEqual(["You're readyWaiting for BeaLobby", "Ready for next matchAda is waitingLobby"]);
    await press(room, bea, /ready/i);
    expect(roundOf(room.world)).toMatchObject({ leg: 0, phase: RoundPhase.Ready, line: Line.Off });
    expect([ada.container.textContent, bea.container.textContent]).toEqual(["", ""]);
});

it("has the next match and the way to the lobby on the final board", async () => {
    const { room, pages } = await reach(200);
    openDocument();
    const [ada, bea] = [show(pages[0]!), show(pages[1]!)];
    await skipTo(room, readMatchEnd() + royale.endSeconds - 0.1);
    await play(room, 3.6);
    expect(ada.container.textContent).toMatch(/^Play againStarts the next matchLobbyin 1[67]$/);
    expect(bea.container.textContent).toMatch(/^Ready for next matchStarts when all are readyLobbyin 1[67]$/);
    await press(room, ada, /Play again/);
    expect(ada.container.textContent).toMatch(/^You're readyWaiting for BeaLobbyin 1[567]$/);
    await press(room, bea, /ready/i);
    expect(roundOf(room.world)).toMatchObject({ leg: 0, phase: RoundPhase.Ready, line: Line.Off });
});

it("goes straight into a match from a play link, and from no other address", async () => {
    const { room, pages } = await open(["Ada"], false);
    await room.playUntil(sendCommand(pages[0]!.world, rounds.commands.mode, { isRoyale: false }));
    openDocument();
    const ask = (search: string) => render(<WorldProvider world={pages[0]!.world}><AskRoyale search={search} /></WorldProvider>);
    ask("?name=Ada");
    await play(room, 0.5);
    expect(roundOf(room.world)).toMatchObject({ mode: Mode.Chase, line: Line.Waiting });
    ask("?name=Ada&royale");
    await play(room, 0.5);
    expect(roundOf(room.world)).toMatchObject({ mode: Mode.Royale, line: Line.Off });
});
