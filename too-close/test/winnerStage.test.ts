import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";
import { at, countBlocked, findStage, fountains, leap, lens, looksFrom, namedAt, places, readAside, readCheer, readEyeAt, readEyeFar, standAt } from "../src/views/camera/winner";
import { Crop, makePlot, measureCreek, readPlot } from "../src/world/fields";
import { readHeight } from "../src/world/land";
import { readReach, solids } from "../src/world/solids";

const none = () => false;
const clearOf = (x: number, z: number) => Math.min(...solids.map((solid) => Math.hypot(solid.x - x, solid.z - z) - readReach(solid)));
/** Storms all over the land a match's last one crosses, each with a winner somewhere at it. */
const storms = Array.from({ length: 90 }, (_, index) => ({ x: -420 + (index % 10) * 93, z: -400 + Math.floor(index / 10) * 100, turn: index * 2.4 }));
const stages = storms.map(({ x, z, turn }) => ({ storm: { x, z }, ...findStage({ x, z }, { x: x + Math.sin(turn) * 40, z: z + Math.cos(turn) * 40 }) }));

it("finds a place at the storm for three trucks nearly everywhere, with nothing under them and nothing before them", () => {
    const open = stages.filter(({ blocked }) => blocked < 1);
    expect(open.length / stages.length).toBeGreaterThan(0.95);
    for (const { storm, middle, way } of open) {
        const stands = standAt(middle, way);
        for (const { x, z } of stands) {
            expect(clearOf(x, z)).toBeGreaterThan(3);
            expect(measureCreek(x, z)).toBeGreaterThan(9);
            expect(Math.abs(readHeight(x, z) - readHeight(middle.x, middle.z))).toBeLessThan(0.65);
        }
        //  The storm is behind them and large, and no truck is in its reach.
        expect(Math.hypot(middle.x - storm.x, middle.z - storm.z)).toBeGreaterThan(45);
        expect(Math.hypot(middle.x - storm.x, middle.z - storm.z)).toBeLessThan(85);
        const eye = { x: middle.x + Math.sin(way) * looksFrom, z: middle.z + Math.cos(way) * looksFrom };
        for (const { x, z } of stands) for (let share = 0.1; share < 1; share += 0.1) expect(clearOf(x + (eye.x - x) * share, z + (eye.z - z) * share)).toBeGreaterThan(0.3);
    }
});

it("keeps the three out of standing grain and green rows, which hide a truck to its lamps", () => {
    const inCrop = stages.flatMap(({ middle, way }) => standAt(middle, way)).filter(({ x, z }) => {
        const { edge, field } = readPlot(x, z, makePlot());
        return edge > 0 && (field?.crop === Crop.Wheat || field?.crop === Crop.Rows);
    });
    expect(inCrop.length / (stages.length * 3)).toBeLessThan(0.03);
});

it("goes round the storm from the winner's side, away from a house, from water and from what burns", () => {
    const house = solids.find(({ wide, long }) => wide > 3.5 && long > 4.5)!;
    const storm = { x: house.x, z: house.z - 58 };
    expect(countBlocked({ x: house.x, z: house.z }, 0, none)).toBeGreaterThan(0);
    const { middle, blocked } = findStage(storm, { x: house.x, z: house.z - 20 });
    expect([blocked, Math.hypot(middle.x - house.x, middle.z - house.z) > 6]).toEqual([0, true]);
    const { storm: at, way } = stages.find((each) => each.blocked === 0)!;
    const side = { x: at.x + Math.sin(way) * 30, z: at.z + Math.cos(way) * 30 };
    const cold = findStage(at, side);
    expect(cold.way).toBeCloseTo(way);
    const hot = findStage(at, side, (x, z) => Math.hypot(x - cold.middle.x, z - cold.middle.z) < 9);
    expect(Math.hypot(hot.middle.x - cold.middle.x, hot.middle.z - cold.middle.z)).toBeGreaterThan(5);
});

it("is the same place on two pages that have the winner's truck a little elsewhere", () => {
    const { storm, way } = stages.find((each) => each.blocked === 0)!;
    const from = (off: number) => findStage(storm, { x: storm.x + Math.sin(way) * 40 + off, z: storm.z + Math.cos(way) * 40 - off });
    expect(from(1.5)).toEqual(from(-1.5));
});

it.each([["a computer", 1600 / 900], ["a wide screen", 3440 / 1440], ["a phone on its side", 844 / 390], ["a small one", 667 / 375], ["a tablet", 4 / 3], ["an upright phone", 390 / 844], ["a small one", 360 / 740]])("has all three in the picture on %s, the first in the middle and the largest", (_, aspect) => {
    const camera = new PerspectiveCamera(lens, aspect, 0.2, 7000);
    camera.position.set(0, 1.35, readEyeFar(aspect));
    camera.lookAt(0, aspect < 1 ? 4 : 2.35, 0);
    camera.rotateY(readAside(aspect));
    camera.updateMatrixWorld();
    const across = standAt({ x: 0, z: 0 }, 0).map(({ x, z }) => [-1.6, 1.6].map((side) => new Vector3(x + side, 1, z).project(camera).x));
    const [first, second, third] = across as [number, number][];
    expect(Math.min(...across.flat())).toBeGreaterThan(-1);
    expect(Math.max(...across.flat())).toBeLessThan(0.98);
    expect([second![0]! < first![0]!, third![1]! > first![1]!]).toEqual([true, true]);
    expect(first![1]! - first![0]!).toBeGreaterThan(second![1]! - second![0]!);
    //  The match's list stands beside them: 33 of the page's units from the left (moments.css). An upright page has it over them.
    if (aspect > 1) expect(Math.min(...across.flat())).toBeGreaterThan(-1 + (2 * 33 * Math.min(aspect, 1.78)) / 100 / aspect);
    //  The eye comes closer, from no farther than what is kept free before them.
    expect([readEyeAt(aspect, 0) >= readEyeAt(aspect, 1), readEyeAt(aspect, 9) - readEyeFar(aspect) < 0.01, readEyeAt(aspect, 0) <= looksFrom]).toEqual([true, true, true]);
    expect(places).toHaveLength(3);
});

it("has the winner leap as that truck is named, once, and every truck's lamps come on at its own name", () => {
    const over = (place: number) => Array.from({ length: 600 }, (_, picture) => ({ at: picture / 60, ...readCheer(place, picture / 60) }));
    const first = over(1);
    const inAir = first.filter(({ up }) => up > 0);
    expect([Math.max(...first.map(({ up }) => up)), inAir[0]!.at, inAir.at(-1)!.at]).toEqual([expect.closeTo(leap.high, 2), expect.closeTo(namedAt[1], 1), expect.closeTo(namedAt[1] + leap.seconds, 1)]);
    expect(Math.abs(first.at(-1)!.nose)).toBeLessThan(0.001);
    for (const place of [2, 3]) expect(over(place).every(({ up, nose }) => up === 0 && nose === 0)).toBe(true);
    for (const place of [1, 2, 3]) expect(over(place).find(({ isLit }) => isLit)!.at).toBeCloseTo(namedAt[place]!, 1);
});

it.each([["a computer", 1600 / 900], ["a phone on its side", 844 / 390], ["a small one", 667 / 375], ["an upright phone", 390 / 844], ["a small one", 360 / 740]])("has the gold rise between the trucks on %s, before nobody and under every name", (_, aspect) => {
    const [middle, isTall] = [{ x: 0, z: 0 }, aspect < 1];
    for (const sway of [-0.02, 0, 0.05].map((each) => (isTall ? each * 0.4 : each))) {
        const camera = new PerspectiveCamera(lens, aspect, 0.2, 7000);
        const far = readEyeAt(aspect, namedAt[1] + 0.5);
        camera.position.set(Math.sin(sway) * far, isTall ? 2.2 : 1.35, Math.cos(sway) * far);
        camera.lookAt(0, isTall ? 4 : 2.35, 0);
        camera.rotateY(readAside(aspect));
        camera.updateMatrixWorld();
        const see = (x: number, y: number, z: number) => new Vector3(x, y, z).project(camera);
        const [, second, third] = standAt(middle, 0).map(({ x, z, yaw }) => {
            const across = [-0.95, 0.95].flatMap((side) => [-2.1, 2.1].map((back) => see(x + Math.cos(yaw) * side + Math.sin(yaw) * back, 1, z - Math.sin(yaw) * side + Math.cos(yaw) * back).x));
            return { left: Math.min(...across), right: Math.max(...across), name: see(x, 2.75, z).y };
        }) as [unknown, ...{ left: number; right: number; name: number }[]];
        const { rights, near, wide, up, spread, lean, lives } = fountains;
        for (const right of rights) {
            const from = at(middle, 0, right, near);
            for (const side of [-1, 1]) for (const speed of up) for (let age = 0; age <= lives[1]; age += 0.05) {
                //  As particles.ts carries a spark: slowed by the air, down by its weight, and to the left by the funnel, 50 m off at the least.
                const carried = (1 - Math.exp(-1.1 * age)) / 1.1;
                const drawn = 6 * 0.3 * Math.min(1.3, 46 / 50) * 0.9 * age * age;
                const seen = see(from.x + side * wide + (lean + side * spread) * carried - drawn, 0.2 + speed * carried - 6 * age * age, from.z);
                expect(seen.x).toBeGreaterThan(second!.right);
                expect(seen.x).toBeLessThan(third!.left);
                expect(seen.y).toBeLessThan(Math.min(second!.name, third!.name));
            }
        }
    }
});
