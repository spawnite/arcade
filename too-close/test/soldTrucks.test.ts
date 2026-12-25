//  @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { CarMode } from "../src/car/drive";
import { readModel, readPlain, type PackedModel } from "../src/views/car/carFile";
import { makeReady, makeWear, mended } from "../src/views/car/carsView";
import { mouthOf, readShell, soldTrucks, type TruckName } from "../src/views/car/trucks";
import { comesOut, instrument, instrumentFoot, opens, openOver, readLightPoint, readLit } from "../src/views/car/carShape";
import type { Swing } from "../src/views/car/trucks/kind";
import { shown, stepPoints, type ShownCar } from "../src/views/scene";
import { RoundPhase } from "../src/round/roundRecord";

const names = Object.keys(soldTrucks) as TruckName[];
const car = (much: Partial<ShownCar>) => ({ name: "Sam", isMine: false, mode: CarMode.Ground, paint: 1, body: 0, ...much }) as ShownCar;
/** The file behind an address, which under Vite may be a path from the game's folder. */
const read = (address: string) => {
    const path = decodeURIComponent(new URL(address, "file:///").pathname);
    return readFileSync(existsSync(path) ? path : resolve(`.${path.replace("/@fs", "")}`));
};
const triangles = (model: PackedModel) => Object.fromEntries(Object.entries(model.meshes).map(([name, { index }]) => [name, index.length / 3]));
const reach = (model: PackedModel, only = Object.keys(model.meshes)) => {
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (const name of only) model.meshes[name]!.position.forEach((value, at) => {
        low[at % 3] = Math.min(low[at % 3]!, value);
        high[at % 3] = Math.max(high[at % 3]!, value);
    });
    return { low, high };
};
/** Of the heaviest free body in each mesh, a little over. */
const bodyFile = (name: string) => new URL(`../src/views/car/model/${name}.bin`, import.meta.url).href;
const free = { wagon: bodyFile("wagon"), pickup: bodyFile("pickup"), hatch: bodyFile("hatch") };
const most: Record<string, number> = { skin: 17500, parts: 37000, inner: 17500, glass: 1700, far: 16500 };

afterEach(() => vi.unstubAllGlobals());

it("draws a truck by the key it was sold under, and the free one for a key it does not know", () => {
    expect(readShell(car({}))).toBeUndefined();
    expect(readShell(car({ shell: "something newer" }))).toBeUndefined();
    expect(readShell(car({ shell: "constructor" }))).toBeUndefined();
    for (const name of names) expect(readShell(car({ shell: name }))).toBe(name);
});
it("sets a truck down anew when its driver takes a sold one, or takes it off", () => {
    shown.seed = 3;
    const truck = car({});
    const wear = makeWear(0);
    makeReady(truck, wear);
    wear.hop = 0;
    truck.shell = names[0]!;
    makeReady(truck, wear);
    expect(wear.hop).toBeGreaterThan(0);
    wear.hop = 0;
    makeReady(truck, wear);
    expect(wear.hop).toBe(0);
    truck.shell = undefined;
    makeReady(truck, wear);
    expect(wear.hop).toBeGreaterThan(0);
});
it.each(names)("%s is no larger than the free trucks, with every mesh they have", async (name) => {
    const truck = soldTrucks[name];
    const model = await readModel(read(truck.model) as never);
    const count = triangles(model);
    for (const [mesh, limit] of Object.entries(most)) {
        expect(count[mesh], mesh).toBeGreaterThan(0);
        expect(count[mesh], mesh).toBeLessThanOrEqual(limit);
    }
    const { low, high } = reach(model, ["skin", "inner", "glass"]);
    expect(Math.max(-low[0]!, high[0]!)).toBeLessThan(1);
    expect(low[2]).toBeGreaterThan(-2.3);
    expect(high[2]).toBeLessThan(2.35);
    expect(model.neck).toHaveLength(3);
    expect(model.mast).toHaveLength(3);
});
it.each(names)("%s has light shapes for the plainest level", async (name) => {
    const orders = Object.keys(await readPlain(read(soldTrucks[name].plain) as never));
    for (const mesh of ["skin", "far", "inner", "glass"]) for (const size of ["near", "small"]) expect(orders.filter((each) => each.endsWith(`.${mesh}.${size}`))).toHaveLength(1);
});
it.each(names)("%s hides nothing from its own driver, and throws only what its file holds", async (name) => {
    const { top, thrown, sheds } = soldTrucks[name];
    const kinds = Object.keys((await readModel(read(thrown.file) as never)).meshes);
    for (const kind of [...Object.keys(thrown.counts), ...(sheds ?? []).map(([kind]) => kind)]) expect(kinds).toContain(kind);
    if (!top) return;
    const seen = await readModel(read(top.mine ?? top.whole) as never);
    expect(top.at[1] + reach(seen).high[1]! * (top.own ?? 1)).toBeLessThanOrEqual(2.3);
    if (top.mine) expect(triangles(seen).gear).toBeLessThanOrEqual(3000);
    expect(triangles(await readModel(read(top.far) as never)).gear).toBeLessThanOrEqual(1700);
    //  The number a driver's share is packed with (gear.ts) holds one below 1.25.
    expect(top.own ?? 1).toBeLessThanOrEqual(1);
});
it.each([...Object.keys(free), ...names] as (keyof typeof free | TruckName)[])("%s hides the folded storm instrument whole", async (name) => {
    const { meshes, mast } = await readModel(read(name in free ? free[name as keyof typeof free] : soldTrucks[name as TruckName].model) as never);
    for (const { index, make, position } of [meshes.parts!, meshes.far!]) {
        const isMarked = (corner: number) => { const rig = make[corner * 4 + 2]!; return rig === 16 || (rig > 3 && rig < 9); };
        let marked = 0;
        for (let each = 0; each < index.length; each += 3) {
            const count = [0, 1, 2].filter((k) => isMarked(index[each + k]!)).length;
            //  A triangle folded at one end alone is torn across the roof.
            expect(count % 3).toBe(0);
            marked += count / 3;
        }
        expect(marked).toBeGreaterThan(400);
        for (let corner = 0; corner < make.length / 4; corner++) if (make[corner * 4 + 2] === 16) expect(Math.max(Math.abs(position[corner * 3]! - mast![0]), Math.abs(position[corner * 3 + 2]! - mast![2]))).toBeLessThan(0.24);
    }
});
it("opens the instrument the further the closer a truck is of the three that are paid", () => {
    const paid = [[1, 1], [2, 0.5], [3, 0.25], [4, 0]].map(([seat, share]) => car({ seat, share, reading: 0, points: 0, told: 0, distance: 30 } as Partial<ShownCar>));
    const { cars, leaders, on, phase } = shown;
    onTestFinished(() => void Object.assign(shown, { cars, leaders, on, phase }));
    Object.assign(shown, { cars: paid, leaders: [1], on: 0, phase: RoundPhase.Storm });
    for (let picture = 0; picture < 300; picture++) stepPoints(1 / 60);
    for (const [place, { reading }] of paid.entries()) expect(reading).toBeCloseTo(opens[place] ?? 0, 3);
});
it.each(names)("%s shows its driver the lamp in each paid place, clear of its top and each at a height of its own", async (name) => {
    const { model, top } = soldTrucks[name];
    const { mast } = await readModel(read(model) as never);
    const seen = top && (await readModel(read(top.mine ?? top.whole) as never));
    const roof = seen ? top.at[1] + reach(seen).high[1]! * (top.own ?? 1) : 0;
    const [first, second, third] = opens.map((open) => {
        expect(openOver(open)).toBeGreaterThanOrEqual(comesOut[1]);
        return readLightPoint(openOver(open), 0, 0, mast).y;
    });
    expect(third).toBeGreaterThan(roof + 0.15);
    expect(second! - third!).toBeGreaterThan(0.15);
    expect(first! - second!).toBeGreaterThan(0.15);
    expect(openOver(0)).toBe(0);
});
it("lights the lamp of all three that are paid, each a little less than the one before it, and the same on a sold truck as on a free one", () => {
    const lit = opens.map((open) => readLit(open, false));
    for (const [place, open] of opens.entries()) expect(readLit(openOver(open), true)).toBeCloseTo(lit[place]!, 6);
    expect(lit[0]).toBe(1);
    expect(lit[2]).toBeGreaterThan(0.6);
    for (const place of [1, 2]) {
        expect(lit[place - 1]! - lit[place]!).toBeGreaterThan(0.1);
        expect(lit[place - 1]! - lit[place]!).toBeLessThan(0.25);
    }
    //  No light over a roof whose instrument is still out of sight.
    expect(readLit(comesOut[0], true)).toBe(0);
    for (const isSold of [false, true]) expect([-0.1, 0, 1.06].map((open) => readLit(open, isSold))).toEqual([0, 0, 1]);
});
it.each([...Object.entries(free), ...names.map((name) => [name, soldTrucks[name].model] as const)])("keeps the lamp of the %s whole while the cups over it hang", async (_, file) => {
    const { meshes, mast } = await readModel(read(file) as never);
    const [x, , z] = mast ?? instrumentFoot;
    //  Codes 11 and 7 of rig 6: what burns, and the cups in the driver's color.
    const reaches = (code: number) => Object.values(meshes).flatMap(({ make, position }) => Array.from({ length: make.length / 4 }, (_, at) => at).filter((at) => make[at * 4 + 2] === 6 && make[at * 4] === code).map((at) => Math.hypot(position[at * 3]! - x, position[at * 3 + 2]! - z)));
    const [lamp, cups] = [reaches(11), reaches(7)];
    expect(Math.min(lamp.length, cups.length)).toBeGreaterThan(0);
    expect(Math.max(...lamp)).toBeLessThan(instrument.lamp);
    expect(Math.min(...cups)).toBeGreaterThan(instrument.lamp);
});
it("turns the farm pickup's cow no further than her neck bears, and never with a jump", () => {
    let was: Swing = [0, 0, 0, 59];
    let turned = 0;
    for (let picture = 0; picture < 60 * 70; picture++) {
        const now = soldTrucks.farmPickup.swing!({ ...car({ yawRate: Math.sin(picture / 40) * 2, isTumbling: picture > 3000 }), isBroken: false }, was, 1 / 60);
        for (const k of [0, 1, 2]) expect(Math.abs(now[k]! - was[k]!)).toBeLessThan(k ? 0.51 : 0.12);
        expect(Math.abs(now[0])).toBeLessThanOrEqual(0.27);
        turned = Math.max(turned, Math.abs(now[0]));
        was = now;
    }
    expect(turned).toBeGreaterThan(0.2);
});
it("lets the boost puff from the chimney as each driver sees it", async () => {
    const { littleHouse, farmPickup } = soldTrucks;
    const roof = await readModel(read(littleHouse.top!.whole) as never);
    const pot = littleHouse.top!.at[1] + reach(roof).high[1]!;
    expect(Math.abs(mouthOf(littleHouse, false)![1] - pot)).toBeLessThan(0.12);
    expect(Math.abs(mouthOf(littleHouse, true)![1] - (littleHouse.top!.at[1] + reach(roof).high[1]! * littleHouse.top!.own!))).toBeLessThan(0.12);
    expect(mouthOf(farmPickup, true)).toBeUndefined();
});

it.each([undefined, ...names])("gives a truck back at a cut what it lost, free or sold (%s), and nothing before", (shell) => {
    Object.assign(shown, { seed: 5, whole: 0 });
    mended.length = 0;
    const truck = car(shell ? { shell } : {});
    const wear = makeWear(0);
    makeReady(truck, wear);
    Object.assign(wear, { isBare: true, isBitOff: true, isPaneOut: true, shed: 2, door: 1, doorSide: 1, mud: 0.8, front: 1, hop: 0 });
    makeReady(truck, wear);
    expect([wear.isBare, wear.shed, mended.length]).toEqual([true, 2, 0]);
    shown.whole = 1;
    makeReady(truck, wear);
    expect(wear).toMatchObject({ isBare: false, isBitOff: false, isPaneOut: false, shed: 0, door: 0, front: 0 });
    //  It has driven, and nobody set it down.
    expect([wear.mud, wear.hop]).toEqual([0.8, 0]);
    //  Once, behind its puff. What it loses after that is lost until the next.
    wear.shed = 1;
    makeReady(truck, wear);
    expect([wear.shed, mended]).toEqual([1, [truck]]);
    shown.whole = 2;
    makeReady(truck, wear);
    expect([wear.shed, mended.length]).toEqual([0, 2]);
    Object.assign(shown, { whole: 0 });
});
it("leaves a truck that lost nothing as it is, with no puff, and one that comes after a cut", () => {
    Object.assign(shown, { seed: 5, whole: 0 });
    mended.length = 0;
    const [truck, late] = [car({}), car({})];
    const wear = makeWear(0);
    makeReady(truck, wear);
    wear.front = 0.2;
    shown.whole = 1;
    makeReady(truck, wear);
    expect([wear.front, mended.length]).toEqual([0.2, 0]);
    const its = makeWear(0);
    its.isBare = true;
    makeReady(late, its);
    makeReady(late, its);
    expect([its.isBare, mended.length]).toEqual([false, 0]);
    //  Nor is anything given back as the count begins anew.
    its.isBare = true;
    shown.whole = 0;
    makeReady(late, its);
    expect([its.isBare, mended.length]).toEqual([true, 0]);
});
