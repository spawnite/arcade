import { describe, expect, it } from "vitest";
import { roam, roaming } from "../src/bots/roam";
import { readTemper, restMind, type Mind, type SeenCar } from "../src/bots/think";
import { makeBody, partBodies } from "../src/car/bodies";
import { CarMode, makeCarState, stepCar, type CarState } from "../src/car/drive";
import { props } from "../src/world/props";
import { readStart } from "../src/royale/start";
import { royale } from "../src/royale/numbers";

const everySecond = 60;
const nobody = { seed: 1, storms: [] };
const look = (cars: readonly CarState[], isPerson: (seat: number) => boolean): SeenCar[] =>
    cars.map((car, seat) => ({ x: car.position.x, z: car.position.z, vx: car.velocity.x, vz: car.velocity.z, yaw: car.yaw, mode: car.mode, seat, slamAt: car.slamAt, slamSide: car.slamSide, shovedAt: car.shovedAt, shovedBy: car.shovedBy, isPerson: isPerson(seat) }));

/** Everybody drives about for that long, the first of them standing still as a person who looks on. Moved by a
 *  millimetre, the trucks drive another way altogether. */
function drive(seconds: number, moved: number) {
    const count = royale.storms[0]! * royale.onAStorm;
    const cars = Array.from({ length: count }, (_, seat) => {
        const { x, z, yaw } = readStart(Math.floor(seat / royale.onAStorm), seat % royale.onAStorm);
        return makeCarState(x + Math.sin(moved * 7 + seat) * 0.001 * Math.sign(moved), z, yaw);
    });
    const minds = cars.map((_, seat): Mind => ({ ...restMind, ...readTemper(seat % 8), lane: seat % 8 }));
    const told = { far: 0, slams: 0, horns: 0, still: cars.map(() => 0), fast: 0, looks: 0, atPerson: 0 };
    const bodies = cars.map(() => makeBody());
    for (let tick = 1; tick <= seconds * everySecond; tick++) {
        const now = 50 + tick / everySecond;
        const seen = look(cars, (seat) => seat === 0);
        for (const [seat, car] of cars.entries()) {
            const before = car.slamAt;
            const wanted = seat === 0 ? { throttle: 0, steer: 0, drift: false, boost: false, slamLeft: false, slamRight: false, horn: false } : roam(minds[seat]!, car, seat, seen, now);
            stepCar(car, wanted, { now, plan: nobody, stormSeconds: -1, isHeld: false }, 1 / everySecond);
            if (car.slamAt !== before) told.slams++;
            if (wanted.horn) told.horns++;
        }
        for (const [index, car] of cars.entries()) Object.assign(bodies[index]!, { x: car.position.x, y: car.position.y, z: car.position.z, vx: car.velocity.x, vy: car.velocity.y, vz: car.velocity.z, yaw: car.yaw, yawRate: car.yawRate, mode: car.mode, leans: car.leans, isGhost: false });
        partBodies(bodies, bodies.length, 1 / everySecond);
        for (const [index, car] of cars.entries()) {
            const { x, z, vx, vz, yawRate } = bodies[index]!;
            Object.assign(car.position, { x, z });
            Object.assign(car.velocity, { x: vx, z: vz });
            car.yawRate = yawRate;
            if (index === 0) continue;
            told.far = Math.max(told.far, Math.hypot(x, z));
            const pace = Math.hypot(vx, vz);
            if (pace < 2 && car.mode === CarMode.Ground) told.still[index]!++;
            if (pace > 15) told.fast++;
            told.looks++;
        }
    }
    return told;
}

describe("computer drivers while a match fills", () => {
    describe.each([0, 1, 2, 5])("from start %i", (moved) => {
        const told = drive(45, moved);

        it("stay round the crossroads", () => {
            expect(told.far).toBeLessThan(roaming.within + 30);
        });

        it("drive about, and none of them stands", () => {
            expect(told.fast / told.looks).toBeGreaterThan(0.4);
            expect(Math.max(...told.still) / everySecond).toBeLessThan(8);
        });

        it("shove each other now and then, and use the horn", () => {
            expect(told.slams).toBeGreaterThan(8);
            expect(told.slams).toBeLessThan(120);
            expect(told.horns).toBeGreaterThan(2);
            expect(told.horns).toBeLessThan(40);
        });
    });

    it("head for places that are clear", () => {
        for (let seat = 1; seat < 32; seat++)
            for (let turn = 0; turn < 8; turn++) {
                const { x, z } = roaming.pickSpot(seat, 50 + turn * 5.3);
                expect(Math.hypot(x, z)).toBeLessThanOrEqual(roaming.within);
                expect(props.some((prop) => Math.hypot(prop.x - x, prop.z - z) < prop.reach + 2)).toBe(false);
            }
    });

    it("leave alone whoever was just thrown", () => {
        const me = makeCarState(0, 0, 0);
        const seen = look([me, makeCarState(3, 0, 0)], (seat) => seat === 1);
        const slams = (shovedAt: number) => {
            const mind: Mind = { ...restMind, nextSlamAt: 0, rival: 1, thinkAt: 104, side: -1 };
            const wanted = roam(mind, me, 0, [seen[0]!, { ...seen[1]!, shovedAt }], 100);
            return wanted.slamLeft || wanted.slamRight;
        };
        expect(slams(-1)).toBe(true);
        expect(slams(96)).toBe(false);
    });
});
