// @vitest-environment jsdom
import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, expect, it } from "vitest";
import { keepList, keepWords, stepFirstNames } from "../src/hud/firstNames";
import { clearStage, lens, listedAt, namedAt, readAside, readEyeFar, standAt, winnerStage } from "../src/views/camera/winner";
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

it("tells the third first, then the second, the winner last, and the list after them", () => {
    const list = document.createElement("div");
    const drop = keepList(list);
    const camera = new PerspectiveCamera(lens, 16 / 9, 0.2, 7000);
    for (const [seat, stand] of standAt({ x: 0, z: 0 }, 0).entries()) winnerStage.stands.set(seat, stand);
    const words = [0, 1, 2].map((seat) => {
        const element = document.createElement("div");
        keepWords(seat)(element);
        return element;
    });
    const at = (age: number) => {
        Object.assign(winnerStage, { isUp: true, age });
        stepFirstNames(camera);
        return [...words, list].map(({ classList }) => classList.contains("is-told"));
    };
    expect(at(0.5)).toEqual([false, false, false, false]);
    expect(at(namedAt[3])).toEqual([false, false, true, false]);
    expect(at(namedAt[2])).toEqual([false, true, true, false]);
    expect(at(namedAt[1])).toEqual([true, true, true, false]);
    expect(at(listedAt)).toEqual([true, true, true, true]);
    //  With no line-up, as where the winner has left, the list comes at once.
    list.className = "";
    clearStage();
    stepFirstNames(camera);
    expect(list.classList.contains("is-told")).toBe(true);
    drop();
});

it("tells each name how large it may be to stand whole in its room, and measures it once", () => {
    const camera = new PerspectiveCamera(lens, 16 / 9, 0.2, 7000);
    camera.position.set(0, 1.35, readEyeFar(16 / 9));
    camera.updateMatrixWorld();
    const [stand] = standAt({ x: 0, z: 0 }, 0);
    shown.cars = [{ seat: 0, position: new Vector3(stand!.x, 0, stand!.z) }] as unknown as typeof shown.cars;
    winnerStage.stands.set(0, stand!);
    const element = document.createElement("div");
    const name = element.appendChild(document.createElement("b"));
    name.style.fontSize = "20px";
    let measured = 0;
    //  Half a letter's height wide, each.
    Object.defineProperty(name, "scrollWidth", { get: () => (measured++, name.textContent!.length * 10) });
    const drop = keepWords(0)(element);
    const read = (words: string) => {
        name.textContent = words;
        for (let picture = 0; picture < 3; picture++) stepFirstNames(camera);
        return parseFloat(name.style.getPropertyValue("--fits")) * words.length * 0.5;
    };
    const room = () => (parseFloat(element.style.width) / 100) * innerWidth;
    for (const words of ["MerryParrot38", "StormChaserMaximum20"]) {
        const wide = read(words);
        expect(wide).toBeLessThanOrEqual(room());
        expect(wide).toBeGreaterThan(room() * 0.97);
    }
    expect(measured).toBe(2);
    drop();
});
