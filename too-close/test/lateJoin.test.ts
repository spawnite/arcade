// @vitest-environment node
import { holdInput, readControlled, readGameSeconds, requireRoomId, sendCommand, setTrait, type World } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom, type TestPage, type TestRoom } from "@spawnite/room/testing";
import { Vector3 } from "three";
import { expect, it, onTestFinished } from "vitest";
import { isUnseen, pickYielder, staysFor } from "../src/bots/bots";
import { CarTrait, resetCar } from "../src/car/car";
import { cars, LateTrait } from "../src/car/cars";
import { CarMode } from "../src/car/drive";
import { driving } from "../src/car/inputs";
import { game } from "../src/game";
import { findRound, Line, readySeconds, RoundPhase, RoundTrait, StandingTrait, stormSeconds } from "../src/round/roundRecord";
import { makeStormMoment, readStorm } from "../src/storm/path";
import { props } from "../src/world/props";

const roundOf = (world: World) => findRound(world)!.get(RoundTrait)!;
const carsOf = (world: World) => world.query(StandingTrait, CarTrait).map((car) => ({ ...car.get(StandingTrait)!, at: car.get(CarTrait)!.position.clone(), yaw: car.get(CarTrait)!.yaw }));
/** A person before a computer driver of the same name. */
const carOf = (world: World, name: string) => carsOf(world).sort((a, b) => Number(b.isPerson) - Number(a.isPerson)).find((car) => car.name === name)!;
const peopleOf = (world: World) => carsOf(world).filter((car) => car.isPerson).map((car) => car.name).sort();
const skipTo = (storm: TestRoom, clock: number) =>
    storm.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { startedAt: readGameSeconds(step) - clock }));

/** The storm as it stands, and how far a car is from it and turned off it. */
const readFrom = (world: World, name: string) => {
    const { seed, startedAt } = roundOf(world);
    const storm = readStorm(seed, readGameSeconds(world) - startedAt, makeStormMoment());
    const { at, yaw } = carOf(world, name);
    const faces = Math.atan2(at.x - storm.x, at.z - storm.z);
    return { far: Math.hypot(at.x - storm.x, at.z - storm.z), off: Math.abs(Math.atan2(Math.sin(faces - yaw), Math.cos(faces - yaw))) };
};
/** In the chase: near the storm, facing it, and in nothing. */
const expectInChase = (world: World, name: string) => {
    const { far, off } = readFrom(world, name);
    expect(far).toBeGreaterThan(80);
    expect(far).toBeLessThan(130);
    expect(off).toBeLessThan(0.3);
    const { at, seat } = carOf(world, name);
    for (const prop of props) expect(Math.hypot(prop.x - at.x, prop.z - at.z)).toBeGreaterThan(prop.reach + 2);
    for (const other of carsOf(world)) if (other.seat !== seat) expect(other.at.distanceTo(at)).toBeGreaterThan(4);
};

const openStorm = async (people: string[]) => {
    const storm = await startTestRoom({ game, queue: createTestQueue(), kind: "quick", roomId: requireRoomId("storm") });
    onTestFinished(() => storm.close());
    await storm.joinPages(people.map((name) => ({ name })));
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Storm, { maxSeconds: 12 });
    await storm.play(4);
    return storm;
};

it.each([12, 33, 61, 88, 119])("brings a car into the chase at %i s, and keeps it there while its page loads and for its player's first seconds", async (clock) => {
    const storm = await openStorm(["Ada"]);
    await skipTo(storm, clock);
    const bea = await storm.joinPage({ name: "Bea", loaded: false });
    expectInChase(storm.world, "Bea");
    for (let second = 0; second < 14; second++) {
        await storm.play(1);
        expectInChase(storm.world, "Bea");
    }
    await bea.sendLoaded();
    await storm.play(0.2);
    expectInChase(storm.world, "Bea");
    //  No key is pressed, and nothing moves the car: the picture stands still.
    const { at } = carOf(storm.world, "Bea");
    await storm.play(2);
    expect(carOf(storm.world, "Bea").at.distanceTo(at)).toBeLessThan(1);
    const { far } = readFrom(storm.world, "Bea");
    expect(far).toBeGreaterThan(80);
    expect(far).toBeLessThan(130);
    //  The first key drives from there, with no jump.
    holdInput(bea, driving.inputs.throttle, 1);
    await storm.play(0.5);
    expect(carOf(storm.world, "Bea").at.distanceTo(at)).toBeLessThan(12);
}, 90_000);

it("starts a joiner at nothing, at the foot of the board, and takes no points along", async () => {
    const storm = await openStorm(["Ada"]);
    await storm.play(12);
    const before = carsOf(storm.world);
    await storm.joinPage({ name: "Bea" });
    await storm.play(0.2);
    const after = carsOf(storm.world);
    expect(after).toHaveLength(8);
    expect(carOf(storm.world, "Bea").points).toBe(0);
    const gone = before.filter((car) => !after.some(({ name }) => name === car.name));
    expect(gone).toHaveLength(1);
    expect(gone[0]!.isPerson).toBe(false);
    expect(gone[0]!.seat).not.toBe(roundOf(storm.world).leader);
    expect(gone[0]!.points).toBeLessThan(Math.max(...before.map((car) => car.points)));
}, 60_000);

const driver = { seat: 0, points: 100, isFirst: false, far: 90 };
it.each([
    ["the one with the least points, where nobody has them close by", [driver, { ...driver, seat: 1, points: 20 }], false, 1],
    ["one that nobody has close by, before one with less", [{ ...driver, points: 0, far: 20 }, { ...driver, seat: 1 }], false, 1],
    ["another than the first, though the first has the least", [{ ...driver, points: 0, isFirst: true }, { ...driver, seat: 1 }], false, 1],
    ["the first, where there is no other", [{ ...driver, isFirst: true }], false, 0],
    ["nobody yet, where the first alone is out of sight", [{ ...driver, isFirst: true }, { ...driver, seat: 1, far: 59 }], false, undefined],
    ["nobody yet, with all of them close by", [{ ...driver, far: 20 }, { ...driver, seat: 1, far: 59 }], false, undefined],
    ["the farthest of those close by, once one must", [{ ...driver, points: 0, far: 20 }, { ...driver, seat: 1, far: 59 }], true, 1],
    ["another than the first, once one must", [{ ...driver, isFirst: true, far: 59 }, { ...driver, seat: 1, far: 20 }], true, 1],
    ["the first once one must, where it is alone", [{ ...driver, isFirst: true, far: 20 }], true, 0],
])("asks %s to give way", (_, drivers, must, seat) => {
    expect(pickYielder(drivers, must)?.seat).toBe(seat);
});

/** Every computer driver before Ada, where her picture has it, each a little farther off than the one before, but for
 *  those with a place of their own: straight before her, or behind her with a minus. */
const gather = (storm: TestRoom, own: Record<number, number> = {}) =>
    storm.runAuthoritativeSystem((step) => {
        const ada = carOf(step.world, "Ada");
        const cars = step.world.query(StandingTrait, CarTrait).filter((car) => !car.get(StandingTrait)!.isPerson);
        for (const [index, car] of [...cars].entries()) {
            const place = own[car.get(StandingTrait)!.seat];
            const far = place ?? 14 + index;
            const way = ada.yaw + (place === undefined ? (index - 3) * 0.35 : 0);
            resetCar(step, car, { x: ada.at.x - Math.sin(way) * far, z: ada.at.z - Math.cos(way) * far, yaw: 0 });
        }
    });
it.each<[string, Partial<Parameters<typeof isUnseen>[0]>, number, number, boolean]>([
    ["right before a car", {}, 0, -20, false],
    ["beside it", {}, 20, 5, false],
    ["right behind it", {}, 0, 20, true],
    ["close behind it, where the camera is", {}, 0, 10, false],
    ["behind it to the side", {}, 20, 20, false],
    ["behind it as it slides", { velocity: new Vector3(20, 0, -5) }, 0, 20, false],
    ["behind it as it backs up", { velocity: new Vector3(0, 0, 9) }, 0, 20, false],
    ["below it in the wind", { mode: CarMode.Lifted }, 0, 20, false],
    ["far before it", {}, 0, -61, true],
])("knows whether a place %s is out of its driver's picture", (_, given, x, z, isOut) => {
    expect(isUnseen({ position: new Vector3(), velocity: new Vector3(0, 0, -20), yaw: 0, mode: CarMode.Ground, ...given }, x, z)).toBe(isOut);
});

const seatsOf = (world: World) => carsOf(world).filter((car) => !car.isPerson).map((car) => car.seat);
/** A driver that neither holds the reading nor leads the board. */
const plainSeat = (world: World) => {
    const drivers = carsOf(world).filter((car) => !car.isPerson && car.seat !== roundOf(world).leader);
    return drivers.sort((a, b) => a.points - b.points)[1]!.seat;
};

/** Ada's back to the storm: a car far before her is then never the closest one, which stays. */
const turnRound = (storm: TestRoom) =>
    storm.runAuthoritativeSystem((step) => {
        const { at, yaw } = carOf(step.world, "Ada");
        const car = step.world.query(StandingTrait, CarTrait).find((each) => each.get(StandingTrait)!.name === "Ada" && each.get(StandingTrait)!.isPerson)!;
        resetCar(step, car, { x: at.x, z: at.z, yaw: yaw + Math.PI });
    });

it("keeps every driver that is beside a person for 15 s, then lets the farthest go", async () => {
    const storm = await openStorm(["Ada"]);
    await turnRound(storm);
    await gather(storm);
    await storm.joinPage({ name: "Bea", loaded: false });
    const cameAt = readGameSeconds(storm.world);
    while (readGameSeconds(storm.world) - cameAt < staysFor - 1.5) {
        await gather(storm);
        await storm.play(0.5);
        expect(carsOf(storm.world)).toHaveLength(9);
    }
    const seat = plainSeat(storm.world);
    while (readGameSeconds(storm.world) - cameAt < staysFor + 0.1) {
        await gather(storm, { [seat]: 48 });
        await storm.play(0.1);
    }
    expect(carsOf(storm.world)).toHaveLength(8);
    expect(seatsOf(storm.world)).not.toContain(seat);
}, 90_000);

it.each([["far from everybody", 110], ["behind everybody's camera", -30]])("lets a driver go at the moment it is %s", async (_, far) => {
    const storm = await openStorm(["Ada"]);
    if (far > 0) await turnRound(storm);
    await gather(storm);
    const bea = await storm.joinPage({ name: "Bea" });
    await storm.play(0.3);
    expect(carsOf(storm.world)).toHaveLength(9);
    const seat = plainSeat(storm.world);
    //  Bea beside Ada too, so that 90 m from one is far from both.
    await storm.runAuthoritativeSystem((step) => {
        const { at, yaw } = carOf(step.world, "Ada");
        resetCar(step, readControlled(step.world, bea.player, CarTrait)[0]!, { x: at.x + 9, z: at.z, yaw });
    });
    //  Both look the same way.
    await gather(storm, { [seat]: far });
    await storm.play(0.1);
    expect(roundOf(storm.world).leader).not.toBe(seat);
    expect(carsOf(storm.world)).toHaveLength(8);
    expect(seatsOf(storm.world)).not.toContain(seat);
}, 60_000);

/** The most cars any step of the storm ends with, from here on. */
const watchField = (storm: TestRoom) => {
    const saw = { most: 0 };
    storm.pages[0]!.onStep(() => void (saw.most = Math.max(saw.most, carsOf(storm.world).length)));
    return saw;
};

it.each([5, 11])("never holds more than twelve cars as %i come in one step, each in a paint of its own", async (count) => {
    const storm = await openStorm(["Ada"]);
    await gather(storm);
    const saw = watchField(storm);
    const came = ["Bea", "Cal", "Dot", "Eli", "Fay", "Gus", "Hal", "Ivy", "Jon", "Kit", "Lou"].slice(0, count);
    await storm.joinPages(came.map((name) => ({ name, loaded: false })));
    await gather(storm);
    await storm.play(0.3);
    expect(carsOf(storm.world)).toHaveLength(12);
    expect(saw.most).toBe(12);
    expect(peopleOf(storm.world)).toEqual(["Ada", ...came]);
    expect(new Set(carsOf(storm.world).map((car) => car.paint)).size).toBe(12);
}, 60_000);

it("gives a newcomer a paint of their own though nobody had to give way", async () => {
    const storm = await openStorm(["Ada"]);
    await gather(storm);
    const bea = await storm.joinPage({ name: "Bea", loaded: false });
    //  As one comes into a full field in the step another leaves: in a driver's paint, with the field within the cap.
    const { paint } = carsOf(storm.world).find((car) => !car.isPerson)!;
    await storm.runAuthoritativeSystem((step) => setTrait(step, readControlled(step.world, bea.player, StandingTrait)[0]!, StandingTrait, { paint }));
    await gather(storm);
    await storm.play(0.1);
    const cars = carsOf(storm.world);
    expect(cars).toHaveLength(9);
    expect(new Set(cars.map((car) => car.paint)).size).toBe(9);
    expect(cars.find((car) => !car.isPerson && car.paint === paint)).toBeDefined();
}, 60_000);

it("never takes the winner off the final board, whoever comes on it", async () => {
    const people = ["Ada", "Bea", "Cal", "Dot", "Eli", "Fay"];
    const storm = await openStorm(people);
    const [winner, other] = carsOf(storm.world).filter((car) => !car.isPerson);
    await storm.runAuthoritativeSystem((step) => {
        for (const car of [...step.world.query(StandingTrait)]) {
            const { seat, isPerson } = car.get(StandingTrait)!;
            setTrait(step, car, StandingTrait, { points: seat === winner!.seat ? 90_000 : isPerson ? 500 : 9000 });
        }
    });
    await skipTo(storm, stormSeconds - 0.5);
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Over, { maxSeconds: 5 });
    expect(roundOf(storm.world).winner).toBe(winner!.seat);
    const seats = () => carsOf(storm.world).map((car) => car.seat);
    await storm.joinPages(["Gus", "Hal", "Ivy", "Jon"].map((name) => ({ name })));
    await storm.play(0.2);
    expect(carsOf(storm.world)).toHaveLength(12);
    expect(seats()).toEqual(expect.arrayContaining([winner!.seat, other!.seat]));
    await storm.joinPage({ name: "Kit" });
    await storm.play(0.2);
    expect(carsOf(storm.world)).toHaveLength(12);
    expect(seats()).toContain(winner!.seat);
    expect(seats()).not.toContain(other!.seat);
    //  The last place goes to a person: the winner stays as a thirteenth.
    await storm.joinPage({ name: "Lou" });
    await storm.play(0.2);
    expect(carsOf(storm.world)).toHaveLength(13);
    expect(seats()).toContain(winner!.seat);
}, 90_000);

it("seats two who come in the same second, each with a place and a truck", async () => {
    const storm = await openStorm(["Ada"]);
    await storm.play(10);
    await storm.joinPages([{ name: "Bea" }, { name: "Cal" }]);
    await storm.play(0.2);
    const cars = carsOf(storm.world);
    expect(cars).toHaveLength(8);
    expect(peopleOf(storm.world)).toEqual(["Ada", "Bea", "Cal"]);
    expect(new Set(cars.map((car) => car.seat)).size).toBe(8);
    expect(new Set(cars.map((car) => car.paint)).size).toBe(8);
    expectInChase(storm.world, "Bea");
    expectInChase(storm.world, "Cal");
}, 60_000);

it("takes eleven at once", async () => {
    const storm = await openStorm(["Ada"]);
    await storm.play(5);
    const names = ["Bea", "Cal", "Dot", "Eli", "Fay", "Gus", "Hal", "Ivy", "Jon", "Kit", "Lou"];
    await storm.joinPages(names.map((name) => ({ name })));
    await storm.play(0.5);
    expect(peopleOf(storm.world)).toEqual(["Ada", ...names]);
    expect(carsOf(storm.world)).toHaveLength(12);
    expect(new Set(carsOf(storm.world).map((car) => car.paint)).size).toBe(12);
    for (const name of names) expectInChase(storm.world, name);
}, 60_000);

const pointsTo = (storm: TestRoom, page: TestPage, points: number) =>
    storm.runAuthoritativeSystem((step) => setTrait(step, readControlled(step.world, page.player, StandingTrait)[0]!, StandingTrait, { points }));

it("keeps the points of one whose connection drops, and starts one who left at nothing again", async () => {
    const storm = await openStorm(["Ada", "Bea"]);
    const bea = storm.pages[1]!;
    await pointsTo(storm, bea, 5000);
    await bea.drop();
    await storm.play(2);
    await bea.rejoin();
    await storm.play(0.5);
    expect(carOf(storm.world, "Bea").points).toBeGreaterThanOrEqual(5000);
    await bea.leave();
    await storm.play(1);
    expect(peopleOf(storm.world)).toEqual(["Ada"]);
    expect(carsOf(storm.world)).toHaveLength(8);
    await storm.joinPage({ name: "Bea" });
    await storm.play(0.2);
    expect(carOf(storm.world, "Bea").points).toBeLessThan(100);
    expectInChase(storm.world, "Bea");
}, 60_000);

it("plays a whole round for one who arrives after everybody left, once their page shows it", async () => {
    const storm = await openStorm(["Ada"]);
    await skipTo(storm, 60);
    await storm.pages[0]!.leave();
    await storm.play(2);
    expect(roundOf(storm.world)).toMatchObject({ line: Line.Waiting, phase: RoundPhase.Ready });
    const bea = await storm.joinPage({ name: "Bea", loaded: false });
    await storm.play(6);
    expect(roundOf(storm.world).line).toBe(Line.Waiting);
    await bea.sendLoaded();
    await storm.play(readySeconds + 1);
    const { phase, startedAt } = roundOf(storm.world);
    expect(phase).toBe(RoundPhase.Storm);
    expect(readGameSeconds(storm.world) - startedAt).toBeLessThan(2);
    expect(carsOf(storm.world)).toHaveLength(8);
    expect(carOf(storm.world, "Bea").points).toBeLessThan(200);
}, 60_000);

it("keeps on the final board whoever it lists, as one comes on it", async () => {
    const storm = await openStorm(["Ada"]);
    await skipTo(storm, stormSeconds - 1);
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Over, { maxSeconds: 5 });
    const listed = carsOf(storm.world).map((car) => car.name);
    await storm.joinPage({ name: "Bea" });
    await storm.play(1);
    expect(carsOf(storm.world).map((car) => car.name).sort()).toEqual([...listed, "Bea"].sort());
    expect(carOf(storm.world, "Bea").points).toBe(0);
}, 60_000);

it("never moves a car from its page's first picture on, though the page has not reported itself loaded", async () => {
    const storm = await openStorm(["Ada"]);
    const [bea, cal] = await storm.joinPages([{ name: "Bea", loaded: false }, { name: "Cal", loaded: false }]);
    await storm.play(1);
    await storm.playUntil(sendCommand(bea!.world, cars.commands.pageShows, {}));
    const from = { bea: carOf(storm.world, "Bea"), cal: carOf(storm.world, "Cal") };
    //  A place is good for 9 s at most, so within these every car that still loads is moved.
    await storm.play(12);
    expect(carOf(storm.world, "Cal").at.distanceTo(from.cal.at)).toBeGreaterThan(20);
    expect(carOf(storm.world, "Bea").at.distanceTo(from.bea.at)).toBeLessThan(1);
    expect(carOf(storm.world, "Bea").yaw).toBeCloseTo(from.bea.yaw, 1);
    //  The word is worth no points and starts no clock.
    expect(carOf(storm.world, "Bea").points).toBe(0);
    await cal!.sendLoaded();
}, 60_000);

it("leaves a car where it stands at its first key, however far the storm has gone", async () => {
    const storm = await openStorm(["Ada"]);
    const bea = await storm.joinPage({ name: "Bea" });
    await storm.play(1);
    await storm.runAuthoritativeSystem((step) => resetCar(step, readControlled(step.world, bea.player, CarTrait)[0]!, { x: 540, z: 540, yaw: 0 }));
    await storm.play(1);
    const { at } = carOf(storm.world, "Bea");
    holdInput(bea, driving.inputs.throttle, 1);
    await storm.play(0.5);
    expect(carOf(storm.world, "Bea").at.distanceTo(at)).toBeLessThan(12);
}, 60_000);

/** A storm of people alone, whose cars stand far from it. */
const openEmpty = async () => {
    const storm = await startTestRoom({ game, queue: createTestQueue(), kind: "quick", roomId: requireRoomId("storm") });
    onTestFinished(() => storm.close());
    await storm.joinPages([{ name: "Ann" }, { name: "Ben" }]);
    await storm.play(0.1);
    await storm.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { hasDrivers: false }));
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Storm, { maxSeconds: 12 });
    await storm.play(4);
    expect(carsOf(storm.world)).toHaveLength(2);
    return storm;
};
const pointsOf = (storm: TestRoom, name: string) => carOf(storm.world, name).points;

it("pays a car nothing, and takes nobody's place for it, until its driver drives", async () => {
    const storm = await openEmpty();
    //  Who stood through the count is paid from the start, key or no key.
    expect(pointsOf(storm, "Ann")).toBeGreaterThan(0);
    expect(pointsOf(storm, "Ben")).toBeGreaterThan(0);
    const ivy = await storm.joinPage({ name: "Ivy", loaded: false });
    const { seat } = carOf(storm.world, "Ivy");
    await storm.play(5);
    expect(pointsOf(storm, "Ivy")).toBe(0);
    await ivy.sendLoaded();
    await storm.play(3);
    expect(pointsOf(storm, "Ivy")).toBe(0);
    const { leader, second, third } = roundOf(storm.world);
    expect([leader, second, third]).not.toContain(seat);
    holdInput(ivy, driving.inputs.throttle, 1);
    await storm.play(1);
    expect(pointsOf(storm, "Ivy")).toBeGreaterThan(0);
}, 60_000);

it("pays nothing to one who only watches, and pays from their first key however late it comes", async () => {
    const storm = await openEmpty();
    const ivy = await storm.joinPage({ name: "Ivy" });
    await storm.play(40);
    expect(pointsOf(storm, "Ivy")).toBe(0);
    const { seat } = carOf(storm.world, "Ivy");
    const { leader, second, third } = roundOf(storm.world);
    expect([leader, second, third]).not.toContain(seat);
    //  Its car is brought along no longer.
    const { at } = carOf(storm.world, "Ivy");
    holdInput(ivy, driving.inputs.throttle, 1);
    await storm.play(1);
    expect(carOf(storm.world, "Ivy").at.distanceTo(at)).toBeLessThan(25);
    expect(pointsOf(storm, "Ivy")).toBeGreaterThan(0);
}, 60_000);

it("pays nothing to a page that takes longer than its car is brought along", async () => {
    const storm = await openEmpty();
    const ivy = await storm.joinPage({ name: "Ivy", loaded: false });
    await storm.play(0.2);
    const car = readControlled(storm.world, ivy.player, CarTrait)[0]!;
    await storm.runAuthoritativeSystem((step) => setTrait(step, car, LateTrait, { cameAt: readGameSeconds(step) - 100 }));
    await storm.play(3);
    expect(pointsOf(storm, "Ivy")).toBe(0);
}, 60_000);

it("brings a person along who has a computer driver's name", async () => {
    const storm = await openStorm(["Ada"]);
    const tess = await storm.joinPage({ name: "Tess", loaded: false });
    await storm.play(12);
    expectInChase(storm.world, "Tess");
    await tess.sendLoaded();
    await storm.play(0.2);
    expectInChase(storm.world, "Tess");
}, 60_000);
