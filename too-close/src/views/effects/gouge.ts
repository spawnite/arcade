import { readSunbreak } from "../land/landView";
import { Ground, readGroundDetail, readGroundScan } from "../land/scans";
import { press } from "../land/tracks";
import { BufferAttribute, BufferGeometry, Mesh, MeshLambertNodeMaterial, Vector3 } from "three/webgpu";
import { abs, attribute, cameraViewMatrix, float, length, mix, normalView, positionWorld, smoothstep, varying, vec2, vec4 } from "three/tsl";
import { withAir } from "../air";
import { readDrawn } from "../car/ride";
import type { ShownCar } from "../scene";
import { readRings } from "../storm/near";
import { readUnder } from "./soil";
import { often } from "./send";

//  The ground a car broke as it came down: a pit where it struck, furrows
//  where its wheels dug in, and the soil heaped up beside them. On tar, rubber
//  and scratches. The last few stay until newer ones take their place.

type Any = any;
const lanes = 8;
const rows = 44;
const columns = 21;
/** Metres between two rows, and from its middle to its edge. */
const stride = 0.32;
const half = 1.62;

interface Lane {
    car: ShownCar;
    index: number;
    row: number;
    age: number;
    far: number;
    x: number;
    z: number;
    blows: { far: number; hard: number }[];
    isDone: boolean;
}
const total = lanes * rows * columns;
const place = new BufferAttribute(new Float32Array(total * 3), 3).setUsage(often) as BufferAttribute;
const facing = new BufferAttribute(new Float32Array(total * 3).fill(0.577), 3).setUsage(often) as BufferAttribute;
/** The soil's color, and how much of the ground is broken there. */
const tone = new BufferAttribute(new Float32Array(total * 4), 4).setUsage(often) as BufferAttribute;

/** Turned soil of a `color`, solid where its `share` is high and crumbs where
 *  it is low. It is the land's own mud, in the same sun and the same ring, so
 *  it never lies on the ground as a patch of something else. */
export function makeBroken(color: Any, share: Any) {
    const material = new MeshLambertNodeMaterial();
    const flat = vec2((positionWorld as Any).x, (positionWorld as Any).z) as Any;
    const mud = float(Ground.Mud);
    const fine = (readGroundDetail(flat.div(1.7), mud) as Any).toVar();
    const broad = (readGroundDetail(flat.div(3.4), mud) as Any).toVar();
    const clods = fine.z.mul(0.55).add(broad.z.mul(0.45)) as Any;
    material.colorNode = (color as Any).mul(readGroundScan(flat.div(1.7), mud)).mul(mix(float(0.28), float(0.95), smoothstep(0.2, 0.75, clods))).mul(readSunbreak(flat));
    const slope = fine.xy.mul(0.6).add(broad.xy.mul(0.5)) as Any;
    material.normalNode = (normalView as Any).add((cameraViewMatrix as Any).mul(vec4(slope.x, 0, slope.y.negate(), 0)).xyz).normalize();
    const drawRing = (out: Any) => smoothstep(1, 0.2, abs(out)).mul(1.05).add(smoothstep(-7, 0, out).mul(smoothstep(0.4, 0, out)).mul(0.05)).add(smoothstep(2.6, 0, abs(out)).mul(0.1)) as Any;
    material.emissiveNode = readRings(flat, drawRing).mul(clods.mul(0.8).add(0.3));
    //  Its edge is crumbs on the grass, never a line.
    material.opacityNode = smoothstep(0.42, 0.46, (share as Any).add(clods.sub(0.5).mul(1.1))) as Any;
    material.alphaTest = 0.5;
    return withAir(material);
}

function makeMesh() {
    const shape = new BufferGeometry();
    const order: number[] = [];
    for (let lane = 0; lane < lanes; lane++)
        for (let row = 0; row < rows - 1; row++)
            for (let column = 0; column < columns - 1; column++) {
                const at = (lane * rows + row) * columns + column;
                order.push(at, at + 1, at + columns, at + 1, at + columns + 1, at + columns);
            }
    shape.setIndex(order);
    shape.setAttribute("position", place);
    shape.setAttribute("normal", facing);
    shape.setAttribute("tone", tone);
    const own = varying(attribute("tone", "vec4")) as Any;
    const mesh = new Mesh(shape, makeBroken(own.rgb, own.a));
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    return mesh;
}
export const gouges = makeMesh();

const live: Lane[] = [];
let next = 0;
const bell = (value: number, wide: number) => Math.exp(-((value / wide) ** 2));
const rough = (x: number, z: number) => Math.sin(x * 5.3 + z * 2.1) * Math.cos(z * 6.1 - x * 1.7) * 0.6 + Math.sin(x * 13.1 - z * 9.7) * 0.4;
const a = new Vector3();
const b = new Vector3();

/** One row across the way (dx, dz): `blow` how deep it was struck there,
 *  `dug` how deep the wheels cut. */
function lay(lane: Lane, x: number, z: number, dx: number, dz: number, blow: number, dug: number) {
    const ground = readUnder(x, z);
    const wide = half * (0.72 + blow * 0.42 + rough(x, z) * 0.1);
    //  Nothing stands in the pit, nor just round it.
    if (blow + dug > 0.1) press(x, z, dx * 0.5, dz * 0.5, wide * 1.25);
    const first = (lane.index * rows + lane.row) * columns;
    for (let column = 0; column < columns; column++) {
        const u = (column / (columns - 1)) * 2 - 1;
        const out = Math.abs(u);
        const px = x - dz * u * wide;
        const pz = z + dx * u * wide;
        const lump = Math.max(0.1, 1 + rough(px, pz) * 0.55 + rough(px * 2.7 + 4, pz * 2.7) * 0.6);
        //  The pit's floor lies open. What was in it is heaped along its rim.
        const rim = blow * (bell(out - 0.8, 0.12) * 0.34 + bell(u - 0.2, 0.2) * 0.1);
        const banks = dug * (bell(out - 0.87, 0.09) * 0.15 + bell(out - 0.3, 0.13) * 0.11);
        const rut = bell(out - 0.6, ground.isPaved ? 0.13 : 0.2);
        const broken = Math.max(blow * 1.5 * (1 - smooth(0.78, 1, out)), dug * 1.25 * rut + dug * 0.35 * (1 - smooth(0.75, 1, out)));
        const high = ground.isPaved ? 0.02 : 0.035 + (rim + banks) * lump - smooth(0.93, 1, out) * 0.09;
        place.setXYZ(first + column, px, readDrawn(px, pz) + high, pz);
        const shade = (ground.isPaved ? 0.3 : 0.55 + (rim + banks) * 1.8) * (1 + rough(pz * 1.7, px * 1.3) * 0.2);
        tone.setXYZW(first + column, ground.soil[0] * shade, ground.soil[1] * shade, ground.soil[2] * shade, ground.isPaved ? Math.max(dug, blow) * rut : broken);
    }
    //  Every row after it lies on it, so nothing of them shows yet.
    for (let row = lane.row + 1; row < rows; row++)
        for (let column = 0; column < columns; column++) {
            const to = (lane.index * rows + row) * columns + column;
            place.copyAt(to, place, first + column);
            tone.setW(to, 0);
        }
    for (let row = Math.max(0, lane.row - 1); row <= lane.row; row++) turn(lane, row);
    lane.row++;
    //  Only this lane goes to the card again.
    for (const list of [place, facing, tone]) {
        list.addUpdateRange(lane.index * rows * columns * list.itemSize, rows * columns * list.itemSize);
        list.needsUpdate = true;
    }
}
const smooth = (from: number, to: number, value: number) => {
    const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
    return t * t * (3 - 2 * t);
};
function turn(lane: Lane, row: number) {
    const start = lane.index * rows * columns;
    const spot = (r: number, c: number, into: Vector3) => into.fromBufferAttribute(place, start + Math.min(lane.row, Math.max(0, r)) * columns + Math.min(columns - 1, Math.max(0, c)));
    const low = new Vector3();
    for (let column = 0; column < columns; column++) {
        spot(row + 1, column, a).sub(spot(row - 1, column, low));
        spot(row, column + 1, b).sub(spot(row, column - 1, low));
        if (a.lengthSq() < 1e-6) a.set(-b.z, 0, b.x);
        a.cross(b).normalize();
        if (a.y < 0) a.negate();
        facing.setXYZ(start + row * columns + column, a.x, a.y, a.z);
    }
}

/** How deep the blows cut `far` along the way. */
const depth = (lane: Lane, far: number) => lane.blows.reduce((most, { far: from, hard }) => Math.max(most, hard * (far < from ? Math.max(0, 1 - ((from - far) / 0.95) ** 2) : Math.exp(-(((far - from) / 2.3) ** 2)))), 0);

/** `car` struck the ground here. A fall opens new ground, and each later blow
 *  of the same car strikes along the same way. */
export function strikeGround(car: ShownCar, hard: number) {
    const was = live.find((each) => each.car.entity === car.entity && !each.isDone);
    if (was) {
        was.blows.push({ far: was.far, hard: hard * 1.2 });
        return;
    }
    if (hard < 0.9) return;
    const index = next;
    next = (next + 1) % lanes;
    const old = live.findIndex((each) => each.index === index);
    if (old >= 0) live.splice(old, 1);
    const pace = Math.hypot(car.velocity.x, car.velocity.z) || 1;
    const dx = car.velocity.x / pace;
    const dz = car.velocity.z / pace;
    const lane: Lane = { car, index, row: 0, age: 0, far: 0, x: car.position.x, z: car.position.z, blows: [{ far: 0, hard }], isDone: false };
    live.push(lane);
    for (let back = 4; back >= 0; back--) lay(lane, lane.x - dx * back * stride, lane.z - dz * back * stride, dx, dz, depth(lane, -back * stride), 0);
}

export function stepGouges(seconds: number, readHop: (entity: unknown) => number) {
    for (const lane of live) {
        if (lane.isDone) continue;
        lane.age += seconds;
        const { x, z } = lane.car.position;
        let far = Math.hypot(x - lane.x, z - lane.z);
        if (far > 14 || lane.age > 2.4 || lane.row >= rows - 2) {
            lane.isDone = true;
            continue;
        }
        const dx = (x - lane.x) / (far || 1);
        const dz = (z - lane.z) / (far || 1);
        //  Its wheels cut while the slew lasts, but not while they are off it.
        const dug = Math.max(0, 1 - lane.age / 1.9) ** 0.7 * (readHop(lane.car.entity) > 0.05 ? 0.4 : 0.95);
        while (far >= stride && lane.row < rows - 2) {
            far -= stride;
            lane.x += dx * stride;
            lane.z += dz * stride;
            lane.far += stride;
            const isLast = lane.row === rows - 3;
            lay(lane, lane.x, lane.z, dx, dz, isLast ? 0 : depth(lane, lane.far), isLast ? 0 : dug);
        }
    }
}
