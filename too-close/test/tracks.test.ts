import { PerspectiveCamera, Vector3 } from "three";
import type { Mesh, Renderer, Scene } from "three/webgpu";
import { beforeEach, expect, it, vi } from "vitest";
import { drawing } from "../src/views/level";
import { shown, type ShownCar } from "../src/views/scene";
import { sight } from "../src/views/sight";
import { stepWarm } from "../src/views/warm";
import { bareReach, drawTracks, paintTracks, press, readClose, setBareSheet } from "../src/views/land/tracks";

const span = 96;
const cell = 2;
const wrap = (value: number) => Math.floor((((value % span) + span) % span) / cell);

/** A sheet that keeps, for each of its cells, the place in the world it was last drawn from. */
const sheet = new Map<string, number>();
let drawn = 0;
let cleared = 0;
const card = {
    getRenderTarget: () => null,
    getClearAlpha: () => 1,
    getClearColor: (color: unknown) => color,
    setClearColor: () => undefined,
    setRenderTarget: () => undefined,
    clearColor: () => {
        cleared++;
        sheet.clear();
    },
    render: (scene: Scene) => {
        drawn++;
        const { geometry } = scene.children[0] as Mesh;
        const run = geometry.getAttribute("run");
        const laid = geometry.getAttribute("laid");
        for (let index = 0; index < (geometry as unknown as { instanceCount: number }).instanceCount; index++) {
            const [x, z, dx, dz] = [run.getX(index), run.getY(index), run.getZ(index), run.getW(index)];
            const wide = laid.getX(index);
            const long = Math.hypot(dx, dz) || 1;
            const aside = wide < 0 ? -wide : 1;
            for (let along = 0; along <= long; along += 1)
                for (let off = -aside + 0.5; off < aside; off += 1) {
                    const [atX, atZ] = [x + (dx / long) * along - (dz / long) * off, z + (dz / long) * along + (dx / long) * off];
                    //  What lies over the sheet's edge is cut off, as on a card.
                    if (atX < 0 || atZ < 0 || atX >= span || atZ >= span) continue;
                    const key = `${wrap(atX)},${wrap(atZ)}`;
                    if (wide < 0) sheet.delete(key);
                    else sheet.set(key, car.position.x);
                }
        }
    },
} as unknown as Renderer;

const car = { entity: {}, mode: 0, position: new Vector3() } as unknown as ShownCar;
const eye = new PerspectiveCamera();
function drive(metres: number, turn = 0) {
    for (let gone = 0; gone < metres; gone++) {
        car.position.x += Math.cos(turn);
        car.position.z += Math.sin(turn);
        eye.position.set(car.position.x - 7, 3, car.position.z);
        shown.stormClock += 1 / 30;
        paintTracks();
        drawTracks(card);
    }
}

beforeEach(() => {
    vi.spyOn(shown, "cars", "get").mockReturnValue([car]);
});

it("is nearest on a wheel's line and lets go past three quarters of a metre", () => {
    expect([0, 0.375, 0.75, 2].map(readClose)).toEqual([1, 0.75, 0, 0]);
});

it("a phone's sheet never shows old tracks where its lens comes to", () => {
    drawing.isBare = true;
    sight.camera = eye;
    shown.delta = 1;
    setBareSheet(true);
    drive(400);
    //  Behind the lens are the car's own last metres, and before the car nothing.
    const row = wrap(car.position.z);
    const held = (x: number) => sheet.get(`${wrap(x)},${row}`);
    for (let back = 4; back < bareReach - 8; back += cell) expect(Math.abs((held(car.position.x - back) ?? 1e9) - (car.position.x - back))).toBeLessThan(4);
    for (let on = 4; on < bareReach - 8; on += cell) expect(held(car.position.x + on)).toBeUndefined();
});

it("the phone's sheet turned off draws nothing", () => {
    setBareSheet(false);
    drive(20);
    drawn = cleared = 0;
    drive(60);
    press(car.position.x, car.position.z, 1, 0, 2);
    drawTracks(card);
    expect([drawn, cleared]).toEqual([0, 0]);
    setBareSheet();
});

/** Every cell drawn on, by how many metres from the lens it is taken for. */
function drawnNear(reach: number) {
    let found = 0;
    const [lensX, lensZ] = [eye.position.x, eye.position.z];
    for (let x = -reach; x <= reach; x += cell) for (let z = -reach; z <= reach; z += cell) if (sheet.has(`${wrap(lensX + x)},${wrap(lensZ + z)}`)) found++;
    return found;
}
const fill = () => {
    for (let x = 0; x < span / cell; x++) for (let z = 0; z < span / cell; z++) sheet.set(`${x},${z}`, 0);
};
const look = (x: number, z: number) => {
    eye.position.x += x;
    eye.position.z += z;
    car.position.set(eye.position.x + 7, 0, eye.position.z);
    shown.stormClock += 1 / 30;
    paintTracks();
    drawTracks(card);
};

it("a long stall across both ways leaves nothing old on what the lens comes to", () => {
    drawing.isBare = true;
    sight.camera = eye;
    shown.delta = 1;
    setBareSheet(true);
    drive(60);
    fill();
    look(25, 25);
    //  All that came into the sheet lies over 24 m to those two sides.
    const [lensX, lensZ] = [eye.position.x, eye.position.z];
    let old = 0;
    for (let x = 28; x <= bareReach; x += cell) for (let z = -bareReach; z <= bareReach; z += cell) for (const [onX, onZ] of [[x, z], [z, x]] as const) if (sheet.get(`${wrap(lensX + onX)},${wrap(lensZ + onZ)}`) === 0) old++;
    expect(old).toBe(0);
});

it("a stall of two strips along one way is wiped in the same picture", () => {
    drive(60);
    fill();
    shown.delta = 0.001;
    look(16, 0);
    const [lensX, lensZ] = [eye.position.x, eye.position.z];
    let old = 0;
    for (let x = 34; x <= bareReach; x += cell) for (let z = -bareReach; z <= bareReach; z += cell) if (sheet.get(`${wrap(lensX + x)},${wrap(lensZ + z)}`) === 0) old++;
    expect(old).toBe(0);
});

it("strokes that wait are dropped when the lens is put down elsewhere, and a new storm clears the sheet", () => {
    shown.delta = 1;
    drive(20);
    shown.delta = 0.001;
    drive(3);
    shown.delta = 1;
    look(200, 90);
    expect(drawnNear(bareReach)).toBe(0);
    drive(30);
    expect(drawnNear(bareReach)).toBeGreaterThan(10);
    cleared = 0;
    shown.seed++;
    look(0, 0);
    expect(cleared).toBe(1);
});

it("the stamp is drawn on the loading screen, before any car has gone anywhere, and marks nothing", () => {
    look(0, 0);
    sheet.clear();
    drawn = 0;
    drawTracks(card);
    expect([drawn, sheet.size]).toEqual([1, 0]);
    for (let picture = 0; picture < 12; picture++) stepWarm(true);
    drawTracks(card);
    expect(drawn).toBe(1);
});
