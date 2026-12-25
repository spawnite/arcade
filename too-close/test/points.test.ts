import { expect, it } from "vitest";
import { CarMode } from "../src/car/drive";
import { RoundPhase, stormSeconds } from "../src/round/roundRecord";
import { shown, stepPoints, type ShownCar } from "../src/views/scene";

const step = 1 / 60;

/** A car the page has a step nearer than the room does, so its points run as fast as they may.
 *  That word comes 0.1 s late, up to the storm's end and on. */
it.each([["paid to the end", 99], ["passed just before it", 0.05], ["passed 3 s before it", 3]])("never takes a point back from a car %s, and never shows one the room did not give", (_, losesBefore) => {
    const car = { seat: 0, mode: CarMode.Ground, isTumbling: false, distance: 20, share: 1, told: 0, points: 0, reading: 0, run: 0, wasPaid: false } as ShownCar;
    Object.assign(shown, { cars: [car], leaders: [0], phase: RoundPhase.Storm });
    let most = 0;
    for (let clock = stormSeconds - 4; clock < stormSeconds + 1; clock += step) {
        const heard = Math.min(clock, stormSeconds) - 0.1;
        const paidUntil = losesBefore > 1 ? stormSeconds : stormSeconds - losesBefore - 0.1;
        shown.stormClock = clock;
        shown.phase = clock >= stormSeconds ? RoundPhase.Over : RoundPhase.Storm;
        car.share = heard < paidUntil && shown.phase === RoundPhase.Storm ? 1 : 0;
        car.told = 5000 + 100 * Math.min(shown.phase === RoundPhase.Over ? stormSeconds : heard, paidUntil);
        stepPoints(step);
        expect(car.points).toBeGreaterThanOrEqual(most);
        expect(car.points).toBeLessThanOrEqual(car.told);
        most = car.points;
    }
    //  And the board says what the room does.
    expect(car.points).toBeCloseTo(car.told, 5);
});
