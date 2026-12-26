import { expect, it, vi } from "vitest";
/** A picture that is read by share of its size, through whatever function is put into it. */
vi.mock("three/tsl", async (real) => {
    const { tsl } = await import("./numbers");
    const texture = () => ({ value: undefined as any, sample(spot: any) { return { level: () => tsl.vec4(...(this.value(...spot.read()) as [number])) }; } });
    return { ...(await real<object>()), ...tsl, property: () => ({}), screenUV: tsl.vec2(0, 0).toVar(), texture };
});
import { screenUV, texture } from "three/tsl";
import { tsl } from "./numbers";

const { isWorkedOut, laceFresh, laceSize, laceTurn, makeWhole, readPlace, setLaceTarget } = await import("../src/views/storm/lace");
const [wide, high] = [8, 6];
/** The dots of the picture that the half picture of one frame stands for, by its own dots' middles. */
const readDots = (turn: number) =>
    Array.from({ length: (wide * high) / 2 }, (_, at) => readPlace(tsl.vec2((at % 4) + 0.5, Math.floor(at / 4) + 0.5), turn).read().map(Math.floor) as [number, number]);

it("works out every dot of the storm's picture once in two frames", () => {
    const all = [...readDots(0), ...readDots(1)].map(String);
    expect(new Set(all).size).toBe(wide * high);
    expect(all).toContain("0,0");
    expect(all).toContain("7,5");
});
it("knows the dots of a frame as those that were worked out in it", () => {
    for (const turn of [0, 1]) {
        const mine = new Set(readDots(turn).map(String));
        for (let x = 0; x < wide; x++) for (let y = 0; y < high; y++) expect(!!isWorkedOut(tsl.vec2(x, y), turn).read()[0]).toBe(mine.has(`${x},${y}`));
    }
});

/** Every dot of the whole picture, from what the dots of the frame look like, what stood there before, and how much of it is kept. */
const readWhole = (turn: number, look: (x: number, y: number) => number, before: (x: number, y: number) => number, keep: number, channel = 0, share = 1) => {
    laceSize.value = { toArray: () => [wide, high] };
    laceTurn.value = turn;
    const dots = readDots(turn);
    const at = (u: number, v: number) => dots[Math.floor(v * high) * 4 + Math.floor(u * 4)]!;
    setLaceTarget({ textures: [(u: number, v: number) => [look(...at(u, v)), 0, 0, channel ? look(...at(u, v)) : share], () => [0, 0, keep, keep ? 1 : 0]] } as any);
    const history = (texture as any)();
    history.value = (u: number, v: number) => [before(Math.floor(u * wide), Math.floor(v * high)), 0, 0, channel ? before(Math.floor(u * wide), Math.floor(v * high)) : share];
    return Array.from({ length: wide * high }, (_, dot) => {
        (screenUV as any).assign(tsl.vec2(((dot % wide) + 0.5) / wide, (Math.floor(dot / wide) + 0.5) / high));
        return (makeWhole(history)() as any).read()[channel] as number;
    });
};
/** A picture with another light on each dot. */
const detail = (x: number, y: number) => 2 + ((x * 5 + y * 3) % 7) / 7;

/** What one frame leaves of a picture that stands still: a dot of the funnel that waits gives a tenth of itself for the mean of the four
 *  beside it, and past the border counts the one on its other side twice. */
const readStill = (turn: number, dot: number) => {
    const [x, y] = [dot % wide, Math.floor(dot / wide)];
    if (isWorkedOut(tsl.vec2(x, y), turn).read()[0]) return detail(x, y);
    const inside = (at: number, count: number) => count - 1 - Math.abs(count - 1 - Math.abs(at));
    const beside = [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([a, b]) => detail(inside(x + a!, wide), inside(y + b!, high)));
    return detail(x, y) * 0.9 + (beside.reduce((a, b) => a + b) / 4) * 0.1;
};

it("keeps nine tenths of the funnel's detail through a frame that it stands still, on the dots that wait too", () => {
    for (const turn of [0, 1]) readWhole(turn, detail, detail, 0.8).forEach((seen, dot) => expect(seen).toBeCloseTo(readStill(turn, dot), 6));
});
it("spreads the grain of open sky over the dots beside it, and keeps its light", () => {
    //  A checkerboard of the dots that were worked out: grain, and nothing in the past.
    const grain = (x: number, y: number) => (Math.floor((x + y) / 2) % 2 ? 3 : 1);
    for (const turn of [0, 1]) {
        const [sky, funnel] = [0, 1].map((share) => readWhole(turn, grain, () => 2, 0.8, 0, share));
        const readUnrest = (all: number[]) => all.reduce((sum, seen) => sum + Math.abs(seen - 2), 0);
        expect(readUnrest(sky!)).toBeLessThan(readUnrest(funnel!) * 0.85);
        expect(sky!.reduce((a, b) => a + b) / sky!.length).toBeCloseTo(2, 1);
    }
});
it("brings new light to the dots that wait as fast as to the others", () => {
    for (const turn of [0, 1]) readWhole(turn, (x, y) => detail(x, y) + 1, detail, 0.8).forEach((seen, dot) => expect(seen).toBeCloseTo(readStill(turn, dot) + 0.2, 6));
});
it("carries nothing of the light before a flash into the one after it", () => {
    laceFresh.value = 1;
    try {
        for (const turn of [0, 1]) for (const seen of readWhole(turn, () => 3, (x, y) => detail(x, y) * 9, 0.0001)) expect(seen).toBeCloseTo(3, 2);
    } finally {
        laceFresh.value = 0;
    }
});
it("shows nothing of what stood there before where there is no past", () => {
    for (const turn of [0, 1]) for (const seen of readWhole(turn, () => 3, () => 900, 0)) expect(seen).toBeCloseTo(3, 6);
});
it("never lets the funnel cover more than the whole of a dot", () => {
    //  The dots of a column were all funnel, and now the funnel covers those beside it too.
    for (const turn of [0, 1]) for (const seen of readWhole(turn, () => 1, (x) => (x % 4 < 2 ? 1 : 0), 0.2, 3)) expect(seen).toBeLessThanOrEqual(1);
});
