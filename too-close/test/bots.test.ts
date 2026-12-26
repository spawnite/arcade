import { expect, it } from "vitest";
import { readOpeningGap } from "../src/bots/bots";
import { goRests, readHunted, readLonely, restMind, think, type SeenCar } from "../src/bots/think";
import { CarMode, makeCarState, slam } from "../src/car/drive";
import { Mode, RoundPhase } from "../src/round/roundRecord";
import { readLegAt } from "../src/royale/rules";
import { makeStormMoment } from "../src/storm/path";

const car = (seat: number, points: number, mode: number = CarMode.Ground): SeenCar => ({
    seat,
    points,
    mode,
    x: seat * 10,
    z: 0,
    vx: 0,
    vz: 0,
    yaw: 0,
    slamAt: -1,
    slamSide: 0,
    shovedAt: -1,
    shovedBy: -1,
});
const pack = [900, 400, 300, 200, 100, 50, 20, 10].map((points, seat) => car(seat, points));
/** The seats that go for the first car at `now`. */
const readHunters = (seen: SeenCar[], now = 100) =>
    seen.filter(({ seat }) => readHunted(seat, seen, now)?.seat === 0).map(({ seat }) => seat);

it("sends the nearest driver alone for the first car", () => {
    expect(readHunters(pack)).toEqual([1]);
});

it("sends the next one once a driver has swung, and the same one through its lean", () => {
    const swung = (age: number) => pack.map((each) => (each.seat === 1 ? { ...each, slamAt: 100 - age } : each));
    expect(readHunters(swung(slam.windUp / 2))).toEqual([1]);
    expect(readHunters(swung(slam.windUp + 1))).toEqual([2]);
    expect(readHunters(swung(goRests + 1))).toEqual([1]);
});

it("never waits for a person to go", () => {
    expect(readHunters(pack.map((each) => (each.seat === 1 ? { ...each, isPerson: true } : each)))).toEqual([2]);
});

it("leaves the first car alone while the storm has it, and everyone before the first point", () => {
    expect(readHunters([car(0, 900, CarMode.Lifted), ...pack.slice(1)])).toEqual([]);
    expect(readHunters(pack.map(({ seat }) => car(seat, 0)))).toEqual([]);
});

it("finds the nearest person in the chase with no car near", () => {
    const storm = { x: 0, z: 0 };
    const at = (seat: number, x: number, z: number, isPerson: boolean, mode: number = CarMode.Ground) => ({ ...car(seat, 0, mode), x, z, isPerson });
    const alone = at(0, 30, 0, true);
    expect(readLonely(-60, 0, [alone, at(1, -60, 0, false)], storm)?.seat).toBe(0);
    expect(readLonely(-60, 0, [alone, at(1, 30, 12, false)], storm)).toBeUndefined();
    //  A car the storm has is no company.
    expect(readLonely(-60, 0, [alone, at(1, 30, 12, false, CarMode.Lifted)], storm)?.seat).toBe(0);
    //  A driver alone, a person far from the chase and one in the air are left.
    expect(readLonely(-60, 0, [at(0, 30, 0, false), at(1, 300, 0, true), at(2, 0, 30, true, CarMode.Lifted)], storm)).toBeUndefined();
    expect(readLonely(0, -50, [alone, at(1, 0, -35, true)], storm)?.seat).toBe(1);
});

it("gives only computer trucks more room in the first round of a battle royale", () => {
    const first = { mode: Mode.Royale, phase: RoundPhase.Storm, leg: readLegAt(30) };
    expect(readOpeningGap(first, false)).toBeGreaterThan(0);
    // A computer may be covering a person's truck while the page loads.
    expect(readOpeningGap(first, true)).toBe(0);
    expect(readOpeningGap({ ...first, mode: Mode.Chase }, false)).toBe(0);
    expect(readOpeningGap({ ...first, phase: RoundPhase.Ready }, false)).toBe(0);
    for (const clock of [90, 120, 177, 210]) {
        expect(readOpeningGap({ ...first, leg: readLegAt(clock) }, false)).toBe(0);
    }
});

it("eases off when the truck is already following at its usual distance", () => {
    const storm = { ...makeStormMoment(), vz: -14 };
    const truck = makeCarState(0, restMind.nerveNow, 0);
    truck.velocity.z = storm.vz;
    const throttle = (gap: number) =>
        think({ ...restMind, lane: 3, thinkAt: 10 }, truck, 0, [], [storm], -1, true, 1, [], 0, 1, gap).throttle;
    expect(throttle(0)).toBeGreaterThan(0);
    expect(throttle(6)).toBeLessThanOrEqual(0);
});
