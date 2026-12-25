// @vitest-environment node
import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";
import { aimAtLine } from "../src/views/camera/chase";
import { arrange, isAskCornered, lineZ, placeHalf, placeTall, readAcross, readApart, readNameHigh, readOpen, readPicture, readPlace, readPlaceAt, readPlaces, readRoof, readShape, readWheels } from "../src/views/lineUp";
import { readHeight } from "../src/world/land";

/** The pages people have, and how far down each its menu's top is, in px: the home block or the private match's, with a
 *  phone's own bar under it, and upright the truck's bar over it. */
const pages = [
    [1600, 900, 550],
    [1366, 768, 390],
    [1024, 768, 500],
    [2560, 1080, 660],
    [1920, 950, 580],
    [1280, 650, 397],
    [1280, 1300, 987],
    [1080, 1200, 911],
    [900, 1000, 759],
    [844, 390, 181],
    [844, 340, 131],
    [800, 360, 150],
    [667, 375, 170],
    [390, 844, 560],
    [360, 640, 362],
    [430, 932, 690],
    [393, 800, 505],
    [393, 760, 470],
    [390, 664, 380],
    [375, 553, 270],
] as const;

/** Where a truck that stands in a place is seen, in shares of the page from its top left corner. */
function readBox(camera: PerspectiveCamera, { x, z }: { x: number; z: number }, tall = placeTall) {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const across of [-placeHalf, placeHalf])
        for (const along of [-2.2, 2.2])
            for (const up of [0, tall]) {
                const at = new Vector3(x + across, readHeight(x, z) + up, z + along).project(camera);
                xs.push((at.x + 1) / 2);
                ys.push((1 - at.y) / 2);
            }
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), foot: Math.max(...ys) };
}

type Point = readonly [number, number];
const readSpot = (camera: PerspectiveCamera, x: number, z: number, up: number, along: number): Point => {
    const at = new Vector3(x, readHeight(x, z) + up, z + along).project(camera);
    return [at.x * camera.aspect, at.y];
};
const turn = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** The outline of a truck in the picture: its body, and its cab up to the rack. */
function readHull(camera: PerspectiveCamera, { x, z }: { x: number; z: number }) {
    const corners = [-0.95, 0.95].flatMap((across) => [-2.1, 2.1].flatMap((along) => [0.2, 1.7].map((up) => readSpot(camera, x + across, z, up, along)))).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = (points: Point[]) => {
        const line: Point[] = [];
        for (const point of points) {
            while (line.length > 1 && turn(line.at(-2)!, line.at(-1)!, point) <= 0) line.pop();
            line.push(point);
        }
        return line.slice(0, -1);
    };
    return [...half(corners), ...half([...corners].reverse())];
}
const holds = (hull: Point[], point: Point) => hull.every((from, index) => turn(from, hull[(index + 1) % hull.length]!, point) > 0);

/** Half the width and the height of a name of eight letters and of the ask for a friend in a further row, px, as the styles
 *  give them: on a computer they grow with the window. */
function readWords(width: number, height: number) {
    if (Math.min(width, height) < 500) return { name: { wide: 25, tall: 16 }, ask: { wide: 57, tall: 44 } };
    const unit = width < height ? Math.min(width * 0.02, height * 0.011) : Math.min(width * 0.01, height * 0.0178);
    return { name: { wide: 3.3 * unit, tall: 1.7 * unit }, ask: { wide: 5.5 * unit, tall: Math.max(35, 2.6 * unit) } };
}

/** Where the title ends on a phone, px: beside the menu button on its side, under it upright. */
const titles = { up: 114, low: 60, wide: 152 };
interface Box {
    left: number;
    right: number;
    top: number;
    foot: number;
}
const meet = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.foot && b.top < a.foot;

it.each(pages)("shows everybody and one open place over the menu, mine in the middle, on a page of %i by %i", (width, height, menuTop) => {
    const shape = readShape(width, height);
    const wheels = readWheels(menuTop, height, shape);
    for (let people = 1; people <= 12; people++) {
        const camera = new PerspectiveCamera(50, width / height, 0.2, 7000);
        aimAtLine(camera, readPicture(people, shape, width / height), { wheels, roof: readRoof({ right: 340, bottom: titles[shape] }, width, height, shape, people) }, 0);
        const mine = readBox(camera, { x: 0, z: lineZ });
        expect(Math.abs((mine.left + mine.right) / 2 - 0.5)).toBeLessThan(0.01);
        const spots = Array.from({ length: readPlaces(people) }, (_, place) => readPlaceAt(place, shape));
        const boxes = spots.map((spot) => readBox(camera, spot, 1.8));
        for (const box of boxes) {
            expect(box.left).toBeGreaterThan(0);
            expect(box.right).toBeLessThan(1);
            expect(box.foot * height).toBeLessThan(menuTop + 0.04 * height);
        }
        //  Enough of a truck further on is seen to know it by: a quarter of its back and its roof.
        const hulls = spots.map((spot) => readHull(camera, spot));
        for (const [far, { x, z }] of spots.entries()) {
            const nearer = hulls.filter((_, index) => spots[index]!.z > z + 1);
            const points = [-0.8, -0.4, 0, 0.4, 0.8].flatMap((across) => [[0.7, 2.2], [1.1, 2.2], [1.5, 2.2], [1.7, 1], [1.7, -1]].map(([up, along]) => readSpot(camera, x + across, z, up!, along!)));
            const seen = points.filter((point) => !nearer.some((hull) => holds(hull, point))).length / points.length;
            expect(seen, `place ${far} of ${people}`).toBeGreaterThan(0.25);
        }
        const words = readWords(width, height);
        //  Eight letters of a name: clear of each other, and on a phone of the title.
        const names = spots.map(({ x, z }) => {
            const at = new Vector3(x, readHeight(x, z) + readNameHigh(people, shape, z), z + 1.5).project(camera);
            const foot = (1 - at.y) / 2;
            return { left: (at.x + 1) / 2 - words.name.wide / width, right: (at.x + 1) / 2 + words.name.wide / width, top: foot - words.name.tall / height, foot };
        });
        for (const [index, name] of names.entries()) {
            //  Beside a phone's notch the private match's title ends 340 px in.
            if (index < people && (shape === "up" || (shape === "low" && name.right * width < 340))) expect(name.top * height, `name ${index} of ${people}`).toBeGreaterThan(titles[shape] - 1);
            if (index < people) for (const other of names.slice(0, index)) expect(meet(name, other), `name ${index} of ${people}`).toBe(false);
        }
        //  The open place lies on nobody's name nor on the title, whoever of us left it open: a truck's outline in the near
        //  row, and further on the words alone, whole on the page. In its corner of a low or a short page nothing else stands.
        for (const place of people === 12 ? [] : [1, 2, 4, people].filter((each) => each <= people)) {
            const open = spots[place]!;
            const outline = readAcross(camera, open.x, open.z);
            //  In a wide page with nine and more its corner may touch the end of a long name.
            if (shape === "wide" && people > 8) continue;
            if (isAskCornered((outline.wide / 2) * width, people, shape, height)) continue;
            const { left, right, foot } = names[place]!;
            const middle = shape === "up" && open.x !== 0 ? (open.x > 0 ? 1 - (words.ask.wide + 8) / width : (words.ask.wide + 8) / width) : (left + right) / 2;
            const near = (outline.near + readAcross(camera, 0).middle - readAcross(camera, 0).near) / 2 + 0.5;
            const box = open.z === lineZ ? { left: near - outline.wide / 4, right: near + outline.wide / 4, top: boxes[place]!.foot - (outline.wide * width * 0.46) / height, foot: boxes[place]!.foot } : { left: middle - words.ask.wide / width, right: middle + words.ask.wide / width, top: foot - (words.ask.tall + 2) / height, foot: foot - 2 / height };
            //  The title's letters end a little over its box.
            const title = shape === "wide" ? { left: 0, right: 0, top: 0, foot: 0 } : shape === "low" ? { left: 0, right: 340 / width, top: 0, foot: (titles.low - 4) / height } : { left: 0, right: 1, top: 0, foot: (titles.up - 4) / height };
            expect(meet(box, title), `the open place ${place} of ${people} and the title`).toBe(false);
            for (const [index, name] of names.entries()) if (index !== place && (index < people || place !== people)) expect(meet(box, name), `the open place ${place} and ${index} of ${people}`).toBe(false);
        }
    }
});

it.each(pages.filter(([width, height]) => readShape(width, height) !== "low"))("looks down on the trucks, with a sky for the tornado, and no friend who comes turns it much, on a page of %i by %i", (width, height, menuTop) => {
    const shape = readShape(width, height);
    let last: number | undefined;
    for (let people = 1; people <= 12; people++) {
        const camera = new PerspectiveCamera(50, width / height, 0.2, 7000);
        aimAtLine(camera, readPicture(people, shape, width / height), { wheels: readWheels(menuTop, height, shape), roof: readRoof({ right: 340, bottom: titles[shape] }, width, height, shape, people) }, 0);
        const { x, y, z } = camera.position;
        const down = (Math.atan2(y - readHeight(0, lineZ), z - lineZ - 2.2) * 180) / Math.PI;
        const horizon = (1 - new Vector3(x, y, z - 1000).project(camera).y) / 2;
        expect(down, `${people} people`).toBeGreaterThan(shape === "up" ? 7.9 : 11);
        expect(horizon, `${people} people`).toBeGreaterThan(readPicture(people, shape, width / height).deep === 0 ? 0.2 : 0.04);
        if (last !== undefined) expect(Math.abs(down - last), `from ${people - 1} to ${people}`).toBeLessThan(12);
        last = down;
    }
});

it.each(pages.filter(([width, height]) => readShape(width, height) === "low"))("keeps my name under a title that the platform's buttons push to the middle, on a page of %i by %i", (width, height, menuTop) => {
    const title = { left: 325, right: 460, top: 16, foot: titles.low - 1 };
    for (let people = 1; people < 12; people++) {
        const camera = new PerspectiveCamera(50, width / height, 0.2, 7000);
        aimAtLine(camera, readPicture(people, "low"), { wheels: readWheels(menuTop, height, "low"), roof: readRoof({ right: title.right, bottom: title.foot }, width, height, "low", people) }, 0);
        for (let place = 0; place < people; place++) {
            const { x, z } = readPlaceAt(place, "low");
            const at = new Vector3(x, readHeight(x, z) + readNameHigh(people, "low", z), z + 1.5).project(camera);
            const [middle, foot] = [((at.x + 1) / 2) * width, ((1 - at.y) / 2) * height];
            expect(meet({ left: middle - 25, right: middle + 25, top: foot - 16, foot }, title), `name ${place} of ${people}`).toBe(false);
        }
    }
});

it("gives everybody a place of their own, keeps one open, and moves nobody because another one came or went", () => {
    const where = (names: string) => Object.fromEntries([...names].map((name) => [name, readPlace(name)]));
    arrange(["b"], "b");
    expect(readOpen(1)).toBe(1);
    arrange([..."ab"], "b");
    expect(where("ab")).toEqual({ b: 0, a: 1 });
    expect(readOpen(2)).toBe(2);
    arrange([..."abc"], "b");
    expect(where("abc")).toEqual({ b: 0, a: 1, c: 2 });
    expect(readOpen(3)).toBe(3);
    //  The first one goes: the other stays, and whoever comes next takes the free place.
    arrange([..."bc"], "b");
    expect(where("bc")).toEqual({ b: 0, c: 2 });
    expect(readOpen(2)).toBe(1);
    arrange([..."abc"], "b");
    expect(where("abc")).toEqual({ b: 0, a: 1, c: 2 });
    //  Out of the picture nobody is left, and they come in on their own side.
    arrange([..."abcde"], "b");
    arrange([..."be"], "b");
    expect(where("be")).toEqual({ b: 0, e: 2 });
    //  A full party has no open place, and a match that fills up may be more than one.
    for (const many of [12, 32]) {
        const all = Array.from({ length: many }, (_, index) => `t${index}`);
        arrange(all, "t5");
        const spots = all.map((name) => readPlaceAt(readPlace(name), "wide"));
        expect(new Set(spots.map(({ x, z }) => `${x.toFixed(1)} ${z.toFixed(1)}`)).size).toBe(many);
        expect(readPlace("t5")).toBe(0);
        expect(readOpen(many)).toBeUndefined();
    }
    //  Another room's trucks go by the same names: whoever has the one I had there does not stand in mine.
    arrange(["a"], "a");
    arrange([..."ab"], "b");
    expect(where("ab")).toEqual({ b: 0, a: 1 });
    arrange([], undefined);
});
