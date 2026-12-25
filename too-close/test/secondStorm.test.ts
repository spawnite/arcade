// @vitest-environment node
import { readControlled, readGameSeconds, requirePlayerId, sendCommand, setTrait, type World } from "@spawnite/engine/core";
import { startTestRoom } from "@spawnite/room/testing";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { findRound, readRound, readySeconds, RoundPhase, RoundTrait, StandingTrait, stormSeconds } from "../src/round/roundRecord";
import { game } from "../src/game";
import { rounds } from "../src/round/rounds";
import { comesFrom, drawSecond, drawsSecond, staysFor } from "../src/round/second";
import { toldAhead } from "../src/storm/news";
import { findNearPlaces, loneStorm, readClear, readJoin, readStorms, type StormPlan } from "../src/storm/path";

const roundOf = (world: World) => readRound(findRound(world))!;
const clockOf = (world: World) => readGameSeconds(world) - roundOf(world).startedAt;
const apart = (plan: StormPlan, clock: number) => {
    const [one, other] = readStorms(plan, clock, []);
    return Math.hypot(one!.x - other!.x, one!.z - other!.z);
};
const middle = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1]!;

afterEach(() => vi.unstubAllEnvs());

describe("where a second storm comes down", () => {
    it("is a drive of 10 to 15 s from the first, safely apart, in nearly every round", () => {
        const [down, least]: [number[], number[]] = [[], []];
        let refused = 0;
        for (let index = 0; index < 80; index++) {
            const from = comesFrom[0] + (index % 21);
            const times = { from, into: 0, joinsAt: from + staysFor };
            const base = { seed: index * 121 + 3, storms: [loneStorm] };
            const place = findNearPlaces(base, times).slice(0, 3).find((each) => readClear({ ...base, storms: [loneStorm, { ...each, ...times }] }, stormSeconds) >= 190);
            if (!place) {
                refused++;
                continue;
            }
            const plan = { ...base, storms: [loneStorm, { ...place, ...times }] };
            down.push(apart(plan, from));
            least.push(Math.min(...Array.from({ length: staysFor }, (_, second) => apart(plan, from + second))));
            expect(readJoin(plan, 1)).toBeLessThan(stormSeconds - 30);
        }
        expect(refused).toBeLessThan(5);
        //  A truck drives 28 m/s, and 38 with its boost.
        expect(middle(down)).toBeGreaterThan(300);
        expect(middle(down)).toBeLessThan(420);
        expect(Math.min(...least)).toBeGreaterThan(190);
    });
});

const openRound = async (second: string | undefined, clock: number) => {
    vi.stubEnv("TAKE_SECOND", second);
    vi.stubEnv("TAKE_SEED", "812");
    const room = await startTestRoom({ game, privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const ada = await room.joinPage({ name: "Ada" });
    await room.playUntil(sendCommand(ada.world, rounds.commands.start, {}));
    await room.play(readySeconds + 0.2);
    const setClock = (at: number) => room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { startedAt: readGameSeconds(step) - at }));
    await setClock(clock);
    return { room, ada, setClock };
};

describe("a round with a second storm", () => {
    it("is told of it four seconds before, and has one storm again about a minute before the end", async () => {
        const { room, ada, setClock } = await openRound("60", 50);
        await room.play(3);
        expect(roundOf(ada.world).storms).toHaveLength(1);
        //  The row is there before the news of it, so that no page is late with that.
        await room.playUntil(() => roundOf(ada.world).storms.length === 2, { maxSeconds: 5 });
        expect(clockOf(room.world)).toBeLessThan(60 - toldAhead);
        expect(roundOf(room.world).storms).toMatchObject([loneStorm, { from: 60, into: 0, joinsAt: 105 }]);
        //  With the way it goes, so that no page looks for it in the middle of the chase.
        expect(roundOf(room.world).storms[1]!.way).toBeGreaterThanOrEqual(0);
        const joins = readJoin(roundOf(room.world), 1);
        expect(stormSeconds - joins).toBeGreaterThan(35);
        await setClock(joins + 1);
        await room.play(1);
        expect(readStorms(roundOf(room.world), clockOf(room.world), []).map(({ isUp }) => isUp)).toEqual([true, false]);
        expect(roundOf(room.world).storms).toHaveLength(2);
    }, 60_000);

    it("says nothing of it where none comes", async () => {
        const { room, ada, setClock } = await openRound("none", 48);
        await room.play(2);
        await setClock(71);
        await room.play(2);
        expect(roundOf(ada.world).storms).toEqual([loneStorm]);
    }, 60_000);

    it("never comes in a room as it is published, however late the round", async () => {
        expect(drawsSecond).toBe(false);
        const { room, ada, setClock } = await openRound(undefined, 40);
        expect(await room.runAuthoritativeSystem((step) => Array.from({ length: 40 }, () => drawSecond(step)))).toEqual(Array(40).fill(0));
        for (let clock = 42; clock <= comesFrom[1] + 2; clock += 2) {
            await setClock(clock);
            await room.play(0.1);
            expect(roundOf(ada.world).storms).toEqual([loneStorm]);
        }
    }, 60_000);

    it("is one round in two where that is on, and it comes at another second each time", async () => {
        const { room } = await openRound(undefined, 10);
        const drawn = await room.runAuthoritativeSystem((step) => Array.from({ length: 400 }, () => drawSecond(step, true)));
        const comes = drawn.filter((from) => from > 0);
        expect(comes.length).toBeGreaterThan(160);
        expect(comes.length).toBeLessThan(240);
        expect([Math.min(...comes), Math.max(...comes)]).toEqual(comesFrom);
    }, 60_000);

    it("draws again for the next round, which opens with one storm", async () => {
        const { room, ada, setClock } = await openRound("always", 43);
        await room.playUntil(() => roundOf(room.world).storms.length === 2, { maxSeconds: 22 });
        await setClock(stormSeconds);
        await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Over, { maxSeconds: 2 });
        await room.playUntil(sendCommand(ada.world, rounds.commands.start, {}));
        await room.play(readySeconds + 0.5);
        expect(roundOf(room.world).storms).toEqual([loneStorm]);
        await setClock(43);
        await room.playUntil(() => roundOf(room.world).storms.length === 2, { maxSeconds: 22 });
    }, 60_000);

    it("comes when a page asks for it in a room made for looking, and in no other", async () => {
        const { room, ada } = await openRound("none", 20);
        const ask = () => room.playUntil(sendCommand(ada.world, rounds.commands.askSecond, { from: 30 }));
        expect(await ask()).toMatchObject({ status: "refused" });
        vi.stubEnv("TAKE_ASKS", "1");
        expect(await ask()).toMatchObject({ status: "accepted" });
        await room.playUntil(() => roundOf(ada.world).storms.length === 2, { maxSeconds: 10 });
        expect(roundOf(room.world).storms[1]).toMatchObject({ from: 30, joinsAt: 75 });
        expect(readControlled(room.world, ada.player, StandingTrait)).toHaveLength(1);
    }, 60_000);
});
