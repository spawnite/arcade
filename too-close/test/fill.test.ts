// @vitest-environment node
import { BackfillRefusal, holdInput, readControlled, readGameSeconds, requireRoomId, setTrait, type World } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom, type TestRoom } from "@spawnite/room/testing";
import { expect, it, onTestFinished } from "vitest";
import { CarTrait } from "../src/car/car";
import { driving } from "../src/car/inputs";
import { game } from "../src/game";
import { room as declared } from "../src/room";
import { decideFill, Fill, readRest, stopsAt } from "../src/round/fill";
import { After, findRound, overSeconds, RoundPhase, RoundTrait, StandingTrait, stormSeconds } from "../src/round/roundRecord";
import { readWay } from "../src/round/way";
import { makeStormMoment, readStorm } from "../src/storm/path";

const running = { isRunning: true, left: 180, free: 11, isAsked: false, isResting: false, isCancelled: false };
it.each<[string, Partial<typeof running>, Fill]>([
    ["asks while the match runs", {}, Fill.Ask],
    ["does not ask twice", { isAsked: true }, Fill.Wait],
    ["does not ask with every place taken", { free: 0 }, Fill.Wait],
    ["leaves an ask alone once every place is taken", { free: 0, isAsked: true }, Fill.Wait],
    ["does not ask again while a refusal rests", { isResting: true }, Fill.Wait],
    ["asks until a minute is left", { left: stopsAt + 0.1 }, Fill.Ask],
    ["asks for nobody in the last minute", { left: stopsAt }, Fill.Wait],
    ["takes its ask back in the last minute", { left: stopsAt, isAsked: true }, Fill.Cancel],
    ["takes it back though a refusal rests", { left: 5, isAsked: true, isResting: true }, Fill.Cancel],
    ["waits for the answer to its last cancel", { left: stopsAt, isAsked: true, isCancelled: true }, Fill.Wait],
    ["asks for nobody before the match is whole or on the final board", { isRunning: false }, Fill.Wait],
    ["takes its ask back once the storm is over", { isRunning: false, isAsked: true }, Fill.Cancel],
])("%s", (_, given, next) => {
    expect(decideFill({ ...running, ...given })).toBe(next);
});

it("stops for good where the platform says so, and rests where it may ask again", () => {
    for (const reason of [BackfillRefusal.NoBackfill, BackfillRefusal.MatchEnded, BackfillRefusal.VersionRetired, BackfillRefusal.MatchSpreadTooWide, BackfillRefusal.InvalidExpiry])
        expect(readRest(reason, null)).toBe(Infinity);
    expect(readRest(BackfillRefusal.Flooded, 17)).toBe(17);
    //  Its own cancel is no fault.
    expect(readRest(BackfillRefusal.Cancelled, null)).toBe(0);
    for (const reason of [BackfillRefusal.Unavailable, BackfillRefusal.InvalidSeats, BackfillRefusal.NotAssembled, BackfillRefusal.NotAMatch, "a new one" as BackfillRefusal]) {
        expect(readRest(reason, null)).toBeGreaterThanOrEqual(5);
        expect(readRest(reason, null)).toBeLessThan(30);
    }
});

it("lets the quick queue fill a match that runs", () => {
    expect(declared.queues!.quick).toMatchObject({ backfill: "manual", minPlayers: 1, waitForFullSeconds: 10 });
});

it("keeps both queues such that a running match may ask for people, under the names the platform knows", () => {
    const { quick, royale } = declared.queues!;
    for (const queue of [quick, royale]) {
        expect(queue).toMatchObject({ backfill: "manual", minPlayers: 1 });
        //  Either one switches a room's own asks off.
        expect(queue).not.toHaveProperty("teams");
        expect(queue).not.toHaveProperty("skill");
    }
    expect(Object.keys(declared.queues!)).toEqual(["quick", "royale"]);
    //  Longer than a room takes from its match to its first ask, or two strangers seconds apart get two rooms.
    expect(royale!.waitForFullSeconds).toBeGreaterThanOrEqual(5);
    expect(royale!.waitForFullSeconds).toBeLessThanOrEqual(10);
});

const names = ["Ada", "Bea", "Cal", "Dot", "Eli", "Fay", "Gus", "Hal", "Ivy", "Jon", "Kit", "Lou"];
const roundOf = (world: World) => findRound(world)!.get(RoundTrait)!;
const carsOf = (world: World) => world.query(StandingTrait).map((car) => car.get(StandingTrait)!);
const peopleOf = (world: World) => carsOf(world).filter((car) => car.isPerson).map((car) => car.name).sort();
const skipTo = (storm: TestRoom, left: number) =>
    storm.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { startedAt: readGameSeconds(step) - stormSeconds + left }));

/** A quick match of these people, its storm begun. The test queue answers no
 *  ask of a room's (#23950), so whoever comes late joins by hand. */
const openStorm = async (people: string[]) => {
    const storm = await startTestRoom({ game, queue: createTestQueue(), kind: "quick", roomId: requireRoomId("storm") });
    onTestFinished(() => storm.close());
    await storm.joinPages(people.map((name) => ({ name })));
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Storm, { maxSeconds: 12 });
    await storm.play(4);
    return storm;
};

it("gives whoever comes late a computer driver's place, beside the storm", async () => {
    const storm = await openStorm(["Ada"]);
    expect(carsOf(storm.world)).toHaveLength(8);
    const bea = await storm.joinPage({ name: "Bea" });
    await storm.play(0.5);
    const { seed, storms, startedAt } = roundOf(storm.world);
    const at = readStorm({ seed, storms }, 0, readGameSeconds(storm.world) - startedAt, makeStormMoment());
    const { position } = readControlled(storm.world, bea.player, CarTrait)[0]!.get(CarTrait)!;
    const far = Math.hypot(at.x - position.x, at.z - position.z);
    expect(far).toBeGreaterThan(80);
    expect(far).toBeLessThan(130);
    //  Its page has shown its picture: the car stays there, before its first key and at it.
    const from = position.clone();
    const moved = () => readControlled(storm.world, bea.player, CarTrait)[0]!.get(CarTrait)!.position.distanceTo(from);
    await storm.play(8);
    expect(moved()).toBeLessThan(1);
    expect(carsOf(storm.world)).toHaveLength(8);
    expect(peopleOf(storm.world)).toEqual(["Ada", "Bea"]);
    holdInput(bea, driving.inputs.throttle, 1);
    await storm.play(0.5);
    expect(moved()).toBeLessThan(12);
}, 60_000);

it("takes people up to twelve, each in a place of their own", async () => {
    const storm = await openStorm(names.slice(0, 7));
    await storm.runAuthoritativeSystem((step) => {
        for (const car of step.world.query(StandingTrait)) if (!car.get(StandingTrait)!.isPerson) setTrait(step, car, StandingTrait, { points: 9000 });
    });
    for (const [index, name] of names.slice(7).entries()) {
        await storm.joinPage({ name });
        await storm.play(0.5);
        const cars = carsOf(storm.world);
        //  The one computer driver goes first, the closest or the board's first
        //  too, then the cars grow past eight.
        expect(cars).toHaveLength(8 + index);
        expect(cars.filter((car) => !car.isPerson)).toHaveLength(0);
        expect(new Set(cars.map((car) => car.seat)).size).toBe(cars.length);
        expect(new Set(cars.map((car) => car.paint)).size).toBe(cars.length);
    }
    expect(peopleOf(storm.world)).toEqual(names);
    await expect(storm.joinPage({ name: "Mia" })).rejects.toThrow();
}, 60_000);

it("lets one who comes in the last minute drive to the end", async () => {
    const storm = await openStorm(["Ada"]);
    await skipTo(storm, 20);
    const bea = await storm.joinPage({ name: "Bea" });
    holdInput(bea, driving.inputs.throttle, 1);
    await storm.play(3);
    expect(peopleOf(storm.world)).toEqual(["Ada", "Bea"]);
    expect(readControlled(storm.world, bea.player, CarTrait)[0]!.get(CarTrait)!.velocity.length()).toBeGreaterThan(5);
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Over, { maxSeconds: 20 });
    expect(peopleOf(storm.world)).toEqual(["Ada", "Bea"]);
}, 60_000);

it("keeps the final board as it is for one who comes on it, and sends them on with the others", async () => {
    const storm = await openStorm(["Ada"]);
    await skipTo(storm, 1);
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Over, { maxSeconds: 5 });
    const { winner } = roundOf(storm.world);
    const best = carsOf(storm.world).find((car) => car.seat === winner)!.name;
    await storm.play(overSeconds - 4);
    await storm.joinPage({ name: "Bea" });
    await storm.play(1);
    expect(roundOf(storm.world)).toMatchObject({ phase: RoundPhase.Over, winner });
    expect(carsOf(storm.world).find((car) => car.seat === winner)?.name).toBe(best);
    expect(peopleOf(storm.world)).toEqual(["Ada", "Bea"]);
    await storm.play(4);
    //  Both were sent together. No lobby stands behind this room, so the way back is refused.
    expect(storm.pages.map((page) => readWay(page.player))).toEqual([After.Refused, After.Refused]);
}, 60_000);
