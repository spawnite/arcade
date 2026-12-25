// @vitest-environment node
import { createHash } from "node:crypto";
import { holdInput, requirePlayerId, sendCommand, setTrait, type World } from "@spawnite/engine/core";
import { startTestRoom } from "@spawnite/room/testing";
import { afterAll, beforeAll, expect, it, onTestFinished, vi } from "vitest";
import { CarTrait } from "../src/car/car";
import { car, CarMode, slam } from "../src/car/drive";
import { driving } from "../src/car/inputs";
import { game } from "../src/game";
import { findRound, overSeconds, readPaid, readySeconds, RoundPhase, RoundTrait, StandingTrait, stormSeconds } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";
import { loneStorm, makeStormMoment, readStorm } from "../src/storm/path";
import { readBreakTimes } from "../src/world/props";

//  A round of one storm, step for step as it was before a round could hold more:
//  each digest was taken from the code of that day.
//  Nothing on the land stood in a truck's way on that day, so here nothing does.

vi.mock("../src/car/walls", async (load) => ({ ...(await load<typeof import("../src/car/walls")>()), ...(process.env["LAND"] !== "on" && { meetLand: (_: unknown, __: unknown, ___: number, held: number) => ({ isMoved: false, held }) }) }));
vi.mock("../src/bots/steerClear", async (load) => ({ ...(await load<typeof import("../src/bots/steerClear")>()), ...(process.env["LAND"] !== "on" && { steerClear: (_: unknown, wanted: unknown) => wanted }) }));
vi.mock("../src/world/solids", async (load) => ({ ...(await load<typeof import("../src/world/solids")>()), ...(process.env["LAND"] !== "on" && { clearOfHeavies: (place: unknown) => place }) }));

//  A held boost fired again on that day as soon as the tank held a drop.
vi.mock("../src/car/drive", async (load) => {
    const drive = await load<typeof import("../src/car/drive")>();
    const stepCar: typeof drive.stepCar = (state, ...rest) => drive.stepCar(Object.assign(state, { isBoostSpent: false }), ...rest);
    return { ...drive, stepCar };
});

//  And a slam went again after 2.4 s.
const { cooldown } = slam;
const { boostLeast } = car;
beforeAll(() => void (Object.assign(slam, { cooldown: 2.4 }), Object.assign(car, { boostLeast: 0.01 })));
afterAll(() => void (Object.assign(slam, { cooldown }), Object.assign(car, { boostLeast })));

const digest = () => {
    const hash = createHash("sha256");
    return { add: (...values: readonly unknown[]) => hash.update(`${values.join()}\n`), read: () => hash.digest("hex").slice(0, 16) };
};

it.each([
    [3, "4715f895df049d58"],
    [26, "9b13a46cab4254eb"],
    [4711, "1fa9171bf044c2e9"],
    [859, "ece9f47a5901f215"],
])("leads the storm of seed %i the same way, through the same farms", (seed, expected) => {
    const all = digest();
    const at = makeStormMoment();
    for (let clock = 0; clock < stormSeconds + overSeconds; clock += 0.05) {
        const { x, z, vx, vz, leanX, leanZ } = readStorm({ seed, storms: [loneStorm] }, 0, clock, at);
        all.add(x, z, vx, vz, leanX, leanZ);
    }
    all.add(...readBreakTimes({ seed, storms: [loneStorm] }, stormSeconds));
    expect(all.read()).toBe(expected);
});

/** Every car and every paid place, as the room holds them after a step. */
const readAll = (world: World) => {
    const round = findRound(world)!.get(RoundTrait)!;
    const cars = world.query(CarTrait, StandingTrait).map((entity) => {
        const { position, velocity, ...car } = entity.get(CarTrait)!;
        const { seat, points, distance, name, paint } = entity.get(StandingTrait)!;
        const { yaw, yawRate, steer, mode, modeAt, boost, loose, slamAt, slamSide, slamLanded, shovedAt, shovedBy, liftAngle, liftRadius, tumbleTurns, flightSeconds, rolls, leans, at } = car;
        return [seat, name, paint, points, distance, ...position.toArray(), ...velocity.toArray(), yaw, yawRate, steer, mode, modeAt, boost, loose, slamAt, slamSide, slamLanded, shovedAt, shovedBy, liftAngle, liftRadius, tumbleTurns, flightSeconds, rolls, leans, at];
    });
    return [round.phase, round.winner, ...readPaid(round, 0), ...cars.sort((a, b) => Number(a[0]) - Number(b[0])).flat()];
};

it.each([
    [3, "eaf0859e9cd28c38"],
    [812, "d13ac2188392bc98"],
])("plays the round of seed %i the same way, with a late friend and a car the funnel takes", async (seed, expected) => {
    //  A room as it is published: no check has named what comes in it.
    vi.stubEnv("TAKE_SECOND", undefined);
    const room = await startTestRoom({ game, privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const [ada] = await room.joinPages([{ name: "Ada" }]);
    await room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { seed }));
    await room.playUntil(sendCommand(ada!.world, rounds.commands.start, {}));
    await room.play(readySeconds);
    const all = digest();
    const lifted = new Set<number>();
    onTestFinished(
        ada!.onStep(() => {
            //  The room, and the page that predicts its own car.
            all.add(...readAll(room.world), ...readAll(ada!.world));
            room.world.query(CarTrait, StandingTrait).forEach((car) => car.get(CarTrait)!.mode === CarMode.Lifted && lifted.add(car.get(StandingTrait)!.seat));
        }),
    );
    //  Straight at the storm, then round and round in its wind.
    holdInput(ada!, driving.inputs.throttle, 1);
    holdInput(ada!, driving.inputs.boost, true);
    await room.play(20);
    holdInput(ada!, driving.inputs.steer, 0.6);
    await room.joinPage({ name: "Bea", loaded: false });
    await room.play(25);
    await room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { startedAt: findRound(step.world)!.get(RoundTrait)!.startedAt - stormSeconds + 50 }));
    await room.playUntil(() => findRound(room.world)!.get(RoundTrait)!.phase === RoundPhase.Over, { maxSeconds: 20 });
    expect(lifted.size).toBeGreaterThan(0);
    expect(all.read()).toBe(expected);
}, 120_000);
