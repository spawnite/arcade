// @vitest-environment node
import { BackfillRefusal, BackfillRequestedEvent, emitEvent, readControlled, readGameSeconds, requirePlayerId, requireRoomId, sendCommand, setTrait } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom } from "@spawnite/room/testing";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { game } from "../src/game";
import { loadSeconds, stopsAt } from "../src/round/fill";
import { quickMatch, readSearch } from "../src/round/quick";
import { royale } from "../src/royale/numbers";
import { rounds } from "../src/round/rounds";
import { findRound, RoundPhase, RoundTrait, StandingTrait, stormSeconds } from "../src/round/roundRecord";
import { skipTo, trucksOf } from "./royaleRoom";

//  The test queue answers no ask of a room's (#23950). This stands in for the
//  platform's end of the three calls alone: it keeps the ask, and sends nobody.
const platform = vi.hoisted(() => ({ live: null as object | null, asks: [] as { count: number; expiresInSeconds: number }[], cancels: 0, refusesCancel: false }));
vi.mock("@spawnite/engine/core", async (original) => ({
    ...(await original<typeof import("@spawnite/engine/core")>()),
    readBackfill: () => platform.live,
    requestBackfill: (_: unknown, { seats, expiresInSeconds }: { seats: { count: number }[]; expiresInSeconds: number }) => {
        platform.live = { pendingPlayerIds: [] };
        return platform.asks.push({ count: seats[0]!.count, expiresInSeconds });
    },
    cancelAllBackfill: () => {
        if (!platform.refusesCancel) platform.live = null;
        return ++platform.cancels;
    },
}));
beforeEach(() => Object.assign(platform, { live: null, asks: [], cancels: 0, refusesCancel: false }));

/** Ada and Bea in a storm out of their lobby's search, before it begins. */
const openMatch = async (kind: "quick" | "royale" = "quick") => {
    const queue = createTestQueue();
    const lobby = await startTestRoom({ game, queue, kind: "lobby", roomId: requireRoomId("lobby"), privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => lobby.close());
    const storm = await startTestRoom({ game, queue, kind, matchRoom: true, roomId: requireRoomId("storm") });
    onTestFinished(() => storm.close());
    const [ada] = await lobby.joinPages([{ name: "Ada" }, { name: "Bea" }]);
    if (kind === "royale") await lobby.playUntil(sendCommand(ada!.world, rounds.commands.mode, { isRoyale: true }));
    await lobby.playUntil(sendCommand(ada!.world, quickMatch.commands.search, {}));
    await lobby.play(0.5);
    const [ticket] = await lobby.runAuthoritativeSystem(readSearch);
    queue.assignMatch({ room: storm, ticketIds: [ticket!.id] });
    await lobby.playUntil(() => storm.pages.length === 2);
    const phaseOf = () => findRound(storm.world)!.get(RoundTrait)!.phase;
    const skipTo = (left: number) =>
        storm.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { startedAt: readGameSeconds(step) - stormSeconds + left }));
    return { lobby, storm, phaseOf, skipTo };
};

it("asks for the free places before the storm begins, again when an ask ends, and for nobody in the last minute", async () => {
    const { storm, phaseOf, skipTo } = await openMatch();
    await storm.play(2);
    expect(phaseOf()).toBe(RoundPhase.Ready);
    //  Computer drivers hold no place: twelve less the two who came.
    expect(platform.asks).toMatchObject([{ count: 10 }]);
    await storm.playUntil(() => phaseOf() === RoundPhase.Storm, { maxSeconds: 9 });
    await storm.play(2);
    expect(platform.asks).toHaveLength(1);
    expect(platform.asks[0]!.expiresInSeconds).toBeGreaterThanOrEqual(stormSeconds - stopsAt);

    //  That ask ends, and one of the two has gone.
    await storm.pages[1]!.leave();
    await storm.play(0.5);
    await skipTo(90);
    platform.live = null;
    await storm.play(1);
    expect(platform.asks).toHaveLength(2);
    expect(platform.asks[1]).toMatchObject({ count: 11 });
    expect(platform.asks[1]!.expiresInSeconds).toBeLessThanOrEqual(90 - stopsAt);

    await skipTo(stopsAt + 0.5);
    await storm.play(1);
    expect(platform.cancels).toBe(1);
    await skipTo(1);
    await storm.play(3);
    expect(phaseOf()).toBe(RoundPhase.Over);
    expect([platform.asks.length, platform.cancels]).toEqual([2, 1]);
}, 60_000);

it("asks for thirty more people round two friends in the battle royale, into its first round and no later", async () => {
    const { storm, phaseOf } = await openMatch("royale");
    await storm.play(2);
    expect(phaseOf()).not.toBe(RoundPhase.Over);
    expect(platform.asks).toMatchObject([{ count: 30 }]);
    //  An ask past five minutes is refused for good.
    expect(platform.asks[0]!.expiresInSeconds).toBeLessThan(300);
    expect(phaseOf()).toBe(RoundPhase.Warm);
    //  That one ends while the match still fills, and the next goes out.
    platform.live = null;
    await storm.play(0.5);
    expect(platform.asks).toHaveLength(2);
    await storm.playUntil(() => phaseOf() === RoundPhase.Storm, { maxSeconds: 75 });
    await storm.play(1);
    expect(trucksOf(storm.world).filter(({ isPerson }) => isPerson)).toHaveLength(2);
    expect(platform.asks).toHaveLength(2);
    expect(platform.cancels).toBe(0);
    platform.live = null;
    await storm.play(1);
    expect(platform.asks[2]).toMatchObject({ count: 30 });
    //  Whoever is asked for later than this finds no truck: their page takes that long to come.
    await skipTo(storm, royale.takesUntil - loadSeconds - 3);
    await storm.play(1);
    expect(platform.cancels).toBe(0);
    await skipTo(storm, royale.takesUntil - loadSeconds);
    await storm.play(0.5);
    expect(platform.cancels).toBe(1);
    platform.live = null;
    await storm.play(8);
    expect(platform.asks).toHaveLength(3);
}, 90_000);

it.each([
    ["asks again a while after a refusal that passes", BackfillRefusal.Unavailable, 3],
    ["never asks again where the queue takes nobody", BackfillRefusal.NoBackfill, 1],
])("%s", async (_, reason, count) => {
    const { storm, phaseOf } = await openMatch();
    await storm.playUntil(() => phaseOf() === RoundPhase.Storm, { maxSeconds: 9 });
    await storm.play(0.5);
    for (let round = 0; round < 2; round++) {
        await storm.runAuthoritativeSystem((step) => {
            platform.live = null;
            emitEvent(step, BackfillRequestedEvent, { request: 1, backfill: null, replaced: null, reason, retryAfterSeconds: null, expiresAtSeconds: null });
        });
        await storm.play(3);
        expect(platform.asks).toHaveLength(Math.min(count, round + 1));
        await storm.play(3);
    }
    expect(platform.asks).toHaveLength(count);
    expect(storm.pages.every((page) => readControlled(storm.world, page.player, StandingTrait).length === 1)).toBe(true);
}, 60_000);

it("takes its ask back at once, and rests before it tries again where the platform refuses that", async () => {
    const { storm, phaseOf, skipTo } = await openMatch();
    await storm.playUntil(() => phaseOf() === RoundPhase.Storm, { maxSeconds: 9 });
    await storm.play(0.5);
    platform.refusesCancel = true;
    await skipTo(stopsAt);
    await storm.play(0.2);
    expect(platform.cancels).toBe(1);
    await storm.play(4);
    expect(platform.cancels).toBe(1);
    await storm.play(8);
    expect(platform.cancels).toBe(3);
}, 60_000);
