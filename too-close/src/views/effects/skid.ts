import { BufferAttribute, BufferGeometry, Mesh, MeshBasicNodeMaterial } from "three/webgpu";
import { attribute, float, mix, smoothstep, texture, uniform, varying, vec2, vec3 } from "three/tsl";
import { Texture } from "three";
import { CarMode } from "../../car/drive";
import { loadGrime } from "../car/carModel";
import { axleRear, wheelTrack } from "../car/carShape";
import { readDrawn } from "../car/ride";
import { press } from "../land/tracks";
import { shown, type ShownCar } from "../scene";
import { readUnder } from "./soil";
import { isWarming } from "../warm";
import { makeFresh, often, sendAll } from "./send";

//  The dark marks a sliding car's rear tires leave: rubber on tar, turned
//  soil on a field. They stay for the round, until newer ones take their place.

type Any = any;
const most = 6000;
/** Metres between two edges of a mark. */
const stride = 0.7;
const place = new BufferAttribute(new Float32Array(most * 12), 3).setUsage(often) as BufferAttribute;
/** Across it -1 to 1, metres along it, how hard it was pressed, 1 on tar. */
const look = new BufferAttribute(new Float32Array(most * 16), 4).setUsage(often) as BufferAttribute;
/** Which it was of all marks, so the oldest fade before they are taken. */
const born = new BufferAttribute(new Float32Array(most * 4).fill(-1e6), 1).setUsage(often) as BufferAttribute;
const laid = uniform(0);
const shape = new BufferGeometry();

function makeMarks() {
    const order: number[] = [];
    for (let each = 0; each < most; each++) order.push(each * 4, each * 4 + 1, each * 4 + 2, each * 4 + 1, each * 4 + 3, each * 4 + 2);
    shape.setIndex(order);
    shape.setAttribute("position", place);
    shape.setAttribute("look", look);
    shape.setAttribute("born", born);
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: 2 });
    const seen = varying(attribute("look", "vec4")) as Any;
    const sheet = texture(typeof document === "undefined" ? new Texture() : loadGrime()) as Any;
    //  Rubber lies in streaks along the way, soil in crumbs.
    const streaks = sheet.sample(vec2(seen.x.mul(0.19), seen.y.mul(0.035))) as Any;
    const crumbs = sheet.sample(vec2(seen.x.mul(0.12), seen.y.mul(0.34))) as Any;
    const isTar = seen.w as Any;
    const off = seen.x.abs() as Any;
    const rubber = smoothstep(1, 0.62, off).mul(streaks.g.mul(1.1).add(0.42).min(1)).mul(off.sub(0.5).abs().mul(0.5).add(0.72)) as Any;
    const soil = smoothstep(0.55, 0.85, float(1.45).sub(off).add(crumbs.r.sub(0.5).mul(0.95))) as Any;
    material.colorNode = mix(vec3(0.02, 0.0125, 0.0075), vec3(0.0035, 0.0035, 0.004), isTar);
    material.opacityNode = mix(soil.mul(0.8), rubber.mul(0.86), isTar).mul(seen.z).mul(smoothstep(most, most * 0.85, laid.sub(varying(attribute("born", "float")) as Any)));
    material.fog = false;
    material.polygonOffset = true;
    material.polygonOffsetFactor = -1;
    material.polygonOffsetUnits = -4;
    const mesh = new Mesh(shape, material);
    mesh.frustumCulled = false;
    //  Under the dark that lies beneath a car.
    mesh.renderOrder = 0;
    return mesh;
}
export const skids = makeMarks();

interface End {
    x: number;
    z: number;
    along: number;
    much: number;
    /** Its two edges where the mark ends now. */
    ax: number;
    az: number;
    bx: number;
    bz: number;
}
const ends = new Map<unknown, [End | undefined, End | undefined]>();
let next = 0;
let seed = Number.NaN;
/** A piece of a mark is four corners. */
const fresh = makeFresh(most, [place, look, born], 4);

/** How hard its rear tires slide over the ground, 0 to 1. */
export const readSlide = (car: ShownCar) => {
    if (car.mode !== CarMode.Ground || car.above > 0.05) return 0;
    const pace = Math.hypot(car.velocity.x, car.velocity.z);
    if (pace < 5) return 0;
    const aside = Math.min(1, Math.max(0, (Math.abs(car.slide) - 4) / 7));
    //  A locked wheel drags even while the car still runs straight.
    return Math.max(aside, car.isDrifting ? 0.45 : 0);
};

export function stepSkids() {
    if (seed !== shown.seed) {
        seed = shown.seed;
        born.array.fill(-1e6);
        sendAll(born);
        ends.clear();
    }
    for (const car of shown.cars) {
        const much = readSlide(car);
        let pair = ends.get(car.entity);
        if (!much) {
            if (pair) pair[0] = pair[1] = undefined;
            continue;
        }
        if (!pair) ends.set(car.entity, (pair = [undefined, undefined]));
        const c = Math.cos(car.yaw);
        const s = Math.sin(car.yaw);
        for (const side of [0, 1] as const) {
            const across = side ? wheelTrack : -wheelTrack;
            lay(pair, side, car.position.x + c * across + s * axleRear, car.position.z - s * across + c * axleRear, much, s, c);
        }
    }
    skids.visible = laid.value > 0 || isWarming();
    //  Marks not yet laid have no size, and are not sent.
    shape.setDrawRange(0, Math.min(most, Math.max(1, laid.value)) * 6);
    fresh.send();
}

/** `s`, `c`: the way the car's tail points, for how wide the tire drags. */
function lay(pair: [End | undefined, End | undefined], side: 0 | 1, x: number, z: number, much: number, s: number, c: number) {
    const was = pair[side];
    const dx = x - (was?.x ?? x);
    const dz = z - (was?.z ?? z);
    const far = Math.hypot(dx, dz);
    if (!was || far > 6) {
        pair[side] = { x, z, along: Math.random() * 40, much: 0, ax: x, az: z, bx: x, bz: z };
        return;
    }
    if (far < stride) return;
    const wx = dx / far;
    const wz = dz / far;
    //  Sideways a tire is as long as it bears, end on only as wide.
    const wide = 0.13 + Math.abs(wx * c - wz * s) * 0.12;
    const isTar = readUnder(x, z).isPaved;
    const half = isTar ? wide : wide + 0.09;
    const now: End = { x, z, along: was.along + far, much, ax: x - wz * half, az: z + wx * half, bx: x + wz * half, bz: z - wx * half };
    if (was.much === 0) Object.assign(was, { ax: was.x - wz * half, az: was.z + wx * half, bx: was.x + wz * half, bz: was.z - wx * half });
    //  Grass that stood there lies under it.
    if (!isTar) press(was.x, was.z, dx, dz, half + 0.12);
    const at = next * 4;
    const set = (corner: number, px: number, pz: number, across: number, along: number, hard: number) => {
        place.setXYZ(at + corner, px, readDrawn(px, pz) + 0.022, pz);
        look.setXYZW(at + corner, across, along, hard, isTar ? 1 : 0);
        born.setX(at + corner, laid.value);
    };
    set(0, was.ax, was.az, -1, was.along, was.much);
    set(1, was.bx, was.bz, 1, was.along, was.much);
    set(2, now.ax, now.az, -1, now.along, now.much);
    set(3, now.bx, now.bz, 1, now.along, now.much);
    fresh.note(next);
    next = (next + 1) % most;
    laid.value++;
    pair[side] = now;
}
