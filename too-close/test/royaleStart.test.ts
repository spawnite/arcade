// @vitest-environment node
import { readControlled, readGameSeconds, readLocalPlayer, requirePlayerId, requireRoomId, sendCommand, setTrait, type World } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom } from "@spawnite/room/testing";
import { afterEach, expect, it, onTestFinished } from "vitest";
import { game } from "../src/game";
import { findRound, Line, RoundPhase, StandingTrait } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";
import { WarmTrait } from "../src/round/warm";
import { CarTrait } from "../src/car/car";
import { royale } from "../src/royale/numbers";
import { readRows, readTrucks } from "../src/royale/rules";
import { findStarts, isBefore, readStart, readStartKey, start } from "../src/royale/start";
import { startKey } from "../src/royale/starts";
import { makeStormMoment, opensAhead, readStorm } from "../src/storm/path";
import { readHeight } from "../src/world/land";
import { props } from "../src/world/props";
import { clockOf, open, putBack, roundOf, storm, trucksOf } from "./royaleRoom";

afterEach(putBack);

const turn = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

it.each([[8, 59], [16, 84], [25, 128]])("puts %s trucks a storm loosely round the middle, nobody in anybody and every way as long", (onAStorm, within) => {
    const starts = findStarts(onAStorm);
    const all = starts.flat();
    expect(all).toHaveLength(4 * onAStorm);
    for (const [index, one] of all.entries()) {
        for (const prop of props) expect(Math.hypot(prop.x - one.x, prop.z - one.z)).toBeGreaterThan(prop.reach + 3);
        for (const other of all.slice(index + 1)) {
            expect(Math.hypot(one.x - other.x, one.z - other.z)).toBeGreaterThanOrEqual(start.apart);
            expect([isBefore(one, other), isBefore(other, one)]).toEqual([false, false]);
        }
    }
    //  A truck on the bank beside a road leans through the whole count.
    for (const { x, z, yaw } of all) {
        const [fx, fz] = [-Math.sin(yaw), -Math.cos(yaw)];
        const wheel = (along: number, beside: number) => readHeight(x + fx * along - fz * beside, z + fz * along + fx * beside);
        const [left, right, front, back] = [wheel(1.5, -0.9) + wheel(-1.5, -0.9), wheel(1.5, 0.9) + wheel(-1.5, 0.9), wheel(1.5, -0.9) + wheel(1.5, 0.9), wheel(-1.5, -0.9) + wheel(-1.5, 0.9)];
        const degrees = (rise: number, over: number) => Math.abs(Math.atan2(rise / 2, over) * 180) / Math.PI;
        expect(degrees(left - right, 1.8)).toBeLessThan(4.1);
        expect(degrees(front - back, 3)).toBeLessThan(4.1);
        //  No wheel hangs over a step.
        expect(Math.abs(wheel(1.5, -0.9) + wheel(-1.5, 0.9) - wheel(1.5, 0.9) - wheel(-1.5, -0.9)) / 4).toBeLessThan(0.05);
    }
    const feet = readRows().map(({ x, z }) => ({ x, z: z + opensAhead }));
    const ways = starts.flatMap((trucks, own) => trucks.map(({ x, z }) => Math.hypot(x - feet[own]!.x, z - feet[own]!.z)));
    //  About a second of a truck that drives.
    expect(Math.max(...ways) - Math.min(...ways)).toBeLessThan(30);
    expect(Math.max(...all.map(({ x, z }) => Math.hypot(x, z)))).toBeLessThan(within);
    for (const [own, trucks] of starts.entries()) {
        for (const { x, z, yaw } of trucks) expect(Math.abs(turn(yaw - Math.atan2(x - feet[own]!.x, z - feet[own]!.z)))).toBeLessThan(0.3);
        //  Friends have the first places: next to each other.
        for (const place of [1, 2, 3]) expect(Math.min(...trucks.slice(0, place).map(({ x, z }) => Math.hypot(x - trucks[place]!.x, z - trucks[place]!.z)))).toBeLessThan(20);
    }
    //  No rows: no two nose to the same way.
    expect(new Set(all.map(({ yaw }) => yaw.toFixed(3))).size).toBeGreaterThan(all.length * 0.9);
});

it("keeps the places of the match we play in a table, just as they are found", () => {
    //  Another table of the match, or another land: run tools/starts.ts again.
    expect(startKey).toBe(readStartKey());
    for (const [storm, places] of findStarts().entries())
        for (const [place, { x, z, yaw }] of places.entries()) {
            const kept = readStart(storm, place);
            expect(Math.max(Math.abs(kept.x - x), Math.abs(kept.z - z), Math.abs(kept.yaw - yaw))).toBeLessThan(0.001);
        }
});

it("has the storms stand until the trucks are there, all within two seconds, and pays nobody before", async () => {
    const { room } = await open(["Ada", "Bea"]);
    const own = trucksOf(room.world);
    expect(own).toHaveLength(32);
    const feet = roundOf(room.world).storms.map((_, index) => ({ ...readStorm(roundOf(room.world), index, 0, makeStormMoment()) }));
    await storm(room);
    const there = new Map<number, number>();
    while (clockOf(room.world) < 14) {
        const clock = clockOf(room.world);
        for (const car of room.world.query(StandingTrait, CarTrait)) {
            const { seat, points, distance, isPerson } = car.get(StandingTrait)!;
            if (clock < royale.rests - 0.1) expect(points).toBe(0);
            if (!isPerson && distance < 70 && !there.has(seat)) there.set(seat, clock);
        }
        for (const [index, { x, z }] of feet.entries()) {
            const now = readStorm(roundOf(room.world), index, clock, makeStormMoment());
            if (clock < royale.rests) expect(Math.hypot(now.x - x, now.z - z)).toBe(0);
        }
        await room.play(0.2);
    }
    const times = [...there.values()];
    //  Computer drivers: the two people here stand still.
    const late = trucksOf(room.world).filter(({ seat, isPerson }) => !isPerson && !there.has(seat)).map(({ seat, distance }) => ({ seat, distance }));
    expect(late).toEqual([]);
    expect(times).toHaveLength(30);
    expect(Math.max(...times) - Math.min(...times)).toBeLessThan(2.3);
    expect(Math.min(...times)).toBeGreaterThan(royale.rests - 2);
}, 120_000);

/** Where every truck of the land stands, by its seat. */
const placesOf = (world: World) => Object.fromEntries(world.query(StandingTrait, CarTrait).map((car) => [car.get(StandingTrait)!.seat, car.get(CarTrait)!.position.toArray().map((value) => Math.round(value * 100) / 100)]));

it.each(["the start of a private match", "the end of the fill"])("has every truck at its place within the count's first half second, and none moves until the go, after %s", async (how) => {
    const isPrivate = how.includes("private");
    const room = await startTestRoom(isPrivate ? { game, kind: "lobby", privateRoom: { leaderPlayerId: requirePlayerId("Ada") } } : { game, queue: createTestQueue(), kind: "royale", roomId: requireRoomId("match") });
    onTestFinished(() => room.close());
    const [ada] = await room.joinPages(["Ada", "Bea"].map((name) => ({ name })));
    await room.play(1.5);
    if (isPrivate) {
        await room.playUntil(sendCommand(ada!.world, rounds.commands.mode, { isRoyale: true }));
        void sendCommand(ada!.world, rounds.commands.start, {});
    } else await room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, WarmTrait, { endsAt: readGameSeconds(step) + 0.5 }));
    //  The very step in which the room first says that the count runs.
    await room.playUntil(() => roundOf(room.world).line === Line.Off && roundOf(room.world).phase === RoundPhase.Ready, { maxSeconds: 60 });
    expect(roundOf(room.world).leg).toBe(0);
    //  Who is a person stands there in that step. A computer driver's truck may come some steps later, and to its own place.
    const atOnce = placesOf(room.world);
    expect(trucksOf(room.world).filter(({ isPerson, seat }) => isPerson && atOnce[seat])).toHaveLength(2);
    const from = clockOf(room.world);
    await room.playUntil(() => Object.keys(placesOf(room.world)).length === readTrucks(), { maxSeconds: 1 });
    expect(clockOf(room.world) - from).toBeLessThanOrEqual(0.5);
    const first = placesOf(room.world);
    expect(Object.keys(first)).toHaveLength(readTrucks());
    expect(first).toMatchObject(atOnce);
    for (const { seat, storm: own, distance } of trucksOf(room.world)) {
        const { x, z } = readStart(own, seat % royale.onAStorm);
        expect([first[seat]![0], first[seat]![2]]).toEqual([Math.round(x * 100) / 100, Math.round(z * 100) / 100]);
        //  The board has its order from here: the nearest first, while nobody has a point.
        expect(distance).toBeLessThan(500);
    }
    await room.playUntil(() => clockOf(room.world) > -0.05, { maxSeconds: 8 });
    expect(placesOf(room.world)).toEqual(first);
    //  And the player's own page has its truck there too.
    const own = readControlled(ada!.world, readLocalPlayer(ada!.world)!, CarTrait)[0]!;
    const { x, z } = own.get(CarTrait)!.position;
    const [ownX, , ownZ] = first[own.get(StandingTrait)!.seat]!;
    expect(Math.hypot(x - ownX!, z - ownZ!)).toBeLessThan(0.3);
}, 120_000);
