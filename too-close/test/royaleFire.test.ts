// @vitest-environment node
import { afterEach, expect, it } from "vitest";
import { CarMode, makeCarState, restControls, stepCar } from "../src/car/drive";
import { fire, makeTrail, mostPoints, readBurn, readClearOf, readGrowth, readLit, readTrail } from "../src/royale/fire";
import { pickLand, readLegs, readMatchEnd } from "../src/royale/rules";
import { readControlled, readLocalPlayer, sendCommand, setTrait, type World } from "@spawnite/engine/core";
import type { TestPage } from "@spawnite/room/testing";
import { CarTrait, setCarFromRoom } from "../src/car/car";
import { rounds } from "../src/round/rounds";
import { clockOf, inOf, reach, roundOf } from "./royaleRoom";
import { readPaid, StandingTrait } from "../src/round/roundRecord";
import { loneStorm, readJoin, readStorm, makeStormMoment } from "../src/storm/path";

afterEach(() => void (fire.isOn = true));

const land = pickLand(() => 11);
const lit = readLit(land);
const last = (world: World) => roundOf(world).storms.findIndex(({ into }) => into < 0);
const at = (clock: number) => readStorm(land, 0, clock, makeStormMoment());

it("lights the last storm as the last two become one, and no other", () => {
    expect(lit).toBe(readJoin(land, 2));
    expect(lit).toBeGreaterThan(readLegs()[3]!.from);
    expect(readTrail(land, lit - 0.1, makeTrail()).count).toBe(0);
    expect(readTrail(land, lit + 0.1, makeTrail()).count).toBeGreaterThan(1);
    expect(readLit({ seed: 7, storms: [loneStorm] })).toBe(Infinity);
    fire.isOn = false;
    expect(readTrail(land, 200, makeTrail()).count).toBe(0);
});

it("begins under the storm's own middle", () => {
    for (const clock of [lit + 3, 200, readMatchEnd() - 1]) {
        const { count, x, z, age } = readTrail(land, clock, makeTrail());
        const foot = at(clock);
        expect(Math.hypot(x[count - 1]! - foot.x, z[count - 1]! - foot.z)).toBeLessThan(0.01);
        expect(age[count - 1]).toBeCloseTo(0);
    }
});

it("burns a spot from under the foot until 6 seconds after it, as wide as it says", () => {
    const { x, z, vx, vz } = at(200);
    const pace = Math.hypot(vx, vz);
    const beside = (clock: number, off: number) => readBurn(readTrail(land, clock, makeTrail()), x - (vz / pace) * off, z + (vx / pace) * off);
    //  Round at both ends: a spot catches as the round end of the strip comes to it.
    const round = fire.half / pace;
    const edges = [200 + fire.catches - round, 200 + fire.ends + round];
    expect(edges.map((clock) => [-0.1, 0.1].map((by) => beside(clock + by, 0) >= 0))).toEqual([[false, true], [true, false]]);
    for (const side of [-1, 1]) expect([8.6, 9.4].map((off) => beside(204, off * side) >= 0)).toEqual([true, false]);
    for (let clock = lit; clock < readMatchEnd(); clock += 0.37) expect(readTrail(land, clock, makeTrail()).count).toBeLessThanOrEqual(mostPoints);
});

it("grows a storm once at each join, and only the ones that go on", () => {
    expect([0, readJoin(land, 1), readJoin(land, 1) + 2.5, lit, lit + 2.5].map((clock) => readGrowth(land, 0, clock))).toEqual([0, 0, 1, 1, 2]);
    expect([readGrowth(land, 2, readMatchEnd()), readGrowth(land, 1, readMatchEnd())]).toEqual([1, 0]);
});

it("slows a truck in the strip, and leaves one beside it as fast as it was", () => {
    const run = (off: number, isLit: boolean, throttle = 1) => {
        const { x, z, vx, vz } = at(200);
        const pace = Math.hypot(vx, vz);
        const car = makeCarState(x - (vz / pace) * off, z + (vx / pace) * off, Math.atan2(-vx, -vz));
        car.velocity.set((vx / pace) * 24, 0, (vz / pace) * 24);
        for (let tick = 0; tick < 60; tick++) {
            const stormSeconds = 203 + tick / 60;
            const trail = isLit ? readTrail(land, stormSeconds, makeTrail()) : undefined;
            stepCar(car, { ...restControls, throttle }, { now: stormSeconds, plan: land, stormSeconds, isHeld: false, ...(trail ? { trail } : {}) }, 1 / 60);
        }
        expect(car.mode).not.toBe(CarMode.Lifted);
        return Math.hypot(car.velocity.x, car.velocity.z);
    };
    expect(run(0, true)).toBeLessThan(fire.topSpeed + 2);
    //  Letting go of the gas is no way through.
    expect(run(0, true, 0)).toBeLessThan(fire.topSpeed + 2);
    expect(run(0, false)).toBeGreaterThan(20);
    expect(run(40, true)).toBe(run(40, false));
});

it("tells a driver how far round it has to sit", () => {
    expect(readClearOf(makeTrail(), 30)).toBe(0);
    const clear = readClearOf(readTrail(land, 200, makeTrail()), 30);
    expect(Math.sin(clear) * 30).toBeGreaterThan(fire.half);
    expect(clear).toBeLessThan(0.8);
});

it("pays nobody in the strip, in the room, whoever is closest", async () => {
    const { room } = await reach(178, ["Ada"]);
    const [paidThere, stoodThere] = [new Set<number>(), new Set<number>()];
    //  Until a few trucks have been in it: a whole round of 32 takes too long on a busy machine.
    for (let slice = 0; slice < 400 && stoodThere.size < 3; slice++) {
        await room.play(0.1);
        const trail = readTrail(roundOf(room.world), clockOf(room.world), makeTrail());
        const paid = readPaid(roundOf(room.world), 0);
        room.world.query(StandingTrait, CarTrait).forEach((entity) => {
            const { seat, isOut } = entity.get(StandingTrait)!;
            const { x, z } = entity.get(CarTrait)!.position;
            //  A step's way inside its edge, on every side.
            fire.half -= 0.6;
            const burned = readBurn(trail, x, z);
            fire.half += 0.6;
            if (isOut || burned < 0.1) return;
            stoodThere.add(seat);
            if (paid.includes(seat)) paidThere.add(seat);
        });
    }
    expect(inOf(room.world).length).toBeGreaterThan(1);
    expect(stoodThere.size).toBeGreaterThan(0);
    expect([...paidThere]).toEqual([]);
}, 60_000);

it("slows and unpays a phone's truck in the strip like a computer's", async () => {
    const { room, pages } = await reach(200, ["Ada", "Bea"], true);
    const [ada, bea] = pages;
    await room.playUntil(sendCommand(bea!.world, rounds.commands.device, { isPhone: true }));
    const cars = pages.map((page) => readControlled(room.world, page.player, CarTrait)[0]!);
    //  Side by side in the middle of it, along the storm's way, with nobody else in.
    await room.runAuthoritativeSystem((step) => {
        room.world.query(StandingTrait, CarTrait).forEach((entity) => setTrait(step, entity, StandingTrait, { isOut: !cars.includes(entity) }));
        const { x, z, vx, vz } = readStorm(roundOf(room.world), last(room.world), clockOf(room.world) - 2.6, makeStormMoment());
        const pace = Math.hypot(vx, vz);
        for (const [index, car] of cars.entries()) {
            const off = index === 0 ? -4 : 4;
            const state = makeCarState(x - (vz / pace) * off, z + (vx / pace) * off, Math.atan2(-vx, -vz));
            state.velocity.set((vx / pace) * 27, 0, (vz / pace) * 27);
            setCarFromRoom(step, car, state);
        }
    });
    const paid = [0, 0];
    for (let slice = 0; slice < 9; slice++) {
        await room.play(0.05);
        const trail = readTrail(roundOf(room.world), clockOf(room.world), makeTrail());
        for (const [index, car] of cars.entries()) {
            expect(readBurn(trail, car.get(CarTrait)!.position.x, car.get(CarTrait)!.position.z)).toBeGreaterThanOrEqual(0);
            if (slice > 0 && readPaid(roundOf(room.world), last(room.world)).includes(car.get(StandingTrait)!.seat)) paid[index]!++;
        }
    }
    const paceOf = (world: World, page: TestPage) => {
        const { x, z } = readControlled(world, world === page.world ? readLocalPlayer(world)! : page.player, CarTrait)[0]!.get(CarTrait)!.velocity;
        return Math.hypot(x, z);
    };
    const [computer, phone] = pages.map((page) => paceOf(room.world, page));
    expect(Math.abs(computer! - phone!)).toBeLessThan(1.5);
    //  Both went in at 27.
    expect(phone).toBeLessThan(24);
    expect(paid).toEqual([0, 0]);
    //  Each page drove its own truck by the same rule.
    for (const page of [ada!, bea!]) expect(Math.abs(paceOf(page.world, page) - paceOf(room.world, page))).toBeLessThan(1.5);
}, 60_000);
