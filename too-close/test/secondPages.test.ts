// @vitest-environment node
import { readControlled, readGameSeconds, requirePlayerId, sendCommand, setTrait, type World } from "@spawnite/engine/core";
import { startTestRoom, type TestPage, type TestRoom } from "@spawnite/room/testing";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { CarTrait, resetCar } from "../src/car/car";
import { game } from "../src/game";
import { findRound, readPaid, readRound, readySeconds, RoundPhase, RoundTrait, StandingTrait, stormSeconds } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";
import { makeNews, readNews, toldAhead } from "../src/storm/news";
import { readJoin, readStorms } from "../src/storm/path";

//  A round with a second storm, by its own clock, as pages of a full room, of late friends and of bad lines have it.

const from = 60;
const roundOf = (world: World) => readRound(findRound(world))!;
const clockOf = (world: World) => readGameSeconds(world) - roundOf(world).startedAt;
const newsOf = ({ world }: TestPage) => {
    const plan = roundOf(world);
    const clock = clockOf(world);
    return readNews(plan, readStorms(plan, clock, []), clock, makeNews());
};
/** Whether this page walks the storms where the room does, now and as they join. */
const expectSame = (room: TestRoom, page: TestPage) => {
    const [told, own] = [roundOf(page.world), roundOf(room.world)];
    expect(told.storms).toEqual(own.storms);
    expect(readJoin(told, 1)).toBe(readJoin(own, 1));
    for (const clock of [from, from + 30, readJoin(own, 1) + 1]) expect(readStorms(told, clock, [])).toEqual(readStorms(own, clock, []));
};

afterEach(() => vi.unstubAllEnvs());
const openRound = async (people: number, clock: number) => {
    vi.stubEnv("TAKE_SECOND", String(from));
    vi.stubEnv("TAKE_SEED", "812");
    const room = await startTestRoom({ game, privateRoom: { leaderPlayerId: requirePlayerId("P0") } });
    onTestFinished(() => room.close());
    const pages = await room.joinPages(Array.from({ length: people }, (_, index) => ({ name: `P${index}` })));
    await room.playUntil(sendCommand(pages[0]!.world, rounds.commands.start, {}));
    await room.play(readySeconds + 0.2);
    const setClock = (at: number) => room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { startedAt: readGameSeconds(step) - at }));
    await setClock(clock);
    return { room, pages, setClock, playTo: (at: number) => room.play(at - clockOf(room.world)) };
};
/** Stands a truck beside a storm. */
const stand = (room: TestRoom, page: TestPage, storm: number, away: number) =>
    room.runAuthoritativeSystem((step) => {
        const { x, z } = readStorms(roundOf(step.world), clockOf(step.world), [])[storm]!;
        for (const car of readControlled(step.world, page.player, CarTrait)) resetCar(step, car, { x: x + away, z, yaw: 0 });
    });

it.each([1, 2, 8, 12])("tells every page of a room of %i in time, pays at both, and ends with one storm", async (people) => {
    const { room, pages, setClock, playTo } = await openRound(people, 52);
    await playTo(from - toldAhead + 0.1);
    for (const page of pages) {
        expectSame(room, page);
        expect(newsOf(page).announced?.age).toBeLessThan(0.5);
    }
    await playTo(from + 1);
    const last = pages.at(-1)!;
    await stand(room, last, 1, 45);
    await room.play(0.2);
    const [car] = readControlled(room.world, last.player, StandingTrait);
    expect(car!.get(StandingTrait)!.storm).toBe(1);
    expect(readPaid(roundOf(room.world), 1)[0]).toBe(car!.get(StandingTrait)!.seat);
    await setClock(readJoin(roundOf(room.world), 1) - 0.5);
    await room.play(2.5);
    for (const page of pages) expect(newsOf(page)).toMatchObject({ storms: [{ share: 1 }, { share: 0 }], announced: null, joinedAge: expect.closeTo(2, 0) });
    expect(readPaid(roundOf(room.world), 1).every((seat) => seat < 0)).toBe(true);
    await setClock(stormSeconds);
    await room.playUntil(() => pages.every(({ world }) => roundOf(world).phase === RoundPhase.Over), { maxSeconds: 3 });
}, 90_000);

it.each([
    ["before it is told of", 50, 1],
    ["as it is told of", 58, 2],
    ["while there are two", 80, 2],
    ["once there is one again", 140, 2],
])("shows a friend who comes %s the storms of the room", async (_, clock, rows) => {
    const { room, setClock, playTo } = await openRound(1, 52);
    await playTo(from - 5);
    //  Their row stands: the round goes on from another second of it.
    await setClock(clock);
    if (rows === 1) await room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { storms: roundOf(step.world).storms.slice(0, 1) }));
    const bea = await room.joinPage({ name: "Bea" });
    await room.play(0.5);
    expect(roundOf(bea.world).storms).toHaveLength(rows);
    if (rows === 2) expectSame(room, bea);
    const news = newsOf(bea);
    expect(news.storms.filter(({ share }) => share > 0)).toHaveLength(clock === 58 || clock === 80 ? 2 : 1);
    //  Nobody is told of one that came long ago.
    expect(news.announced !== null).toBe(clock === 58);
    //  They stand where they are paid: beside a storm that is up.
    const [car] = readControlled(room.world, bea.player, StandingTrait);
    const { storm, distance } = car!.get(StandingTrait)!;
    expect(readStorms(roundOf(room.world), clockOf(room.world), [])[storm]!.isUp).toBe(true);
    expect(distance).toBeLessThan(200);
}, 60_000);

it("gives the storms back to a page that was away as the second came down", async () => {
    const { room, pages, playTo } = await openRound(2, 52);
    await pages[1]!.drop();
    await playTo(from + 5);
    await pages[1]!.rejoin();
    await room.play(0.5);
    expectSame(room, pages[1]!);
    expect(newsOf(pages[1]!)).toMatchObject({ storms: [{ share: 1 }, { share: 1 }], announced: null });
}, 60_000);

it("carries a page over that hears of it late", async () => {
    const { room, pages, playTo } = await openRound(2, 52);
    //  From before its row is written until it is down.
    pages[1]!.stallLink(from + 1 - 52);
    await playTo(from + 0.6);
    expect(roundOf(pages[1]!.world).storms).toHaveLength(1);
    await room.play(1.5);
    expectSame(room, pages[1]!);
    //  It has not been told yet, and is by the age this has.
    const { storms, announced } = newsOf(pages[1]!);
    expect(storms.map(({ share }) => share)).toEqual([1, 1]);
    expect(announced!.age).toBeGreaterThan(toldAhead);
}, 60_000);
