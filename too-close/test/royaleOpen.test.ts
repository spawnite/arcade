// @vitest-environment node
import { setTrait, readControlled } from "@spawnite/engine/core";
import type { TestPage, TestRoom } from "@spawnite/room/testing";
import { afterEach, expect, it } from "vitest";
import { CarTrait, resetCar } from "../src/car/car";
import { StandingTrait } from "../src/round/roundRecord";
import { royale } from "../src/royale/numbers";
import { makeStormMoment, readStorm } from "../src/storm/path";
import { LegKind, readLegs, readStormOf } from "../src/royale/rules";
import { clockOf, inOf, open, putBack, reach, roundOf, skipTo, storm, trucksOf, truckOf } from "./royaleRoom";

afterEach(putBack);

const firstCut = readLegs().find(({ kind }) => kind === LegKind.Cut)!;
const stormAt = (room: TestRoom, index: number) => readStorm(roundOf(room.world), index, clockOf(room.world), makeStormMoment());
/** Sets a page's truck down there, facing north. */
const put = (room: TestRoom, page: TestPage, x: number, z: number) =>
    room.runAuthoritativeSystem((step) => resetCar(step, readControlled(step.world, page.player, CarTrait)[0]!, { x, z, yaw: 0 }));
const farOf = (room: TestRoom, page: TestPage) => {
    const { x, z } = readControlled(room.world, page.player, CarTrait)[0]!.get(CarTrait)!.position;
    return Math.min(...roundOf(room.world).storms.map((_, index) => stormAt(room, index)).filter(({ isUp }) => isUp).map((each) => Math.hypot(each.x - x, each.z - z)));
};

it("pays a truck at its own storm alone, and lets it take no place at another", async () => {
    const { room, pages } = await reach(30, ["Ada"]);
    const { own } = truckOf(pages[0]!, room.world)!;
    for (const there of [0, 1, 2, 3]) {
        const { x, z } = stormAt(room, there);
        //  Closer than anybody dares, and out of its reach.
        await put(room, pages[0]!, x + 25, z);
        const { points } = truckOf(pages[0]!, room.world)!;
        await room.play(0.1);
        const now = truckOf(pages[0]!, room.world)!;
        expect(now).toMatchObject({ own, storm: own });
        if (there === own) expect(now.points).toBeGreaterThan(points);
        else {
            expect(now.points).toBe(points);
            expect(roundOf(room.world).paid[there]!.seats).not.toContain(now.seat);
            expect(now.distance).toBeGreaterThan(100);
        }
    }
}, 120_000);

it("sends every computer driver to its own storm, and to the one that becomes", async () => {
    const { room } = await reach(1, ["Ada"]);
    //  They drive there, and nobody is set down.
    await room.play(18);
    const farOff = () => inOf(room.world).filter(({ isPerson, distance }) => !isPerson && distance > 120).length;
    expect(inOf(room.world).every(({ own, storm: on }) => own === on)).toBe(true);
    expect(farOff()).toBeLessThan(6);
    await skipTo(room, firstCut.from - 0.1);
    await room.play(16);
    const { storms } = roundOf(room.world);
    expect(inOf(room.world).map(({ storm: on }) => on)).toEqual(inOf(room.world).map(({ own }) => readStormOf(storms, own, 1)));
    //  Eight at each again.
    expect([0, 2].map((on) => inOf(room.world).filter((truck) => truck.storm === on).length)).toEqual([8, 8]);
}, 120_000);

it("pays a truck at whatever storm it drives to, where any pays", async () => {
    royale.pays = "any";
    const { room, pages } = await reach(30, ["Ada"]);
    const first = truckOf(pages[0]!, room.world)!;
    for (const other of [0, 1, 2, 3].filter((index) => index !== first.storm)) {
        const { x, z } = stormAt(room, other);
        const { points } = truckOf(pages[0]!, room.world)!;
        //  Among the three closest, and out of its reach.
        await put(room, pages[0]!, x + 32, z);
        await room.play(0.1);
        const now = truckOf(pages[0]!, room.world)!;
        expect(now.storm).toBe(other);
        expect(now.points).toBeGreaterThan(points);
    }
}, 120_000);

it("sets a truck that goes on back beside its storm before the next round, and brings none back that is out", async () => {
    const { room, pages } = await reach(60, ["Ada", "Bea"]);
    const [ada, bea] = pages as [TestPage, TestPage];
    //  Ada goes on, and Bea does not.
    await room.runAuthoritativeSystem((step) => {
        for (const [index, page] of pages.entries()) setTrait(step, readControlled(step.world, page.player, StandingTrait)[0]!, StandingTrait, { points: index === 0 ? 1e5 : 0 });
    });
    await skipTo(room, firstCut.from - 0.1);
    await room.play(0.3);
    await skipTo(room, firstCut.to - 3.5);
    await room.play(0.1);
    const { x, z } = stormAt(room, 0);
    await put(room, ada, x > 0 ? -540 : 540, z > 0 ? -540 : 540);
    expect(farOf(room, ada)).toBeGreaterThan(royale.farthest);
    await room.play(1.5);
    expect(pages.map((page) => truckOf(page, room.world)!.isOut)).toEqual([false, true]);
    expect(farOf(room, ada)).toBeLessThan(royale.farthest);
    expect(readControlled(room.world, bea.player, CarTrait)).toHaveLength(0);
}, 120_000);

it("gives a person's paint to no computer driver, of any storm", async () => {
    const { room, pages } = await open(Array.from({ length: 8 }, (_, index) => (index === 0 ? "Ada" : `P${index}`)));
    await storm(room);
    const all = trucksOf(room.world);
    for (const page of pages) expect(all.filter(({ paint }) => paint === truckOf(page, room.world)!.paint)).toHaveLength(1);
    const late = await room.joinPage({ name: "Cleo" });
    await room.play(0.5);
    const { paint } = truckOf(late, room.world)!;
    expect(trucksOf(room.world).filter((each) => each.paint === paint)).toHaveLength(1);
}, 120_000);
