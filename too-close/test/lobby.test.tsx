// @vitest-environment node
import { holdInput, WorldProvider } from "@spawnite/engine";
import { QueueJoinRefusal, requirePlayerId, requireRoomId, sendCommand, setTrait } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom, type TestPage, type TestRoom } from "@spawnite/room/testing";
import { act, cleanup, fireEvent, render, within } from "@testing-library/react";
// @ts-expect-error It comes with vitest's own page, without its types.
import { JSDOM } from "jsdom";
import { PerspectiveCamera } from "three";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { driving } from "../src/car/inputs";
import { game } from "../src/game";
import { EmptyPlace, Lobby, type LobbyLooks } from "../src/hud/Lobby";
import { readBack, readNoInvite, StartLine } from "../src/hud/StartLine";
import { quickMatch } from "../src/round/quick";
import { Line, readMyStanding, StandingTrait, waitsForPage } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";
import { goNext } from "../src/round/ways";
import { mostPlayers } from "../src/room";
import { aimAtLine } from "../src/views/camera/chase";
import { arrange, footing, readPicture } from "../src/views/lineUp";
import { shown } from "../src/views/scene";
import { putBack, roundOf, storm } from "./royaleRoom";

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
const play = (room: TestRoom, seconds: number) =>
    act(async () => {
        for (let at = 0; at < seconds - 1e-6; at += 1 / 60) await room.play(1 / 60);
    });
/** The lobby as Ada's page has it, on a real room, with others there. */
const open = async (others: number, latencyMilliseconds = 100) => {
    const room = await startTestRoom({ game, privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const ada = await room.joinPage({ name: "Ada", link: { latencyMilliseconds } });
    const beas = [];
    for (let n = 0; n < others; n++) beas.push(await room.joinPage({ name: `Bea ${n}` }));
    await room.play(1);
    openDocument();
    const lobby = show(ada);
    await play(room, 0.5);
    return { room, ada, beas, lobby };
};
/** A page's lobby, in a place of its own. */
const show = (page: TestPage) =>
    render(
        <WorldProvider world={page.world}>
            <StartLine isTouch={false} />
        </WorldProvider>,
        { container: document.body.appendChild(document.createElement("div")) },
    );
const press = async ({ container }: ReturnType<typeof show>, room: TestRoom, name: RegExp) => {
    await act(async () => void fireEvent.click(within(container).getByRole("button", { name })));
    await play(room, 0.5);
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
        await act(async () => void fireEvent.click(lobby.getByRole("button", { name: "Next car" })));
        await play(room, every);
    }
    await play(room, 1);
    expect(wears(ada).body).toBe((body + 5) % 3);
});

it("shows the choice of the truck, and one open place for a friend until the party is full", async () => {
    const { room, lobby } = await open(mostPlayers - 2);
    await press(lobby, room, /^Paint$/);
    expect(lobby.getByRole("group", { name: "Paint" })).toBeTruthy();
    expect(lobby.getAllByRole("button", { name: /Invite a friend/ })).toHaveLength(1);
    await room.joinPage({ name: "Kim" });
    await play(room, 0.5);
    expect(lobby.queryByRole("button", { name: /Invite a friend/ })).toBeNull();
    //  Everybody stands on the road, so nothing lists them, and the private match says how many.
    await press(lobby, room, /Private match or/);
    expect(lobby.queryByRole("listitem")).toBeNull();
    expect(lobby.container.textContent).toContain(`${mostPlayers} of ${mostPlayers} players`);
});

it.each([0, 1, 2, 3])("has the open place where it stood from the first moment after a search is cancelled, with %i friends", async (others) => {
    const { room, lobby } = await open(others);
    //  The picture as a phone on its side has it, which no test draws.
    const cars = shown.cars;
    const camera = new PerspectiveCamera();
    const trucks = Array.from({ length: others + 1 }, () => ({}) as (typeof cars)[number]);
    onTestFinished(() => void ((shown.cars = cars), (footing.camera = undefined)));
    [shown.cars, footing.camera] = [trucks, camera];
    vi.stubGlobal("innerWidth", 844);
    vi.stubGlobal("innerHeight", 390);
    camera.aspect = 844 / 390;
    aimAtLine(camera, readPicture(trucks.length, "low"), footing, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    arrange(trucks, trucks[0]);
    await play(room, 0.2);

    const find = () => lobby.container.querySelector<HTMLElement>(".lob-place");
    const read = (box: HTMLElement) => `${box.className} ${box.style.cssText}`;
    const before = read(find()!);
    expect(before).toContain("--middle");
    //  Every place that comes onto the page, as it is before the page is drawn.
    const seen: string[] = [];
    const watch = new MutationObserver(() => find() && seen.push(read(find()!)));
    watch.observe(lobby.container, { childList: true, subtree: true });
    await press(lobby, room, /^Play/);
    expect(find()).toBeNull();
    await act(async () => void (await new Promise((done) => setTimeout(done, 800))));
    await press(lobby, room, /Cancel/);
    await play(room, 1);
    watch.disconnect();
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set([...seen, read(find()!)])).toEqual(new Set([before]));
});

it("gives the host two games, a search and a private match, and shows a friend the same without a press", async () => {
    const { room, beas, lobby: ada } = await open(1);
    const bea = show(beas[0]!);
    await play(room, 0.3);
    const both = [ada, bea];
    const has = ({ container }: typeof ada, name: RegExp) => within(container).queryByRole("button", { name }) !== null;
    //  Home: the mode's row opens both, and a pick closes it, the one that stands included.
    for (const name of [/^Chase/, /^Chase/, /^Battle royale/, /^Battle royale/]) {
        await press(ada, room, /Change/);
        expect(has(ada, /Change/)).toBe(false);
        await press(ada, room, name);
        expect(ada.container.querySelector('[data-spot="mode"]')!.textContent).toMatch(name);
    }
    expect([/^Chase/, /Battle royale/, /^Play/, /Private match or/].map((name) => has(bea, name))).toEqual([false, false, false, false]);
    expect(bea.container.textContent).toContain("Waiting for Ada to start");
    expect(ada.container.textContent).toContain("with Bea 0");
    expect(ada.container.textContent).toContain("32 trucks. Stay near your tornado.");
    for (const { container } of both) expect(container.textContent).not.toMatch(/computer|storm/i);

    //  The private match's screen opens for both. It has the same rows in either mode: the picture stands on the block, and
    //  would go up and down with one that comes and goes.
    const readRows = ({ container }: typeof ada) => [...container.querySelectorAll(".lob-block [data-spot]")].map((row) => row.getAttribute("data-spot"));
    await press(ada, room, /Private match or/);
    const rows = both.map(readRows);
    expect(rows[0]).toEqual(["set-drivers", "set-mode", "invite", "go"]);
    for (const { container } of both) {
        expect(container.textContent).toContain("2 of 12 players, 30 computer drivers");
        expect(container.querySelector('[data-spot="set-drivers"]')!.textContent).toBe("Computer driversAlways on");
    }
    expect([has(ada, /Start private match/), has(ada, /Computer drivers/), has(bea, /Start private match/), has(bea, /Mode/)]).toEqual([true, false, false, false]);
    await press(ada, room, /Mode: next/);
    expect(both.map(readRows)).toEqual(rows);
    for (const { container } of both) expect(container.textContent).toContain("2 of 12 players, 6 computer drivers");
    await press(ada, room, /Computer drivers: next/);
    for (const { container } of both) expect(container.textContent).toContain("2 of 12 players, no computer drivers");
    await press(ada, room, /Back/);
    expect(has(ada, /^Play/)).toBe(true);

    //  A search shows on both pages, and the button that began it ends it.
    await press(ada, room, /^Play/);
    for (const { container } of both) expect(container.textContent).toMatch(/Finding players0:0\d/);
    expect([has(bea, /Cancel/), has(bea, /Leave/), has(ada, /Private match or/)]).toEqual([false, true, false]);
    await act(async () => void (await new Promise((done) => setTimeout(done, 400))));
    await press(ada, room, /Cancel/);
    await play(room, 1);
    expect([has(ada, /^Play/), has(ada, /Private match or/)]).toEqual([true, true]);
});

it("says who is still loading, waits for them with the start, and then offers it", async () => {
    const { room, lobby } = await open(0);
    const cal = await room.joinPage({ name: "Cal", loaded: false });
    await press(lobby, room, /Private match or/);
    await play(room, 1);
    expect(lobby.container.textContent).toContain("Cal is still loading");
    expect(lobby.queryByRole("button", { name: /Start/ })).toBeNull();

    //  Too long: the match goes on without that page.
    await play(room, waitsForPage);
    expect(lobby.getByRole("button", { name: /Start/ })).toBeTruthy();
    expect(lobby.getByText("Cal is still loading and joins late")).toBeTruthy();

    cal.sendLoaded();
    await play(room, 0.5);
    expect(lobby.container.textContent).not.toContain("loading");
}, 60_000);

it("never says that the own page is loading", async () => {
    const room = await startTestRoom({ game, privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const ada = await room.joinPage({ name: "Ada", loaded: false });
    await room.play(2);
    openDocument();
    const lobby = show(ada);
    await press(lobby, room, /Private match or/);
    expect(lobby.container.textContent).not.toMatch(/loading/i);
    expect(lobby.getByRole("button", { name: /Start/ })).toBeTruthy();
}, 60_000);

it("tells a search that ended once, until the next choice", async () => {
    const room = await startTestRoom({ game, kind: "lobby", privateRoom: { leaderPlayerId: requirePlayerId("Ada") }, queue: createTestQueue({ onJoinQueue: () => QueueJoinRefusal.Unavailable }) });
    onTestFinished(() => room.close());
    const ada = await room.joinPage({ name: "Ada" });
    await room.play(1);
    openDocument();
    const lobby = show(ada);
    await play(room, 0.5);
    await press(lobby, room, /^Play/);
    //  The press shows as taken for a moment of the page's own clock.
    await act(async () => void (await new Promise((done) => setTimeout(done, 1700))));
    await play(room, 1);
    expect(lobby.getByText("The search ended with no match")).toBeTruthy();
    expect(lobby.getByRole("button", { name: /^Try again/ })).toBeTruthy();
    await press(lobby, room, /Change/);
    await press(lobby, room, /^Battle royale/);
    expect(lobby.queryByText("The search ended with no match")).toBeNull();
    expect(lobby.getByRole("button", { name: /^Play/ })).toBeTruthy();
}, 60_000);

//  Cancel comes up under the finger that pressed Play, and Play under the one that pressed Cancel.
it("ends a search at a press soon after Play, and starts none at a second press there", async () => {
    const room = await startTestRoom({ game, kind: "lobby", privateRoom: { leaderPlayerId: requirePlayerId("Ada") }, queue: createTestQueue() });
    onTestFinished(() => room.close());
    const ada = await room.joinPage({ name: "Ada" });
    await room.play(1);
    openDocument();
    const lobby = show(ada);
    await play(room, 0.5);
    const quick = () => roundOf(room.world).quick;
    const wait = (ms: number) => act(async () => void (await new Promise((done) => setTimeout(done, ms))));
    await press(lobby, room, /^Play/);
    expect(quick()).toBe("searching");
    await wait(400);
    await press(lobby, room, /^Cancel/);
    expect(quick()).toBe("open");
    expect(within(lobby.container).getByRole<HTMLButtonElement>("button", { name: /^Play/ }).disabled).toBe(true);
    await press(lobby, room, /^Play/);
    expect(quick()).toBe("open");
    await wait(1600);
    await press(lobby, room, /^Play/);
    expect(quick()).toBe("searching");
}, 60_000);

it("takes a Cancel 0.3 s after Play and never dims it, and a Play 1.5 s after Cancel, dimmed until then", () => {
    openDocument();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    onTestFinished(() => void vi.useRealTimers());
    const did: string[] = [];
    const on = { choose() {}, openPrivate() {}, play: () => did.push("play"), start() {}, cancel: () => did.push("cancel"), fill() {}, leave() {}, settings() {} };
    const looks: LobbyLooks = { isRoyale: true, isPrivate: false, mayChoose: true, host: null, search: null, hasFailed: false, areFriendsAway: false, isHostLeaving: false, hasDrivers: true, loading: null, loader: null, noInvite: null, people: 1, friend: null, isNew: false, driving: [], isEnding: false, back: null };
    const draw = (search: LobbyLooks["search"]) => <Lobby looks={{ ...looks, search }} on={on} paint="#d9261c" isTouch truck={null} />;
    const searching = (seconds = 0) => draw({ state: "finding", seconds, mayCancel: true });
    const lobby = render(draw(null), { container: document.body.appendChild(document.createElement("div")) });
    const button = (name: RegExp) => within(lobby.container).getByRole<HTMLButtonElement>("button", { name });
    const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

    fireEvent.click(button(/^Play/));
    lobby.rerender(searching());
    pass(200);
    expect(button(/^Cancel/).disabled).toBe(false);
    fireEvent.click(button(/^Cancel/));
    expect(did).toEqual(["play"]);
    //  The clock beside it draws the box anew, which begins no wait.
    lobby.rerender(searching(1));
    pass(200);
    fireEvent.click(button(/^Cancel/));
    expect(did).toEqual(["play", "cancel"]);

    lobby.rerender(draw(null));
    pass(1400);
    expect(button(/^Play/).disabled).toBe(true);
    fireEvent.click(button(/^Play/));
    expect(did).toEqual(["play", "cancel"]);
    pass(200);
    expect(button(/^Play/).disabled).toBe(false);
    fireEvent.click(button(/^Play/));
    expect(did).toEqual(["play", "cancel", "play"]);
});

it("says that a matched room waits, until its round starts", async () => {
    const room = await startTestRoom({ game, queue: createTestQueue(), kind: "quick", roomId: requireRoomId("storm") });
    onTestFinished(() => room.close());
    //  A page that loaded and is alone would begin the match at once.
    await room.joinPage({ name: "Cal", loaded: false });
    const ada = await room.joinPage({ name: "Ada" });
    openDocument();
    const lobby = show(ada);
    await play(room, 0.5);
    expect(lobby.container.textContent).toMatch(/Waiting for players0:0\d/);
    expect(lobby.queryByRole("button")).toBeNull();
    await play(room, 30);
    expect(lobby.queryByText("Waiting for players")).toBeNull();
}, 120_000);

/** A private royale under way with Ada, who leads, Bea and Cal in it. */
const openMatch = async () => {
    const room = await startTestRoom({ game, queue: createTestQueue(), kind: "lobby", roomId: requireRoomId("lobby"), privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const [ada, bea, cal] = await room.joinPages([{ name: "Ada" }, { name: "Bea" }, { name: "Cal" }]);
    await room.play(0.5);
    await room.playUntil(sendCommand(ada.world, rounds.commands.mode, { isRoyale: true }));
    await room.playUntil(sendCommand(ada.world, quickMatch.commands.private, { isOpen: true }));
    await room.playUntil(sendCommand(ada.world, rounds.commands.start, {}));
    await storm(room);
    const putOut = (name: string) =>
        act(async () => {
            await room.runAuthoritativeSystem((step) => setTrait(step, step.world.query(StandingTrait).find((each) => each.get(StandingTrait)!.name === name)!, StandingTrait, { isOut: true }));
            await room.play(0.5);
        });
    /** Out of the match, and in the lobby by the own press. */
    const leave = async (page: TestPage, name: string) => {
        await putOut(name);
        await act(async () => void (await room.playUntil(goNext(page.world, "lobby"))));
        await play(room, 0.5);
    };
    openDocument();
    return { room, ada, bea, cal, putOut, leave };
};

it("tells a guest who left a match who still drives, and once nobody does whom the lobby waits for", async () => {
    const { room, bea, putOut, leave } = await openMatch();
    await leave(bea, "Bea");
    const { container } = show(bea);
    await play(room, 0.2);
    expect(container.textContent).toContain("2 friends are still driving");
    expect(container.textContent).not.toContain("to start");
    await putOut("Ada");
    expect(container.textContent).toContain("Cal is still driving");
    //  The room takes no truck and no paint from whoever has none on the land: nothing offers them.
    expect(within(container).queryByRole("group", { name: "Paint" })).toBeNull();
    expect(within(container).queryByRole("button", { name: "Next car" })).toBeNull();
    //  Nobody of us stands on the road: a list says who is here, the next friend is asked for beside it, and there is a way out.
    expect(within(container).getAllByRole("listitem").map((each) => each.textContent)).toEqual(["Bea", "AdaHost", "Cal"]);
    expect(within(container).getByRole("button", { name: "Invite friends" })).toBeTruthy();
    expect(within(container).getByRole("button", { name: "Leave" })).toBeTruthy();
    //  The match still stands: Ada is out, and looks at the board.
    await putOut("Cal");
    expect(roundOf(room.world).line).toBe(Line.Off);
    expect(container.textContent).not.toContain("still driving");
    expect(container.textContent).toContain("Waiting for Ada to start");
}, 90_000);

it("tells the host the same, and gives the host the start back after it", async () => {
    const { room, ada, putOut, leave } = await openMatch();
    await leave(ada, "Ada");
    const { container } = show(ada);
    await play(room, 0.2);
    expect(container.textContent).toContain("2 friends are still driving");
    expect(within(container).queryByRole("button", { name: /^Play|Start private|Back/ })).toBeNull();
    expect(within(container).getByRole("button", { name: "Leave" })).toBeTruthy();
    expect(within(container).queryByRole("button", { name: "Next car" })).toBeNull();
    await putOut("Bea");
    expect(container.textContent).toContain("Cal is still driving");
    await putOut("Cal");
    expect(roundOf(room.world).line).toBe(Line.Waiting);
    expect(container.textContent).not.toContain("still driving");
    expect(within(container).getByRole("button", { name: /^Play|Start private/ })).toBeTruthy();
    //  And the truck's choice with it, which the room takes again.
    const { body } = wears(ada);
    await act(async () => void fireEvent.click(within(container).getByRole("button", { name: "Next car" })));
    await play(room, 0.5);
    expect(wears(ada).body).toBe((body + 1) % 3);
}, 90_000);

it("says for a while that the host brought everybody back, and nothing of it to the host", async () => {
    const { room, ada, bea, putOut, leave } = await openMatch();
    const hers = show(bea).container;
    const own = show(ada).container;
    for (const name of ["Bea", "Cal"]) await putOut(name);
    await leave(ada, "Ada");
    expect(roundOf(room.world).line).toBe(Line.Waiting);
    expect(hers.textContent).toContain("Ada brought everyone back");
    expect(own.textContent).toContain("Private match");
    expect(own.textContent).not.toContain("brought");
    //  Whoever comes now was in no match.
    const dot = await room.joinPage({ name: "Dot" });
    const late = show(dot).container;
    await play(room, 0.5);
    expect(late.textContent).toContain("Waiting for Ada to start");
    expect(late.textContent).not.toContain("brought");
    await play(room, 8);
    expect(hers.textContent).not.toContain("brought");
    expect(hers.textContent).toContain("4 of 12 players");
}, 90_000);

it("says who was not ready to play again, where somebody was", async () => {
    const { room, ada, bea, cal, putOut } = await openMatch();
    const hers = show(bea).container;
    const his = show(cal).container;
    for (const name of ["Ada", "Bea", "Cal"]) await putOut(name);
    for (const page of [ada, bea]) await act(async () => void (await room.playUntil(goNext(page.world, "again"))));
    for (let second = 0; second < 30 && roundOf(room.world).line !== Line.Waiting; second++) await play(room, 1);
    expect(roundOf(room.world).line).toBe(Line.Waiting);
    await play(room, 0.2);
    expect(hers.textContent).toContain("Cal was not ready to play again");
    expect(his.textContent).toContain("You were not ready to play again");
}, 90_000);

it("says why a group is back in a few words, true for whoever reads them", () => {
    const person = (name: string, broughtBack: string, isMine = false) => ({ name, broughtBack, isMine });
    expect(readBack([person("Ada", ""), person("Bea", "")])).toBeNull();
    expect(readBack([person("Ada", "late", true), person("Bea", "late"), person("Cal", "")])).toEqual({ name: null, says: "Not everyone was ready to play again" });
});

it("says on Play who comes along, offers the private match beside it, and counts on in the same box", () => {
    openDocument();
    const looks: LobbyLooks = { isRoyale: true, isPrivate: false, mayChoose: true, host: null, search: null, hasFailed: false, areFriendsAway: false, isHostLeaving: false, hasDrivers: true, loading: null, loader: null, noInvite: null, people: 2, friend: "Kim", isNew: false, driving: [], isEnding: false, back: null };
    const [choose, openPrivate, invite, cancel] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    const none = () => {};
    const on = { choose, openPrivate, play: none, start: none, cancel, fill: none, leave: none, settings: none, invite };
    const draw = (more: Partial<LobbyLooks>, isTouch = false) => <Lobby looks={{ ...looks, ...more }} on={on} paint="#d9261c" isTouch={isTouch} truck={null} place={<EmptyPlace onPress={invite} />} />;
    const lobby = render(draw({}));
    const at = (spot: string) => lobby.container.querySelector(`[data-spot="${spot}"]`)?.textContent;
    expect([at("mode"), at("go")]).toEqual(["Battle royaleChange 32 trucks. Stay near your tornado.", "Playwith Kim"]);
    //  Too late for the match of the others: said once, with Play under it as soon as they have left.
    lobby.rerender(draw({ areFriendsAway: true, isHostLeaving: true, mayChoose: false, host: "Kim" }));
    expect([at("mode"), at("go")]).toEqual(["Battle royaleYour friends are in a match", "Play opens in a moment"]);
    lobby.rerender(draw({ areFriendsAway: true, mayChoose: false, host: "Kim" }));
    expect(at("go")).toMatch(/Kim/);
    lobby.rerender(draw({ areFriendsAway: true, people: 1, friend: null }));
    expect([at("mode"), at("go")]).toEqual(["Battle royaleChange Your friends are in a match", "Play"]);
    lobby.rerender(draw({}));
    fireEvent.click(lobby.getByRole("button", { name: "Invite a friend" }));
    fireEvent.click(lobby.getByRole("button", { name: /Private match or/ }));
    expect([invite.mock.calls.length, openPrivate.mock.calls]).toEqual([1, [[true]]]);
    fireEvent.click(lobby.getByRole("button", { name: /Change/ }));
    fireEvent.click(lobby.getByRole("button", { name: /^Chase/, pressed: false }));
    expect(choose).toHaveBeenCalledWith(false);

    lobby.rerender(draw({ isRoyale: false, people: 1, friend: null }));
    expect([at("mode"), at("go")]).toEqual(["ChaseChange The 3 closest to the tornado score.", "Play"]);
    lobby.rerender(draw({ mayChoose: false, search: { state: "finding", seconds: 7, mayCancel: true } }));
    expect([at("mode"), at("go"), at("private")?.trim()]).toEqual(["Battle royaleFinding players", "0:07Cancel", "Private match or solo"]);
    expect(lobby.queryByRole("button", { name: /Private match or/ })).toBeNull();
    //  The second press of a double press on Play is no Cancel.
    fireEvent.click(lobby.getByRole("button", { name: "Cancel" }));
    expect(cancel).not.toHaveBeenCalled();
    lobby.rerender(draw({ mayChoose: false, search: { state: "found", seconds: 12, mayCancel: false } }));
    expect([at("mode"), at("go")]).toEqual(["Battle royaleMatch found, starting", "0:12"]);

    //  Alone it is ready to start against the computer, and names nobody it waits for.
    lobby.rerender(draw({ isPrivate: true, people: 1, friend: null }));
    //  One ask for a friend, as large as the start beside it, and none on the road as well.
    expect(lobby.queryByRole("button", { name: "Invite a friend" })).toBeNull();
    fireEvent.click(lobby.getByRole("button", { name: "Invite friends" }));
    expect(invite).toHaveBeenCalledTimes(2);
    expect(lobby.container.textContent).toContain("You against 31 computer drivers");
    expect(lobby.getByRole("button", { name: "Start private match" })).toBeTruthy();
    expect(lobby.container.textContent).not.toMatch(/waiting|players/i);
    //  The keys stand there until this device has driven, and never on a phone.
    lobby.rerender(draw({}));
    expect(lobby.queryByText("Slam")).toBeNull();
    lobby.rerender(draw({ isNew: true }));
    expect(lobby.getByText("Slam")).toBeTruthy();
    lobby.rerender(draw({ isNew: true }, true));
    expect(lobby.queryByText("Slam")).toBeNull();
});

it("always shows the invite on the private match's screen, and says in a word why it is closed", () => {
    openDocument();
    const looks: LobbyLooks = { isRoyale: true, isPrivate: true, mayChoose: true, host: null, search: null, hasFailed: false, areFriendsAway: false, isHostLeaving: false, hasDrivers: true, loading: null, loader: null, noInvite: null, people: 3, friend: null, isNew: false, driving: [], isEnding: false, back: null };
    const invite = vi.fn();
    const none = () => {};
    const on = { choose: none, openPrivate: none, play: none, start: none, cancel: none, fill: none, leave: none, settings: none, invite };
    const draw = (more: Partial<LobbyLooks>) => <Lobby looks={{ ...looks, ...more }} on={on} paint="#d9261c" isTouch={false} truck={null} />;
    const lobby = render(draw({}));
    const find = () => lobby.getByRole("button", { name: /^Invite friends/ });
    //  For a guest, for a match that waits for a page and for one that others still drive in, as for the host.
    for (const more of [{}, { mayChoose: false, host: "Ash" }, { loading: "held", loader: "Kim" }, { mayChoose: false, driving: ["Kim"] }, { mayChoose: false, isEnding: true }] as const) {
        lobby.rerender(draw(more));
        fireEvent.click(find());
    }
    expect(invite).toHaveBeenCalledTimes(5);
    for (const noInvite of ["Lobby is full", "Not on this link"]) {
        lobby.rerender(draw({ noInvite }));
        expect(find().textContent).toContain(noInvite);
        fireEvent.click(find());
    }
    expect(invite).toHaveBeenCalledTimes(5);
});

it("says why nobody can be invited: full, on a link without friends, or the host's to do", () => {
    expect(readNoInvite({ people: 11, canInvite: true, isHost: false })).toBeNull();
    expect(readNoInvite({ people: mostPlayers, canInvite: true, isHost: true })).toBe("Lobby is full");
    expect(readNoInvite({ people: 1, canInvite: false, isHost: true })).toBe("Not on this link");
    expect(readNoInvite({ people: 3, canInvite: false, isHost: false })).toBe("Ask the host");
});

it("sends nobody to a host on a play link, where there is none", async () => {
    vi.stubEnv("DEV", false);
    onTestFinished(() => void vi.unstubAllEnvs());
    const room = await startTestRoom({ game });
    onTestFinished(() => room.close());
    const [ada, bea] = await room.joinPages([{ name: "Ada" }, { name: "Bea" }]);
    await room.play(1);
    openDocument();
    const lobbies = [show(ada), show(bea)];
    await play(room, 0.5);
    await press(lobbies[0]!, room, /Private match or/);
    for (const { container } of lobbies) expect(within(container).getByRole("button", { name: "Invite friends: Not on this link" })).toBeTruthy();
}, 60_000);
