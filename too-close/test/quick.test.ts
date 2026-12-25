// @vitest-environment node
import { QueueJoinRefusal, QueueLeaveRefusal, ReturnRefusal, readControlled, readGameSeconds, requirePlayerId, requireRoomId, sendCommand, setTrait, TicketEndReason, type World } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom, type TestPage, type TestQueueJoinRequest, type TestRoom } from "@spawnite/room/testing";
import { expect, it, onTestFinished } from "vitest";
import { game } from "../src/game";
import { decideSearch, quickMatch, readSearch } from "../src/round/quick";
import { rounds } from "../src/round/rounds";
import { readWay } from "../src/round/way";
import { readRealPeople } from "../src/royale/seats";
import { After, findRound, gatherSeconds, Line, othersSeconds, overSeconds, readySeconds, QuickState, RoundPhase, RoundTrait, StandingTrait, stormSeconds } from "../src/round/roundRecord";

const roundOf = (world: World) => findRound(world)!.get(RoundTrait)!;
const carsOf = (world: World) => world.query(StandingTrait).map((car) => car.get(StandingTrait)!);
const peopleOf = (world: World) => carsOf(world).filter((car) => car.isPerson).map((car) => car.name).sort();
const seatOf = (room: TestRoom, page: TestPage) => readControlled(room.world, page.player, StandingTrait)[0]!.get(StandingTrait)!.seat;

const open = async (onJoinQueue?: (request: TestQueueJoinRequest) => "unavailable" | undefined, onReturnPlayers?: () => ReturnRefusal | undefined) => {
    const asked: string[][] = [];
    const queue = createTestQueue({
        onJoinQueue: (request) => {
            asked.push([...request.playerIds].sort());
            return onJoinQueue?.(request) as never;
        },
        onReturnPlayers,
    });
    const lobby = await startTestRoom({ game, queue, kind: "lobby", roomId: requireRoomId("lobby"), privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => lobby.close());
    const storm = await startTestRoom({ game, queue, kind: "quick", matchRoom: true, roomId: requireRoomId("storm") });
    onTestFinished(() => storm.close());
    /** Seats the lobby's search in the storm's room, as the platform would. */
    const match = async () => {
        const [ticket] = await lobby.runAuthoritativeSystem(readSearch);
        queue.assignMatch({ room: storm, ticketIds: [ticket!.id] });
    };
    return { lobby, storm, match, asked };
};

it("takes the whole group along at the maker's press, counts down, and brings each of them back", async () => {
    const { lobby, storm, match, asked } = await open();
    const [ada, bea] = await lobby.joinPages([{ name: "Ada" }, { name: "Bea" }]);
    await lobby.play(0.5);
    expect(roundOf(bea.world)).toMatchObject({ isQuick: false, quick: QuickState.Open });
    expect(await lobby.playUntil(sendCommand(bea.world, quickMatch.commands.search, {}))).toMatchObject({ status: "refused", reason: "not-the-maker" });

    expect(await lobby.playUntil(sendCommand(ada.world, quickMatch.commands.search, {}))).toMatchObject({ status: "accepted" });
    await lobby.play(1);
    //  A second and a third press find the search under way.
    for (let press = 0; press < 2; press++)
        expect(await lobby.playUntil(sendCommand(ada.world, quickMatch.commands.search, {}))).toMatchObject({ status: "accepted" });
    await lobby.play(1);
    expect(asked).toEqual([["Ada", "Bea"]]);
    expect(roundOf(bea.world)).toMatchObject({ quick: QuickState.Searching, line: Line.Waiting });
    //  No round of the lobby's own starts under a search.
    expect(await lobby.playUntil(sendCommand(ada.world, rounds.commands.start, {}))).toMatchObject({ status: "refused", reason: "searching" });

    await match();
    //  The lobby offers nothing to press between the match and the move.
    const seen = new Set<string>();
    await lobby.playUntil(() => {
        if (peopleOf(lobby.world).length > 0) seen.add(roundOf(lobby.world).quick);
        return storm.pages.length === 2;
    });
    expect([...seen].every((state) => state === QuickState.Searching || state === QuickState.Found)).toBe(true);
    const came = readGameSeconds(storm.world);
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Storm, { maxSeconds: 9 });
    expect(readGameSeconds(storm.world) - came).toBeGreaterThan(readySeconds - 0.5);
    expect(readGameSeconds(storm.world) - came).toBeLessThan(readySeconds + 3);
    expect(carsOf(storm.world)).toHaveLength(8);
    expect(peopleOf(storm.world)).toEqual(["Ada", "Bea"]);
    expect(roundOf(storm.world)).toMatchObject({ isQuick: true, quick: QuickState.None });

    //  Not out of the middle of a storm.
    const [adaThere] = storm.pages;
    expect(await storm.playUntil(sendCommand(adaThere!.world, quickMatch.commands.goBack, {}))).toMatchObject({ status: "refused", reason: "round-running" });
    await storm.runAuthoritativeSystem((step) =>
        setTrait(step, findRound(step.world)!, RoundTrait, { startedAt: roundOf(step.world).startedAt - stormSeconds + 5 }),
    );
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Over, { maxSeconds: 8 });
    await storm.play(0.5);
    //  The page is on its way home before an answer could reach it. Each person's press is their own, and the board's
    //  end brings the friend after them.
    void sendCommand(adaThere!.world, quickMatch.commands.goBack, {});
    await storm.playUntil(() => lobby.pages.length === 3, { maxSeconds: 5 });
    await storm.playUntil(() => lobby.pages.length === 4, { maxSeconds: overSeconds + 3 });
    await lobby.play(0.5);
    expect(peopleOf(lobby.world)).toEqual(["Ada", "Bea"]);
    expect(roundOf(lobby.world)).toMatchObject({ line: Line.Waiting, quick: QuickState.Open });
}, 120_000);

/** Ada alone in a storm, at its final board. */
const toBoard = async (...answers: Parameters<typeof open>) => {
    const made = await open(...answers);
    const { lobby, storm, match } = made;
    const ada = await lobby.joinPage({ name: "Ada" });
    await lobby.playUntil(sendCommand(ada.world, quickMatch.commands.search, {}));
    await lobby.play(0.5);
    await match();
    await lobby.playUntil(() => storm.pages.length === 1);
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Storm, { maxSeconds: 9 });
    expect(carsOf(storm.world)).toHaveLength(8);
    await storm.runAuthoritativeSystem((step) =>
        setTrait(step, findRound(step.world)!, RoundTrait, { startedAt: roundOf(step.world).startedAt - stormSeconds + 5 }),
    );
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Over, { maxSeconds: 8 });
    return { ...made, page: storm.pages[0]!, afterOf: () => readWay(storm.pages[0]!.player) };
};

it("never starts another round by itself: the board takes everybody back to the lobby", async () => {
    const { lobby, storm } = await toBoard();
    await storm.play(overSeconds - 1);
    expect(lobby.pages).toHaveLength(1);
    await storm.playUntil(() => lobby.pages.length === 2, { maxSeconds: 5 });
    await lobby.play(0.5);
    expect(peopleOf(lobby.world)).toEqual(["Ada"]);
    expect(roundOf(lobby.world).line).toBe(Line.Waiting);
}, 120_000);

it("plays again: back into the queue, past the board's own seconds, and home when asked", async () => {
    const { lobby, storm, page, asked, afterOf } = await toBoard();
    expect(await storm.playUntil(sendCommand(page.world, quickMatch.commands.again, {}))).toMatchObject({ status: "accepted" });
    await storm.play(overSeconds + 3);
    expect(asked).toEqual([["Ada"], ["Ada"]]);
    expect(afterOf()).toBe(After.Searching);
    expect(roundOf(storm.world).phase).toBe(RoundPhase.Over);
    expect(lobby.pages).toHaveLength(1);
    void sendCommand(page.world, quickMatch.commands.goBack, {});
    await storm.playUntil(() => lobby.pages.length === 2, { maxSeconds: 5 });
}, 120_000);

it("goes home when the queue refuses another match", async () => {
    let presses = 0;
    const { lobby, storm, page } = await toBoard(() => (++presses > 1 ? "unavailable" : undefined));
    await storm.playUntil(sendCommand(page.world, quickMatch.commands.again, {}));
    expect(presses).toBe(2);
    await storm.playUntil(() => lobby.pages.length === 2, { maxSeconds: overSeconds + 3 });
}, 120_000);

it("gives the buttons back where the way back is refused, and tries again at a press alone", async () => {
    let tries = 0;
    let isShut = true;
    const { lobby, storm, page, afterOf } = await toBoard(undefined, () => (++tries && isShut ? ReturnRefusal.StartRefused : undefined));
    await storm.play(overSeconds + 2);
    expect([tries, afterOf()]).toEqual([1, After.Refused]);
    await storm.play(25);
    expect([tries, afterOf()]).toEqual([1, After.Refused]);
    expect(await storm.playUntil(sendCommand(page.world, quickMatch.commands.goBack, {}))).toMatchObject({ status: "accepted" });
    await storm.play(2);
    expect([tries, afterOf()]).toEqual([2, After.Refused]);
    isShut = false;
    void sendCommand(page.world, quickMatch.commands.goBack, {});
    await storm.playUntil(() => lobby.pages.length === 2, { maxSeconds: 5 });
    expect(tries).toBe(3);
}, 120_000);

it("leaves nobody at a board whose way back stays shut: the game's page says why", async () => {
    const { storm } = await toBoard(undefined, () => ReturnRefusal.StartRefused);
    await storm.play(overSeconds + 25);
    expect(readRealPeople(storm.world)).toHaveLength(1);
    await storm.playUntil(() => readRealPeople(storm.world).length === 0, { maxSeconds: 10 });
}, 120_000);

it("starts at nobody's word in a room of the queue", async () => {
    const storm = await openStorm();
    const ada = await storm.joinPage({ name: "Ada", loaded: false });
    expect(await storm.playUntil(sendCommand(ada.world, rounds.commands.start, {}))).toMatchObject({ status: "refused", reason: "already-started" });
    expect(roundOf(storm.world).line).toBe(Line.Waiting);
}, 60_000);

it("lets one whose way back is refused look for another match", async () => {
    const { storm, page, asked, afterOf } = await toBoard(undefined, () => ReturnRefusal.StartRefused);
    await storm.play(overSeconds + 2);
    await storm.playUntil(sendCommand(page.world, quickMatch.commands.again, {}));
    await storm.play(1);
    expect(asked).toHaveLength(2);
    expect(afterOf()).toBe(After.Searching);
}, 120_000);

it("stops a search, and says when one could not start", async () => {
    let isRefused = false;
    const { lobby } = await open(() => (isRefused ? "unavailable" : undefined));
    const ada = await lobby.joinPage({ name: "Ada" });
    await lobby.playUntil(sendCommand(ada.world, quickMatch.commands.search, {}));
    await lobby.play(0.5);
    expect(roundOf(ada.world).quick).toBe(QuickState.Searching);
    await lobby.playUntil(sendCommand(ada.world, quickMatch.commands.cancel, {}));
    await lobby.play(1);
    expect(roundOf(ada.world).quick).toBe(QuickState.Open);
    expect(await lobby.runAuthoritativeSystem(readSearch)).toHaveLength(0);

    isRefused = true;
    await lobby.playUntil(sendCommand(ada.world, quickMatch.commands.search, {}));
    await lobby.play(1);
    expect(roundOf(ada.world).quick).toBe(QuickState.Failed);
    //  The lobby's own round is still there.
    expect(await lobby.playUntil(sendCommand(ada.world, rounds.commands.start, {}))).toMatchObject({ status: "accepted" });
}, 60_000);

it("offers the same press where no queue runs", async () => {
    const room = await startTestRoom({ game, kind: "lobby", privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const ada = await room.joinPage({ name: "Ada" });
    await room.play(0.5);
    expect(roundOf(ada.world).quick).toBe(QuickState.Open);
    expect(await room.playUntil(sendCommand(ada.world, quickMatch.commands.search, {}))).toMatchObject({ status: "accepted" });
    await room.play(0.5);
    expect(roundOf(ada.world).quick).toBe(QuickState.Searching);
});

/** A quick room of its own, with pages that come when the test says. */
const openStorm = async () => {
    const storm = await startTestRoom({ game, queue: createTestQueue(), kind: "quick", roomId: requireRoomId("storm") });
    onTestFinished(() => storm.close());
    return storm;
};

it("counts for nobody while the second page of two is still a few seconds behind", async () => {
    const storm = await openStorm();
    const ada = await storm.joinPage({ name: "Ada", loaded: false });
    const bea = await storm.joinPage({ name: "Bea", loaded: false });
    ada.sendLoaded();
    await storm.play(othersSeconds - 1);
    //  No computer driver on the road, and no count.
    expect(roundOf(ada.world)).toMatchObject({ isQuick: true, line: Line.Waiting, phase: RoundPhase.Ready });
    expect(carsOf(storm.world)).toHaveLength(2);
    bea.sendLoaded();
    await storm.play(1);
    expect(roundOf(ada.world)).toMatchObject({ line: Line.Off, phase: RoundPhase.Ready });
    expect(roundOf(ada.world).startedAt - readGameSeconds(storm.world)).toBeGreaterThan(readySeconds - 1.5);
    await storm.play(readySeconds);
    expect(roundOf(ada.world).phase).toBe(RoundPhase.Storm);
}, 60_000);

it("starts without a page that never loads", async () => {
    const storm = await openStorm();
    const ada = await storm.joinPage({ name: "Ada", loaded: false });
    await storm.play(gatherSeconds + readySeconds + 2);
    expect(roundOf(ada.world).phase).toBe(RoundPhase.Storm);
}, 60_000);

const base = { isListed: false, tickets: [], found: false, isGone: false, since: 1 };
const [open1, taken] = [[{ isFound: false }], [{ isFound: true }]];
it.each<[string, Parameters<typeof decideSearch>[0], QuickState]>([
    ["holds a press the list does not show yet", { ...base, state: QuickState.Asking }, QuickState.Asking],
    ["takes the platform's yes with an empty list", { ...base, state: QuickState.Asking, joined: null }, QuickState.Searching],
    ["holds the search while the list lags", { ...base, state: QuickState.Searching }, QuickState.Searching],
    ["takes a search already under way as one", { ...base, state: QuickState.Asking, joined: QueueJoinRefusal.AlreadyQueued }, QuickState.Searching],
    ["says when the queue refuses", { ...base, state: QuickState.Asking, joined: QueueJoinRefusal.Unavailable }, QuickState.Failed],
    ["says when no answer comes", { ...base, state: QuickState.Asking, since: 31 }, QuickState.Failed],
    ["offers another where a new version of the game ends the search", { ...base, state: QuickState.Searching, tickets: open1, isListed: true, ended: TicketEndReason.VersionRetired }, QuickState.Failed],
    ["searches again by the one press after that", { ...base, state: QuickState.Asking, joined: null, ended: undefined }, QuickState.Searching],
    ["finds a match by its event", { ...base, state: QuickState.Searching, tickets: open1, isListed: true, found: true }, QuickState.Found],
    ["finds a match by the listed ticket", { ...base, state: QuickState.Searching, tickets: taken, isListed: true }, QuickState.Found],
    ["reads a search gone from the list with no end as matched", { ...base, state: QuickState.Searching, isListed: true }, QuickState.Found],
    ["holds the match with its search off the list", { ...base, state: QuickState.Found, isListed: true, since: 40 }, QuickState.Found],
    ["gives a match nobody reached back", { ...base, state: QuickState.Found, isListed: true, since: 80 }, QuickState.Failed],
    ["opens again once the group has gone", { ...base, state: QuickState.Found, isGone: true }, QuickState.Open],
    ["opens after a cancel", { ...base, state: QuickState.Stopping, left: null }, QuickState.Open],
    ["goes to the match a cancel came too late for", { ...base, state: QuickState.Stopping, left: QueueLeaveRefusal.AlreadyMatched }, QuickState.Found],
    ["holds a new press past the end of the cancelled one", { ...base, state: QuickState.Asking, ended: TicketEndReason.Left }, QuickState.Asking],
    ["is not held by a match already played", { ...base, state: QuickState.Open, tickets: taken }, QuickState.Open],
])("%s", (_, given, next) => {
    expect(decideSearch(given)).toBe(next);
});
