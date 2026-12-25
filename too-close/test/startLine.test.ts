// @vitest-environment node
import { findController, holdInput, readPlayerName, type PlayerEntity, requirePlayerId, readControlled, readGameSeconds, sendCommand, setTrait, type World } from "@spawnite/engine/core";
import { startTestRoom, type TestPage, type TestRoom } from "@spawnite/room/testing";
import { expect, it, onTestFinished } from "vitest";
import { CarTrait, resetCar } from "../src/car/car";
import { driving } from "../src/car/inputs";
import { game } from "../src/game";
import { makeStormMoment, readStorm } from "../src/storm/path";
import { rounds } from "../src/round/rounds";
import { findRound, Line, lineSeconds, overSeconds, readySeconds, RoundPhase, RoundTrait, StandingTrait, stormSeconds } from "../src/round/roundRecord";

const open = async () => {
    const room = await startTestRoom({ game, privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    return room;
};
const roundOf = (world: World) => findRound(world)!.get(RoundTrait)!;
const carsOf = (world: World) => world.query(StandingTrait).map((car) => car.get(StandingTrait)!);
const peopleOf = (world: World) => carsOf(world).filter((car) => car.isPerson).map((car) => car.name).sort();
const seatOf = (room: TestRoom, page: TestPage) => readControlled(room.world, page.player, CarTrait)[0]!.get(StandingTrait)!.seat;
const press = async (room: TestRoom, page: TestPage) => await room.playUntil(sendCommand(page.world, rounds.commands.start, {}));

it("holds the line until the maker starts, then fills to eight and drives", async () => {
    const room = await open();
    const [ada, bea] = await room.joinPages([{ name: "Ada" }, { name: "Bea" }]);
    await room.play(readySeconds + 4);
    //  People alone, for as long as nobody starts it.
    expect(roundOf(bea.world)).toMatchObject({ phase: RoundPhase.Ready, line: Line.Waiting, starter: seatOf(room, ada) });
    expect(carsOf(room.world)).toHaveLength(2);
    //  Who speaks is drawn by car: a page knows whose the others are.
    const theirs = bea.world.query(StandingTrait).find((car) => car.get(StandingTrait)!.name === "Ada")!;
    expect(readPlayerName(findController(bea.world, theirs) as PlayerEntity)).toBe("Ada");

    expect(await press(room, bea)).toMatchObject({ status: "refused", reason: "not-the-maker" });
    await room.play(1);
    expect(roundOf(room.world).line).toBe(Line.Waiting);

    expect(await press(room, ada)).toMatchObject({ status: "accepted" });
    await room.play(1);
    expect(roundOf(bea.world)).toMatchObject({ phase: RoundPhase.Ready, line: Line.Off });
    expect(carsOf(room.world)).toHaveLength(8);
    expect(peopleOf(bea.world)).toEqual(["Ada", "Bea"]);
    await room.play(readySeconds);
    expect(roundOf(bea.world).phase).toBe(RoundPhase.Storm);
});

it("starts without computer drivers when the maker turns them off", async () => {
    const room = await open();
    const [ada, bea] = await room.joinPages([{ name: "Ada" }, { name: "Bea" }]);
    const turn = async (page: TestPage, isOn: boolean) => await room.playUntil(sendCommand(page.world, rounds.commands.drivers, { isOn }));
    expect(roundOf(bea.world).hasDrivers).toBe(true);
    expect(await turn(bea, false)).toMatchObject({ status: "refused", reason: "not-the-maker" });
    expect(await turn(ada, false)).toMatchObject({ status: "accepted" });
    await room.play(0.5);
    expect(roundOf(bea.world).hasDrivers).toBe(false);

    await press(room, ada);
    await room.play(readySeconds + 1);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
    expect(peopleOf(room.world)).toEqual(["Ada", "Bea"]);
    expect(carsOf(room.world)).toHaveLength(2);
    expect(await turn(ada, true)).toMatchObject({ status: "refused", reason: "already-started" });
    //  A person alone drives on, and the next round keeps the choice.
    await bea.leave();
    await room.play(1);
    expect(carsOf(room.world)).toHaveLength(1);
    await room.runAuthoritativeSystem((step) =>
        setTrait(step, findRound(step.world)!, RoundTrait, { startedAt: roundOf(step.world).startedAt - stormSeconds }),
    );
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Over, { maxSeconds: 5 });
    await press(room, ada);
    await room.play(readySeconds + 1);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
    expect(carsOf(room.world)).toHaveLength(1);
}, 120_000);

it("lets anyone start once the maker is away, dropped or gone", async () => {
    const room = await open();
    const [ada, bea] = await room.joinPages([{ name: "Ada" }, { name: "Bea" }]);
    await ada.drop();
    await room.play(0.5);
    expect(roundOf(bea.world).starter).toBe(-1);
    await ada.rejoin();
    await room.play(0.5);
    expect(roundOf(bea.world).starter).toBe(seatOf(room, ada));
    await ada.leave();
    await room.play(0.5);
    expect(await press(room, bea)).toMatchObject({ status: "accepted" });
});

it("gives a late friend a computer driver's place and brings everybody back to the line", async () => {
    const room = await open();
    const [ada] = await room.joinPages([{ name: "Ada" }]);
    await press(room, ada);
    await room.play(readySeconds + 2);
    const bea = await room.joinPage({ name: "Bea" });
    await room.play(1);
    expect(roundOf(bea.world).phase).toBe(RoundPhase.Storm);
    expect(carsOf(room.world)).toHaveLength(8);
    expect(peopleOf(room.world)).toEqual(["Ada", "Bea"]);

    //  The maker goes mid-round: the round runs on, and who is left stands in the lobby until a press.
    await ada.leave();
    await room.runAuthoritativeSystem((step) =>
        setTrait(step, findRound(step.world)!, RoundTrait, { startedAt: roundOf(step.world).startedAt - stormSeconds + 6 }),
    );
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Over, { maxSeconds: 5 });
    await room.playUntil(() => roundOf(room.world).line === Line.Waiting, { maxSeconds: overSeconds + 1 });
    await room.play(0.5);
    //  People alone again, together in the middle of the line.
    expect(peopleOf(room.world)).toEqual(["Bea"]);
    expect(carsOf(room.world)).toHaveLength(1);
    expect(seatOf(room, bea)).toBe(0);
    await room.play(lineSeconds + readySeconds);
    expect(roundOf(bea.world)).toMatchObject({ phase: RoundPhase.Ready, line: Line.Waiting });
    await press(room, bea);
    expect(roundOf(room.world)).toMatchObject({ phase: RoundPhase.Ready, line: Line.Off });
    await room.play(readySeconds + 0.5);
    expect(roundOf(bea.world).phase).toBe(RoundPhase.Storm);
    expect(new Set(carsOf(room.world).map((car) => car.seat)).size).toBe(8);
}, 120_000);

it.each([1, 2])("plays again from the final board at the host's press alone, pressed %i times", async (presses) => {
    const room = await open();
    const [ada, bea] = await room.joinPages([{ name: "Ada" }, { name: "Bea" }, { name: "Cal" }]);
    await press(room, ada!);
    await room.play(readySeconds + 1);
    await room.runAuthoritativeSystem((step) =>
        setTrait(step, findRound(step.world)!, RoundTrait, { startedAt: roundOf(step.world).startedAt - stormSeconds }),
    );
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Over, { maxSeconds: 5 });
    //  Its board gives the two friends no button: they press nothing.
    await room.play(1);
    expect(await press(room, bea!)).toMatchObject({ status: "refused", reason: "not-the-maker" });
    expect(roundOf(room.world).phase).toBe(RoundPhase.Over);
    const pressed = await room.playUntil(Promise.all(Array.from({ length: presses }, () => sendCommand(ada!.world, rounds.commands.start, {}))));
    expect(pressed[0]).toMatchObject({ status: "accepted" });
    //  Past the pace the room takes one page's presses at.
    await room.play(1);
    const { startedAt } = roundOf(room.world);
    expect(roundOf(room.world)).toMatchObject({ phase: RoundPhase.Ready, line: Line.Off });
    expect(await press(room, ada!)).toMatchObject({ status: "refused", reason: "already-started" });
    expect(roundOf(room.world).startedAt).toBe(startedAt);
    await room.play(readySeconds + 0.5);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
    expect(peopleOf(room.world)).toEqual(["Ada", "Bea", "Cal"]);
    expect(carsOf(room.world)).toHaveLength(8);
}, 120_000);

const farOf = (room: TestRoom, page: TestPage) => {
    const { seed, storms, startedAt } = roundOf(room.world);
    const storm = readStorm({ seed, storms }, 0, readGameSeconds(room.world) - startedAt, makeStormMoment());
    const { position, yaw } = readControlled(room.world, page.player, CarTrait)[0]!.get(CarTrait)!;
    const [dx, dz] = [storm.x - position.x, storm.z - position.z];
    const far = Math.hypot(dx, dz);
    return { far, isFacing: (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / far > 0.95 };
};

const openLate = async (loaded: boolean) => {
    const room = await open();
    const [ada] = await room.joinPages([{ name: "Ada" }]);
    await press(room, ada);
    await room.play(readySeconds + 5);
    const bea = await room.joinPage({ name: "Bea", loaded });
    //  Far from the storm, as a car that stands is once the storm has gone on.
    await room.runAuthoritativeSystem((step) =>
        resetCar(step, readControlled(step.world, bea.player, CarTrait)[0]!, { x: 600, z: 600, yaw: 0 }),
    );
    return { room, bea, readPosition: () => readControlled(room.world, bea.player, CarTrait)[0]!.get(CarTrait)!.position.clone() };
};

it("puts a late friend's car back beside the storm while its page loads", async () => {
    const { room, bea, readPosition } = await openLate(false);
    await room.play(2);
    const { far, isFacing } = farOf(room, bea);
    expect(far).toBeGreaterThan(80);
    expect(far).toBeLessThan(130);
    expect(isFacing).toBe(true);
    //  Not again at once: a place is good for some seconds.
    const was = readPosition();
    await room.play(1);
    expect(readPosition().distanceTo(was)).toBeLessThan(60);
}, 60_000);

it("leaves a late friend's car where it stands once their page has shown the storm, before the first key and at it", async () => {
    const { room, bea, readPosition } = await openLate(true);
    await room.play(0.2);
    const from = readPosition();
    await room.play(12);
    expect(farOf(room, bea).far).toBeGreaterThan(300);
    expect(readPosition().distanceTo(from)).toBeLessThan(1);
    holdInput(bea, driving.inputs.throttle, 1);
    await room.play(0.5);
    expect(readPosition().distanceTo(from)).toBeLessThan(12);
}, 60_000);
