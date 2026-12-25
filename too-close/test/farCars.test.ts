import { expect, it } from "vitest";
import { CarMode } from "../src/car/drive";
import { mayRest, readRaise, shareRaise, springs } from "../src/views/car/farCars";

const driving = { isMine: false, isOut: false, isBoosting: false, isTumbling: false, mode: CarMode.Ground, above: 0, shovedAge: 9, blowAge: 9, struckAge: 9, slamAge: 9, landedAge: 9, wallAge: 9 };
const far = 80 ** 2;

it("carries a truck on that is far off and only drives, for a few pictures and no longer", () => {
    expect(mayRest(driving, true, far, 0.033)).toBe(true);
    expect(mayRest(driving, true, far, 0.066)).toBe(false);
});
it("works a near truck out in every picture, and one behind the lens as rarely as a far one", () => {
    expect(mayRest(driving, true, 20 ** 2, 0.016)).toBe(false);
    expect(mayRest(driving, false, 20 ** 2, 0.016)).toBe(true);
});
it("works out at once whatever is hit, thrown, boosting, out or the player's own", () => {
    const happens = [{ isMine: true }, { isOut: true }, { isBoosting: true }, { isTumbling: true }, { mode: CarMode.Air }, { mode: CarMode.Lifted }, { above: 0.4 }, { shovedAge: 0.2 }, { blowAge: 0.2 }, { struckAge: 0.2 }, { slamAge: 0.2 }, { landedAge: 0.2 }, { wallAge: 0 }];
    for (const what of happens) expect(mayRest({ ...driving, ...what }, true, far, 0.016), JSON.stringify(what)).toBe(false);
});
it("thins a truck's dust out with its distance and never cuts it off in view", () => {
    expect(readRaise(30, 30)).toBe(1);
    expect(readRaise(130, 130)).toBe(0);
    expect(readRaise(20, -15)).toBe(0);
    for (let reach = 1; reach < 140; reach++) expect(Math.abs(readRaise(reach, reach) - readRaise(reach - 1, reach - 1))).toBeLessThan(0.02);
});
it("leaves the nearest trucks' dust whole when many raise it at once, and thins the rest to what a phone's picture holds", () => {
    const pack = Array.from({ length: 31 }, (_, i) => ({ reach: 8 + i * 3, share: readRaise(8 + i * 3, 10) }));
    const past = () => pack.reduce((all, { reach, share }) => all + (reach > 40 ? share : 0), 0);
    const wanted = past();
    shareRaise(pack);
    for (const { reach, share } of pack) if (reach <= 20) expect(share).toBe(1);
    for (let i = 1; i < pack.length; i++) expect(pack[i]!.share).toBeLessThanOrEqual(pack[i - 1]!.share);
    //  The near ones alone fill the picture here, so a quarter is left to the others.
    expect(past()).toBeCloseTo(wanted / 4);
    const few = [{ reach: 50, share: readRaise(50, 50) }, { reach: 10, share: 1 }];
    shareRaise(few);
    expect(few.map(({ share }) => share)).toEqual([readRaise(50, 50), 1]);
});
it("gives a far truck's stiffest spring no step it would shake at", () => {
    //  The body's own over the wheels, as carsView.ts steps it: a push dies away.
    let heave = 0;
    let rate = 1;
    for (let n = 0; n < 60; n++) {
        rate += (-heave * 210 - rate * 11) * springs;
        heave += rate * springs;
    }
    expect(Math.abs(heave)).toBeLessThan(0.001);
});
