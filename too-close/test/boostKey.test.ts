// @vitest-environment node
import { holdInput, readControlled, readPlayers, requirePlayerId, sendCommand, type World } from "@spawnite/engine/core";
import { StallDirection, startTestRoom } from "@spawnite/room/testing";
import { expect, it, onTestFinished } from "vitest";
import { CarTrait, readLocalCar, setCarFromRoom } from "../src/car/car";
import { car as truck, CarMode, makeCarState, restControls, stepCar, type CarState } from "../src/car/drive";
import { driving } from "../src/car/inputs";
import { game } from "../src/game";
import { loneStorm } from "../src/storm/path";
import { readySeconds } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";

const plan = { seed: 3, storms: [loneStorm] };
const tick = 1 / 60;

/** Drives on for `seconds`, and gives how often the boost went on or off. */
function hold(state: CarState, seconds: number, boost: boolean, world: { stormSeconds?: number; isHeld?: boolean } = {}) {
    let changes = 0;
    for (let i = 0; i < Math.round(seconds / tick); i++) {
        const was = state.isBoosting;
        stepCar(state, { ...restControls, throttle: 1, boost }, { now: state.at + tick, plan, stormSeconds: -1, isHeld: false, ...world }, tick);
        if (state.isBoosting !== was) changes++;
    }
    return changes;
}
const start = (boost: number) => Object.assign(makeCarState(0, 0, 0), { boost });

it("goes out once under a key held for twenty seconds, and refills meanwhile", () => {
    const state = start(1);
    hold(state, tick, true);
    expect(state.isBoosting).toBe(true);
    expect(hold(state, 20, true)).toBe(1);
    expect(state.isBoosting).toBe(false);
    expect(state.boost).toBe(1);
    hold(state, tick, false);
    hold(state, tick, true);
    expect(state.isBoosting).toBe(true);
});

it("burns a tank to its end, as long as before", () => {
    const state = start(1);
    let seconds = 0;
    while (hold(state, tick, true) === 0 || state.isBoosting) seconds += tick;
    expect(seconds).toBeCloseTo(truck.boostSeconds, 1);
});

it.each([
    [0.05, false],
    [0.15, true],
])("pressed anew at %f of a tank: %s", (boost, fires) => {
    const state = start(0.02);
    hold(state, 0.2, true);
    hold(state, tick, false);
    state.boost = boost;
    expect(hold(state, tick, true)).toBe(fires ? 1 : 0);
    expect(state.isBoosting).toBe(fires);
});

it("waits for a new press where the key came too early", () => {
    const state = start(0.05);
    expect(hold(state, 10, true)).toBe(0);
    hold(state, tick, false);
    expect(hold(state, tick, true)).toBe(1);
});

it("fires as the count ends under a key held through it", () => {
    const state = start(1);
    expect(hold(state, 3, true, { isHeld: true })).toBe(0);
    expect(hold(state, tick, true)).toBe(1);
});

it("hears a key let go while the storm has the truck", () => {
    const lift = () => Object.assign(start(0.02), { mode: CarMode.Ground });
    const state = lift();
    hold(state, 0.3, true);
    Object.assign(state, { mode: CarMode.Lifted, modeAt: state.at, liftRadius: 12 });
    hold(state, 0.2, false, { stormSeconds: 40 });
    Object.assign(state, { mode: CarMode.Ground });
    expect(hold(state, tick, true)).toBe(1);
});

const readRoomCar = (world: World) => readControlled(world, readPlayers(world)[0]!, CarTrait)[0]!;

it.each([80, 250])("is the same on the page and in the room over %i ms, through a word of the room's and a stall", async (latencyMilliseconds) => {
    const room = await startTestRoom({ game, privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const ada = await room.joinPage({ name: "Ada", link: { latencyMilliseconds, jitterMilliseconds: 20 } });
    await room.playUntil(sendCommand(ada.world, rounds.commands.start, {}));
    await room.play(readySeconds + 1);
    const readBoth = () => [readLocalCar(ada.world)!, readRoomCar(room.world)].map((each) => each.get(CarTrait)!);
    const was = [false, false];
    const changes = [0, 0];
    const play = async (seconds: number) => {
        for (let at = 0; at < seconds; at += tick) {
            await room.play(tick);
            for (const [index, { isBoosting }] of readBoth().entries()) {
                if (isBoosting !== was[index]) changes[index]!++;
                was[index] = isBoosting;
            }
        }
    };
    holdInput(ada, driving.inputs.boost, true);
    await play(2);
    expect(changes).toEqual([1, 1]);
    //  The room empties the tank: a page that burned on has to be put right.
    await room.runAuthoritativeSystem((step) => setCarFromRoom(step, readRoomCar(step.world), { boost: 0.005 }));
    await play(10);
    expect(changes).toEqual([2, 2]);
    holdInput(ada, driving.inputs.boost, false);
    await play(1);
    holdInput(ada, driving.inputs.boost, true);
    await play(1);
    expect(changes).toEqual([3, 3]);
    await play(3);
    expect(changes).toEqual([4, 4]);
    //  A silent line is a key let go to the room, so it may fire once more, on both.
    ada.stallLink(0.4, { direction: StallDirection.ToRoom });
    await play(9);
    expect(changes[0]).toBe(changes[1]);
    expect(changes[0]).toBeLessThanOrEqual(6);
    const [page, there] = readBoth();
    expect([page!.isBoosting, page!.isBoostSpent]).toEqual([false, true]);
    expect([there!.isBoosting, there!.isBoostSpent]).toEqual([false, true]);
    expect(page!.boost).toBeCloseTo(there!.boost, 1);
}, 60_000);
