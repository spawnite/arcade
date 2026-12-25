// @vitest-environment node
import { readControlled, readGameSeconds } from "@spawnite/engine/core";
import { afterEach, expect, it } from "vitest";
import { CarTrait, resetCar, setCarFromRoom } from "../src/car/car";
import { readGone, readLandRound, readTick } from "../src/car/gone";
import { StandingTrait } from "../src/round/roundRecord";
import { halfLong } from "../src/car/bodies";
import { PropKind, props } from "../src/world/props";
import { putBack, reach, roundOf } from "./royaleRoom";

afterEach(putBack);

it("breaks a barn on the driver's own page and in the room at one tick, and tells who comes late", async () => {
    const { room, pages } = await reach(12, ["Ada", "Bea"]);
    const ada = pages[0]!;
    const [car] = readControlled(room.world, ada.player, CarTrait);
    const index = props.findIndex((prop) => prop.kind === PropKind.Barn && Math.hypot(prop.x, prop.z) > 420);
    const { x, z } = props[index]!;
    await room.runAuthoritativeSystem((step) => {
        resetCar(step, car!, { x, z: z + 7.7 * props[index]!.size + halfLong + 14, yaw: 0 });
        setCarFromRoom(step, car!, { velocity: car!.get(CarTrait)!.velocity.clone().set(0, 0, -28) });
    });
    await room.play(1.5);
    const { key, clock } = readLandRound(roundOf(room.world), readGameSeconds(room.world))!;
    const told = readGone(room.world, key)!.readAt(index);
    expect(told).toBeGreaterThan(0);
    expect(told).toBeLessThan(readTick(clock));
    expect(readGone(pages[1]!.world, key)!.readAt(index)).toBe(told);
    //  Her own page drives on where the room has her: no wall there that is gone here.
    const { seat } = car!.get(StandingTrait)!;
    const own = ada.world.query(CarTrait, StandingTrait).find((each) => each.get(StandingTrait)!.seat === seat)!;
    expect(own.get(CarTrait)!.position.distanceTo(car!.get(CarTrait)!.position)).toBeLessThan(6);
    const [late] = await room.joinPages([{ name: "Cat" }]);
    await room.play(0.5);
    expect(readGone(late!.world, key)!.readAt(index)).toBe(told);
}, 180_000);

it("keeps what is broken while a match fills apart from the match", () => {
    expect(readLandRound({ phase: "warm", phaseAt: 40, startedAt: 700 }, 52)).toEqual({ key: 40, clock: 12, hasStorms: false });
    expect(readLandRound({ phase: "storm", phaseAt: 60, startedAt: 60 }, 63)).toEqual({ key: 60, clock: 3, hasStorms: true });
    expect(readLandRound({ phase: "ready", phaseAt: 57, startedAt: 60 }, 58)).toBeUndefined();
});
