import { expect, it } from "vitest";
import { layNames, nameRule, readNameShare, type Named } from "../src/hud/truckNames";

const named = (far: number, left: number, other: Partial<Named> = {}): Named => ({ far, left, top: 400, half: 40, tall: 30, isAlways: false, isFree: true, wasOn: false, wasRaised: false, wasLeft: Number.NaN, pace: 0, stood: 9, waited: 1, shows: 0, raised: 0, ...other });
/** Lays them, and gives what each shows in the order they came. */
const lay = (names: Named[], taken: Parameters<typeof layNames>[1] = [], most = nameRule.most, passed = 0.02) => {
    layNames([...names], taken, most, passed, 1600);
    return names.map(({ shows, raised }) => [shows, raised]);
};

it("names every truck near mine, thins it out to nothing, and never at one step", () => {
    expect([0, nameRule.whole, (nameRule.whole + nameRule.gone) / 2, nameRule.gone, 200].map(readNameShare)).toEqual([1, 1, 0.5, 0, 0]);
    expect(lay([named(10, 100), named(44, 300), named(61, 500)])).toEqual([[1, 0], [1, 0], [0, 0]]);
});

it("names a friend, and whoever I watch, however far", () => {
    expect(lay([named(10, 100), named(300, 300, { isAlways: true })])).toEqual([[1, 0], [1, 0]]);
});

it("names six of a crowd at the most, a friend first and then the nearest", () => {
    const crowd = Array.from({ length: 9 }, (_, index) => named(10 + index * 3, 100 + index * 120));
    crowd.push(named(200, 1300, { isAlways: true }));
    expect(lay(crowd).map(([shows]) => shows)).toEqual([1, 1, 1, 1, 1, 0, 0, 0, 0, 1]);
    expect(lay(crowd, [], nameRule.mostByFinger).filter(([shows]) => shows! > 0)).toHaveLength(4);
});

it("lets a name keep its place in a crowd until another truck is clearly nearer", () => {
    const two = (far: number) => lay([named(20, 100, { wasOn: true }), named(far, 300)], [], 1).map(([shows]) => shows);
    expect([two(18), two(15)]).toEqual([[1, 0], [0, 1]]);
});

it("sets the farther of two side by side over the nearer, and leaves a third out", () => {
    expect(lay([named(12, 100), named(10, 130), named(14, 115)])).toEqual([[1, 30], [1, 0], [0, 0]]);
    //  They trade places on the road, and their names do not.
    expect(lay([named(9.5, 100, { wasOn: true, wasRaised: true }), named(10, 130, { wasOn: true })])).toEqual([[1, 30], [1, 0]]);
});

it("never lays a name on words, nor lifts one over them", () => {
    const words = { left: 200, top: 420, half: 100, tall: 60 };
    expect(lay([named(10, 200), named(10, 500)], [words])).toEqual([[0, 0], [1, 0]]);
    expect(lay([named(10, 200, { top: 470 }), named(12, 210, { top: 470 })], [words])).toEqual([[1, 0], [0, 0]]);
});

it("gives a place that no name can take to the next truck", () => {
    expect(lay([named(10, 100, { isFree: false }), named(12, 300)], [], 1)).toEqual([[0, 0], [1, 0]]);
});

it("waits for a place that stays clear, so a truck that sweeps by has no name for a blink", () => {
    const one = named(10, 100, { waited: 0 });
    const words = [{ left: 100, top: 410, half: 100, tall: 60 }];
    const stands = (seconds: number, taken: typeof words = []) => lay([one], taken, 6, seconds)[0]![0];
    expect([stands(0.2), stands(0.1), stands(0.1)]).toEqual([0, 0, 1]);
    //  A word over it begins the wait again.
    expect([stands(0.1, words), stands(0.2), stands(0.2)]).toEqual([0, 0, 1]);
});

it("lets a name that stands cross my own truck, and brings none up there", () => {
    const mine = [{ left: 100, top: 410, half: 60, tall: 60, isSoft: true }];
    expect(lay([named(10, 100, { wasOn: true })], mine)).toEqual([[1, 0]]);
    expect(lay([named(10, 100)], mine)).toEqual([[0, 0]]);
});

it("lets a name stand a second and a half, whoever comes nearer and however far its truck goes", () => {
    const young = { wasOn: true, stood: 1 };
    const [first, second] = lay([named(50, 100, young), named(5, 300)], [], 1);
    expect([first![0]! > 0.5, second![0]]).toEqual([true, 0]);
    expect(lay([named(80, 100, young)])[0]![0]).toBeGreaterThan(0.5);
    expect(lay([named(80, 100, { wasOn: true, stood: 2 })])[0]![0]).toBe(0);
    //  Once it goes, it goes, though it still thins out.
    const old = named(80, 100, { wasOn: true, stood: 1.49 });
    lay([old]);
    expect(lay([old])[0]![0]).toBe(0);
    //  Up already it fades with its truck, and one not up yet comes a little nearer only.
    expect(lay([named(56, 100, { wasOn: true }), named(56, 300)]).map(([shows]) => shows! > 0)).toEqual([true, false]);
});

it("brings up no name that will be behind the board or out of the picture before anybody has read it", () => {
    const board = [{ left: 180, top: 420, half: 160, tall: 420 }];
    const comes = (left: number, pace: number, other: Partial<Named> = {}) => lay([named(10, left, { pace, wasLeft: left, ...other })], board, 6, 0)[0]![0];
    expect([comes(500, 0), comes(500, 300), comes(500, -300), comes(1500, 300)]).toEqual([1, 1, 0, 0]);
    //  A friend's comes all the same, and one that stands is not taken away for it.
    expect([comes(500, -300, { isAlways: true }), comes(500, -300, { wasOn: true })]).toEqual([1, 1]);
});
