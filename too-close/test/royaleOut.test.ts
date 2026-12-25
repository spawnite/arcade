// @vitest-environment node
import { readControlled, readLocalPlayer, sendCommand, setTrait, type World } from "@spawnite/engine/core";
import type { TestPage, TestRoom } from "@spawnite/room/testing";
import { afterEach, expect, it } from "vitest";
import { CarTrait } from "../src/car/car";
import { Line, RoundPhase, StandingTrait } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";
import { royale } from "../src/royale/numbers";
import { readMatchView, readWatchable, type Listed } from "../src/royale/page";
import { isDoneOf } from "../src/royale/seats";
import { closesFor, takenFor } from "../src/views/camera/moment";
import { clockOf, inOf, onLand, putBack, reach, roundOf, skipTo, trucksOf, truckOf } from "./royaleRoom";

afterEach(putBack);

/** Sets points so that Ada goes on as the best of all and Bea is the last. */
const settle = (room: TestRoom, pages: readonly TestPage[]) =>
    room.runAuthoritativeSystem((step) => {
        for (const [index, page] of pages.entries()) setTrait(step, readControlled(step.world, page.player, StandingTrait)[0]!, StandingTrait, { points: index === 0 ? 90_000 : 0, scoredAt: 1e6 });
    });
const carOf = (page: TestPage, world: World = page.world) => readControlled(world, world === page.world ? readLocalPlayer(world)! : page.player, CarTrait)[0];

it("takes the truck that is out off the land, says its places at once, and gives it back in the lobby", async () => {
    const { room, pages } = await reach(80, ["Ada", "Bea"]);
    const [ada, bea] = pages as [TestPage, TestPage];
    await settle(room, pages);
    await skipTo(room, 89.95);
    await room.play(0.2);
    //  Said in the step of the cut, on Bea's own page too.
    const out = truckOf(bea, room.world)!;
    expect(out).toMatchObject({ isOut: true, outAfter: 0, party: 0 });
    expect(out.place).toBeGreaterThan(4);
    expect(out.overall).toBeGreaterThan(16);
    expect(new Set(trucksOf(room.world).map(({ overall }) => overall)).size).toBe(32);
    expect(inOf(room.world).every(({ overall }) => overall <= 16)).toBe(true);
    expect(truckOf(ada, room.world)).toMatchObject({ isOut: false, overall: 1, place: 1 });
    const mine = trucksOf(room.world);
    expect(readMatchView(roundOf(room.world), mine, out.seat, clockOf(room.world)).out).toEqual({ overall: out.overall, trucks: 32, place: out.place, goOn: 4 });
    expect(readMatchView(roundOf(room.world), mine, truckOf(ada, room.world)!.seat, clockOf(room.world)).out).toBeUndefined();
    expect([isDoneOf(room.world, ada.player), isDoneOf(room.world, bea.player)]).toEqual([false, true]);
    //  Its storm takes it, and then it is gone, on every page.
    expect(onLand(room.world)).toHaveLength(32);
    expect(carOf(bea, room.world)!.get(CarTrait)!.mode).toBe(1);
    expect(carOf(bea)).toBeDefined();
    //  For as long as the picture stays with it, it flies.
    expect(takenFor).toBeGreaterThan(2.5);
    const seen = takenFor + closesFor + 0.2;
    await room.play(seen);
    expect(onLand(room.world)).toHaveLength(32);
    expect(carOf(bea, room.world)!.get(CarTrait)!.mode).toBe(1);
    await room.play(royale.goneAfter + 0.3 - seen);
    expect(onLand(room.world)).toHaveLength(16);
    expect([carOf(bea, room.world), carOf(bea)]).toEqual([undefined, undefined]);
    for (const page of pages) {
        expect(page.world.query(StandingTrait, CarTrait)).toHaveLength(16);
        expect(page.world.query(StandingTrait)).toHaveLength(32);
    }
    expect(readWatchable(roundOf(room.world), trucksOf(room.world), out.seat, clockOf(room.world))[0]).toBe(truckOf(ada, room.world)!.seat);
    await skipTo(room, 101.9);
    await room.play(3);
    expect(truckOf(bea, room.world)).toMatchObject({ isOut: true, place: out.place, overall: out.overall });
    expect(onLand(room.world)).toHaveLength(16);
    //  Ada leaves, and Bea wants the next match: it starts, with her truck in it.
    await ada.leave();
    await room.play(0.3);
    expect(await room.playUntil(sendCommand(bea.world, rounds.commands.ready, { isOn: true, isLobby: false }))).toMatchObject({ status: "accepted" });
    await room.play(1);
    expect(roundOf(room.world)).toMatchObject({ leg: 0, line: Line.Off, phase: RoundPhase.Ready });
    expect(truckOf(bea, room.world)).toMatchObject({ isOut: false, place: 0, overall: 0, paint: out.paint, body: out.body });
    expect(onLand(room.world)).toHaveLength(32);
    //  And it drives.
    const from = { ...carOf(bea, room.world)!.get(CarTrait)!.position };
    expect(carOf(bea)!.get(CarTrait)!.position.distanceTo(from as never)).toBeLessThan(0.5);
}, 240_000);

it("lets somebody who comes too late watch, with no truck", async () => {
    const { room } = await reach(110, ["Ada"]);
    const cleo = await room.joinPage({ name: "Cleo" });
    await room.play(1);
    expect(truckOf(cleo, room.world)).toMatchObject({ isOut: true, outAfter: -1, overall: 0, isPerson: true });
    expect(carOf(cleo, room.world)).toBeUndefined();
    expect(isDoneOf(room.world, cleo.player)).toBe(true);
    expect(onLand(room.world)).toHaveLength(16);
}, 120_000);

it("has the one of a check's name go on whatever its points", async () => {
    process.env["TAKE_THROUGH"] = "Bea";
    try {
        const { room, pages } = await reach(80, ["Ada", "Bea"]);
        await settle(room, pages);
        await skipTo(room, 89.95);
        await room.play(0.2);
        expect(truckOf(pages[1]!, room.world)).toMatchObject({ isOut: false, place: 1, points: 0 });
        expect(inOf(room.world)).toHaveLength(16);
    } finally {
        delete process.env["TAKE_THROUGH"];
    }
}, 120_000);

it("has one watch friends first, then up from the own place at the own storm, then who stood nearest", () => {
    const at = (seat: number, own: number, overall: number, more: Partial<Listed> = {}): Listed => ({ seat, own, storm: own, overall, points: 0, distance: 0, scoredAt: 0, isOut: false, place: 0, outAfter: -1, party: -1, ...more });
    const storms = [{ into: -1 }, { into: 0, joinsAt: 85 }, { into: 0, joinsAt: 172 }, { into: 2, joinsAt: 85 }].map((row) => ({ x: 0, z: 0, reach: 1, from: 0, joinsAt: 0, ...row }));
    const me = at(5, 0, 19, { isOut: true, outAfter: 0, party: 2 });
    const trucks = [me, at(0, 0, 3), at(1, 0, 14), at(2, 1, 15), at(3, 2, 16), at(4, 3, 1, { party: 2 }), at(6, 0, 20, { isOut: true, outAfter: 0 })];
    expect(readWatchable({ storms }, trucks, 5, 95)).toEqual([4, 1, 0, 3, 2]);
    //  With no truck of this match: the best first.
    expect(readWatchable({ storms }, trucks, 99, 95)).toHaveLength(5);
    expect(readWatchable({ storms }, [me], 5, 95)).toEqual([]);
});
