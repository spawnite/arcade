import { expect, it } from "vitest";
import { shareFlown } from "../src/views/storm/near";
import { placeNearest, type Slot } from "../src/views/storm/nearest";

const empty = (): [Slot, Slot] => [{ own: -1, weight: 0 }, { own: -1, weight: 0 }];
const at = (x: number, share = 1) => ({ x, z: 0, share });
const eye = { x: 0, z: 0 };

it("draws the land by the two storms nearest to the eye", () => {
    const slots = empty();
    placeNearest([at(500), at(40), at(900), at(300)], eye, slots);
    expect(slots).toEqual([{ own: 1, weight: 1 }, { own: 3, weight: 1 }]);
});

it("keeps a storm in its place as another passes it", () => {
    const slots = empty();
    placeNearest([at(100), at(200), at(900)], eye, slots);
    placeNearest([at(300), at(200), at(900)], eye, slots);
    expect(slots.map(({ own }) => own)).toEqual([0, 1]);
    placeNearest([at(900), at(200), at(100)], eye, slots);
    expect(slots.map(({ own }) => own)).toEqual([2, 1]);
});

it("counts the second for nothing at the moment a third takes its place, and never drops the nearest", () => {
    const slots = empty();
    let last = -1;
    for (let x = 500; x > 100; x--) {
        const was = slots[1];
        const before = { ...was };
        placeNearest([at(60), at(300), at(x)], eye, slots);
        if (last >= 0 && before.own !== slots[1].own) expect(Math.max(before.weight, slots[1].weight)).toBeLessThan(0.01);
        expect(slots[0]).toEqual({ own: 0, weight: 1 });
        last = slots[1].own;
    }
    expect(last).toBe(2);
});

it("puts a storm that is alone in the first place, and leaves out what is gone", () => {
    const slots = empty();
    placeNearest([at(60), at(80)], eye, slots);
    placeNearest([at(80, 0), at(80)], eye, slots);
    expect(slots).toEqual([{ own: 1, weight: 1 }, { own: -1, weight: 0 }]);
});

it("gives the nearer storm more of what flies, and one that comes or goes none", () => {
    const [whole, half] = [1, 0.5].map((weight) => ({ own: 0, weight })) as [Slot, Slot];
    expect(shareFlown([whole, whole], [50, 50])).toBeCloseTo(0.5);
    expect(shareFlown([whole, whole], [50, 300])).toBeLessThan(0.1);
    expect(shareFlown([whole, half], [50, 50])).toBe(0);
    expect(shareFlown([half, whole], [50, 50])).toBe(1);
});
