//  @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BoxGeometry, BufferAttribute, BufferGeometry, type InstancedMesh, MeshStandardNodeMaterial } from "three/webgpu";
import { expect, it } from "vitest";
import { CarMode } from "../src/car/drive";
import { readModel } from "../src/views/car/carFile";
import { bits, gearNames, gearOf, hasBit, makeLoose, mountOf, paceOf, sizeOf } from "../src/views/car/gear";
import { makeReady, makeWear } from "../src/views/car/carsView";
import { holdLoose, soil, stepSoil, throwLoose } from "../src/views/effects/soil";
import { drawing } from "../src/views/level";
import { shown, type ShownCar } from "../src/views/scene";

const car = (much: Partial<ShownCar>) => ({ name: "Sam", isMine: false, mode: CarMode.Ground, velocity: { x: 0, y: 0, z: 0 }, ...much }) as ShownCar;
const load = async (name: string) => {
    const packed = readFileSync(resolve("src/views/car/model", `gear-${name}.bin`));
    const { meshes } = await readModel(packed as never);
    const { index, ...lists } = meshes["gear"]!;
    const whole = new BufferGeometry();
    for (const [key, list] of Object.entries(lists)) whole.setAttribute(key, new BufferAttribute(list, list instanceof Uint8Array ? 4 : key === "uv" ? 2 : 3, list instanceof Uint8Array));
    whole.setIndex(new BufferAttribute(index, 1));
    return whole;
};

it("puts on a truck what its driver wears, and nothing for a name it does not know", () => {
    expect(gearOf(car({ gear: "cow" }))).toBe("cow");
    expect(gearOf(car({}))).toBeUndefined();
    expect(gearOf(car({ gear: "something newer" }))).toBeUndefined();
});
it("is smaller to its own driver at the wheel, and whole to everybody else and in the air", () => {
    shown.isLined = false;
    for (const name of gearNames) {
        expect(sizeOf(name, car({ isMine: true }))).toBeLessThan(sizeOf(name, car({})));
        expect(sizeOf(name, car({ isMine: true, mode: CarMode.Air }))).toBe(sizeOf(name, car({})));
    }
});
it("lays the tube man flat before his own driver, leans the others', and stands him up on the line", () => {
    shown.isLined = false;
    expect(paceOf(car({ isMine: true }))).toBeGreaterThan(16);
    expect(paceOf(car({}))).toBeLessThan(16);
    expect(paceOf(car({}))).toBeGreaterThan(1);
    shown.isLined = true;
    expect(paceOf(car({ isMine: true }))).toBe(0);
    shown.isLined = false;
});
it("stands each on the roof of all three bodies", () => {
    for (const name of gearNames) for (const body of ["wagon", "pickup", "hatch"] as const) expect(mountOf(name, body)[1]).toBeGreaterThan(1);
});
it("has all of it back at the start of the next round, and not before", () => {
    const truck = car({ paint: 2, body: 1 });
    const wear = makeWear(0);
    shown.seed = 7;
    makeReady(truck, wear);
    wear.isBare = wear.isBitOff = true;
    makeReady(truck, wear);
    expect([wear.isBare, wear.isBitOff]).toEqual([true, true]);
    shown.seed = 8;
    makeReady(truck, wear);
    expect([wear.isBare, wear.isBitOff]).toEqual([false, false]);
});
it.each(gearNames.flatMap((name) => [name, `${name}-far`]))("throws %s off whole, with its loose part apart from it", async (file) => {
    const name = file.replace("-far", "") as (typeof gearNames)[number];
    const all = await load(file);
    const { whole, bit } = makeLoose(all, name);
    const count = (piece: BufferGeometry) => piece.getIndex()!.count;
    expect(Boolean(bit)).toBe(hasBit(name));
    expect(count(whole) + (bit ? count(bit) : 0)).toBe(count(all));
    if (bit) {
        expect(count(bit)).toBeGreaterThan(30);
        expect(count(bit)).toBeLessThan(count(whole));
        const marks = all.getAttribute("make");
        for (const corner of bit.getIndex()!.array) expect(Math.round(marks.getZ(corner) * 255)).toBe(bits[name as keyof typeof bits]);
    }
    //  Round its own middle, so it turns over and does not swing.
    if (name === "dancer") return;
    const at = whole.getAttribute("position");
    const [low, high] = [[9, 9, 9], [-9, -9, -9]];
    for (const corner of whole.getIndex()!.array) for (let k = 0; k < 3; k++) {
        low[k] = Math.min(low[k]!, at.getComponent(corner, k));
        high[k] = Math.max(high[k]!, at.getComponent(corner, k));
    }
    for (let k = 0; k < 3; k++) expect(low[k]! + high[k]!).toBeCloseTo(0);
});
it("throws the piece of the level that shows, whichever level was built last", () => {
    const held = [false, true].map((isBare) => {
        const drop = holdLoose("cow.whole", new BoxGeometry(), new MeshStandardNodeMaterial(), isBare);
        return { drop, mesh: soil.children.at(-1) as InstancedMesh };
    });
    const still = { x: 0, y: 0, z: 0 };
    for (const [isBare, flying] of [[false, [true, false]], [true, [true, true]]] as const) {
        drawing.isBare = isBare;
        throwLoose("cow.whole", 1, still, still, 7, [1, 1, 1]);
        stepSoil(0.01);
        expect(held.map(({ mesh }) => mesh.instanceMatrix.array[13]! > 0)).toEqual(flying);
    }
    drawing.isBare = false;
    for (const { drop } of held) drop();
});
it("hands the driver's paint to the skin, and lays it over nothing else", () => {
    const shape = new BoxGeometry();
    const drop = holdLoose("dancer.whole", shape, new MeshStandardNodeMaterial(), false);
    throwLoose("dancer.whole", 1, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, 7, [0.25, 0.5, 0.75]);
    stepSoil(0.01);
    expect((soil.children.at(-1) as InstancedMesh).instanceColor).toBeNull();
    expect([...shape.getAttribute("paint").array].slice(0, 3)).toEqual([0.25, 0.5, 0.75]);
    drop();
});
