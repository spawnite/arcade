// @vitest-environment node
import { readControlled, requireRoomId, sendCommand } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom, type TestRoom } from "@spawnite/room/testing";
import { afterEach, expect, it, onTestFinished } from "vitest";
import { CarTrait } from "../src/car/car";
import { game } from "../src/game";
import { royale } from "../src/royale/numbers";
import { Line, RoundPhase } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";
import { readMatchEnd, readTrucks } from "../src/royale/rules";
import { readStart } from "../src/royale/start";
import { isMakingTrucks } from "../src/views/load/matchTrucks";
import { expectFull, open as openLobby, putBack, roundOf, skipTo, storm, trucksOf } from "./royaleRoom";

afterEach(putBack);

//  How far a real room falls behind its clock is measured by tools/fresh.mjs.
const open = async () => {
    const room = await startTestRoom({ game, queue: createTestQueue(), kind: "royale", roomId: requireRoomId("match") });
    onTestFinished(() => room.close());
    return room;
};

it("makes the trucks of a fresh match over some steps, and has every one at its place within half a second", async () => {
    const room = await open();
    const [ada] = await room.joinPages([{ name: "Ada", loaded: false }]);
    expect(isMakingTrucks(ada!.world)).toBe(true);
    const counts = [room.world.query(CarTrait).length];
    for (let step = 0; step < 45 && counts.at(-1)! < readTrucks(); step++) {
        await room.play(1 / 60);
        counts.push(room.world.query(CarTrait).length);
    }
    expect(counts.at(-1)).toBe(readTrucks());
    expect(Math.max(...counts.slice(1).map((count, step) => count - counts[step]!))).toBeLessThanOrEqual(5);
    expect(counts.length).toBeLessThan(35);
    //  The page's loading screen stays until its world has every one of them.
    await room.playUntil(() => !isMakingTrucks(ada!.world), { maxSeconds: 1 });
    expect(ada!.world.query(CarTrait)).toHaveLength(readTrucks());
    //  Each has a seat, a name and a place of its own, and all are dealt to the storms.
    const all = trucksOf(room.world);
    expect(new Set(all.map(({ seat }) => seat)).size).toBe(readTrucks());
    expect(new Set(all.map(({ name }) => name)).size).toBe(readTrucks());
    expect(roundOf(room.world).storms).toHaveLength(royale.storms[0]!);
    const cars = room.world.query(CarTrait).map((car) => car.get(CarTrait)!.position);
    const places = Array.from({ length: readTrucks() }, (_, seat) => readStart(Math.floor(seat / royale.onAStorm), seat % royale.onAStorm));
    //  The first of them drive off already.
    expect(places.filter(({ x, z }) => cars.some((at) => Math.hypot(at.x - x, at.z - z) < 6)).length).toBeGreaterThan(readTrucks() * 0.8);
}, 120_000);

/** Plays until the first of the computer drivers' trucks are there and the others are not. */
const playToTheMiddle = async (room: TestRoom) => {
    for (let step = 0; step < 45 && room.world.query(CarTrait).length < 6; step++) await room.play(1 / 60);
    expect(room.world.query(CarTrait).length).toBeLessThan(readTrucks() - 4);
};

it("gives who comes in the middle of it a truck of the match, and makes no truck too many", async () => {
    const room = await open();
    await room.joinPage({ name: "Ada", loaded: false });
    await playToTheMiddle(room);
    const bea = await room.joinPage({ name: "Bea", loaded: false });
    await room.play(1.2);
    expect(readControlled(room.world, bea.player, CarTrait)).toHaveLength(1);
    expect(room.world.query(CarTrait)).toHaveLength(readTrucks());
    expect(trucksOf(room.world).filter(({ isPerson, isOut }) => isPerson && !isOut)).toHaveLength(2);
}, 120_000);

it("begins anew when everybody leaves in the middle of it and somebody comes", async () => {
    const room = await open();
    const ada = await room.joinPage({ name: "Ada", loaded: false });
    await playToTheMiddle(room);
    await ada.leave();
    await room.play(1);
    expect(room.world.query(CarTrait).length).toBeLessThan(readTrucks());
    await room.joinPage({ name: "Bea", loaded: false });
    await room.play(1.2);
    expect(room.world.query(CarTrait)).toHaveLength(readTrucks());
    expect(new Set(trucksOf(room.world).map(({ seat }) => seat)).size).toBe(readTrucks());
    expect(trucksOf(room.world).filter(({ isPerson }) => isPerson)).toHaveLength(1);
}, 120_000);

/** Plays a private match's first half second, and says how many trucks came in one step at the most. */
const playTheStart = async (room: TestRoom) => {
    await room.playUntil(() => roundOf(room.world).line === Line.Off && roundOf(room.world).phase === RoundPhase.Ready && roundOf(room.world).leg === 0, { maxSeconds: 20 });
    let most = 0;
    let was = room.world.query(CarTrait).length;
    for (let step = 0; step < 30; step++) {
        await room.play(1 / 60);
        const count = room.world.query(CarTrait).length;
        most = Math.max(most, count - was);
        was = count;
    }
    return most;
};

it("makes a private match's trucks over some steps after the press, and those of the next one in the same room", async () => {
    const { room, pages } = await openLobby(["Ada", "Bea"], false);
    void sendCommand(pages[0]!.world, rounds.commands.start, {});
    expect(await playTheStart(room)).toBeLessThanOrEqual(5);
    await room.play(0.2);
    expectFull(room, 2);
    //  To the final board, where both ask for another.
    await storm(room);
    await skipTo(room, readMatchEnd() - 0.2);
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Over, { maxSeconds: 5 });
    await room.play(0.5);
    expect(await room.playUntil(sendCommand(pages[0]!.world, rounds.commands.start, {}))).toMatchObject({ status: "accepted" });
    void sendCommand(pages[1]!.world, rounds.commands.ready, { isOn: true, isLobby: false });
    expect(await playTheStart(room)).toBeLessThanOrEqual(5);
    await room.play(0.6);
    expectFull(room, 2);
}, 180_000);
