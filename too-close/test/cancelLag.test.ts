// @vitest-environment node
import { QueueJoinRefusal, readGameSeconds, requirePlayerId, requireRoomId, sendCommand, type TicketRecord, type World } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom } from "@spawnite/room/testing";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { game } from "../src/game";
import { quickMatch, readSearch } from "../src/round/quick";
import { rounds } from "../src/round/rounds";
import { findRound, QuickState, RoundTrait } from "../src/round/roundRecord";
import { type Canceled, hearLeaves, isAmong, listSeconds } from "../src/round/searchAgain";

//  The platform answers a leave at once, and its list of searches, with the word that one ended, comes seconds later.
const late = vi.hoisted(() => ({ seconds: 0, answer: 0, answers: [] as { at: number; event: unknown }[], more: [] as unknown[], kept: new Map<string, { ticket: { id: string }; goneAt?: number }>(), ends: [] as { at: number; event: unknown }[] }));
vi.mock("@spawnite/engine/core", async (load) => {
    const real = await load<typeof import("@spawnite/engine/core")>();
    return {
        ...real,
        readTickets: (step: Parameters<typeof real.readTickets>[0]) => {
            const [live, now] = [real.readTickets(step), real.readGameSeconds(step)];
            for (const ticket of live) late.kept.set(ticket.id, { ticket });
            for (const each of late.kept.values()) if (!live.some(({ id }) => id === each.ticket.id)) each.goneAt ??= now;
            return [...[...late.kept.values()].filter(({ goneAt }) => goneAt === undefined || now - goneAt < late.seconds).map(({ ticket }) => ticket), ...late.more];
        },
        readEvents: (step: Parameters<typeof real.readEvents>[0], event: Parameters<typeof real.readEvents>[1]) => {
            const heard = real.readEvents(step, event);
            const key = (event as unknown) === real.TicketEndedEvent ? "ends" : (event as unknown) === real.QueueLeftEvent ? "answers" : undefined;
            if (!key) return heard;
            const now = real.readGameSeconds(step);
            const waiting = [...late[key], ...heard.map((each) => ({ at: now + (key === "ends" ? late.seconds : late.answer), event: each }))];
            late[key] = waiting.filter(({ at }) => at > now);
            return waiting.filter(({ at }) => at <= now).map((each) => each.event);
        },
    };
});
beforeEach(() => {
    Object.assign(late, { seconds: 5, answer: 0, answers: [], more: [], ends: [] });
    late.kept.clear();
});

const quickOf = (world: World) => findRound(world)!.get(RoundTrait)!.quick;

async function search(seconds = 1) {
    const asked: number[] = [];
    const queue = createTestQueue({ onJoinQueue: () => void asked.push(1) as undefined | QueueJoinRefusal });
    const lobby = await startTestRoom({ game, queue, kind: "lobby", roomId: requireRoomId("lobby"), privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => lobby.close());
    const ada = await lobby.joinPage({ name: "Ada" });
    /** Presses, and gives back every state the lobby shows in the seconds after it, each in its turn. */
    const press = async (key: "search" | "cancel", seconds: number) => {
        const [from, seen] = [readGameSeconds(lobby.world), [quickOf(lobby.world)]];
        void sendCommand(ada.world, quickMatch.commands[key], {});
        await lobby.playUntil(() => {
            if (seen.at(-1) !== quickOf(lobby.world)) seen.push(quickOf(lobby.world));
            return readGameSeconds(lobby.world) - from >= seconds;
        }, { maxSeconds: seconds + 2 });
        return seen;
    };
    expect((await press("search", seconds)).at(-1)).toBe(QuickState.Searching);
    return { lobby, press, asked };
}

const canceled = [QuickState.Searching, QuickState.Stopping, QuickState.Open];

it("opens at the answer to a cancel and stays open, while the list still holds the search", async () => {
    const { press } = await search();
    expect(await press("cancel", 8)).toEqual(canceled);
}, 60_000);

it("opens as well where the cancel comes a third of a second after Play", async () => {
    const { press } = await search(0.3);
    expect(await press("cancel", 8)).toEqual(canceled);
}, 60_000);

it("keeps a new search, pressed at once, apart from the one it canceled", async () => {
    const { press, asked } = await search();
    expect(await press("cancel", 1)).toEqual(canceled);
    expect(await press("search", 8)).toEqual([QuickState.Open, QuickState.Asking, QuickState.Searching]);
    expect(asked).toHaveLength(2);
    //  And that one is canceled as the first was.
    expect(await press("cancel", 8)).toEqual(canceled);
}, 60_000);

it("still shows a search that came back to this lobby, also just after a cancel", async () => {
    const { lobby, press } = await search();
    const [mine] = [...late.kept.values()].map(({ ticket }) => ticket as TicketRecord);
    expect(await press("cancel", 1)).toEqual(canceled);
    late.more = [{ ...mine!, id: "another", joinRequest: null }];
    await lobby.play(0.5);
    expect(quickOf(lobby.world)).toBe(QuickState.Searching);
}, 60_000);

it("believes the list again where it goes on holding a search that was canceled", async () => {
    late.seconds = 60;
    const { press } = await search();
    expect(await press("cancel", 25)).toEqual([...canceled, QuickState.Searching]);
}, 60_000);

it("opens for the friend whose host left in a search, and stays open", async () => {
    const queue = createTestQueue();
    const lobby = await startTestRoom({ game, queue, kind: "lobby", roomId: requireRoomId("lobby"), privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => lobby.close());
    const [ada] = await lobby.joinPages([{ name: "Ada" }, { name: "Bea" }]);
    await lobby.play(0.5);
    await lobby.playUntil(sendCommand(ada!.world, quickMatch.commands.search, {}));
    await lobby.play(1);
    expect(quickOf(lobby.world)).toBe(QuickState.Searching);
    const [from, seen] = [readGameSeconds(lobby.world), [quickOf(lobby.world)]];
    await ada!.leave();
    await lobby.playUntil(() => {
        if (seen.at(-1) !== quickOf(lobby.world)) seen.push(quickOf(lobby.world));
        return readGameSeconds(lobby.world) - from >= 8;
    }, { maxSeconds: 10 });
    expect(seen).toEqual([QuickState.Searching, QuickState.Open]);
}, 60_000);

it("opens where the cancel is answered so late that the search was shown again", async () => {
    Object.assign(late, { seconds: 30, answer: 10 });
    const { press } = await search();
    expect(await press("cancel", 25)).toEqual([QuickState.Searching, QuickState.Stopping, QuickState.Searching, QuickState.Open]);
}, 60_000);

//  The leave for the friend is answered first, and says nothing of the cancel.
it.each(["comes", "goes"])("opens once, where a friend %s just before the cancel", async (what) => {
    const queue = createTestQueue();
    const lobby = await startTestRoom({ game, queue, kind: "lobby", roomId: requireRoomId("lobby"), privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => lobby.close());
    const ada = await lobby.joinPage({ name: "Ada" });
    const bea = what === "goes" ? await lobby.joinPage({ name: "Bea" }) : undefined;
    await lobby.play(0.5);
    await lobby.playUntil(sendCommand(ada.world, quickMatch.commands.search, {}));
    await lobby.play(3);
    late.answer = 0.6;
    if (bea) await bea.leave();
    else await lobby.joinPage({ name: "Bea" });
    await lobby.playUntil(() => readGameSeconds(lobby.world) > 0, { maxSeconds: 1 });
    await lobby.play(0.3);
    expect(quickOf(lobby.world)).toBe(QuickState.Searching);
    void sendCommand(ada.world, quickMatch.commands.cancel, {});
    const [from, seen] = [readGameSeconds(lobby.world), [quickOf(lobby.world)]];
    await lobby.playUntil(() => {
        if (seen.at(-1) !== quickOf(lobby.world)) seen.push(quickOf(lobby.world));
        return readGameSeconds(lobby.world) - from >= 10;
    }, { maxSeconds: 12 });
    expect(seen).toEqual(canceled);
}, 60_000);

//  A cancel and a match can cross. Whoever loses, nobody stands between the two: they go to the match, or have left it.
it.each([["the match first", 0], ["the cancel first", 1]] as const)("takes them to the match or leaves the search where both come at once: %s", async (_, isCancelFirst) => {
    const queue = createTestQueue();
    const lobby = await startTestRoom({ game, queue, kind: "lobby", roomId: requireRoomId("lobby"), privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => lobby.close());
    const storm = await startTestRoom({ game, queue, kind: "royale", matchRoom: true, roomId: requireRoomId("storm") });
    onTestFinished(() => storm.close());
    const ada = await lobby.joinPage({ name: "Ada" });
    await lobby.play(0.5);
    await lobby.playUntil(sendCommand(ada.world, rounds.commands.mode, { isRoyale: true }));
    await lobby.playUntil(sendCommand(ada.world, quickMatch.commands.search, {}));
    await lobby.play(1);
    const [ticket] = await lobby.runAuthoritativeSystem(readSearch);
    const cancel = () => void sendCommand(ada.world, quickMatch.commands.cancel, {});
    const match = () => queue.assignMatch({ room: storm, ticketIds: [ticket!.id] });
    if (isCancelFirst) cancel();
    match();
    if (!isCancelFirst) cancel();
    await lobby.playUntil(() => storm.pages.length === 1, { maxSeconds: 10 });
    expect(storm.pages).toHaveLength(1);
}, 60_000);

const one: Canceled = { leave: 7, request: 3, isJoined: false, tickets: new Set(["a"]), at: 10, isEnded: false };
const byTicket = { id: "a", joinRequest: null } as never;
const byRequest = { id: "b", joinRequest: 3 } as never;
it.each([
    ["shown until the platform answers", [], 11, false, false],
    ["left out once it ended", [{ request: 7, says: "ended" }], 11, true, true],
    ["shown where the leave was refused", [{ request: 7, says: "refused" }], 11, false, false],
    ["shown where only its ticket was unknown to the queue, and the ask is still on its way", [{ request: 7, says: "none" }], 11, true, false],
    ["left out where the queue held none any more, and had taken the ask", [{ request: 7, says: "none" }], 11, true, true, true],
    ["shown after another leave's answer", [{ request: 8, says: "ended" }], 11, false, false],
] as const)("a canceled search the list still holds is %s", (_, answers, now, isTicketOut, isRequestOut, isJoined: boolean = false) => {
    const { kept } = hearLeaves([{ ...one, isJoined }], answers, now);
    expect([isAmong(kept, byTicket), isAmong(kept, byRequest)]).toEqual([isTicketOut, isRequestOut]);
});

it("believes the list again some seconds after the answer, however late that came", () => {
    const { kept, over } = hearLeaves([one], [{ request: 7, says: "ended" }], 25);
    expect(over).toEqual([one]);
    expect(isAmong(hearLeaves(kept, [], 25 + listSeconds).kept, byTicket)).toBe(true);
    expect(isAmong(hearLeaves(kept, [], 26 + listSeconds).kept, byTicket)).toBe(false);
});
