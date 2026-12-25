// @vitest-environment node
import { readControlled, readGameSeconds, requirePlayerId, sendCommand, setTrait, type World } from "@spawnite/engine/core";
import { startTestRoom, type TestPage, type TestRoom } from "@spawnite/room/testing";
import { expect, it, onTestFinished } from "vitest";
import { CarTrait, resetCar } from "../src/car/car";
import { CarMode } from "../src/car/drive";
import { game } from "../src/game";
import { score } from "../src/round/leader";
import { findRound, Line, overSeconds, readPace, readPaid, readRound, readySeconds, RoundPhase, RoundTrait, StandingTrait, stormSeconds } from "../src/round/roundRecord";
import { bringStorm, turnsAhead, type StormAsk } from "../src/round/bring";
import { rounds } from "../src/round/rounds";
import { toldAhead } from "../src/storm/news";
import { findPlace, loneStorm, readJoin, readStorms, type StormPlace, type StormRow } from "../src/storm/path";

const pair: StormRow[] = [
    { x: -320, z: 0, reach: 320, from: 0, into: -1, joinsAt: 0 },
    { x: 320, z: 0, reach: 320, from: 0, into: 0, joinsAt: 75 },
];
const roundOf = (world: World) => readRound(findRound(world))!;
const clockOf = (world: World) => readGameSeconds(world) - roundOf(world).startedAt;
const stormsOf = (world: World, clock = clockOf(world)) => readStorms(roundOf(world), clock, []);
const carsOf = (world: World) => world.query(StandingTrait, CarTrait).map((car) => ({ ...car.get(StandingTrait)!, at: car.get(CarTrait)!.position.clone(), mode: car.get(CarTrait)!.mode }));
const far = (one: { x: number; z: number }, other: { x: number; z: number }) => Math.hypot(one.x - other.x, one.z - other.z);
const onEach = (world: World) => stormsOf(world).map((_, storm) => carsOf(world).filter((car) => car.storm === storm).length);

const openStorm = async (storms: StormRow[], clock: number, seed: number) => {
    const room = await startTestRoom({ game, privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const ada = await room.joinPage({ name: "Ada" });
    await room.playUntil(sendCommand(ada.world, rounds.commands.start, {}));
    await room.play(readySeconds + 0.2);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
    await room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { seed, storms, startedAt: readGameSeconds(step) - clock }));
    return { room, ada };
};
/** Stands each of these cars this far from a storm, on its own side of it. */
const placeAt = (room: TestRoom, places: readonly (readonly [seat: number, storm: number, far: number])[]) =>
    room.runAuthoritativeSystem((step) => {
        const storms = stormsOf(step.world);
        for (const car of step.world.query(StandingTrait)) {
            const place = places.find(([seat]) => seat === car.get(StandingTrait)!.seat);
            if (!place) continue;
            const [seat, storm, away] = place;
            const { x, z } = storms[storm]!;
            resetCar(step, car, { x: x + Math.cos(seat) * away, z: z + Math.sin(seat) * away, yaw: 0 });
        }
    });

it("pays each storm's own closest three, and a car by its own storm alone", async () => {
    const { room, ada } = await openStorm(pair, 20, 3);
    await placeAt(room, [[0, 0, 40], [1, 0, 44], [2, 0, 48], [3, 0, 52], [4, 1, 60], [5, 1, 64], [6, 1, 68], [7, 1, 72]]);
    const before = new Map(carsOf(room.world).map((car) => [car.seat, car.points]));
    await room.play(1 / 60);
    const round = roundOf(room.world);
    expect(readPaid(round, 0)).toEqual([0, 1, 2]);
    expect(readPaid(round, 1)).toEqual([4, 5, 6]);
    for (const { seat, storm, points } of carsOf(room.world)) {
        expect(storm).toBe(seat < 4 ? 0 : 1);
        //  The best of the far storm is worth as much as the best of the near one.
        const share = score.shares[seat % 4] ?? 0;
        expect(points - before.get(seat)!).toBeCloseTo((50 * share) / 60, 5);
    }
    //  A page is told of the same six.
    await room.playUntil(() => String(roundOf(ada.world).paid.map(({ seats }) => seats)) === "0,1,2,4,5,6", { maxSeconds: 2 });
}, 60_000);

it("shares the drivers out between two storms, and both pay to the end of them", async () => {
    const { room } = await openStorm([loneStorm], 20, 812);
    await room.runAuthoritativeSystem((step) => bringStorm(step, findRound(step.world)!, { from: 25 }));
    await room.play(4);
    expect(onEach(room.world)).toEqual([8, 0]);
    await room.play(36);
    const [first = 0, second = 0] = onEach(room.world);
    expect(first + second).toBe(8);
    expect(Math.min(first, second)).toBeGreaterThanOrEqual(3);
    //  Each has a driver in its chase.
    for (const [storm, { x, z }] of stormsOf(room.world).entries()) expect(Math.min(...carsOf(room.world).filter((car) => car.storm === storm).map((car) => far(car.at, { x, z })))).toBeLessThan(60);
}, 60_000);

it("makes two storms one at the same moment for the room, a page and one that comes back, with one three paid from then on", async () => {
    const { room, ada } = await openStorm(pair, 73, 4711);
    const joins = readJoin(roundOf(room.world), 1);
    await placeAt(room, [[0, 0, 40], [1, 0, 44], [2, 0, 48], [3, 0, 52], [4, 1, 60], [5, 1, 64], [6, 1, 68], [7, 1, 72]]);
    const bea = await room.joinPage({ name: "Bea" });
    await room.play(joins - clockOf(room.world) - 1);
    expect(stormsOf(room.world).map(({ isUp }) => isUp)).toEqual([true, true]);
    //  Away over the join.
    await bea.drop();
    await room.play(2);
    await bea.rejoin();
    await room.play(1);
    expect(stormsOf(room.world).map(({ isUp }) => isUp)).toEqual([true, false]);
    for (const page of [ada, bea]) {
        expect(readJoin(roundOf(page.world), 1)).toBe(joins);
        const clock = clockOf(room.world);
        expect(stormsOf(page.world, clock)).toEqual(stormsOf(room.world, clock));
    }
    const round = roundOf(room.world);
    expect(readPaid(round, 1)).toEqual([-1, -1, -1]);
    expect(new Set(carsOf(room.world).map((car) => car.storm))).toEqual(new Set([0]));
    expect(readPaid(round, 0)[0]).toBeGreaterThanOrEqual(0);
    await room.play(6);
    expect(carsOf(room.world).filter(({ at }) => far(at, stormsOf(room.world)[0]!) < 70).length).toBeGreaterThan(2);
}, 90_000);

/** The page's storms as it would draw them, a frame at a time: nothing it already shows moves by a jump. */
const watch = (page: TestPage) => {
    const seen: { clock: number; count: number }[] = [];
    let was = stormsOf(page.world);
    let wasAt = clockOf(page.world);
    let most = 0;
    page.onStep(() => {
        const [is, clock] = [stormsOf(page.world), clockOf(page.world)];
        for (const [storm, { x, z }] of was.entries()) if (is[storm]) most = Math.max(most, far(is[storm]!, { x, z }) / Math.max(1 / 60, clock - wasAt));
        was = is;
        wasAt = clock;
        seen.push({ clock, count: is.length });
    });
    return { readFastest: () => most, readHeard: () => seen.find(({ count }) => count > 1)?.clock ?? Infinity };
};

it.each([
    ["hears of it in time", 0, 99],
    ["is slow", 0.9, 5150],
    ["hears nothing until it is down", 6, 3],
    ["hears nothing until it is down, in another round", 6, 777],
])("brings a storm in mid-round with none that jumps, for a page that %s", async (_, stalls, seed) => {
    const { room } = await openStorm([loneStorm], 30, seed);
    const bea = await room.joinPage({ name: "Bea", ...(stalls > 0 && stalls < 1 ? { link: { latencyMilliseconds: stalls * 1000, jitterMilliseconds: 200 } } : {}) });
    await room.play(1);
    const { readFastest, readHeard } = watch(bea);
    if (stalls > 1) bea.stallLink(stalls);
    const from = clockOf(room.world) + toldAhead + 0.1;
    await room.runAuthoritativeSystem((step) => bringStorm(step, findRound(step.world)!, { from, into: 0, joinsAt: clockOf(step.world) + turnsAhead + 0.1 }));
    await room.play(16);
    expect(readHeard() < from).toBe(stalls < 1);
    expect(readFastest()).toBeLessThan(30);
    const clock = clockOf(room.world);
    expect(stormsOf(bea.world, clock)).toEqual(stormsOf(room.world, clock));
}, 60_000);

it("adds no storm without its notice, nor one that joins what is not there, nor one a round has no use for", async () => {
    const { room } = await openStorm([loneStorm], 30, 20260);
    const ask = { from: 40, into: 0, joinsAt: 50 };
    const bring = (storm: object, place?: object) =>
        room.runAuthoritativeSystem((step) => {
            try {
                return String(bringStorm(step, findRound(step.world)!, storm as StormAsk, place && ({ x: 420, z: 0, reach: 160, ...place } as StormPlace)));
            } catch (error) {
                return (error as Error).message;
            }
        });
    expect(await bring({ ...ask, from: 33 })).toMatch("before it is down");
    expect(await bring({ ...ask, joinsAt: 39 })).toMatch("joins one before it");
    expect(await bring({ ...ask, into: 1 })).toMatch("joins one before it");
    for (const from of [Number.NaN, Infinity, 180, 500]) expect(await bring({ from })).toMatch("comes while the round runs");
    for (const wrong of [{ joinsAt: 181 }, { joinsAt: 1000 }, { joinsAt: Number.NaN }, { joinsAt: Infinity }, { joinsAt: undefined }, { into: 0.5 }, { into: -1 }, { into: Number.NaN }, { into: undefined }])
        expect(await bring({ ...ask, ...wrong })).toMatch("joins one before it");
    for (const wrong of [{ x: Number.NaN }, { z: Infinity }, { x: 5000 }, { reach: 0 }, { reach: 0.4 }, { reach: Number.NaN }, { reach: 5000 }]) expect(await bring(ask, wrong)).toMatch("on the land");
    expect(roundOf(room.world).storms).toEqual([loneStorm]);
    expect(await bring(ask)).toBe("true");
    expect(roundOf(room.world).storms).toMatchObject([loneStorm, ask]);
}, 60_000);

it("joins no storm to one that comes later", async () => {
    const { room } = await openStorm([loneStorm, { x: 420, z: 0, reach: 160, from: 120, into: -1, joinsAt: 0 }], 30, 20260);
    const bring = (joinsAt: number) => room.runAuthoritativeSystem((step) => bringStorm(step, findRound(step.world)!, { from: 45, into: 1, joinsAt }));
    await expect(bring(60)).rejects.toThrow("joins one before it");
    expect(roundOf(room.world).storms).toHaveLength(2);
}, 60_000);

it("says no to a place of the caller's own that comes too near another storm, and takes one that does not", async () => {
    const { room, ada } = await openStorm([loneStorm], 30, 5150);
    const ask = { from: 40, into: 0, joinsAt: 60 + 1 / 3 };
    const bring = (near: boolean) =>
        room.runAuthoritativeSystem((step) => {
            const plan = roundOf(step.world);
            const { x, z } = readStorms(plan, ask.from, [])[0]!;
            return bringStorm(step, findRound(step.world)!, ask, near ? { x: x + 100, z, reach: 200 } : { ...findPlace(plan, ask, stormSeconds), reach: 160 + 1 / 3 });
        });
    expect(await bring(true)).toBe(false);
    expect(roundOf(room.world).storms).toEqual([loneStorm]);
    expect(await bring(false)).toBe(true);
    expect(roundOf(room.world).storms).toMatchObject([loneStorm, { from: 40, into: 0, joinsAt: 60.4, reach: 160 }]);
    //  What the stream carries is the row the room walks by, to the last digit.
    await room.play(0.5);
    expect(roundOf(ada.world).storms).toEqual(roundOf(room.world).storms);
}, 60_000);

it("brings a late friend in beside the storm with the fewest cars, and keeps them there", async () => {
    const { room } = await openStorm(pair, 20, 31);
    await placeAt(room, [[0, 0, 40], [1, 0, 44], [2, 0, 48], [3, 0, 52], [4, 0, 60], [5, 0, 64], [6, 1, 68], [7, 1, 72]]);
    await room.play(0.1);
    const bea = await room.joinPage({ name: "Bea", loaded: false });
    for (let second = 0; second < 5; second++) {
        await room.play(1);
        const at = readControlled(room.world, bea.player, CarTrait)[0]!.get(CarTrait)!.position;
        const away = stormsOf(room.world).map((storm) => far(storm, at));
        expect(away[1]).toBeGreaterThan(80);
        expect(away[1]).toBeLessThan(130);
    }
}, 60_000);

const apart: StormRow[] = [pair[0]!, { ...pair[1]!, into: -1, joinsAt: 0 }];

it.each<[string, (room: TestRoom, ada: TestPage) => Promise<unknown>, Partial<{ phase: RoundPhase; line: Line }>]>([
    ["the press of start again", async (room, ada) => {
        await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Over, { maxSeconds: 10 });
        await room.playUntil(sendCommand(ada.world, rounds.commands.start, {}));
        await room.play(readySeconds + 4);
    }, { phase: RoundPhase.Storm, line: Line.Off }],
    ["the board's own end", async (room) => {
        await room.playUntil(() => roundOf(room.world).line === Line.Waiting, { maxSeconds: 10 + overSeconds });
        await room.play(3);
    }, { phase: RoundPhase.Ready, line: Line.Waiting }],
    ["a list that gets shorter mid-round", async (room) => {
        await room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { storms: [loneStorm] }));
        await room.play(3);
    }, { phase: RoundPhase.Storm }],
])("puts every driver on the one storm that is left after %s, though two stayed apart", async (_, end, expected) => {
    const { room, ada } = await openStorm(apart, stormSeconds - 12, 7);
    await room.play(6);
    //  Drivers chase the second to the end.
    expect(onEach(room.world)[1]).toBeGreaterThan(1);
    await end(room, ada);
    expect(roundOf(room.world)).toMatchObject({ ...expected, storms: [loneStorm] });
    expect(new Set(carsOf(room.world).map((car) => car.storm))).toEqual(new Set([0]));
    if (expected.phase === RoundPhase.Storm) expect(readPaid(roundOf(room.world), 0)[0]).toBeGreaterThanOrEqual(0);
}, 90_000);

it.each<[string, object]>([
    ["no storms", { storms: [] }],
    ["a storm that is nothing", { storms: [null] }],
    ["a second storm that is nothing", { storms: [loneStorm, null] }],
    ["a storm that joins itself", { storms: [{ ...loneStorm, into: 0 }] }],
    ["a paid row that is empty", { paid: [{}] }],
    ["a paid row that is nothing", { paid: [null] }],
    ["nobody paid", { paid: [] }],
])("plays on as today with a record that has %s, on the room and its page", async (_, record) => {
    const { room, ada } = await openStorm([loneStorm], 20, 11);
    await room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, record as never));
    await room.joinPage({ name: "Bea" });
    await room.play(2);
    for (const { world } of [room, ada]) expect(stormsOf(world, 22)).toEqual(readStorms({ seed: 11, storms: [loneStorm] }, 22, []));
    expect(readPaid(readRound(findRound(room.world))!, 0)[0]).toBeGreaterThanOrEqual(0);
}, 60_000);

it.each<[string, unknown[]]>([
    ["is taken off the list", [apart[0]]],
    ["turns to nothing", [apart[0], null]],
    ["loses its place on the land", [apart[0], { ...apart[1], x: NaN }]],
    ["goes with all the others", []],
])("lets go of the trucks a storm holds when it %s, and they land and drive on", async (_, storms) => {
    const { room, ada } = await openStorm(apart, 40, 7);
    const own = readControlled(room.world, ada.player, StandingTrait)[0]!.get(StandingTrait)!.seat;
    const held = [own, ...[0, 1, 2].filter((seat) => seat !== own).slice(0, 2)];
    const read = (world: World) => world.query(StandingTrait, CarTrait).filter((car) => held.includes(car.get(StandingTrait)!.seat)).map((car) => car.get(CarTrait)!);
    await placeAt(room, held.map((seat) => [seat, 1, 12] as const));
    await room.play(0.4);
    //  The page holds its own truck there by itself.
    for (const { world } of [room, ada]) for (const { mode, liftStorm } of read(world)) expect({ mode, liftStorm }).toEqual({ mode: CarMode.Lifted, liftStorm: 1 });
    const from = read(room.world).map(({ position }) => position.clone());
    await room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { storms } as never));
    await room.play(1 / 60);
    for (const [index, { mode, position }] of read(room.world).entries()) {
        expect(mode).toBe(CarMode.Air);
        //  From where it was, not from the storm that is left.
        expect(position.distanceTo(from[index]!)).toBeLessThan(3);
    }
    for (const { world } of [room, ada]) {
        const landed = new Set<number>();
        await room.playUntil(() => {
            for (const [index, { mode, position }] of read(world).entries()) {
                if (landed.has(index) || mode !== CarMode.Ground) continue;
                landed.add(index);
                expect(far(position, from[index]!)).toBeLessThan(120);
            }
            return landed.size === held.length;
        }, { maxSeconds: 6 });
    }
}, 60_000);

it("pays by the rule in every step, with cars between two storms and as the two become one", async () => {
    const { room } = await openStorm(pair, 73, 4711);
    const joins = readJoin(roundOf(room.world), 1);
    const read = () => new Map(carsOf(room.world).map((car) => [car.seat, car]));
    let [steps, paidSteps, joinedSteps] = [0, 0, 0];
    let was = read();
    let wasAt = clockOf(room.world);
    const check = () => {
        const clock = clockOf(room.world);
        //  The rule reads the clock as the step begins.
        const storms = stormsOf(room.world, wasAt);
        const { paid } = roundOf(room.world);
        const ticks = Math.round((clock - wasAt) * 60);
        const is = read();
        if (ticks === 1) {
            steps++;
            const seats = paid.flatMap(({ seats }) => seats).filter((seat) => seat >= 0);
            expect(new Set(seats).size).toBe(seats.length);
            for (const [storm, { isUp }] of storms.entries()) if (!isUp) expect(paid[storm]!.seats).toEqual([-1, -1, -1]);
            for (const [seat, car] of is) {
                const before = was.get(seat);
                if (!before) continue;
                expect(storms[car.storm]!.isUp).toBe(true);
                const place = paid[car.storm]!.seats.indexOf(seat);
                //  The rule rounds the distance it tells, and pays by the one it had.
                const paces = [car.distance - 0.05, car.distance + 0.05].map(readPace);
                const gains = paces.map((pace) => (place < 0 ? 0 : (pace * score.shares[place]!) / 60));
                const gain = car.points - before.points;
                expect(Math.min(...gains.map((each) => Math.abs(each - gain)))).toBeLessThan(1e-6);
                if (gain > 0) paidSteps++;
                if (gain > 0 && wasAt >= joins && wasAt < joins + 0.017) joinedSteps++;
            }
        }
        was = is;
        wasAt = clock;
    };
    const playSteps = async (seconds: number) => {
        for (let step = 0; step < seconds * 60; step++) {
            await room.play(1 / 60);
            check();
        }
    };
    while (clockOf(room.world) < joins - 1.5) {
        const [one, other] = stormsOf(room.world);
        //  In the middle between the two, a hair to either side of it.
        const [x, z] = [(one!.x + other!.x) / 2, (one!.z + other!.z) / 2];
        await room.runAuthoritativeSystem((step) => {
            for (const car of step.world.query(StandingTrait)) if (car.get(StandingTrait)!.seat < 3) resetCar(step, car, { x: x + (car.get(StandingTrait)!.seat - 1) * 0.4, z, yaw: 0 });
        });
        wasAt = 0;
        await playSteps(1);
    }
    //  Some are near enough to be paid through the join.
    await placeAt(room, [[3, 0, 55], [4, 1, 55], [5, 0, 60], [6, 1, 60]]);
    wasAt = 0;
    await playSteps(4);
    expect(clockOf(room.world)).toBeGreaterThan(joins);
    expect(steps).toBeGreaterThan(300);
    expect(paidSteps).toBeGreaterThan(300);
    expect(joinedSteps).toBeGreaterThan(0);
}, 90_000);

it("counts each time a storm takes a car, once", async () => {
    const { room } = await openStorm(pair, 20, 640);
    await placeAt(room, [[1, 0, 15], [2, 1, 15], [3, 0, 80]]);
    const read = () => [1, 2, 3].map((seat) => carsOf(room.world).find((car) => car.seat === seat)!);
    await room.play(0.1);
    expect(read().map(({ throws, mode }) => [throws, mode === CarMode.Lifted])).toEqual([[1, true], [1, true], [0, false]]);
    //  Through the carry, the flight and the landing it is still the one time.
    await room.play(2);
    expect(read().map(({ throws }) => throws)).toEqual([1, 1, 0]);
}, 60_000);
