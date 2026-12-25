// @vitest-environment node
import { PerspectiveCamera } from "three";
import { expect, it } from "vitest";
import { clearRun, isAtMine, passBoard, isTellingOff, layMarks, readAlien, readOwn, Side } from "../src/hud/stormMarks";

const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 900);
camera.position.y = 4;
camera.updateMatrixWorld();
const at = (x: number, z: number) => ({ x, z, far: Math.hypot(x, z) });

it("has another storm say it is not mine only near me, or nearer than mine", () => expect([isTellingOff(190, 90), isTellingOff(240, 90), isTellingOff(240, 300)]).toEqual([true, false, true]));

it("marks each storm in the picture or at its edge", () => {
    const marks = layMarks(camera, [at(20, -200), at(400, 100), undefined, at(-50, 300)]);
    expect(marks.map((mark) => mark?.side)).toEqual([Side.In, Side.Right, undefined, Side.Left]);
    expect(marks[0]!.away).toBeCloseTo(200);
});

it("keeps a mark where it is until its storm is well past the edge, or past straight behind", () => {
    const side = (x: number, z: number, was?: Side) => layMarks(camera, [at(x, z)], [was])[0]!.side;
    const edge = 200 * Math.tan(Math.PI / 6) * (16 / 9);
    expect([side(edge * 0.88, -200, Side.In), side(edge * 0.88, -200, Side.Right), side(edge * 0.82, -200, Side.Right), side(edge * 0.95, -200, Side.In)]).toEqual([Side.In, Side.Right, Side.In, Side.Right]);
    expect([side(10, 300, Side.Left), side(10, 300, Side.Right), side(90, 300, Side.Left), side(10, 300)]).toEqual([Side.Left, Side.Right, Side.Right, Side.Right]);
});

it("has the storm that mine joins be mine as soon as mine is gone", () => {
    const storms = [{ into: 2 }, { into: -1 }, { into: -1 }];
    expect([readOwn(storms, 0, () => true), readOwn(storms, 0, (index) => index !== 0), readOwn(storms, 1, () => false), readOwn(storms, -1, () => true)]).toEqual([0, 2, 1, -1]);
});

it("knows the storm I am at that is not mine, and keeps to it until I have left it", () => {
    const far = (...all: (number | undefined)[]) => all.map((each) => (each === undefined ? undefined : { x: 0, z: 0, far: each }));
    expect(readAlien(far(400, 90, 95), 0, -1)).toBe(1);
    expect(readAlien(far(400, 120, 300), 0, -1)).toBe(-1);
    expect(readAlien(far(400, 120, 300), 0, 1)).toBe(1);
    expect(readAlien(far(400, 150, 300), 0, 1)).toBe(-1);
    //  Mine is nearer, or I have none.
    expect([readAlien(far(60, 90), 0, 1), readAlien(far(400, 50), -1, 1), readAlien(far(undefined, 50), 0, 1)]).toEqual([-1, -1, -1]);
});

it("turns the arrow at the edge the way it is, and back for one behind me", () => {
    const [right, left, behind] = layMarks(camera, [at(400, 0), at(-400, 0), at(0.1, 300)]);
    expect([right!.turn, left!.turn, behind!.turn].map((turn) => Number(turn.toFixed(1)))).toEqual([1.6, -1.6, 3.1]);
});

it("keeps my running points off the board and the map", () => {
    //  A small phone on its side: the board from 168 to 310, the map from 548.
    const boxes = { board: { left: 239, half: 71, foot: 134 }, map: { left: 602, half: 54, foot: 118 } };
    const lay = (left: number, foot: number) => clearRun({ left, foot, tall: 20, half: 70 }, boxes, 667);
    //  Lower down it stays over my truck.
    expect([lay(340, 112), lay(340, 180), lay(600, 112), lay(660, 180)]).toEqual([380, 340, 478, 597]);
});

it("needs no mark at my own storm, with a little give, and none while I am paid", () => {
    const seen: boolean[] = [];
    let was = false;
    for (const far of [200, 80, 71, 80, 91, 93, 80, 72]) seen.push((was = isAtMine(far, false, was)));
    expect(seen).toEqual([false, false, true, true, true, false, false, true]);
    expect(isAtMine(150, true, false)).toBe(true);
});

it("puts my mark beside a board that would send it down into the middle", () => {
    //  A small phone on its side: the board from 168 to 310, the mark 16 to each side.
    const pass = (x: number, was = false) => passBoard(x, { left: 239, half: 71 }, 16, 667, was);
    expect([pass(300), pass(250), pass(330), pass(120)]).toEqual([{ x: 326, isAside: true }, { x: 326, isAside: true }, { x: 330, isAside: false }, { x: 120, isAside: false }]);
    //  Under its outer part it is out of the way, and it changes places with a little give.
    expect([pass(190), pass(220), pass(220, true), pass(190, true)].map(({ isAside }) => isAside)).toEqual([false, false, true, false]);
});
