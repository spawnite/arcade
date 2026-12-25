// @vitest-environment node
import { holdInput, readControlled, readGameSeconds, requirePlayerId, requireRoomId, sendCommand, type World } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom, type TestPage, type TestRoom } from "@spawnite/room/testing";
import { expect, it, onTestFinished } from "vitest";
import { CarTrait } from "../src/car/car";
import { isUnattended } from "../src/car/cars";
import { driving } from "../src/car/inputs";
import { game } from "../src/game";
import { calm, decideHold, decideLoading, quickLoad, sayAtLeast } from "../src/round/loading";
import { quickMatch } from "../src/round/quick";
import { rounds } from "../src/round/rounds";
import { findRound, Line, QuickState, readySeconds, RoundPhase, RoundTrait, StandingTrait, waitsForPage } from "../src/round/roundRecord";
import { makeStormMoment, readStorm } from "../src/storm/path";

const roundOf = (world: World) => findRound(world)!.get(RoundTrait)!;
const carOf = (room: TestRoom, page: TestPage) => readControlled(room.world, page.player, CarTrait)[0]!;
const saysLoading = (seenBy: World, name: string) =>
    seenBy.query(StandingTrait).map((car) => car.get(StandingTrait)!).find((car) => car.name === name)?.isLoading;
const start = (room: TestRoom, page: TestPage) => room.playUntil(sendCommand(page.world, rounds.commands.start, {}));

/** Ada's own lobby, with Bea on the way: her page still loads. */
const open = async () => {
    const asked: string[][] = [];
    const queue = createTestQueue({
        onJoinQueue: ({ playerIds }) => {
            asked.push([...playerIds].sort());
            return undefined;
        },
    });
    const lobby = await startTestRoom({ game, queue, kind: "lobby", roomId: requireRoomId("lobby"), privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => lobby.close());
    const ada = await lobby.joinPage({ name: "Ada" });
    await lobby.play(2);
    const bea = await lobby.joinPage({ name: "Bea", loaded: false });
    return { asked, lobby, ada, bea };
};

it("says Loading only once a page takes a while, and then long enough to be read", () => {
    const told: number[] = [];
    const run = (loadedAt: number) => {
        let state = { loadsSince: 0, saidAt: 0, isLoading: false };
        const says: number[] = [];
        for (let tick = 60; tick < 60 * 8; tick++) {
            const now = tick / 60;
            state = decideLoading(state, now >= 1 + loadedAt, now);
            if (state.isLoading) says.push(now);
        }
        told.push(says.length / 60);
        return says;
    };
    expect(run(0)).toEqual([]);
    expect(run(quickLoad - 0.05)).toEqual([]);
    //  Just too slow: it does not blink.
    expect(run(quickLoad + 0.05).length / 60).toBeGreaterThanOrEqual(sayAtLeast - 0.02);
    const slow = run(5);
    expect(slow[0]).toBeCloseTo(1 + quickLoad, 1);
    expect(slow.at(-1)).toBeCloseTo(6, 1);
});

it("holds the start for one wait however the friends follow each other, and for another once it was free a while", () => {
    const run = (isWaitedAt: (second: number) => boolean, seconds: number) => {
        let hold = { since: 0, calmSince: 0 };
        const held: number[] = [];
        for (let tick = 60; tick < 60 * (seconds + 1); tick++) {
            const now = tick / 60;
            const next = decideHold(hold, isWaitedAt(now - 1), now);
            hold = next.hold;
            if (next.isHeldUp) held.push(now - 1);
        }
        return held;
    };
    const always = run(() => true, 60);
    expect(always.length / 60).toBeCloseTo(waitsForPage, 1);
    //  One goes and comes again, over and over.
    const again = run((second) => second % 6 < 5.5, 60);
    expect(again.at(-1)).toBeLessThan(waitsForPage);
    const later = run((second) => second < 4 || second > 4 + calm + 1, 40);
    expect(later.length / 60).toBeCloseTo(4 + waitsForPage, 1);
});

it("shows everybody who still loads, until their page has drawn the lobby, and again when it loads anew", async () => {
    const { lobby, ada, bea } = await open();
    await lobby.play(quickLoad + 0.5);
    expect(saysLoading(ada.world, "Bea")).toBe(true);
    expect(saysLoading(ada.world, "Ada")).toBe(false);
    await lobby.play(3);
    bea.sendLoaded();
    await lobby.play(0.5);
    expect(saysLoading(ada.world, "Bea")).toBe(false);
}, 60_000);

it("never says it of a quick loader", async () => {
    const { lobby, ada, bea } = await open();
    let said = false;
    //  Joining itself takes the test's page a part of that second.
    for (let tick = 0; tick < 120; tick++) {
        if (tick === Math.floor((quickLoad - 0.6) * 60)) bea.sendLoaded();
        await lobby.play(1 / 60);
        said ||= saysLoading(ada.world, "Bea") === true;
    }
    expect(said).toBe(false);
}, 60_000);

it("holds the maker's start for a friend who loads, and lets it go once they are in", async () => {
    const { lobby, ada, bea } = await open();
    await lobby.play(quickLoad + 0.5);
    expect(roundOf(ada.world).isHeldUp).toBe(true);
    expect(await start(lobby, ada)).toMatchObject({ status: "refused", reason: "still-loading" });
    bea.sendLoaded();
    await lobby.play(0.5);
    expect(roundOf(ada.world).isHeldUp).toBe(false);
    expect(await start(lobby, ada)).toMatchObject({ status: "accepted" });
    await lobby.playUntil(() => roundOf(lobby.world).phase === RoundPhase.Storm, { maxSeconds: readySeconds + 1 });
    expect(isUnattended(carOf(lobby, bea), roundOf(lobby.world).startedAt)).toBe(false);
}, 60_000);

it("never lets a page that does not load hold the friends: they start, and that car is paid nothing until it is driven", async () => {
    const { lobby, ada, bea } = await open();
    await lobby.play(waitsForPage - 0.5);
    expect(roundOf(ada.world).isHeldUp).toBe(true);
    await lobby.play(1);
    //  The row still says it: it is true.
    expect(saysLoading(ada.world, "Bea")).toBe(true);
    expect(roundOf(ada.world).isHeldUp).toBe(false);
    expect(await start(lobby, ada)).toMatchObject({ status: "accepted" });
    await lobby.playUntil(() => roundOf(lobby.world).phase === RoundPhase.Storm, { maxSeconds: readySeconds + 1 });
    const { startedAt, seed, storms } = roundOf(lobby.world);
    const car = carOf(lobby, bea);
    expect(isUnattended(car, startedAt)).toBe(true);
    await lobby.play(25);
    expect(car.get(StandingTrait)!.points).toBe(0);
    //  It waits in the storm's reach, as any latecomer's does.
    const storm = readStorm({ seed, storms }, 0, readGameSeconds(lobby.world) - startedAt, makeStormMoment());
    const { position } = car.get(CarTrait)!;
    expect(Math.hypot(position.x - storm.x, position.z - storm.z)).toBeLessThan(140);

    bea.sendLoaded();
    await lobby.play(0.5);
    expect(isUnattended(car, startedAt)).toBe(true);
    holdInput(bea, driving.inputs.throttle, 1);
    await lobby.play(0.5);
    expect(isUnattended(car, startedAt)).toBe(false);
}, 60_000);

it("takes a friend whose page is up before the count ends as one who was there", async () => {
    const { lobby, ada, bea } = await open();
    await lobby.play(waitsForPage + 0.5);
    await start(lobby, ada);
    await lobby.play(2);
    bea.sendLoaded();
    await lobby.playUntil(() => roundOf(lobby.world).phase === RoundPhase.Storm, { maxSeconds: readySeconds + 1 });
    expect(isUnattended(carOf(lobby, bea), roundOf(lobby.world).startedAt)).toBe(false);
}, 60_000);

it("treats a friend who comes into the lobby's count and still loads as a latecomer", async () => {
    const { lobby, ada, bea } = await open();
    bea.sendLoaded();
    await lobby.play(0.5);
    await start(lobby, ada);
    await lobby.play(2);
    const cal = await lobby.joinPage({ name: "Cal", loaded: false });
    await lobby.playUntil(() => roundOf(lobby.world).phase === RoundPhase.Storm, { maxSeconds: readySeconds + 1 });
    expect(isUnattended(carOf(lobby, cal), roundOf(lobby.world).startedAt)).toBe(true);
    expect(isUnattended(carOf(lobby, bea), roundOf(lobby.world).startedAt)).toBe(false);
}, 60_000);

it("waits once for friends who come one after another", async () => {
    const { lobby, ada, bea } = await open();
    const pages = [{ page: bea, since: 0 }];
    let held = 0;
    for (let tick = 0; tick < 25 * 60; tick++) {
        if (tick % 210 === 209 && pages.length < 7) pages.push({ page: await lobby.joinPage({ name: `Friend ${pages.length}`, loaded: false }), since: tick });
        for (const { page, since } of pages) if (tick - since === 360) page.sendLoaded();
        await lobby.play(1 / 60);
        if (roundOf(lobby.world).isHeldUp) held++;
        if (tick === 20 * 60) expect(await start(lobby, ada)).toMatchObject({ status: "accepted" });
        if (tick > 20 * 60) break;
    }
    expect(held / 60).toBeGreaterThan(waitsForPage - 1.5);
    expect(held / 60).toBeLessThanOrEqual(waitsForPage + 0.1);
}, 60_000);

it("holds the start for as long as the word stands, so that the button does not blink", async () => {
    const { lobby, bea } = await open();
    let held = 0;
    for (let tick = 0; tick < 240; tick++) {
        await lobby.play(1 / 60);
        const isSaid = saysLoading(lobby.world, "Bea");
        if (isSaid && !held) bea.sendLoaded();
        expect(roundOf(lobby.world).isHeldUp).toBe(isSaid);
        if (isSaid) held++;
    }
    expect(held / 60).toBeGreaterThanOrEqual(sayAtLeast - 0.05);
}, 60_000);

it("takes a friend whose page loads again in the count as a latecomer", async () => {
    const { lobby, ada, bea } = await open();
    bea.sendLoaded();
    await lobby.play(0.5);
    await start(lobby, ada);
    await lobby.play(1);
    await bea.drop();
    await lobby.play(0.5);
    await bea.rejoin();
    await lobby.playUntil(() => roundOf(lobby.world).phase === RoundPhase.Storm, { maxSeconds: readySeconds + 1 });
    expect(isUnattended(carOf(lobby, bea), roundOf(lobby.world).startedAt)).toBe(true);
}, 60_000);

it("gives one friend one wait: a page that loads again after it holds nobody", async () => {
    const { lobby, ada, bea } = await open();
    bea.sendLoaded();
    await lobby.play(waitsForPage + 1);
    await bea.rejoin();
    await lobby.play(quickLoad + 0.5);
    expect(saysLoading(ada.world, "Bea")).toBe(true);
    expect(roundOf(ada.world).isHeldUp).toBe(false);
}, 60_000);

it("takes a friend who loads along to a quick match", async () => {
    const { asked, lobby, ada } = await open();
    await lobby.play(quickLoad + 0.5);
    expect(await lobby.playUntil(sendCommand(ada.world, quickMatch.commands.search, {}))).toMatchObject({ status: "accepted" });
    await lobby.play(1);
    expect(roundOf(ada.world)).toMatchObject({ quick: QuickState.Searching, line: Line.Waiting });
    expect(asked).toEqual([["Ada", "Bea"]]);
}, 60_000);

it("lets the friends start when the maker's own page never loads, and gives the start back once it does", async () => {
    const lobby = await startTestRoom({ game, privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => lobby.close());
    const [ada, bea] = await lobby.joinPages([{ name: "Ada", loaded: false }, { name: "Bea" }]);
    await lobby.play(waitsForPage - 1);
    expect(await start(lobby, bea)).toMatchObject({ status: "refused", reason: "not-the-maker" });
    await lobby.play(1);
    expect(roundOf(bea.world)).toMatchObject({ starter: -1, isHeldUp: false });
    ada.sendLoaded();
    await lobby.play(0.5);
    expect(roundOf(bea.world).starter).toBe(carOf(lobby, ada).get(StandingTrait)!.seat);
    await ada.drop();
    await lobby.play(0.5);
    expect(await start(lobby, bea)).toMatchObject({ status: "accepted" });
}, 60_000);
