// @vitest-environment node
import { holdInput, readControlled, readGameSeconds, requireRoomId, setTrait, type AuthoritativeStep, type World } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom, type TestRoom } from "@spawnite/room/testing";
import { expect, it, onTestFinished, vi } from "vitest";
import { CarTrait, resetCar, setCarFromRoom } from "../src/car/car";
import { isUnattended } from "../src/car/cars";
import { driving } from "../src/car/inputs";
import { game } from "../src/game";
import { stopsAt } from "../src/round/fill";
import { decideStart, pickFirst } from "../src/round/gather";
import { findRound, gatherSeconds, Line, othersSeconds, readySeconds, readSlot, RoundPhase, RoundTrait, StandingTrait, stormSeconds } from "../src/round/roundRecord";
import { makeStormMoment, readStorm } from "../src/storm/path";

const roundOf = (world: World) => findRound(world)!.get(RoundTrait)!;
const carsOf = (world: World) => world.query(StandingTrait).map((car) => car.get(StandingTrait)!);
const peopleOf = (world: World) => carsOf(world).filter((car) => car.isPerson).map((car) => car.name).sort();
const isWaiting = (storm: TestRoom) => roundOf(storm.world).line === Line.Waiting;

//  The test queue sends nobody into a match that runs (#23950). This says whom the match began with, and keeps
//  what the room asks for; whoever joins after that came by the room's ask.
const platform = vi.hoisted(() => ({ first: [] as string[], assembled: null as object | null, live: null as object | null, asks: [] as object[], onRules: null as ((step: AuthoritativeStep) => void) | null }));
vi.mock("@spawnite/engine/core", async (original) => ({
    ...(await original<typeof import("@spawnite/engine/core")>()),
    readMatch: (step: AuthoritativeStep) => {
        platform.onRules?.(step);
        return { assembled: platform.assembled, groups: [{ members: platform.first.map((playerId) => ({ playerId, isBackfill: false })) }] };
    },
    readBackfill: () => platform.live,
    requestBackfill: (_: unknown, ask: object) => {
        platform.live = { pendingPlayerIds: [] };
        return platform.asks.push(ask);
    },
    cancelAllBackfill: () => void (platform.live = null),
}));

/** A match of these people, every page of theirs still loading. */
const openMatch = async (names: string[], isAssembled = true) => {
    Object.assign(platform, { first: names, assembled: isAssembled ? {} : null, live: null, asks: [], onRules: null });
    const storm = await startTestRoom({ game, queue: createTestQueue(), kind: "quick", roomId: requireRoomId("storm") });
    onTestFinished(() => storm.close());
    const pages = await storm.joinPages(names.map((name) => ({ name, loaded: false })));
    return { storm, pageOf: (name: string) => pages[names.indexOf(name)]! };
};
const carOf = (storm: TestRoom, player: Parameters<typeof readControlled>[1]) => readControlled(storm.world, player, CarTrait)[0];

it("never waits for the page of one who comes in the wait", async () => {
    const { storm, pageOf } = await openMatch(["Ada", "Bea"]);
    await storm.play(3);
    await storm.joinPage({ name: "Cal", loaded: false });
    expect(isWaiting(storm)).toBe(true);
    pageOf("Ada").sendLoaded();
    pageOf("Bea").sendLoaded();
    await storm.play(0.5);
    expect(roundOf(storm.world)).toMatchObject({ phase: RoundPhase.Ready, line: Line.Off });
    expect(peopleOf(storm.world)).toEqual(["Ada", "Bea", "Cal"]);
}, 60_000);

it("starts for nobody because a newcomer's page is up", async () => {
    const { storm, pageOf } = await openMatch(["Ada"]);
    await storm.joinPage({ name: "Bea", loaded: true });
    await storm.play(othersSeconds + 2);
    expect(isWaiting(storm)).toBe(true);
    pageOf("Ada").sendLoaded();
    await storm.play(0.5);
    expect(isWaiting(storm)).toBe(false);
}, 60_000);

it("waits for the other pages a few seconds once the first shows the road, and no longer", async () => {
    const { storm, pageOf } = await openMatch(["Ada", "Bea"]);
    await storm.play(5);
    pageOf("Ada").sendLoaded();
    await storm.play(othersSeconds - 0.5);
    expect(isWaiting(storm)).toBe(true);
    await storm.play(1);
    expect(isWaiting(storm)).toBe(false);
    //  A page that is up before the count ends starts with everybody.
    pageOf("Bea").sendLoaded();
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Storm, { maxSeconds: readySeconds + 1 });
    for (const name of ["Ada", "Bea"]) expect(isUnattended(carOf(storm, pageOf(name).player)!, roundOf(storm.world).startedAt)).toBe(false);
}, 60_000);

it.each(["leaves", "drops and comes back"])("counts the seconds from the first page that showed the road, though that person %s", async (what) => {
    const { storm, pageOf } = await openMatch(["Ada", "Bea"]);
    await storm.play(2);
    pageOf("Ada").sendLoaded();
    await storm.playUntil(() => roundOf(storm.world).shownAt > 0, { maxSeconds: 1 });
    const { shownAt } = roundOf(storm.world);
    await storm.joinPage({ name: "Cal" });
    await storm.play(4);
    if (what === "leaves") await pageOf("Ada").leave();
    else {
        await pageOf("Ada").drop();
        await storm.play(1);
        await pageOf("Ada").rejoin();
    }
    //  Bea's page is still loading, and it is the one they all wait for.
    await storm.playUntil(() => !isWaiting(storm), { maxSeconds: gatherSeconds });
    expect(roundOf(storm.world).phaseAt - shownAt).toBeGreaterThan(othersSeconds - 0.001);
    expect(roundOf(storm.world).phaseAt - shownAt).toBeLessThan(othersSeconds + 0.001);
}, 60_000);

it("starts the count in the very step the seconds are over", async () => {
    const { storm, pageOf } = await openMatch(["Ada", "Bea"]);
    pageOf("Ada").sendLoaded();
    await storm.play(7);
    //  16.1333 less 6.1333 is a hair under ten.
    await storm.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { shownAt: 6.1333 }));
    await storm.playUntil(() => !isWaiting(storm), { maxSeconds: othersSeconds });
    expect(roundOf(storm.world).phaseAt).toBe(16.1333);
}, 60_000);

it("starts a count that no newcomer starts again, with those whose page is up on the line and paid like everybody", async () => {
    const { storm, pageOf } = await openMatch(["Ada"]);
    pageOf("Ada").sendLoaded();
    await storm.playUntil(() => !isWaiting(storm), { maxSeconds: 2 });
    const { startedAt, seed } = roundOf(storm.world);
    const bea = await storm.joinPage({ name: "Bea", loaded: false });
    const cal = await storm.joinPage({ name: "Cal", loaded: false });
    await storm.play(2);
    bea.sendLoaded();
    await storm.play(0.5);
    const { seat } = carOf(storm, bea.player)!.get(StandingTrait)!;
    const at = carOf(storm, bea.player)!.get(CarTrait)!.position;
    expect(Math.hypot(at.x - readSlot(seat).x, at.z - readSlot(seat).z)).toBeLessThan(1);
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Storm, { maxSeconds: readySeconds });
    expect(roundOf(storm.world)).toMatchObject({ startedAt, seed });
    expect(readGameSeconds(storm.world)).toBeLessThan(startedAt + 0.2);
    expect(carsOf(storm.world)).toHaveLength(8);
    expect(isUnattended(carOf(storm, bea.player)!, startedAt)).toBe(false);
    //  Nobody moves it: it drives off the line at its own key.
    holdInput(bea, driving.inputs.throttle, 1);
    const from = carOf(storm, bea.player)!.get(CarTrait)!.position.clone();
    await storm.play(1);
    expect(carOf(storm, bea.player)!.get(CarTrait)!.position.distanceTo(from)).toBeLessThan(30);

    //  The slow one is a late joiner: unpaid, and beside the storm until its page is up.
    expect(isUnattended(carOf(storm, cal.player)!, startedAt)).toBe(true);
    await storm.play(12);
    const eye = readStorm(roundOf(storm.world), 0, readGameSeconds(storm.world) - startedAt, makeStormMoment());
    const { position } = carOf(storm, cal.player)!.get(CarTrait)!;
    const far = Math.hypot(eye.x - position.x, eye.z - position.z);
    expect(far).toBeGreaterThan(80);
    expect(far).toBeLessThan(130);
}, 90_000);

it.each(["wait", "count"])("holds twelve cars at most as ten come at once in the %s", async (when) => {
    const { storm, pageOf } = await openMatch(["Ada", "Bea"]);
    if (when === "count") {
        for (const name of ["Ada", "Bea"]) pageOf(name).sendLoaded();
        await storm.play(2);
        expect(carsOf(storm.world)).toHaveLength(8);
    }
    let most = 0;
    storm.pages[0]!.onStep(() => void (most = Math.max(most, carsOf(storm.world).length)));
    const came = ["Cal", "Dot", "Eli", "Fay", "Gus", "Hal", "Ivy", "Jon", "Kit", "Lou"];
    await storm.joinPages(came.map((name) => ({ name, loaded: false })));
    for (const name of ["Ada", "Bea"]) pageOf(name).sendLoaded();
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Storm, { maxSeconds: readySeconds + 2 });
    await storm.play(1);
    expect(most).toBe(12);
    expect(peopleOf(storm.world)).toEqual(["Ada", "Bea", ...came]);
    for (const what of ["seat", "paint"] as const) expect(new Set(carsOf(storm.world).map((car) => car[what])).size).toBe(12);
}, 90_000);

/** Ten who come in one step, so the last of them get slots beyond the twelve. */
const joinTen = (storm: TestRoom, loaded = false) =>
    storm.joinPages(["Cal", "Dot", "Eli", "Fay", "Gus", "Hal", "Ivy", "Jon", "Kit", "Lou"].map((name) => ({ name, loaded, link: { latencyMilliseconds: 0, jitterMilliseconds: 0 } })));

it.each([
    ["the count's first step", 0],
    //  A computer driver comes a step, six of them.
    ["the step after the last driver came", 6 / 60],
    ["the storm's first step", readySeconds - 1 / 60],
])("stands ten who come at once in %s in the road's twelve slots, each in a paint of its own", async (_, after) => {
    const { storm, pageOf } = await openMatch(["Ada", "Bea"]);
    for (const name of ["Ada", "Bea"]) pageOf(name).sendLoaded();
    await storm.playUntil(() => !isWaiting(storm), { maxSeconds: 2 });
    if (after > 0) await storm.play(after);
    const at = readGameSeconds(storm.world);
    //  What the room's own rules see, step by step: a page hears less.
    const steps: { now: number; cars: { seat: number; x: number; z: number; paint: number; isPerson: boolean }[] }[] = [];
    platform.onRules = (step) => {
        const cars = step.world.query(StandingTrait, CarTrait).map((car) => {
            const { x, z } = car.get(CarTrait)!.position;
            return { ...car.get(StandingTrait)!, x, z };
        });
        steps.push({ now: readGameSeconds(step), cars });
    };
    await joinTen(storm);
    await storm.play(0.2);
    //  All ten in one step, and that step the one this case is for.
    const came = steps.findIndex(({ cars }) => cars.filter(({ isPerson }) => isPerson).length >= 12);
    expect(steps[came]!.now).toBeLessThan(at + 0.02);
    const { phase, phaseAt } = roundOf(storm.world);
    expect(phase === RoundPhase.Storm && phaseAt === steps[came]!.now).toBe(after > 1);
    //  More than one rule may read the match in that step, some before the drivers give way.
    const settled = steps.filter(({ now }) => now > steps[came]!.now);
    expect(settled.length).toBeGreaterThan(5);
    for (const { cars } of settled) {
        expect(cars.map(({ seat }) => seat).sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, seat) => seat));
        //  To the millimetre: nothing that goes may push whoever takes its slot.
        for (const { seat, x, z } of cars) expect(Math.hypot(x - readSlot(seat).x, z - readSlot(seat).z)).toBeLessThan(0.001);
        expect(new Set(cars.map(({ paint }) => paint)).size).toBe(12);
    }
}, 60_000);

/** A match of Ada and Bea, whose storm has blown for some seconds. */
const openBlown = async (seconds: number) => {
    const { storm, pageOf } = await openMatch(["Ada", "Bea"]);
    for (const name of ["Ada", "Bea"]) pageOf(name).sendLoaded();
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Storm, { maxSeconds: readySeconds + 3 });
    await storm.play(seconds);
    return { storm, pageOf };
};
const beyond = (storm: TestRoom) => storm.world.query(StandingTrait, CarTrait).filter((car) => car.get(StandingTrait)!.seat >= 12);

it("never moves a driver who comes over the slot of their number later in the storm", async () => {
    const { storm } = await openBlown(4);
    const pages = await joinTen(storm, true);
    await storm.play(0.5);
    const page = pages.find(({ player }) => carOf(storm, player)!.get(StandingTrait)!.seat >= 12)!;
    const car = carOf(storm, page.player)!;
    const slot = readSlot(car.get(StandingTrait)!.seat);
    holdInput(page, driving.inputs.throttle, 1);
    await storm.play(0.5);
    await storm.runAuthoritativeSystem((step) => {
        resetCar(step, car, { x: slot.x, z: slot.z + 4, yaw: 0 });
        setCarFromRoom(step, car, { boost: 0.3 });
    });
    let before = car.get(CarTrait)!.position.clone();
    let nearest = Infinity;
    for (let tick = 0; tick < 90; tick++) {
        await storm.play(1 / 60);
        const { position } = car.get(CarTrait)!;
        expect(position.distanceTo(before)).toBeLessThan(2);
        nearest = Math.min(nearest, Math.hypot(position.x - slot.x, position.z - slot.z));
        before = position.clone();
    }
    expect(nearest).toBeLessThan(0.5);
}, 60_000);

it("puts nobody who comes as the storm sets off into a truck that still stands on the line", async () => {
    const { storm, pageOf } = await openBlown(1.4);
    //  Ada never touched a key, right where a free slot of the road is.
    const ada = carOf(storm, pageOf("Ada").player)!;
    await storm.runAuthoritativeSystem((step) => resetCar(step, ada, readSlot(2)));
    await joinTen(storm);
    await storm.play(0.1);
    const { position } = ada.get(CarTrait)!;
    const others = storm.world.query(CarTrait).filter((car) => car !== ada);
    expect(others).toHaveLength(11);
    for (const car of others) expect(car.get(CarTrait)!.position.distanceTo(position)).toBeGreaterThan(3);
    //  As ever: whoever comes into a storm keeps the place they came in at.
    expect(beyond(storm).length).toBeGreaterThan(0);
}, 60_000);

it.each(["wait", "count"])("gives a newcomer a storm when everybody before them leaves in the %s", async (when) => {
    const { storm, pageOf } = await openMatch(["Ada", "Bea"]);
    const first = [pageOf("Ada"), pageOf("Bea")];
    if (when === "count") {
        for (const page of first) page.sendLoaded();
        await storm.play(1);
    }
    const cal = await storm.joinPage({ name: "Cal", loaded: false });
    for (const page of first) await page.leave();
    await storm.play(1);
    expect(peopleOf(storm.world)).toEqual(["Cal"]);
    expect(isWaiting(storm)).toBe(when === "wait");
    cal.sendLoaded();
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Storm, { maxSeconds: readySeconds + 2 });
    expect(carsOf(storm.world)).toHaveLength(8);
}, 60_000);

it("waits for one who comes into an empty match as for the first who came", async () => {
    const { storm, pageOf } = await openMatch(["Ada"]);
    await storm.play(gatherSeconds - 3);
    await pageOf("Ada").leave();
    await storm.play(1);
    await storm.joinPage({ name: "Bea", loaded: false });
    await storm.play(gatherSeconds - 3);
    expect(isWaiting(storm)).toBe(true);
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Storm, { maxSeconds: readySeconds + 5 });
}, 90_000);

it("asks for people as soon as the match is whole, through the wait and the count, and for nobody in an empty room", async () => {
    const { storm, pageOf } = await openMatch(["Ada", "Bea"], false);
    await storm.play(2);
    expect(platform.asks).toHaveLength(0);
    platform.assembled = {};
    await storm.play(0.2);
    expect(isWaiting(storm)).toBe(true);
    expect(platform.asks).toEqual([{ seats: [{ count: 10 }], expiresInSeconds: stormSeconds - stopsAt }]);
    //  An ask that ends in the count is asked again: the count and the storm but for its last minute.
    for (const name of ["Ada", "Bea"]) pageOf(name).sendLoaded();
    await storm.play(1);
    platform.live = null;
    await storm.play(0.2);
    expect(roundOf(storm.world)).toMatchObject({ phase: RoundPhase.Ready, line: Line.Off });
    expect(platform.asks).toHaveLength(2);
    expect((platform.asks[1] as { expiresInSeconds: number }).expiresInSeconds).toBeGreaterThan(stormSeconds - stopsAt);
    for (const name of ["Ada", "Bea"]) await pageOf(name).leave();
    await storm.play(1);
    expect(platform.live).toBeNull();
    expect(platform.asks).toHaveLength(2);
}, 60_000);

const waits = { since: 3, sinceShown: 0, isAssembled: true, isAllShown: false };
it.each<[string, Partial<typeof waits>, boolean]>([
    ["waits while pages load", {}, false],
    ["starts once all of them show the road", { isAllShown: true, sinceShown: 0.1 }, true],
    ["waits for one still on the way", { isAllShown: true, sinceShown: 1, isAssembled: false }, false],
    ["goes without one still on the way after a few seconds", { isAllShown: true, sinceShown: othersSeconds + 0.1, isAssembled: false }, true],
    ["goes without a slow page after a few seconds", { sinceShown: othersSeconds + 0.1 }, true],
    ["goes at the last of those seconds", { sinceShown: othersSeconds }, true],
    ["never waits past the longest", { since: gatherSeconds }, true],
])("%s", (_, given, starts) => {
    expect(decideStart({ ...waits, ...given })).toBe(starts);
});

it("reads the people a match began with", () => {
    const member = (playerId: string, isBackfill: boolean) => ({ playerId, isBackfill });
    const groups = [{ members: [member("ada", false), member("bea", false)] }, { members: [member("cal", true)] }];
    expect(pickFirst(["ada", "cal", "dot"], groups)).toEqual(["ada"]);
    //  With all of them gone, whoever is here is waited for.
    expect(pickFirst(["cal"], groups)).toEqual(["cal"]);
    expect(pickFirst(["ada", "cal"], undefined)).toEqual(["ada", "cal"]);
});
