// @vitest-environment node
import { holdInput, readControlled, requirePlayerId, sendCommand, setTrait, type World } from "@spawnite/engine/core";
import { startTestRoom, type TestPage, type TestRoom } from "@spawnite/room/testing";
import { expect, it, onTestFinished } from "vitest";
import { CarTrait } from "../src/car/car";
import { driving } from "../src/car/inputs";
import { game } from "../src/game";
import { rounds } from "../src/round/rounds";
import { findRound, Line, readySeconds, readPaid, RoundPhase, RoundTrait, StandingTrait } from "../src/round/roundRecord";
import { props } from "../src/world/props";

const names = ["Ada", "Bea", "Cal", "Dot", "Eli", "Fay", "Gus", "Hal", "Ivy", "Jon", "Kit", "Lou"];
const roundOf = (world: World) => findRound(world)!.get(RoundTrait)!;
const carsOf = (world: World) => world.query(StandingTrait, CarTrait).map((car) => ({ ...car.get(StandingTrait)!, at: car.get(CarTrait)!.position.clone() }));
const peopleOf = (world: World) => carsOf(world).filter((car) => car.isPerson).map((car) => car.name).sort();
const mineOf = (room: TestRoom, page: TestPage) => readControlled(room.world, page.player, StandingTrait)[0]?.get(StandingTrait);

it.each([1, 4, 8, 12])("%i people start together, and leave and come back mid-round", async (count) => {
    const room = await startTestRoom({ game, privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const pages = await room.joinPages(names.slice(0, count).map((name) => ({ name })));
    await room.play(0.5);
    const lined = carsOf(room.world);
    expect(lined).toHaveLength(count);
    //  Every car has room of its own on the line, clear of whatever stands there.
    for (const [index, car] of lined.entries()) {
        for (const other of lined.slice(index + 1)) expect(car.at.distanceTo(other.at)).toBeGreaterThan(4);
        for (const prop of props) expect(Math.hypot(prop.x - car.at.x, prop.z - car.at.z)).toBeGreaterThan(prop.reach + 1);
    }
    expect(new Set(lined.map((car) => car.paint)).size).toBe(count);

    await room.playUntil(sendCommand(pages[0]!.world, rounds.commands.start, {}));
    await room.play(readySeconds + 1);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
    expect(carsOf(room.world)).toHaveLength(Math.max(8, count));
    expect(peopleOf(pages.at(-1)!.world)).toEqual(names.slice(0, count).sort());

    //  The last one's connection drops: the car stays and keeps its points.
    const last = pages.at(-1)!;
    await room.runAuthoritativeSystem((step) => setTrait(step, readControlled(step.world, last.player, StandingTrait)[0]!, StandingTrait, { points: 5000 }));
    await last.drop();
    await room.play(1);
    expect(mineOf(room, last)?.points).toBeGreaterThanOrEqual(5000);
    await last.rejoin();
    await room.play(0.5);
    expect(mineOf(room, last)?.points).toBeGreaterThanOrEqual(5000);

    //  Half of them go: their cars and points go too, and drivers fill to eight.
    const gone = pages.slice(Math.ceil(count / 2));
    for (const page of gone) await page.leave();
    await room.play(1);
    const left = names.slice(0, Math.ceil(count / 2)).sort();
    expect(peopleOf(room.world)).toEqual(left);
    const after = carsOf(room.world);
    expect(after).toHaveLength(8);
    expect(new Set(after.map((car) => car.seat)).size).toBe(8);
    if (gone.length > 0) expect(after.every((car) => car.points < 5000)).toBe(true);
    expect([-1, ...after.map((car) => car.seat)]).toContain(readPaid(roundOf(room.world), 0)[0]);

    //  One comes back, and drives.
    if (gone.length > 0) {
        const back = await room.joinPage({ name: "Back" });
        holdInput(back, driving.inputs.throttle, 1);
        await room.play(1);
        //  A ninth stays a moment where a person has every driver close by.
        expect([8, 9]).toContain(carsOf(room.world).length);
        expect(mineOf(room, back)).toMatchObject({ isPerson: true, name: "Back" });
    }
    expect(roundOf(room.world)).toMatchObject({ phase: RoundPhase.Storm, line: Line.Off });
}, 100_000);
