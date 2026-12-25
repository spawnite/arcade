// @vitest-environment node
import { readControlled, readGameSeconds, setTrait } from "@spawnite/engine/core";
import { expect, it } from "vitest";
import { makeBody, partBodies } from "../src/car/bodies";
import { CarTrait, resetCar, setCarFromRoom } from "../src/car/car";
import { CarMode, slam } from "../src/car/drive";
import { StandingTrait } from "../src/round/roundRecord";
import { reach, skipTo } from "./royaleRoom";

it("lets a truck that is out through one that is in, and keeps two of a kind apart", () => {
    const meet = (one: boolean, other: boolean) => {
        const bodies = [{ ...makeBody(), z: 1, vz: -20, isGhost: one }, { ...makeBody(), isGhost: other }];
        partBodies(bodies, 2, 1 / 60);
        return bodies.map(({ x, z, vz }) => [x, z, vz]);
    };
    for (const [one, other] of [[true, false], [false, true]] as const) expect(meet(one, other)).toEqual([[0, 1, -20], [0, 0, 0]]);
    for (const kind of [true, false]) expect(meet(kind, kind)[0]).not.toEqual([0, 1, -20]);
});

it("lets no lunge of a truck that is out move one that is in, nor the other way", async () => {
    const { room, pages } = await reach(90.2, ["Ada", "Bea"]);
    const [ada, bea] = pages.map((page) => readControlled(room.world, page.player, CarTrait)[0]!);
    const { x, z } = { ...bea!.get(CarTrait)!.position };
    /** Ada lunges to her right, at Bea beside her. Says how far Bea went, and whether she was hit. */
    const lunge = async (isAdaOut: boolean, isBeaOut: boolean) => {
        //  Just after the cut: who is out is on the land for two seconds more.
        await skipTo(room, 90.2);
        await room.runAuthoritativeSystem((step) => {
            for (const [car, isOut, at] of [[ada!, isAdaOut, x - 2.6], [bea!, isBeaOut, x]] as const) {
                setTrait(step, car, StandingTrait, { isOut });
                resetCar(step, car, { x: at, z, yaw: 0 });
            }
            setCarFromRoom(step, ada!, { slamAt: readGameSeconds(step), slamSide: 1, slamLanded: false });
        });
        await room.play(slam.windUp + slam.lunge + 0.1);
        const { position, shovedAt } = bea!.get(CarTrait)!;
        return { far: Math.hypot(position.x - x, position.z - z), isHit: shovedAt > 0 };
    };
    for (const [isAdaOut, isBeaOut] of [[true, false], [false, true]] as const) {
        const { far, isHit } = await lunge(isAdaOut, isBeaOut);
        expect([isHit, far < 0.05]).toEqual([false, true]);
    }
    for (const isOut of [true, false]) expect((await lunge(isOut, isOut)).isHit).toBe(true);
}, 120_000);
