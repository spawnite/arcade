// @vitest-environment node
import { holdInput, WorldProvider } from "@spawnite/engine";
import { requirePlayerId } from "@spawnite/engine/core";
import { startTestRoom, type TestPage, type TestRoom } from "@spawnite/room/testing";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
// @ts-expect-error It comes with vitest's own page, without its types.
import { JSDOM } from "jsdom";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { driving } from "../src/car/inputs";
import { game } from "../src/game";
import { StartLine } from "../src/hud/StartLine";
import { readMyStanding } from "../src/round/roundRecord";
import { mostPlayers } from "../src/room";

afterEach(() => {
    cleanup();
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
const play = (room: TestRoom, seconds: number) =>
    act(async () => {
        for (let at = 0; at < seconds - 1e-6; at += 1 / 60) await room.play(1 / 60);
    });
/** The lobby as Ada's page has it, on a real room, with others there. */
const open = async (others: number, latencyMilliseconds = 100) => {
    const room = await startTestRoom({ game, privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const ada = await room.joinPage({ name: "Ada", link: { latencyMilliseconds } });
    for (let n = 0; n < others; n++) await room.joinPage({ name: `Bea ${n}` });
    await room.play(1);
    openDocument();
    const lobby = render(
        <WorldProvider world={ada.world}>
            <StartLine isTouch={false} />
        </WorldProvider>,
    );
    await play(room, 0.5);
    return { room, ada, lobby };
};
const wears = (page: TestPage) => readMyStanding(page.world)!;

it.each([
    [120, 0.1],
    [500, 0.1],
    [500, 0.17],
])("takes every one of eight quick presses at %i ms, one each %d s, and never steps back", async (latency, every) => {
    const { room, ada, lobby } = await open(0, latency);
    const { slamRight } = driving.inputs;
    const paints = [wears(ada).paint];
    const look = () => {
        const { paint } = wears(ada);
        if (paint !== paints.at(-1)) paints.push(paint);
    };
    for (let press = 0; press < 8; press++)
        for (const isDown of [true, false]) {
            holdInput(ada, slamRight, isDown);
            await play(room, every / 2);
            look();
        }
    for (let n = 0; n < 20; n++) {
        await play(room, 0.05);
        look();
    }
    expect(paints).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);

    //  And by the arrow.
    const { body } = wears(ada);
    for (let press = 0; press < 5; press++) {
        await act(async () => void fireEvent.click(lobby.getByRole("button", { name: "Next truck" })));
        await play(room, every);
    }
    await play(room, 1);
    expect(wears(ada).body).toBe((body + 5) % 3);
});

it("shows the choice of the truck, and an invite while a place is free", async () => {
    const { room, lobby } = await open(mostPlayers - 2);
    expect(lobby.getByRole("group", { name: "Paint" })).toBeTruthy();
    expect(lobby.getByRole("button", { name: /Invite friends/ })).toBeTruthy();
    await room.joinPage({ name: "Kim" });
    await play(room, 0.5);
    expect(lobby.queryByRole("button", { name: /Invite friends/ })).toBeNull();
    expect(lobby.getByText(`Players ${mostPlayers}/${mostPlayers}`)).toBeTruthy();
});
