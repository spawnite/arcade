// @vitest-environment node
import { holdInput, readControlled, readGameSeconds, requireRoomId, setTrait } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom, type TestPage, type TestRoom } from "@spawnite/room/testing";
import { afterEach, expect, it, onTestFinished } from "vitest";
import { DriverTrait } from "../src/bots/bots";
import { CarTrait, resetCar } from "../src/car/car";
import { driving } from "../src/car/inputs";
import { game } from "../src/game";
import { findRound, isFilling, Line, Mode, RoundPhase } from "../src/round/roundRecord";
import { WarmTrait } from "../src/round/warm";
import { warmWait } from "../src/round/warmWait";
import { royale } from "../src/royale/numbers";
import { readTrucks } from "../src/royale/rules";
import { readStart } from "../src/royale/start";
import { clockOf, expectFull, putBack, roundOf, skipTo, trucksOf, truckOf } from "./royaleRoom";

afterEach(putBack);

/** A match room the platform just made, with those people in it. */
const fill = async (names: string[], loaded = true) => {
    const room = await startTestRoom({ game, queue: createTestQueue(), kind: "royale", roomId: requireRoomId("match") });
    onTestFinished(() => room.close());
    const pages = await room.joinPages(names.map((name) => ({ name, loaded })));
    //  A computer driver comes each step.
    await room.play(0.5 + readTrucks() / 60);
    return { room, pages };
};
const carOf = (room: TestRoom, page: TestPage) => readControlled(room.world, page.player, CarTrait)[0]!;
const placeOf = (room: TestRoom, page: TestPage) => carOf(room, page).get(CarTrait)!.position.clone();
const waitOf = (room: TestRoom) => findRound(room.world)!.get(WarmTrait)!;
/** Brings the end of the waiting near: what a test looks at comes after it. */
const hurry = (room: TestRoom) =>
    room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, WarmTrait, { endsAt: readGameSeconds(step) + 1 }));
const untilCount = (room: TestRoom, maxSeconds = 60) => room.playUntil(() => roundOf(room.world).phase === RoundPhase.Ready && roundOf(room.world).leg >= 0, { maxSeconds });

it("lets the first person drive at once, among computer drivers who drive too, with no storm and no points", async () => {
    const { room, pages } = await fill(["Ada"]);
    expect(roundOf(room.world)).toMatchObject({ mode: Mode.Royale, line: Line.Off, phase: RoundPhase.Warm });
    expectFull(room, 1);
    const { shownAt, endsAt } = waitOf(room);
    expect(endsAt - shownAt).toBeCloseTo(warmWait.waitSeconds, 1);
    const from = placeOf(room, pages[0]!);
    holdInput(pages[0]!, driving.inputs.throttle, 1);
    await room.play(4);
    expect(placeOf(room, pages[0]!).distanceTo(from)).toBeGreaterThan(25);
    const cars = room.world.query(CarTrait).map((car) => car.get(CarTrait)!);
    expect(cars.filter(({ velocity }) => Math.hypot(velocity.x, velocity.z) > 5).length).toBeGreaterThan(readTrucks() / 2);
    expect(cars.every(({ position }) => Math.hypot(position.x, position.z) < 160)).toBe(true);
    expect(trucksOf(room.world).every(({ points, isOut, throws }) => points === 0 && !isOut && throws === 0)).toBe(true);
}, 120_000);

it("starts after the wait: everybody at their place, a short count, and the same trucks", async () => {
    const { room, pages } = await fill(["Ada", "Bea"]);
    const before = trucksOf(room.world);
    await hurry(room);
    const endsAt = waitOf(room).endsAt;
    await untilCount(room);
    expect(Math.abs(readGameSeconds(room.world) - endsAt)).toBeLessThan(0.1);
    expect(clockOf(room.world)).toBeCloseTo(-warmWait.countSeconds, 1);
    expectFull(room, 2);
    //  Nobody in the picture is somebody else now.
    const looks = (all: typeof before) => all.map(({ name, body }) => `${name} ${body}`).sort();
    expect(looks(trucksOf(room.world))).toEqual(looks(before));
    for (const page of pages) {
        const { seat } = truckOf(page, room.world)!;
        const { x, z } = readStart(Math.floor(seat / royale.onAStorm), seat % royale.onAStorm);
        const at = placeOf(room, page);
        expect(Math.hypot(at.x - x, at.z - z)).toBeLessThan(1);
    }
    //  No two trucks of a storm share a paint.
    for (let own = 0; own < royale.storms[0]!; own++) {
        const paints = trucksOf(room.world).filter((truck) => truck.own === own).map(({ paint }) => paint);
        expect(new Set(paints).size).toBe(paints.length);
    }
    await room.play(warmWait.countSeconds + 0.2);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
}, 120_000);

it("takes who comes in the wait into the truck of a computer driver", async () => {
    const { room } = await fill(["Ada"]);
    await room.play(5);
    const bea = await room.joinPage({ name: "Bea" });
    await room.play(1);
    expect(isFilling(roundOf(room.world))).toBe(true);
    expectFull(room, 2);
    expect(truckOf(bea, room.world)).toMatchObject({ name: "Bea", isPerson: true, isOut: false });
}, 120_000);

it("leaves the truck of a page that loads to a computer driver, and gives it the wheel with its first picture", async () => {
    const { room, pages } = await fill(["Ada"]);
    const bea = await room.joinPage({ name: "Bea", loaded: false });
    await room.play(1);
    const car = carOf(room, bea);
    const from = placeOf(room, bea);
    let way = 0;
    let last = from;
    for (let look = 0; look < 12; look++) {
        await room.play(0.5);
        way += placeOf(room, bea).distanceTo(last);
        last = placeOf(room, bea);
    }
    expect(way).toBeGreaterThan(30);
    bea.sendLoaded();
    await room.play(0.5);
    expect(room.world.query(DriverTrait).some((each) => each === bea.player)).toBe(false);
    //  Her own hands now: nothing pressed, it rolls out, however often another truck hits it.
    await room.playUntil(() => carOf(room, bea).get(CarTrait)!.velocity.length() < 1, { maxSeconds: 20 });
    expect(carOf(room, bea)).toBe(car);
    expect(truckOf(pages[0]!, room.world)).toMatchObject({ isPerson: true });
}, 120_000);

it("pays a truck in the match while its page still loads", async () => {
    const { room } = await fill(["Ada"]);
    await hurry(room);
    await untilCount(room);
    await room.play(warmWait.countSeconds + 1);
    const bea = await room.joinPage({ name: "Bea", loaded: false });
    await room.play(0.5);
    await room.play(royale.rests + 16);
    const truck = truckOf(bea, room.world)!;
    expect(truck).toMatchObject({ name: "Bea", isPerson: true, isOut: false });
    expect(truck.points).toBeGreaterThan(0);
}, 120_000);

it("leaves the truck of one who goes while loading to a computer driver", async () => {
    const { room } = await fill(["Ada"]);
    const bea = await room.joinPage({ name: "Bea", loaded: false });
    await room.play(1);
    await bea.leave();
    await room.play(1);
    expectFull(room, 1);
    await room.play(3);
    const cars = room.world.query(CarTrait).map((car) => car.get(CarTrait)!);
    expect(cars.filter(({ velocity }) => Math.hypot(velocity.x, velocity.z) < 0.2).length).toBeLessThan(4);
}, 120_000);

it("waits for whoever loads, not for one who comes later or closes the page, and not for ever", async () => {
    const { room } = await fill(["Ada"]);
    const [bea, cal] = [await room.joinPage({ name: "Bea", loaded: false }), await room.joinPage({ name: "Cal", loaded: false })];
    await hurry(room);
    const { endsAt } = waitOf(room);
    await room.playUntil(() => waitOf(room).missing > 0, { maxSeconds: 60 });
    expect(Math.abs(readGameSeconds(room.world) - endsAt)).toBeLessThan(0.1);
    expect(waitOf(room).missing).toBe(2);
    await room.play(1);
    await room.joinPage({ name: "Dee", loaded: false });
    await room.play(1);
    expect(waitOf(room).missing).toBe(2);
    await bea.leave();
    await room.play(0.5);
    expect(waitOf(room).missing).toBe(1);
    cal.sendLoaded();
    await untilCount(room, 1);
    expect(readGameSeconds(room.world) - endsAt).toBeLessThan(4);
    expectFull(room, 3);
}, 120_000);

it("gives the wheel to a computer driver while a page is gone and loads again, and back with its picture", async () => {
    const { room } = await fill(["Ada"]);
    const bea = await room.joinPage({ name: "Bea", loaded: false });
    bea.sendLoaded();
    await room.play(0.5);
    const isDriven = () => room.world.query(DriverTrait).some((each) => each === bea.player);
    expect(isDriven()).toBe(false);
    const { endsAt } = waitOf(room);
    await bea.drop();
    await room.play(0.2);
    expect(isDriven()).toBe(true);
    await bea.rejoin();
    await room.play(0.5);
    expect(isDriven()).toBe(true);
    bea.sendLoaded();
    await room.play(0.5);
    expect(isDriven()).toBe(false);
    expect(waitOf(room).endsAt).toBe(endsAt);
}, 120_000);

it("starts without a page that never loads", async () => {
    const { room } = await fill(["Ada"]);
    await room.joinPage({ name: "Bea", loaded: false });
    await hurry(room);
    const { endsAt } = waitOf(room);
    await untilCount(room);
    expect(Math.abs(readGameSeconds(room.world) - endsAt - warmWait.manySeconds)).toBeLessThan(0.1);
    expectFull(room, 2);
}, 120_000);

it("keeps a slam of the wait out of the match", async () => {
    const { room, pages } = await fill(["Ada"]);
    const mine = carOf(room, pages[0]!);
    await room.runAuthoritativeSystem((step) => resetCar(step, mine, { x: 0, z: 0, yaw: 0 }));
    await hurry(room);
    await untilCount(room);
    await room.play(warmWait.countSeconds + 0.1);
    expect(trucksOf(room.world).every(({ points, throws }) => points === 0 && throws === 0)).toBe(true);
    await skipTo(room, royale.rests + 3);
    await room.play(1);
    expect(trucksOf(room.world).some(({ points }) => points > 0)).toBe(true);
}, 120_000);
