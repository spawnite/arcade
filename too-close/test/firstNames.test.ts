// @vitest-environment jsdom
import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, expect, it } from "vitest";
import { keepWords, stepFirstNames } from "../src/hud/firstNames";
import { clearStage, lens, readAside, readEyeFar, standAt, winnerStage } from "../src/views/camera/winner";
import { shown } from "../src/views/scene";

const was = shown.cars;
afterEach(() => (clearStage(), void (shown.cars = was)));

const open = (aspect: number, count = 3) => {
    const camera = new PerspectiveCamera(lens, aspect, 0.2, 7000);
    camera.position.set(0, 1.35, readEyeFar(aspect));
    camera.lookAt(0, aspect < 1 ? 4 : 2.35, 0);
    camera.rotateY(readAside(aspect));
    camera.updateMatrixWorld();
    const stands = standAt({ x: 0, z: 0 }, 0).slice(0, count);
    shown.cars = stands.map(({ x, z }, seat) => ({ seat, position: new Vector3(x, 0, z) })) as unknown as typeof shown.cars;
    for (const [seat, stand] of stands.entries()) winnerStage.stands.set(seat, stand);
    const words = [0, 1, 2].map((seat) => {
        const element = document.createElement("div");
        const drop = keepWords(seat)(element);
        return { element, drop };
    });
    stepFirstNames(camera);
    const boxes = words.map(({ element: { style, classList } }) => ({ isIn: classList.contains("is-in"), left: parseFloat(style.left), top: parseFloat(style.top), width: parseFloat(style.width) }));
    for (const { drop } of words) drop();
    return boxes;
};

it.each([1600 / 900, 844 / 390, 4 / 3, 390 / 844, 360 / 740])("gives each name room of its own inside the picture, window %f", (aspect) => {
    const [first, second, third] = open(aspect);
    for (const { isIn, left, width } of [first!, second!, third!]) {
        expect(isIn).toBe(true);
        expect(left - width / 2).toBeGreaterThanOrEqual(0);
        expect(left + width / 2).toBeLessThanOrEqual(100);
    }
    expect(second!.left + second!.width / 2).toBeLessThanOrEqual(first!.left - first!.width / 2);
    expect(third!.left - third!.width / 2).toBeGreaterThanOrEqual(first!.left + first!.width / 2);
});

it("shows no name where no truck stands", () => {
    expect(open(16 / 9, 1).map(({ isIn }) => isIn)).toEqual([true, false, false]);
});
