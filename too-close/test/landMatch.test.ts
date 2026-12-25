// @vitest-environment node
//  Thirty-two trucks on a land with houses in it: nobody is held by a wall. SECONDS=250 plays the whole match and
//  LAND=off plays it as it was with nothing solid, to set the two side by side.
import { afterEach, expect, it, vi } from "vitest";
import { CarTrait } from "../src/car/car";
import { CarMode } from "../src/car/drive";
import { readWall } from "../src/car/walls";
import { StandingTrait } from "../src/round/roundRecord";
import { isHeavyAt, readNear, solids } from "../src/world/solids";
import { clockOf, open, putBack, roundOf, storm } from "./royaleRoom";

vi.mock("../src/car/walls", async (load) => ({ ...(await load<typeof import("../src/car/walls")>()), ...(process.env["LAND"] === "off" && { meetLand: (_: unknown, __: unknown, ___: number, held: number) => ({ isMoved: false, held }) }) }));
vi.mock("../src/bots/steerClear", async (load) => ({ ...(await load<typeof import("../src/bots/steerClear")>()), ...(process.env["LAND"] === "off" && { steerClear: (_: unknown, wanted: unknown) => wanted }) }));
afterEach(putBack);

it("holds no computer driver at a wall in a match", async () => {
    const { room } = await open(["Ada"]);
    await storm(room);
    const held = new Map<number, number>();
    const all = { still: 0, longest: 0, over1: 0, touching: 0, inside: 0, trucks: 0, pace: 0, ground: 0 };
    const lasts = Number(process.env["SECONDS"] ?? 60);
    const paid: number[][] = [];
    let leg = 0;
    const read = () => room.world.query(StandingTrait, CarTrait).map((car) => ({ ...car.get(StandingTrait)!, car: car.get(CarTrait)! })).filter(({ isOut, isPerson }) => !isOut && !isPerson);
    let last = read().map(({ points }) => points);
    for (let step = 0; clockOf(room.world) < lasts; step++) {
        await room.play(0.1);
        const trucks = read();
        const round = roundOf(room.world);
        if (round.leg !== leg) {
            leg = round.leg;
            paid.push(last);
        }
        last = trucks.map(({ points }) => points).sort((a, b) => b - a);
        for (const { seat, car } of trucks) {
            if (car.mode !== CarMode.Ground) {
                held.delete(seat);
                continue;
            }
            const pace = Math.hypot(car.velocity.x, car.velocity.z);
            all.ground++;
            all.pace += pace;
            const near = readNear(car.position.x, car.position.z).filter((at) => isHeavyAt(solids[at]!.prop)).map((at) => readWall({ x: car.position.x, z: car.position.z, yaw: car.yaw }, solids[at]!));
            if (near.some((deep) => deep > -0.1)) all.touching += 0.1;
            if (near.some((deep) => deep > 0.5)) all.inside += 0.1;
            if (pace > 2.5) {
                held.delete(seat);
                continue;
            }
            const since = (held.get(seat) ?? 0) + 0.1;
            held.set(seat, since);
            all.still += 0.1;
            if (near.length > 0) all.longest = Math.max(all.longest, since);
            if (near.length > 0 && Math.abs(since - 1) < 0.05) all.over1++;
        }
    }
    paid.push(last);
    console.log(process.env["LAND"] ?? "on", JSON.stringify({ ...all, pace: all.pace / all.ground }), paid.map((points) => `${points.length}: sum ${points.reduce((a, b) => a + b, 0).toFixed(0)} best ${points[0]?.toFixed(0)} middle ${points[points.length >> 1]?.toFixed(0)}`).join(" | "));
    if (process.env["LAND"] !== "off") {
        expect(all.longest).toBeLessThan(2);
    }
}, 600_000);
