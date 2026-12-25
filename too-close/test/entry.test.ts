// @vitest-environment node
//  The way into a match of the royale and out of it with the search on (royaleSearches), in the rooms the queue moves between.
import { readGameSeconds, readPlayerName, requirePlayerId, requireRoomId, sendCommand, setTrait, type World } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom, type TestPage, type TestQueueJoinRequest, type TestRoom } from "@spawnite/room/testing";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { game } from "../src/game";
import { royaleSearchSeconds } from "../src/room";
import { readEntry } from "../src/round/entry";
import { quickMatch, readSearch } from "../src/round/quick";
import { After, Line, Mode, friendSeconds, publicBoardSeconds, QuickState, RoundPhase, StandingTrait } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";
import { warmWait } from "../src/round/warmWait";
import { endingSeconds } from "../src/round/way";
import { goNext, readWays } from "../src/round/ways";
import { readMatchEnd } from "../src/royale/rules";
import { putBack, roundOf, skipTo, trucksOf } from "./royaleRoom";

vi.mock("../src/room", async (original) => ({ ...(await original<typeof import("../src/room")>()), royaleSearches: true }));
//  The test queue takes every leave, and moves whoever goes home in the same step: this loses the next few leaves on the
//  way, and keeps people where they are, as the platform does until their lobby is ready.
const wire = vi.hoisted(() => ({ losesLeaves: 0, holdsReturns: false }));
vi.mock("@spawnite/engine/core", async (original) => {
    const core = await original<typeof import("@spawnite/engine/core")>();
    return {
        ...core,
        returnPlayers: (...said: Parameters<typeof core.returnPlayers>) => (wire.holdsReturns ? undefined : core.returnPlayers(...said)),
        leaveQueue: (...said: Parameters<typeof core.leaveQueue>) => (wire.losesLeaves > 0 ? void wire.losesLeaves-- : core.leaveQueue(...said)),
    };
});
//  The match fills for two seconds here; warm.test.ts has the real ones.
Object.assign(warmWait, { waitSeconds: 2, loadSeconds: 2 });
afterEach(putBack);
afterEach(() => void (wire.holdsReturns = false));

const open = async (onJoinQueue?: (request: TestQueueJoinRequest) => "unavailable" | undefined) => {
    const asked: string[] = [];
    const queue = createTestQueue({
        onJoinQueue: (request) => {
            asked.push(`${request.queueName}: ${[...request.playerIds].sort().join(" ")}`);
            return onJoinQueue?.(request) as never;
        },
    });
    const lobby = await startTestRoom({ game, queue, kind: "lobby", roomId: requireRoomId("lobby"), privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => lobby.close());
    const makeMatch = async (id: string) => {
        const match = await startTestRoom({ game, queue, kind: "royale", matchRoom: true, roomId: requireRoomId(id) });
        onTestFinished(() => match.close());
        return match;
    };
    const assign = async (from: TestRoom, to: TestRoom) => {
        const tickets = await from.runAuthoritativeSystem(readSearch);
        queue.assignMatch({ room: to, ticketIds: tickets.map(({ id }) => id) });
    };
    return { queue, lobby, makeMatch, assign, asked };
};
const press = async (room: TestRoom, page: TestPage, name: "search" | "cancel" | "again" | "goBack") => room.playUntil(sendCommand(page.world, quickMatch.commands[name], {}));
const chooseRoyale = (room: TestRoom, page: TestPage, isRoyale = true) => room.playUntil(sendCommand(page.world, rounds.commands.mode, { isRoyale }));
const pageOf = (room: TestRoom, name: string) => room.pages.find((page) => readPlayerName(page.player) === name)!;
const putOut = (room: TestRoom, name: string) =>
    room.runAuthoritativeSystem((step) => {
        const car = step.world.query(StandingTrait).find((each) => each.get(StandingTrait)!.name === name)!;
        setTrait(step, car, StandingTrait, { isOut: true });
    });

/** These people in a match of the royale, its first round on. */
const reach = async (names: string[], ...answers: Parameters<typeof open>) => {
    const made = await open(...answers);
    const { lobby, assign } = made;
    const pages = await lobby.joinPages(names.map((name) => ({ name })));
    await lobby.play(0.5);
    expect(await chooseRoyale(lobby, pages[0]!)).toMatchObject({ status: "accepted" });
    expect(await press(lobby, pages[0]!, "search")).toMatchObject({ status: "accepted" });
    await lobby.play(0.5);
    const match = await made.makeMatch("match");
    await assign(lobby, match);
    await lobby.playUntil(() => match.pages.length === names.length);
    await match.playUntil(() => roundOf(match.world).phase === RoundPhase.Storm, { maxSeconds: 75 });
    await match.play(0.5);
    return { ...made, match };
};
const peopleOf = (world: World) => trucksOf(world).filter(({ isPerson }) => isPerson).map(({ name }) => name).sort();

it("takes the lobby to a match of the mode it chose, full of computers but for them", async () => {
    const { match, asked } = await reach(["Ada", "Bea"]);
    expect(asked).toEqual(["royale: Ada Bea"]);
    expect(roundOf(match.world)).toMatchObject({ mode: Mode.Royale, isQuick: true });
    expect(peopleOf(match.world)).toEqual(["Ada", "Bea"]);
    expect(trucksOf(match.world)).toHaveLength(32);
}, 120_000);

it("searches for the chase from a lobby that chose the chase, and holds the choice while it searches", async () => {
    const { lobby, asked } = await open();
    const ada = await lobby.joinPage({ name: "Ada" });
    await lobby.play(0.5);
    await press(lobby, ada, "search");
    await lobby.play(0.5);
    expect(asked).toEqual(["quick: Ada"]);
    expect(await chooseRoyale(lobby, ada)).toMatchObject({ status: "refused" });
    expect(readEntry(ada.world)).toMatchObject({ mode: Mode.Chase, search: { state: "finding", mayCancel: true } });
    await press(lobby, ada, "cancel");
    await lobby.play(1);
    expect(readEntry(ada.world)).toMatchObject({ search: null, hasFailed: false });
    expect(await chooseRoyale(lobby, ada)).toMatchObject({ status: "accepted" });
}, 60_000);

it("lets one who is out look for the next match at once, alone", async () => {
    const { match, asked, makeMatch, assign } = await reach(["Ada"]);
    const ada = pageOf(match, "Ada");
    expect(readWays(ada.world)).toBeNull();
    expect(await press(match, ada, "again")).toMatchObject({ status: "refused", reason: "round-running" });
    await putOut(match, "Ada");
    await match.play(0.5);
    expect(readWays(ada.world)).toMatchObject({ after: After.None, waitsFor: [] });
    expect(await press(match, ada, "again")).toMatchObject({ status: "accepted" });
    await match.play(0.5);
    expect(asked).toEqual(["royale: Ada", "royale: Ada"]);
    expect(readWays(ada.world)).toMatchObject({ after: After.Searching });
    const next = await makeMatch("next");
    await assign(match, next);
    await match.playUntil(() => next.pages.length === 1, { maxSeconds: 10 });
}, 120_000);

it("waits for a friend who still drives, by name, and goes with that friend", async () => {
    const { match, asked } = await reach(["Ada", "Bea"]);
    const [ada, bea] = [pageOf(match, "Ada"), pageOf(match, "Bea")];
    await putOut(match, "Ada");
    await match.play(0.5);
    await press(match, ada, "again");
    await match.play(3);
    expect(asked).toHaveLength(1);
    const way = readWays(ada.world)!;
    expect(way).toMatchObject({ after: After.Waits, pressed: ["Ada"], waitsFor: ["Bea"] });
    expect(way.friends[0]!.of).toBe(31);
    expect(way.friends[0]!.place).toBeGreaterThan(0);
    await putOut(match, "Bea");
    await match.play(0.5);
    expect(readWays(bea.world)).toMatchObject({ after: After.None, pressed: ["Ada"] });
    await press(match, bea, "again");
    await match.play(0.5);
    expect(asked).toEqual(["royale: Ada Bea", "royale: Ada Bea"]);
}, 120_000);

it("takes nobody along who chose the lobby, before the search or in it", async () => {
    const { match, lobby, asked } = await reach(["Ada", "Bea", "Cal"]);
    for (const name of ["Ada", "Bea", "Cal"]) await putOut(match, name);
    await match.play(0.5);
    const was = lobby.pages.length;
    await press(match, pageOf(match, "Ada"), "again");
    void goNext(pageOf(match, "Cal").world, "lobby");
    await match.playUntil(() => lobby.pages.length === was + 1, { maxSeconds: 8 });
    await press(match, pageOf(match, "Bea"), "again");
    await match.play(1);
    expect(asked.slice(1)).toEqual(["royale: Ada Bea"]);
    //  Bea thinks again: Ada's search goes on without her, with no press of Ada's.
    void goNext(pageOf(match, "Bea").world, "lobby");
    await match.playUntil(() => lobby.pages.length === was + 2, { maxSeconds: 8 });
    await match.play(1);
    expect(asked.at(-1)).toBe("royale: Ada");
    expect(readWays(pageOf(match, "Ada").world)).toMatchObject({ after: After.Searching });
}, 120_000);

it.each([["with somebody else out who pressed nothing", ["Ada", "Bea"]], ["alone in it", ["Bea"]]])("begins no new match around whoever goes to the lobby, %s", async (_, names) => {
    const { match } = await reach(names);
    for (const name of names) await putOut(match, name);
    await match.play(0.5);
    const { startedAt } = roundOf(match.world);
    wire.holdsReturns = true;
    expect(await press(match, pageOf(match, "Bea"), "goBack")).toMatchObject({ status: "accepted" });
    await match.play(3);
    expect(roundOf(match.world)).toMatchObject({ phase: RoundPhase.Storm, line: Line.Off, startedAt });
    expect(trucksOf(match.world).filter(({ isPerson }) => isPerson).every(({ isOut }) => isOut)).toBe(true);
    if (names.length < 2) return;
    //  Both buttons still, and the match before Ada.
    expect(readWays(pageOf(match, "Ada").world)).toMatchObject({ after: After.None, isPrivate: false });
}, 120_000);

it("takes a press back, a friend's search with it, and that friend waits again", async () => {
    const { match, asked } = await reach(["Ada", "Bea"]);
    const [ada, bea] = [pageOf(match, "Ada"), pageOf(match, "Bea")];
    for (const name of ["Ada", "Bea"]) await putOut(match, name);
    await match.play(0.3);
    await match.playUntil(goNext(ada.world, "again"));
    await match.playUntil(goNext(ada.world, "stay"));
    await match.play(0.3);
    expect(readWays(ada.world)).toMatchObject({ after: After.None });
    await match.playUntil(goNext(bea.world, "again"));
    await match.playUntil(goNext(ada.world, "again"));
    await match.play(0.6);
    expect(asked).toHaveLength(2);
    await match.playUntil(goNext(ada.world, "stay"));
    await match.play(1);
    expect(asked).toHaveLength(2);
    expect(readWays(bea.world)).toMatchObject({ after: After.Waits, waitsFor: ["Ada"] });
    expect(readWays(ada.world)).toMatchObject({ after: After.None });
}, 120_000);

it("keeps two friends in one search through a cancel and a press at once after it", async () => {
    const { match, asked } = await reach(["Ada", "Bea"]);
    const [ada, bea] = [pageOf(match, "Ada"), pageOf(match, "Bea")];
    for (const name of ["Ada", "Bea"]) await putOut(match, name);
    await match.play(0.3);
    await match.playUntil(goNext(ada.world, "again"));
    await match.playUntil(goNext(bea.world, "again"));
    await match.play(0.5);
    for (let round = 0; round < 2; round++) {
        //  Both in one step the first time, and one after the other the second.
        const back = goNext(ada.world, "stay");
        if (round > 0) await match.play(0.1);
        await match.playUntil(Promise.all([back, goNext(ada.world, "again")]));
        await match.play(1);
    }
    expect(asked).toEqual(Array.from({ length: 4 }, () => "royale: Ada Bea"));
    for (const page of [ada, bea]) expect(readWays(page.world)).toMatchObject({ after: After.Searching });
}, 120_000);

it("goes on without a friend who presses nothing, and stands the board a minute for that friend", async () => {
    const { match, lobby, asked } = await reach(["Ada", "Bea"]);
    await skipTo(match, readMatchEnd() - 1);
    await match.playUntil(() => roundOf(match.world).phase === RoundPhase.Over, { maxSeconds: 10 });
    const was = lobby.pages.length;
    await press(match, pageOf(match, "Ada"), "again");
    expect(readWays(pageOf(match, "Ada").world)?.seconds).toBeGreaterThan(friendSeconds - 3);
    expect(readWays(pageOf(match, "Ada").world)?.seconds).toBeLessThanOrEqual(friendSeconds);
    await match.play(friendSeconds - 3);
    expect(asked).toHaveLength(1);
    await match.play(4);
    expect(asked.slice(1)).toEqual(["royale: Ada"]);
    await match.play(publicBoardSeconds - friendSeconds - 4);
    expect(lobby.pages).toHaveLength(was);
    expect(readWays(pageOf(match, "Bea").world)).toMatchObject({ after: After.None });
    await match.playUntil(() => lobby.pages.length === was + 1, { maxSeconds: 6 });
    expect(asked).toHaveLength(2);
}, 120_000);

it("keeps friends together who press late at the board, in one search", async () => {
    const { match, asked } = await reach(["Ada", "Bea"]);
    await skipTo(match, readMatchEnd() - 1);
    await match.playUntil(() => roundOf(match.world).phase === RoundPhase.Over, { maxSeconds: 10 });
    await match.play(friendSeconds + 5);
    await press(match, pageOf(match, "Ada"), "again");
    expect(readWays(pageOf(match, "Ada").world)).toMatchObject({ after: After.Waits, waitsFor: ["Bea"] });
    expect(readWays(pageOf(match, "Ada").world)?.seconds).toBeGreaterThan(friendSeconds - 3);
    await match.play(2);
    expect(asked).toHaveLength(1);
    await press(match, pageOf(match, "Bea"), "again");
    await match.play(0.6);
    expect(asked.slice(1)).toEqual(["royale: Ada Bea"]);
}, 120_000);

it("says that no match came, and offers both ways again", async () => {
    let isShut = false;
    const { match, asked } = await reach(["Ada"], () => (isShut ? "unavailable" : undefined));
    isShut = true;
    await putOut(match, "Ada");
    await match.play(0.3);
    const ada = pageOf(match, "Ada");
    await press(match, ada, "again");
    await match.play(1);
    expect(readWays(ada.world)).toMatchObject({ after: After.Failed });
    isShut = false;
    await press(match, ada, "again");
    await match.play(1);
    expect(asked).toHaveLength(3);
    expect(readWays(ada.world)).toMatchObject({ after: After.Searching });
}, 120_000);

it("plays the same way in where no queue runs: a search, a match found, a round with computers", async () => {
    const room = await startTestRoom({ game, kind: "lobby", privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const ada = await room.joinPage({ name: "Ada" });
    await room.play(0.5);
    await chooseRoyale(room, ada);
    await room.playUntil(sendCommand(ada.world, rounds.commands.drivers, { isOn: false }));
    await press(room, ada, "search");
    await room.play(2);
    expect(readEntry(ada.world)).toMatchObject({ search: { state: "finding" } });
    await press(room, ada, "cancel");
    await room.play(0.5);
    expect(readEntry(ada.world)).toMatchObject({ search: null });
    await press(room, ada, "search");
    const from = readGameSeconds(room.world);
    await room.playUntil(() => roundOf(room.world).quick === QuickState.Found, { maxSeconds: royaleSearchSeconds + 2 });
    expect(readGameSeconds(room.world) - from).toBeLessThan(royaleSearchSeconds + 0.5);
    await room.playUntil(() => roundOf(room.world).line === Line.Off, { maxSeconds: 4 });
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Storm, { maxSeconds: 45 });
    expect(roundOf(room.world).mode).toBe(Mode.Royale);
    expect(trucksOf(room.world)).toHaveLength(32);
}, 60_000);

const lobbyWith = async (options: Parameters<TestRoom["joinPage"]>[0]) => {
    const { lobby, ...made } = await open();
    const ada = await lobby.joinPage(options);
    await lobby.play(0.5);
    return { ...made, lobby, ada };
};
const opens = (room: TestRoom, page: TestPage, isRoyale: boolean) => room.playUntil(sendCommand(page.world, quickMatch.commands.opens, { isRoyale }));

it("opens on what the address says, before what the device kept", async () => {
    const { lobby, ada } = await lobbyWith({ name: "Ada", hint: { name: "mode", id: "royale" } });
    expect(readEntry(ada.world)!.mode).toBe(Mode.Royale);
    await opens(lobby, ada, false);
    await lobby.play(0.3);
    expect(readEntry(ada.world)!.mode).toBe(Mode.Royale);
    expect(await chooseRoyale(lobby, ada, false)).toMatchObject({ status: "accepted" });
}, 60_000);

it("opens on what the host's device kept, once, and hears no guest's", async () => {
    const { lobby, ada } = await lobbyWith({ name: "Ada" });
    const bea = await lobby.joinPage({ name: "Bea", hint: { name: "mode", id: "royale" } });
    await lobby.play(0.3);
    await opens(lobby, bea, true);
    await lobby.play(0.3);
    expect(readEntry(ada.world)!.mode).toBe(Mode.Chase);
    await opens(lobby, ada, true);
    await lobby.play(0.3);
    expect(readEntry(bea.world)).toMatchObject({ mode: Mode.Royale, mayChoose: false, whyNot: "not-host", host: "Ada" });
    await chooseRoyale(lobby, ada, false);
    await opens(lobby, ada, true);
    await lobby.play(0.3);
    expect(readEntry(ada.world)!.mode).toBe(Mode.Chase);
}, 60_000);

it("lets a phone in, and opens on the royale at its host's link", async () => {
    const { lobby, ada } = await lobbyWith({ name: "Ada", hint: { name: "mode", id: "royale" } });
    await lobby.playUntil(sendCommand(ada.world, rounds.commands.device, { isPhone: true }));
    await lobby.play(0.3);
    expect(readEntry(ada.world)).toMatchObject({ mode: Mode.Royale, royaleWhyNot: null });
    expect(await press(lobby, ada, "search")).toMatchObject({ status: "accepted" });
}, 60_000);

it("takes a search back again where the platform lost the word, so nobody is brought to a match they gave up", async () => {
    const { match, asked } = await reach(["Ada"]);
    await putOut(match, "Ada");
    const ada = pageOf(match, "Ada");
    await press(match, ada, "again");
    await match.play(0.5);
    expect(asked).toHaveLength(2);
    wire.losesLeaves = 1;
    await match.playUntil(goNext(ada.world, "stay"));
    await match.play(1);
    expect(readWays(ada.world)).toMatchObject({ after: After.None });
    expect(await match.runAuthoritativeSystem(readSearch)).toHaveLength(1);
    await match.play(endingSeconds);
    expect(await match.runAuthoritativeSystem(readSearch)).toHaveLength(0);
    expect(readWays(ada.world)).toMatchObject({ after: After.None });
    expect(asked).toHaveLength(2);
}, 120_000);
