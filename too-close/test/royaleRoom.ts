//  What the tests of a match share: a lobby, its trucks, and a clock that can be set.
import { readControlled, readGameSeconds, requirePlayerId, requireRoomId, sendCommand, setTrait, type World } from "@spawnite/engine/core";
import { startTestRoom, type TestPage, type TestRoom } from "@spawnite/room/testing";
import { expect, onTestFinished } from "vitest";
import { CarTrait } from "../src/car/car";
import { game } from "../src/game";
import { products } from "../src/products";
import { findRound, Line, Mode, privateBoardSeconds, readySeconds, RoundPhase, RoundTrait, StandingTrait } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";
import { royale } from "../src/royale/numbers";
import { LegKind, readCrewOf, readGoOn, readGoOnOf, readLegs, readMatchEnd, readTrucks } from "../src/royale/rules";
import { TruckTrait } from "../src/royale/seats";

const table = { ...royale };
/** Every file puts the table back after each test. */
export const putBack = () => void Object.assign(royale, table);

export const roundOf = (world: World) => findRound(world)!.get(RoundTrait)!;
/** Every truck of the match, those that are out and off the land with them. */
export const trucksOf = (world: World) => world.query(StandingTrait).map((car) => car.get(StandingTrait)!).sort((a, b) => a.seat - b.seat);
export const onLand = (world: World) => world.query(StandingTrait, CarTrait).map((car) => car.get(StandingTrait)!);
export const inOf = (world: World) => trucksOf(world).filter((truck) => !truck.isOut);
export const truckOf = (page: Pick<TestPage, "player">, world: World) => readControlled(world, page.player, StandingTrait)[0]?.get(StandingTrait);
export const named = (world: World, name: string) => trucksOf(world).find((truck) => truck.name === name && truck.isPerson);
export const clockOf = (world: World) => readGameSeconds(world) - roundOf(world).startedAt;
export const skipTo = (room: TestRoom, clock: number) => room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { startedAt: readGameSeconds(step) - clock }));

/** A lobby whose leader is Ada, with its match on. */
export const open = async (people: string[], isStarted = true) => {
    const room = await startTestRoom({ game, products, kind: "lobby", privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const pages = await room.joinPages(people.map((name) => ({ name })));
    await room.play(0.3);
    const [ada] = pages;
    expect(await room.playUntil(sendCommand(ada!.world, rounds.commands.mode, { isRoyale: true }))).toMatchObject({ status: "accepted" });
    if (isStarted) {
        expect(await room.playUntil(sendCommand(ada!.world, rounds.commands.start, {}))).toMatchObject({ status: "accepted" });
        //  A driver comes each step.
        await room.play(0.5 + readTrucks() / 60);
    }
    return { room, pages };
};
export const storm = (room: TestRoom) => room.playUntil(() => roundOf(room.world).phase === RoundPhase.Storm, { maxSeconds: 8 });

export const expectFull = (room: TestRoom, people: number) => {
    const all = trucksOf(room.world);
    expect(onLand(room.world)).toHaveLength(readTrucks());
    expect(all.filter(({ isOut }) => !isOut)).toHaveLength(readTrucks());
    expect(new Set(all.map(({ seat }) => seat)).size).toBe(all.length);
    expect(new Set(all.map(({ name }) => name)).size).toBe(all.length);
    expect(all.filter(({ isPerson }) => isPerson)).toHaveLength(people);
    //  Every truck has a driver.
    expect(room.world.query(StandingTrait, CarTrait).filter((car) => car.has(TruckTrait) && !readDriver(room.world, car))).toHaveLength(0);
};
const readDriver = (world: World, car: ReturnType<World["query"]>[number]) => [...world.query()].find((each) => readControlled(world, each as never, CarTrait).includes(car as never));

/** Ada's match at that second of it. `areIn`: its people go on at every cut before. */
export const reach = async (clock: number, names = ["Ada", "Bea"], areIn = false) => {
    const made = await open(names);
    if (clock < 0) return made;
    await storm(made.room);
    await made.room.play(0.5);
    for (const leg of readLegs()) {
        if (leg.to > clock) break;
        if (areIn && leg.kind === LegKind.Round)
            await made.room.runAuthoritativeSystem((step) => {
                for (const page of made.pages) setTrait(step, readControlled(step.world, page.player, StandingTrait)[0]!, StandingTrait, { points: 90_000 });
            });
        await skipTo(made.room, leg.to - 0.1);
        await made.room.play(0.3);
    }
    await skipTo(made.room, clock);
    await made.room.play(0.5);
    return made;
};


/** A whole match with that many people in the lobby, from the count to the lobby again, on the seconds of its table. */
export const playWhole = async (other: Partial<typeof royale>, count: number) => {
    Object.assign(royale, other);
    const { room, pages } = await open(Array.from({ length: count }, (_, index) => (index === 0 ? "Ada" : `P${index}`)));
    expect(roundOf(room.world)).toMatchObject({ mode: Mode.Royale, leg: 0, phase: RoundPhase.Ready, line: Line.Off });
    expectFull(room, count);
    const starts = Array.from({ length: royale.storms[0]! }, (_, storm) => trucksOf(room.world).filter((truck) => truck.storm === storm));
    expect(starts.map(({ length }) => length)).toEqual(starts.map(() => royale.onAStorm));
    //  Friends of one lobby are together, as far as a storm holds them.
    expect(starts.filter((start) => start.some(({ isPerson }) => isPerson))).toHaveLength(Math.ceil(count / royale.onAStorm));
    const paintsOf = () => trucksOf(room.world).map(({ seat, paint }) => `${seat} ${paint}`).sort();
    const paints = paintsOf();
    await storm(room);

    let running = readTrucks();
    let finalists: number[] = [];
    for (const [index, leg] of readLegs().entries()) {
        await room.playUntil(() => roundOf(room.world).leg === index, { maxSeconds: 100 });
        expect(Math.abs(clockOf(room.world) - leg.from)).toBeLessThan(0.05);
        if (leg.kind === LegKind.Cut) {
            const cut = trucksOf(room.world).filter(({ seat }) => finalists.includes(seat)).sort((a, b) => a.place - b.place);
            //  Each storm's best go on, by points alone.
            const crews = [...new Set(cut.map(({ own }) => readCrewOf(roundOf(room.world).storms, own, leg.round)))];
            expect(crews).toHaveLength(royale.storms[leg.round]!);
            for (const crew of crews) {
                const its = cut.filter(({ own }) => readCrewOf(roundOf(room.world).storms, own, leg.round) === crew);
                expect(its.map(({ place }) => place)).toEqual(its.map((_, place) => place + 1));
                expect(its.map(({ isOut }) => isOut)).toEqual(its.map((_, place) => place >= readGoOnOf(leg.round)));
                for (let place = 1; place < its.length; place++) expect(its[place]!.points).toBeLessThanOrEqual(its[place - 1]!.points);
            }
            running = readGoOn(leg.round);
            //  A color says who, from the count to the end.
            expect(paintsOf()).toEqual(paints);
            const points = inOf(room.world).map((truck) => truck.points);
            finalists = inOf(room.world).map(({ seat }) => seat);
            await room.play(5);
            //  Who is out is gone from the land, and nobody is paid.
            expect(onLand(room.world).map(({ seat }) => seat).sort((a, b) => a - b)).toEqual(finalists);
            expect(inOf(room.world).map((truck) => truck.points)).toEqual(points);
        } else {
            //  From nothing: the most is what this one step paid.
            expect(Math.max(...inOf(room.world).map((truck) => truck.points))).toBeLessThan(6);
            //  And who is out keeps its place, of all and at its storm.
            expect(trucksOf(room.world).filter(({ isOut }) => isOut).every(({ place, overall, outAfter }) => place > readGoOnOf(outAfter) && overall > readGoOn(outAfter))).toBe(true);
            if (leg.round === 0) finalists = inOf(room.world).map(({ seat }) => seat);
            await room.play(8);
            const { paid } = roundOf(room.world);
            //  Each storm pays who is at it, and nobody who is out.
            for (const [at, { seats }] of paid.entries())
                for (const seat of seats.filter((each) => each >= 0)) {
                    const truck = trucksOf(room.world).find((each) => each.seat === seat)!;
                    expect([truck.isOut, truck.storm]).toEqual([false, at]);
                }
            expect(onLand(room.world)).toHaveLength(running);
        }
        expect(inOf(room.world).map(({ seat }) => seat)).toEqual(finalists);
        expect(finalists).toHaveLength(running);
        expect(trucksOf(room.world).filter(({ isPerson }) => isPerson)).toHaveLength(count);
        //  Two matches run every second of it. Many pages would hold more than a test has memory for.
        if (leg.kind === LegKind.Round && (count > 2 || Object.keys(other).length > 0)) await skipTo(room, leg.to - 4);
    }

    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Over, { maxSeconds: 100 });
    expect(Math.abs(clockOf(room.world) - readMatchEnd() - royale.endSeconds)).toBeLessThan(0.05);
    const board = inOf(room.world).sort((a, b) => a.place - b.place);
    expect(board.map(({ place }) => place)).toEqual(board.map((_, place) => place + 1));
    expect(roundOf(room.world).winner).toBe(board[0]!.seat);
    expect(board[0]!.points).toBe(Math.max(...board.map((truck) => truck.points)));
    expect(board[0]!.points).toBeGreaterThan(200);
    await room.play(privateBoardSeconds - 0.3);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Over);
    await room.play(0.8);
    //  Everybody stands in the lobby again, with nothing left of the match.
    expect(roundOf(room.world)).toMatchObject({ line: Line.Waiting, phase: RoundPhase.Ready, leg: -1, mode: Mode.Royale });
    expect(trucksOf(room.world)).toHaveLength(count);
    expect(onLand(room.world)).toHaveLength(count);
    expect(trucksOf(room.world).every((truck) => !truck.isOut && truck.points === 0)).toBe(true);
    expect(pages.every((page) => truckOf(page, room.world))).toBe(true);
};
