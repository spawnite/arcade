// @vitest-environment node
import { readControlled, readGameSeconds, requirePlayerId, requireRoomId, sendCommand, setTrait, type World } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom, type TestPage } from "@spawnite/room/testing";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import * as driving from "../src/bots/think";
import { game } from "../src/game";
import { findRound, Line, Mode, overSeconds, RoundPhase, RoundTrait, StandingTrait } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";
import { warmWait } from "../src/round/warmWait";
import { royale } from "../src/royale/numbers";
import { LegKind, readGoOn, readLegs, readMatchEnd, readTrucks } from "../src/royale/rules";
import { TruckTrait } from "../src/royale/seats";
import { clockOf, expectFull, inOf, named, open, putBack, reach, roundOf, skipTo, storm, truckOf, trucksOf } from "./royaleRoom";

afterEach(putBack);

/** The states of a match by the storm's clock, the count below 0. */
const states = [
    ["count", -3],
    ["round one", 20],
    ["late in round one", 70],
    ["at the cut", 90.2],
    ["cut", 96],
    ["second cut", 182],
    ["final", 200],
] as const;

it.each(states)("holds a dropped page's truck, gives it to a computer driver after that, and back to its player: %s", async (_, clock) => {
    const { room, pages } = await reach(clock);
    const [, bea] = pages;
    const was = truckOf(bea!, room.world)!;
    await bea!.drop();
    await room.play(1);
    expect(named(room.world, "Bea")).toMatchObject({ seat: was.seat, points: expect.any(Number) });
    //  Away for good, as the room sees it once the hold is over.
    await room.play(31);
    const after = trucksOf(room.world).find(({ seat }) => seat === was.seat);
    const isOut = !after || after.isOut;
    if (after) expect(after.isPerson).toBe(false);
    const again = await room.joinPage({ name: "Bea" });
    await room.play(0.5);
    const now = truckOf(again, room.world)!;
    expect(now).toMatchObject({ name: "Bea", isPerson: true, isOut });
    if (after) expect(now).toMatchObject({ seat: was.seat, paint: after.paint, isBack: true });
    expect(inOf(room.world)).toHaveLength([32, 16, 16, 8, 8][roundOf(room.world).leg]!);
    expect(trucksOf(room.world).filter(({ name }) => name === "Bea")).toHaveLength(1);
}, 240_000);

it("keeps a person's opening distance when a computer takes over after the hold", async () => {
    royale.onAStorm = 2;
    const { room, pages } = await reach(20);
    const seat = truckOf(pages[1]!, room.world)!.seat;
    const rival = trucksOf(room.world).find((truck) => !truck.isPerson)!.seat;
    const checkGaps = async () => {
        using spy = vi.spyOn(driving, "think");
        await room.play(0.1);
        const gaps = (at: number) => new Set(spy.mock.calls.filter((call) => call[2] === at).map((call) => call[11]));
        expect(gaps(rival)).toEqual(new Set([8]));
        expect(gaps(seat)).toEqual(new Set([0]));
    };
    await pages[1]!.drop();
    await room.play(1);
    expect(named(room.world, "Bea")?.seat).toBe(seat);
    await checkGaps();
    await room.play(30);
    expect(trucksOf(room.world).find((truck) => truck.seat === seat)?.isPerson).toBe(false);
    await checkGaps();
}, 120_000);

it("takes one who comes back within the hold where the truck is", async () => {
    const { room, pages } = await reach(20);
    const was = truckOf(pages[1]!, room.world)!;
    await pages[1]!.drop();
    await room.play(5);
    await pages[1]!.rejoin();
    await room.play(0.5);
    expect(named(room.world, "Bea")).toMatchObject({ seat: was.seat, isOut: false });
    expect([was.isBack, named(room.world, "Bea")!.isBack]).toEqual([false, false]);
    expectFull(room, 2);
}, 120_000);

it.each(states)("takes somebody new in: %s", async (_, clock) => {
    const { room, pages } = await reach(clock);
    const before = trucksOf(room.world);
    const cleo = await room.joinPage({ name: "Cleo" });
    await room.play(1);
    const mine = truckOf(cleo, room.world)!;
    const isOpen = clock < royale.takesUntil;
    expect(mine).toMatchObject({ isPerson: true, isOut: !isOpen, isBack: false });
    if (isOpen) {
        const was = before.find(({ seat }) => seat === mine.seat)!;
        expect(was.isPerson).toBe(false);
        //  A twin sent at every step stands where the computer driver's truck was, which is gone.
        const all = room.world.query(TruckTrait, StandingTrait);
        const sent = all.map((truck) => [truck.get(StandingTrait)!.isPerson, truck.get(TruckTrait)!.isSentLess]);
        expect(sent.every(([isPerson, isLess]) => isPerson !== isLess)).toBe(true);
        expect(mine.body).toBe(was.body);
        const friends = pages.map((page) => truckOf(page, room.world)!.storm);
        expect(friends).toContain(mine.storm);
        expect(trucksOf(room.world).filter(({ paint }) => paint === mine.paint)).toHaveLength(1);
        expect(mine.points).toBeGreaterThanOrEqual(was.points);
        expectFull(room, 3);
    } else expect(mine.seat).toBeGreaterThanOrEqual(32);
    await room.play(2);
    expect(inOf(room.world)).toHaveLength([32, 16, 16, 8, 8][roundOf(room.world).leg]!);
}, 120_000);

it("gives everybody a truck though twelve come and go in one step", async () => {
    const { room, pages } = await reach(20, ["Ada", "Bea", "Cy", "Dee"]);
    for (const page of pages.slice(1)) await page.leave();
    const more = await room.joinPages(Array.from({ length: 8 }, (_, index) => ({ name: `N${index}` })));
    await room.play(1);
    expectFull(room, 9);
    expect(more.every((page) => truckOf(page, room.world)?.isPerson)).toBe(true);
}, 120_000);

it("fills a room of its own from the queue: twelve strangers, nobody the one person at a storm, and the count starts by itself", async () => {
    const room = await startTestRoom({ game, queue: createTestQueue(), kind: "royale", roomId: requireRoomId("match") });
    onTestFinished(() => room.close());
    await room.joinPages(Array.from({ length: 12 }, (_, index) => ({ name: `S${index}` })));
    expect(roundOf(room.world)).toMatchObject({ mode: Mode.Royale });
    //  They drive round the crossroads first, and then the match is dealt.
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Ready && roundOf(room.world).leg >= 0, { maxSeconds: warmWait.waitSeconds + 2 });
    await room.play(0.1);
    expectFull(room, 12);
    for (const there of [0, 1, 2, 3].map((storm) => trucksOf(room.world).filter((truck) => truck.storm === storm && truck.isPerson).length)) expect(there).not.toBe(1);
    const at = readGameSeconds(room.world);
    await storm(room);
    expect(readGameSeconds(room.world) - at).toBeLessThan(warmWait.countSeconds);
}, 120_000);
