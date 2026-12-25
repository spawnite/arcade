// @vitest-environment node
import { readGameSeconds, sendCommand, setTrait } from "@spawnite/engine/core";
import { startTestRoom } from "@spawnite/room/testing";
import { expect, it, onTestFinished, vi } from "vitest";
import { game } from "../src/game";
import { rounds } from "../src/round/rounds";
import { findRound, RoundPhase, RoundTrait, stormSeconds } from "../src/round/roundRecord";
import { loneStorm, makeStormMoment, readStorm, seeds as allSeeds } from "../src/storm/path";
import { makePlot, readPlot } from "../src/world/fields";

/** Where the first storm goes in a room whose random stream starts at `seed`. */
const readFirst = async (seed: number) => {
    const room = await startTestRoom({ game, seed });
    await room.play(0.1);
    const round = findRound(room.world)!.get(RoundTrait)!;
    await room.close();
    return [20, 60, 120].map((clock) => {
        const { x, z } = readStorm(round, 0, clock, makeStormMoment());
        return [Math.round(x), Math.round(z)];
    });
};

it("gives each room a storm of its own, and one stream the same one", async () => {
    const first = await readFirst(1);
    expect(await readFirst(2)).not.toEqual(first);
    expect(await readFirst(1)).toEqual(first);
});

/** The seeds of a lobby's first three rounds, each played to its board. */
const readRounds = async () => {
    const room = await startTestRoom({ game, seed: 1 });
    onTestFinished(() => room.close());
    const ada = await room.joinPage({ name: "Ada" });
    const read = () => findRound(room.world)!.get(RoundTrait)!;
    const seeds: number[] = [];
    while (seeds.length < 3) {
        await room.playUntil(sendCommand(ada.world, rounds.commands.start, {}));
        await room.playUntil(() => read().phase === RoundPhase.Storm, { maxSeconds: 12 });
        seeds.push(read().seed);
        await room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { startedAt: readGameSeconds(step) - stormSeconds }));
        await room.playUntil(() => read().phase === RoundPhase.Over, { maxSeconds: 2 });
    }
    return seeds;
};

it("draws another storm for each round of a lobby", async () => {
    const seeds = await readRounds();
    expect(new Set(seeds).size).toBe(3);
    for (const seed of seeds) expect(Number.isInteger(seed) && seed >= 0 && seed < allSeeds).toBe(true);
});

it("keeps the storm a recording names in every round", async () => {
    vi.stubEnv("TAKE_SEED", "4711");
    onTestFinished(() => void vi.unstubAllEnvs());
    expect(await readRounds()).toEqual([4711, 4711, 4711]);
});

it("takes every storm through a farm early, and again in the middle", () => {
    const at = makeStormMoment();
    const plot = makePlot();
    const crosses = (seed: number, from: number, to: number) => {
        for (let clock = from; clock < to; clock += 0.4) {
            readStorm({ seed, storms: [loneStorm] }, 0, clock, at);
            if (readPlot(at.x, at.z, plot).yard > 13) return true;
        }
        return false;
    };
    //  Six that need the most tries, and one in twenty of the rest.
    const seeds = [14, 367, 516, 582, 859, 1084];
    for (let seed = 0; seed < allSeeds; seed += 20) seeds.push(seed);
    expect(seeds.filter((seed) => !crosses(seed, 13, 32) || !crosses(seed, 70, 140))).toEqual([]);
});
