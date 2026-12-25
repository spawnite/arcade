import {
    BoxGeometry,
    BufferGeometry,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DoubleSide,
    Float32BufferAttribute,
    Group,
    IcosahedronGeometry,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    InstancedMesh,
    Matrix4,
    Mesh,
    type NodeMaterial,
    MeshBasicNodeMaterial,
    MeshStandardNodeMaterial,
    PlaneGeometry,
    Quaternion,
    Shape,
    ShapeGeometry,
    Texture,
    Vector3,
} from "three/webgpu";
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, exp, float, frontFacing, length, max, mix, normalize, positionGeometry, positionLocal, pow, select, sin, smoothstep, texture, uv, varying, vec2, vec3, vec4 } from "three/tsl";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { Crop, makePlot, readPlot } from "../../world/fields";
import { isOnRoad, readHeight } from "../../world/land";
import { readAir, readPlainAir, withAir, withPlainAir } from "../air";
import { drawing } from "../level";
import { plainNodes, plainShape } from "../plainly";
import { loadGrime } from "../car/carModel";
import { stormUniforms } from "../storm/atmosphere";
import { readBefore } from "../storm/behind";
import { readPull } from "../storm/near";
import type { ShownCar } from "../scene";
import { blowInSight, keptInSight, particleClock } from "./particles";
import { isWarming } from "../warm";
import { makeFresh, often } from "./send";

//  Ground torn loose: sheets of soil that break into crumbs as they fly, dust
//  that hangs after them, and lumps, tufts and lost luggage that bounce.

type Any = any;

/** What lies under a wheel: its soil, and what grows in it. */
export interface Under {
    isPaved: boolean;
    soil: readonly [number, number, number];
    dust: readonly [number, number, number];
    grown: readonly [number, number, number];
    /** 0 bare to 1: how much of what flies is plants. */
    green: number;
    /** 0 dust to 1 mud: how much hangs in the air, how much falls again. */
    wet: number;
}
const wet = [0.075, 0.047, 0.03] as const;
const dry = [0.125, 0.084, 0.052] as const;
const road: Under = { isPaved: true, soil: [0.05, 0.048, 0.047], dust: [0.17, 0.165, 0.155], grown: [0.1, 0.09, 0.07], green: 0, wet: 1 };
const verge: Under = { isPaved: false, soil: dry, dust: [0.16, 0.117, 0.077], grown: [0.16, 0.13, 0.058], green: 0.8, wet: 0.3 };
const under: Record<Crop, Under> = {
    [Crop.Pasture]: { isPaved: false, soil: wet, dust: [0.115, 0.082, 0.054], grown: [0.1, 0.105, 0.04], green: 1, wet: 0.7 },
    [Crop.Wheat]: { isPaved: false, soil: dry, dust: [0.2, 0.147, 0.088], grown: [0.33, 0.235, 0.1], green: 1, wet: 0.1 },
    [Crop.Rows]: { isPaved: false, soil: wet, dust: [0.115, 0.08, 0.052], grown: [0.06, 0.08, 0.03], green: 0.7, wet: 0.8 },
    [Crop.Plowed]: { isPaved: false, soil: wet, dust: [0.112, 0.073, 0.05], grown: [0.1, 0.07, 0.04], green: 0.08, wet: 0.85 },
    [Crop.Hay]: { isPaved: false, soil: dry, dust: [0.24, 0.18, 0.1], grown: [0.36, 0.265, 0.11], green: 0.9, wet: 0 },
    [Crop.Stubble]: { isPaved: false, soil: dry, dust: [0.26, 0.195, 0.115], grown: [0.32, 0.24, 0.12], green: 0.7, wet: 0 },
};
const plot = makePlot();
export function readUnder(x: number, z: number): Under {
    if (isOnRoad(x, z)) return road;
    readPlot(x, z, plot);
    return plot.edge > 0 && plot.field ? under[plot.field.crop] : verge;
}

const mist = [0.3, 0.325, 0.35] as const;
/** What one rear wheel throws at x, y, z: spray off the wet road, clods off
 *  mud, dust off dry ground, in the ground's own color. `much` 0 to 1. */
export function trailWheel(x: number, y: number, z: number, way: { x: number; z: number }, much: number, ground: Under) {
    const pace = Math.hypot(way.x, way.z);
    const quick = Math.min(1, pace / 32);
    if (ground.isPaved) {
        //  A low fan of mist that the car leaves behind, and drops in it.
        trail.add(x + any(0.2), y + 0.3, z + any(0.2), way.x * 0.5 + any(0.9), 0.4 + Math.random() * 1.3 * quick, way.z * 0.5 + any(0.9), 0.45 + Math.random() * 0.45, 0.75 + Math.random() * 0.5 + much * 0.5, 0, 0.09 + quick * 0.09 + much * 0.1, mist, 0.0005, y);
        if (Math.random() < 0.3 * quick) trail.add(x + any(0.1), y + 0.1, z + any(0.1), way.x * 0.55 + any(0.8), 1.4 + Math.random() * 2.2 * quick, way.z * 0.55 + any(0.8), 0.35 + Math.random() * 0.25, 0.22 + Math.random() * 0.25, 1, 0.34, mist);
        return;
    }
    if (Math.random() < ground.wet * 0.55) {
        //  Mud leaves the tread in lumps and strings, up and over.
        trail.add(x + any(0.12), y + 0.25, z + any(0.12), way.x * (0.45 + Math.random() * 0.25) + any(0.7), 2 + Math.random() * 4.2 * quick, way.z * (0.45 + Math.random() * 0.25) + any(0.7), 0.6 + Math.random() * 0.4, 0.2 + Math.random() * 0.4 + much * 0.35, 1, 0.9, Math.random() < ground.green * 0.35 ? chaff(ground) : ground.soil);
        return;
    }
    const dry = 1 - ground.wet;
    trail.add(x + any(0.25), y + 0.25, z + any(0.25), way.x * 0.24 + any(1.4), 0.5 + Math.random(), way.z * 0.24 + any(1.4), 0.7 + Math.random() * (0.4 + dry * 0.5), 1 + dry * 0.5 + much * 0.7, 0, 0.16 + dry * 0.16 + much * 0.07, ground.dust, 0.0005, y);
    //  The bank it leaves: broad, low and slow, longest over dry ground.
    if (Math.random() < (0.08 + dry * 0.24) * quick * (drawing.isBare ? 0.6 : 1)) trail.add(x + any(0.5), y + 0.45, z + any(0.5), way.x * 0.1 + any(0.7), 0.1 + Math.random() * 0.3, way.z * 0.1 + any(0.7), 0.7 + Math.random() * (0.45 + dry * 0.45), 1.6 + dry * 0.5 + much * 0.4, 0, 0.08 + dry * 0.08, ground.dust, 0.0005, y);
}

/** Plants torn small, with the soil still in them. */
const chaffTone: [number, number, number] = [0, 0, 0];
const chaff = ({ grown, soil }: Under) => {
    for (let k = 0; k < 3; k++) chaffTone[k] = (grown[k] ?? 0) * 0.55 + (soil[k] ?? 0) * 0.5;
    return chaffTone;
};
const any = (spread: number) => (Math.random() - 0.5) * 2 * spread;

// ---- soil and dust in the air ----

let share = 1;
/** The share of all that flies which is drawn at all, for a low setting. */
export function setSoilShare(much: number) {
    share = much;
}
/** How many hanging puffs one stands for, as thick as they were (level.ts). */
let thick = 1;
export function setThick(much: number) {
    thick = much;
}
/** A puff's own round, for it leaves a square's corners empty. */
const puffRound = 0.46;
/** Metres above the ground where the dust off a wheel ends. */
const dustTop = 1.25;
/** `thin`: the share of what hangs in the air that is made. What falls is all
 *  made. `most` at once, `mostThick` while each stands for more than one. */
function makeCloud(order: number, thin: number, most: number, mostThick: number, isOffWheels = false) {
    const plane = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute("position", plane.getAttribute("position"));
    geometry.setAttribute("uv", plane.getAttribute("uv"));
    geometry.instanceCount = most;
    const lists = ["birth", "way", "look", "tint"].map((name) => {
        const list = new InstancedBufferAttribute(new Float32Array(most * 4), 4);
        list.setUsage(often);
        geometry.setAttribute(name, list);
        return list;
    }) as [InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute];
    const [birth, way, look, tint] = lists;
    for (let index = 0; index < most; index++) birth.setW(index, -1000);
    const disc = new CircleGeometry(puffRound, 8);
    const rounds = new InstancedBufferGeometry();
    rounds.index = disc.index;
    rounds.setAttribute("position", disc.getAttribute("position"));
    ["birth", "way", "look", "tint"].forEach((name, at) => rounds.setAttribute(name, lists[at]!));
    rounds.instanceCount = mostThick;
    plainShape(geometry, rounds);

    const born = attribute("birth", "vec4") as Any;
    const going = attribute("way", "vec4") as Any;
    //  Size, how heavy (1 falls, 0 hangs), how solid, its own number.
    const drawn = attribute("look", "vec4") as Any;
    const hue = varying(attribute("tint", "vec4")) as Any;
    const age = particleClock.sub(born.w) as Any;
    const share = clamp(age.div(max(going.w, 0.01)), 0, 1) as Any;
    const heavy = drawn.y;
    const drag = mix(float(2.1), float(0.75), heavy) as Any;
    const carried = float(1).sub(exp(age.mul(drag).negate())).div(drag);
    const { inward, far } = readPull(born.xz);
    const blown = vec3(inward.y.mul(0.9).add(inward.x.mul(0.35)), 0.1, inward.x.mul(-0.9).add(inward.y.mul(0.35))).mul(clamp(float(40).div(far), 0, 1.2).mul(age).mul(age).mul(mix(float(4), float(0.8), heavy)));
    const middle = born.xyz.add(going.xyz.mul(carried)).add(blown).add(vec3(0, age.mul(age).mul(heavy).mul(-7.5).add(age.mul(heavy.oneMinus()).mul(0.45)), 0)) as Any;
    const now = going.xyz.mul(exp(age.mul(drag).negate())).add(vec3(0, age.mul(heavy).mul(-15).add(0.01), 0)) as Any;
    const fromEye = middle.sub(cameraPosition) as Any;
    const reach = length(fromEye);
    //  Heavy soil is a sheet drawn out along its way. Dust is round.
    const spin = drawn.w.mul(40).add(age.mul(0.5)) as Any;
    const view = cameraViewMatrix as Any;
    const right = vec3(view.element(0).x, view.element(1).x, view.element(2).x) as Any;
    const over = vec3(view.element(0).y, view.element(1).y, view.element(2).y) as Any;
    const isHeavy = heavy.greaterThan(0.5) as Any;
    const long = select(isHeavy, normalize(now), right.mul(sin(spin)).add(over.mul(cos(spin)))) as Any;
    const wide = normalize(long.cross(fromEye)) as Any;
    const size = drawn.x.mul(select(isHeavy, mix(float(0.45), float(1.25), pow(share, 0.6)), mix(float(0.35), float(1.75), pow(share, 0.5)))) as Any;
    const drawnOut = select(isHeavy, clamp(length(now).mul(0.09), 0, 1.1).add(1), drawn.w.mul(0.8).add(1)) as Any;
    const corner = positionGeometry as Any;
    //  Right before the lens a puff has faded to nothing, and would only cost.
    const isAlive = age.greaterThan(0).and(age.lessThan(going.w)).and(reach.greaterThan(mix(float(3), float(1.2), heavy))) as Any;
    const placed = middle.add(long.mul(corner.y.mul(size).mul(drawnOut))).add(wide.mul(corner.x.mul(size)));
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
    material.fog = false;
    material.vertexNode = select(isAlive, cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(placed, 1) as Any)), vec4(0, 0, 2, 1));

    const across = uv().sub(0.5) as Any;
    const own = varying(drawn.w) as Any;
    const weight = varying(heavy) as Any;
    const seenShare = varying(share) as Any;
    //  The room reads this file too, and has no pictures.
    const sheet = texture(typeof document === "undefined" ? new Texture() : loadGrime()) as Any;
    const spot = vec2(own.mul(7.13), own.mul(3.77)) as Any;
    const fine = sheet.sample(across.mul(vec2(0.62, 0.44)).add(spot)) as Any;
    const broad = sheet.sample(across.mul(0.16).add(spot.mul(1.7)).add(vec2(0, (varying(age) as Any).mul(0.012)))) as Any;
    const round = length(across).mul(2) as Any;
    //  The sheet opens as it goes: solid first, then clots, then crumbs.
    const clots = fine.r.mul(0.62).add(fine.g.mul(0.3)).add(broad.g.mul(0.35)) as Any;
    const torn = clots.add(round.oneMinus().mul(0.95)).sub(0.62).sub(seenShare.mul(0.62)) as Any;
    //  A haze of fines round every clot, so no edge is cut out.
    const solid = smoothstep(0, mix(float(0.2), float(0.55), seenShare), torn).mul(0.62).add(smoothstep(-0.6, 0.35, torn).mul(0.38)).mul(smoothstep(1, 0.55, round)).mul(seenShare.mul(0.2).oneMinus()) as Any;
    const soft = smoothstep(0.98, 0.1, round.add(broad.g.sub(0.5).mul(0.85)).add(fine.g.sub(0.5).mul(0.75))).mul(smoothstep(1, 0.72, round)) as Any;
    //  Between the lens and my own car it thins, by the pixel: a wide puff
    //  beside that line would still lie over the car and whoever it touches.
    const toMine = keptInSight.sub(cameraPosition) as Any;
    const toBlow = blowInSight.xyz.sub(cameraPosition) as Any;
    const readClearing = (toDust: Any): Any => {
        const along = toDust.dot(toMine).div(max(toMine.dot(toMine), 1)) as Any;
        const off = length(toDust.div(max(along, 0.05)).sub(toMine));
        const clearing = float(1).sub(smoothstep(4.8, 1.7, off).mul(smoothstep(1.12, 0.9, along)).mul(0.82));
        //  The same for a blow: the two in it are what there is to see.
        const nearBlow = toDust.dot(toBlow).div(max(toBlow.dot(toBlow), 1)) as Any;
        const offBlow = length(toDust.div(max(nearBlow, 0.05)).sub(toBlow));
        return clearing.mul(float(1).sub(smoothstep(6, 2.8, offBlow).mul(smoothstep(1.25, 1, nearBlow)).mul(blowInSight.w)));
    };
    //  What hangs right before the lens is a veil over all of it, so it goes first.
    const fadeNow = drawn.z.mul(smoothstep(0, 0.05, share)).mul(select(isHeavy, smoothstep(1, 0.8, share), pow(share.oneMinus(), 1.3))).mul(smoothstep(mix(float(3), float(1.2), heavy), mix(float(8.5), float(9), heavy), reach)).mul(readBefore(middle)) as Any;
    const fade = varying(fadeNow) as Any;
    //  Round like a cloud, lit from the low sun's side.
    const facing = normalize((varying(wide) as Any).mul(across.x).add((varying(long) as Any).mul(across.y)).mul(2).sub(normalize(varying(fromEye)).mul(0.55))) as Any;
    const relief = mix(broad.g, fine.g, 0.45).sub(0.5) as Any;
    const lit = clamp(facing.dot(stormUniforms.sun).mul(0.55).add(0.42).add(facing.y.mul(0.2)).add(relief.mul(1.05)), 0, 1) as Any;
    const light = mix(vec3(0.4, 0.42, 0.46), vec3(1.75, 1.32, 0.88), lit) as Any;
    const color = hue.rgb.mul(light).mul(mix(float(1), fine.r.mul(0.9).add(0.55), weight)) as Any;
    material.colorNode = readAir(color, varying(placed));
    //  It thins out toward the ground it lies on, or the ground would cut it.
    const above = (varying(placed) as Any).y.sub(hue.w) as Any;
    //  And out again below a car's windows, so that whoever drives ahead is
    //  seen over it. What was given no ground to lie on is not held down.
    const heldDown = select(hue.w.lessThan(-900), float(1), smoothstep(dustTop, 0.4, above)) as Any;
    const settled = smoothstep(0.02, 0.5, above).mul(heldDown) as Any;
    material.opacityNode = mix(soft.mul(settled), solid.mul(heldDown), weight).mul(fade).mul(readClearing(varying(placed.sub(cameraPosition))));
    plainNodes(material, paintPlainly());
    /** One look at the sheet, and the light and the clearing worked out at the corners. */
    function paintPlainly() {
        const flat = positionGeometry.xy as Any;
        const seen = sheet.sample(varying(flat.mul(vec2(0.5, 0.38)).add(spot))) as Any;
        const from = varying(flat) as Any;
        const out = length(from).mul(2) as Any;
        const lumps = seen.r.mul(0.62).add(seen.g.mul(0.65)).add(out.oneMinus().mul(0.95)).sub(0.62).sub(seenShare.mul(0.62)) as Any;
        const whole = smoothstep(0, varying(mix(float(0.2), float(0.55), share)), lumps).mul(0.62).add(smoothstep(-0.6, 0.35, lumps).mul(0.38)).mul(smoothstep(puffRound * 2, 0.55, out)).mul(seenShare.mul(0.2).oneMinus()) as Any;
        const hung = smoothstep(0.98, 0.1, out.add(seen.g.sub(0.5).mul(1.15))).mul(smoothstep(puffRound * 2, 0.66, out)) as Any;
        const eyeward = fromEye.div(max(reach, 0.01)).mul(0.55) as Any;
        const face = wide.mul(flat.x).add(long.mul(flat.y)).mul(2).sub(eyeward).mul(1.2) as Any;
        const sunned = varying(face.dot(stormUniforms.sun).mul(0.55).add(0.42).add(face.y.mul(0.2))) as Any;
        const shone = mix(vec3(0.4, 0.42, 0.46), vec3(1.75, 1.32, 0.88), clamp(sunned.add(seen.g.sub(0.5).mul(0.6)), 0, 1)) as Any;
        const own = hue.rgb.mul(shone).mul(mix(float(1), seen.r.mul(0.9).add(0.55), weight)) as Any;
        return {
            colorNode: readPlainAir(own, placed),
            opacityNode: mix(hung.mul(settled), whole.mul(heldDown), weight).mul(varying(fadeNow.mul(readClearing(placed.sub(cameraPosition))))),
        };
    }
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    let next = 0;
    let until = 0;
    const fresh = makeFresh(most, lists);
    return {
        mesh,
        add(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, heavy: number, alpha: number, color: readonly [number, number, number], early = 0.0005, ground = -1000) {
            const isHanging = heavy < 0.2;
            const stoodFor = isHanging ? thick : 1;
            if (isOffWheels && isHanging && Math.random() * stoodFor > 1) return;
            //  ponytail: this never holds. `share` is the shader's own here, so all is made, and the look is set to that.
            if (Math.random() > (isHanging ? share * thin : share) / stoodFor) return;
            const shade = 0.75 + Math.random() * 0.5;
            //  Born `early`, it stands there whole in its first picture.
            birth.setXYZW(next, x, y, z, particleClock.value - early);
            way.setXYZW(next, vx, vy, vz, life);
            look.setXYZW(next, size, heavy, isHanging ? (stoodFor > 1 ? 1 - (1 - alpha * 0.8) ** stoodFor : alpha * 0.8) : alpha, Math.random());
            tint.setXYZW(next, color[0] * shade, color[1] * shade, color[2] * shade, ground);
            fresh.note(next);
            next = (next + 1) % (thick > 1 ? mostThick : most);
            until = Math.max(until, particleClock.value + life);
        },
        flush() {
            mesh.visible = isWarming() || particleClock.value < until + 0.1;
            fresh.send();
        },
    };
}

// ---- pieces that bounce ----

//  All of a pool's pieces lie in one list of numbers, a run of `wide` each,
//  oldest first. An object a piece made most of what the page had to clear.
const wide = 21;
const enum At {
    X, Y, Z,
    GoX, GoY, GoZ,
    TurnX, TurnY, TurnZ, TurnW,
    AxisX, AxisY, AxisZ,
    Rate, Size, Age, Life, Still,
    Red, Green, Blue,
}
const first = new Quaternion();
const axis = new Vector3();
function makePieces(geometry: BufferGeometry, material: NodeMaterial, count: number, low: number, bounce: number, drag: number, isCasting = true, air: (material: any) => any = withAir) {
    //  Crumbs may be fewer, a lost mirror or suitcase may not.
    const isMany = count > 100;
    const mesh = new InstancedMesh(geometry, air(material), count);
    mesh.instanceMatrix.setUsage(often);
    mesh.frustumCulled = false;
    mesh.castShadow = isCasting;
    mesh.receiveShadow = true;
    mesh.count = 0;
    mesh.visible = false;
    const colors = new InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3);
    mesh.instanceColor = colors;
    const list = new Float64Array(count * wide);
    let live = 0;
    /** Whether a piece came or went, so the tones moved. */
    let isMoved = false;
    return {
        mesh,
        add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, tone: readonly [number, number, number], whirl = 14, isEven = false) {
            if (isMany && Math.random() > share) return;
            if (live >= count) {
                list.copyWithin(0, wide, live * wide);
                live--;
            }
            const to = live * wide;
            live++;
            isMoved = true;
            first.random();
            axis.set(any(1), any(1), any(1)).normalize();
            list[to + At.X] = x;
            list[to + At.Y] = y;
            list[to + At.Z] = z;
            list[to + At.GoX] = vx;
            list[to + At.GoY] = vy;
            list[to + At.GoZ] = vz;
            list[to + At.TurnX] = first.x;
            list[to + At.TurnY] = first.y;
            list[to + At.TurnZ] = first.z;
            list[to + At.TurnW] = first.w;
            list[to + At.AxisX] = axis.x;
            list[to + At.AxisY] = axis.y;
            list[to + At.AxisZ] = axis.z;
            list[to + At.Rate] = any(whirl);
            list[to + At.Size] = size;
            list[to + At.Age] = 0;
            list[to + At.Life] = life;
            list[to + At.Still] = 0;
            const shade = isEven ? 1 : 0.7 + Math.random() * 0.6;
            list[to + At.Red] = tone[0] * shade;
            list[to + At.Green] = tone[1] * shade;
            list[to + At.Blue] = tone[2] * shade;
        },
        step(seconds: number) {
            //  Those whose time is up go, the rest close up in their order.
            let kept = 0;
            for (let index = 0; index < live; index++) {
                const from = index * wide;
                const age = (list[from + At.Age] ?? 0) + seconds;
                if (age > (list[from + At.Life] ?? 0)) continue;
                list[from + At.Age] = age;
                if (kept !== index) list.copyWithin(kept * wide, from, from + wide);
                kept++;
            }
            if (kept !== live) isMoved = true;
            live = kept;
            //  Its first pictures draw one piece of no size.
            mesh.count = Math.max(live, isWarming() ? 1 : 0);
            mesh.visible = mesh.count > 0;
            const { instanceMatrix } = mesh;
            const place = instanceMatrix.array;
            if (!live) {
                if (!isWarming()) return;
                place.fill(0, 0, 16);
                place[15] = 1;
                instanceMatrix.clearUpdateRanges();
                instanceMatrix.needsUpdate = true;
                return;
            }
            const slows = Math.exp(-seconds * drag);
            const eye = stormUniforms.eye.value;
            const eyeX = eye.x;
            const eyeY = eye.y;
            const eyeZ = eye.z;
            for (let index = 0; index < live; index++) {
                const from = index * wide;
                const size = list[from + At.Size]!;
                let x = list[from + At.X]!;
                let y = list[from + At.Y]!;
                let z = list[from + At.Z]!;
                let qx = list[from + At.TurnX]!;
                let qy = list[from + At.TurnY]!;
                let qz = list[from + At.TurnZ]!;
                let qw = list[from + At.TurnW]!;
                if (!list[from + At.Still]) {
                    let goX = list[from + At.GoX]! * slows;
                    let goY = (list[from + At.GoY]! - 15 * seconds) * slows;
                    let goZ = list[from + At.GoZ]! * slows;
                    x += goX * seconds;
                    y += goY * seconds;
                    z += goZ * seconds;
                    const angle = (list[from + At.Rate]! * seconds) / 2;
                    const s = Math.sin(angle);
                    const w = Math.cos(angle);
                    const ax = list[from + At.AxisX]! * s;
                    const ay = list[from + At.AxisY]! * s;
                    const az = list[from + At.AxisZ]! * s;
                    const tx = ax * qw + w * qx + ay * qz - az * qy;
                    const ty = ay * qw + w * qy + az * qx - ax * qz;
                    const tz = az * qw + w * qz + ax * qy - ay * qx;
                    qw = w * qw - ax * qx - ay * qy - az * qz;
                    qx = tx;
                    qy = ty;
                    qz = tz;
                    const land = readHeight(x, z) + low * size;
                    if (y < land && goY < 0) {
                        y = land;
                        const flat = Math.sqrt(goX * goX + goZ * goZ);
                        goY *= -bounce * (0.6 + Math.random() * 0.8);
                        goX = goX * 0.62 + any(flat * 0.12);
                        goZ = goZ * 0.62 + any(flat * 0.12);
                        //  It rolls the way it goes.
                        axis.set(goZ, any(flat * 0.3), -goX).normalize();
                        list[from + At.AxisX] = axis.x;
                        list[from + At.AxisY] = axis.y;
                        list[from + At.AxisZ] = axis.z;
                        list[from + At.Rate] = Math.min(22, flat / Math.max(0.05, size));
                        if (goY < 0.7 && flat < 1.6) list[from + At.Still] = 1;
                    }
                    list[from + At.X] = x;
                    list[from + At.Y] = y;
                    list[from + At.Z] = z;
                    list[from + At.GoX] = goX;
                    list[from + At.GoY] = goY;
                    list[from + At.GoZ] = goZ;
                    list[from + At.TurnX] = qx;
                    list[from + At.TurnY] = qy;
                    list[from + At.TurnZ] = qz;
                    list[from + At.TurnW] = qw;
                }
                //  One that comes at the lens is gone before it fills the picture.
                const near = Math.sqrt((x - eyeX) ** 2 + (y - eyeY) ** 2 + (z - eyeZ) ** 2);
                const age = list[from + At.Age]!;
                const drawn = size * Math.min(1, (list[from + At.Life]! - age) * 2.5, age * 30, Math.max(0, (near - 2.5) / 5));
                const to = index * 16;
                place[to] = (1 - 2 * (qy * qy + qz * qz)) * drawn;
                place[to + 1] = 2 * (qx * qy + qw * qz) * drawn;
                place[to + 2] = 2 * (qx * qz - qw * qy) * drawn;
                place[to + 3] = 0;
                place[to + 4] = 2 * (qx * qy - qw * qz) * drawn;
                place[to + 5] = (1 - 2 * (qx * qx + qz * qz)) * drawn;
                place[to + 6] = 2 * (qy * qz + qw * qx) * drawn;
                place[to + 7] = 0;
                place[to + 8] = 2 * (qx * qz + qw * qy) * drawn;
                place[to + 9] = 2 * (qy * qz - qw * qx) * drawn;
                place[to + 10] = (1 - 2 * (qx * qx + qy * qy)) * drawn;
                place[to + 11] = 0;
                place[to + 12] = x;
                place[to + 13] = y;
                place[to + 14] = z;
                place[to + 15] = 1;
            }
            //  All that is drawn is written anew, so what was told before may go.
            instanceMatrix.clearUpdateRanges();
            instanceMatrix.addUpdateRange(0, live * 16);
            instanceMatrix.needsUpdate = true;
            if (!isMoved) return;
            isMoved = false;
            for (let index = 0; index < live; index++) for (let k = 0; k < 3; k++) colors.array[index * 3 + k] = list[index * wide + At.Red + k]!;
            colors.clearUpdateRanges();
            colors.addUpdateRange(0, live * 3);
            colors.needsUpdate = true;
        },
    };
}

function makeLump(fine: number) {
    const shape = new IcosahedronGeometry(1, fine);
    const at = shape.getAttribute("position");
    for (let index = 0; index < at.count; index++) {
        const [x, y, z] = [at.getX(index), at.getY(index), at.getZ(index)];
        const broad = Math.sin(x * 3.1 + y * 2.3 + 1) * Math.cos(z * 2.9 - x * 1.7);
        const fine = Math.sin(x * 11.7 + y * 8.9 + z * 13.3) * Math.cos(x * 7.1 - z * 9.7 + y * 5);
        const push = 0.85 + broad * 0.3 + fine * 0.22;
        at.setXYZ(index, x * push * 1.25, y * push * 0.75, z * push);
    }
    //  Each face for itself: it is broken soil, not a stone.
    shape.computeVertexNormals();
    return shape;
}
/** Grass torn out by its root: a few bent blades over a clot. */
function makeTuft() {
    const at: number[] = [];
    const facing: number[] = [];
    let state = 7;
    const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
    for (let blade = 0; blade < 13; blade++) {
        const angle = random() * Math.PI * 2;
        const lean = 0.15 + random() * 0.7;
        const tall = 0.7 + random() * 0.6;
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        const spot = (share: number, side: number): [number, number, number] => {
            const out = lean * share * share * tall;
            const wide = 0.034 * (1 - share * 0.9) * side;
            return [c * out - s * wide, share * tall * (1 - lean * 0.3 * share) - 0.2, s * out + c * wide];
        };
        for (const [low, high] of [[0, 0.5], [0.5, 1]] as const) {
            const quad = [spot(low, -1), spot(low, 1), spot(high, 1), spot(low, -1), spot(high, 1), spot(high, -1)];
            for (const each of quad) at.push(...each);
            for (let k = 0; k < 6; k++) facing.push(c * 0.5, 0.8, s * 0.5);
        }
    }
    const shape = new BufferGeometry();
    shape.setAttribute("position", new Float32BufferAttribute(at, 3));
    shape.setAttribute("normal", new Float32BufferAttribute(facing, 3));
    return shape;
}

const plain = (roughness: number, side?: typeof DoubleSide) => {
    const material = new MeshStandardNodeMaterial({ roughness, metalness: 0 });
    if (side) material.side = side;
    return material;
};
const cloud = makeCloud(25, 0.45, 760, 440);
/** What the wheels leave hanging behind them, apart, so that a chase never
 *  uses up what a blow needs. */
const trail = makeCloud(24, 0.5, 1240, 680, true);
const lumpSkin = plain(0.97);
lumpSkin.colorNode = vec3(1).mul(smoothstep(-1, 1, (positionLocal as Any).y.add((positionLocal as Any).x.mul(0.4))).mul(0.6).add(0.55)) as Any;
const wholeLump = makeLump(2);
plainShape(wholeLump, makeLump(0));
const lumps = makePieces(wholeLump, lumpSkin, 420, 0.5, 0.36, 0.25);
const tufts = makePieces(makeTuft(), plain(0.9, DoubleSide), 200, 0.12, 0.12, 1.4);
const shard = new BufferGeometry();
shard.setAttribute("position", new Float32BufferAttribute([-0.5, -0.3, 0, 0.6, -0.2, 0, 0.05, 0.6, 0], 3));
shard.setAttribute("normal", new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
const shards = makePieces(shard, plain(0.12, DoubleSide), 300, 0.1, 0.4, 0.5, false);

/** What rides on the roofs, by kind (car/model): it flies off in a fall. */
const roll = new CylinderGeometry(0.1, 0.1, 0.62, 14);
const pole = new CylinderGeometry(0.03, 0.03, 1.5, 7);
const luggage = {
    case: makePieces(new RoundedBoxGeometry(0.4, 0.22, 0.52, 2, 0.03), plain(0.55), 10, 0.13, 0.4, 0.12),
    roll: makePieces(roll, plain(0.95), 10, 0.1, 0.3, 0.2),
    can: makePieces(new RoundedBoxGeometry(0.15, 0.36, 0.28, 2, 0.035), plain(0.5), 10, 0.1, 0.45, 0.12),
    bale: makePieces(new RoundedBoxGeometry(0.78, 0.36, 0.45, 2, 0.04), plain(0.97), 6, 0.2, 0.22, 0.12),
    pole: makePieces(pole, plain(0.85), 14, 0.05, 0.3, 0.12),
};
const loads = {
    wagon: [["case", [0.045, 0.05, 0.05]], ["roll", [0.12, 0.115, 0.07]], ["can", [0.18, 0.035, 0.02]]],
    pickup: [["bale", [0.47, 0.29, 0.1]], ["can", [0.18, 0.035, 0.02]], ["pole", [0.15, 0.11, 0.07]], ["pole", [0.15, 0.11, 0.07]], ["pole", [0.15, 0.11, 0.07]]],
    hatch: [["roll", [0.12, 0.115, 0.07]], ["roll", [0.1, 0.035, 0.025]], ["can", [0.18, 0.035, 0.02]], ["pole", [0.1, 0.095, 0.09]], ["pole", [0.1, 0.095, 0.09]]],
} as const;

const readLoad = (body: string): readonly (readonly [keyof typeof luggage, readonly [number, number, number]])[] => (Object.hasOwn(loads, body) ? loads[body as keyof typeof loads] : []);

/** What a slam takes off a door. */
const plasticSkin = plain(0.6);
const strips = makePieces(new RoundedBoxGeometry(0.95, 0.055, 0.02, 1, 0.008), plasticSkin, 10, 0.03, 0.35, 0.3);
const mirrors = makePieces(new RoundedBoxGeometry(0.08, 0.165, 0.235, 2, 0.03), plain(0.35), 8, 0.06, 0.4, 0.12);

/** A fender's skin, bent where it tore: paint outside, bare and dark inside. */
const fender = new Shape();
for (const [x, y] of [[-0.56, -0.2], [-0.58, 0.16], [-0.44, 0.26], [0.1, 0.3], [0.5, 0.24], [0.6, 0.08], [0.56, -0.24], [0.36, -0.26]] as const) fender.lineTo(x, y);
fender.absarc(0.02, -0.26, 0.34, 0, Math.PI, false);
const sheet = new ShapeGeometry(fender, 10);
const bentAt = sheet.getAttribute("position");
for (let index = 0; index < bentAt.count; index++) bentAt.setZ(index, 0.34 * bentAt.getX(index) ** 2 - 0.5 * Math.max(0, bentAt.getY(index)) ** 2 + 0.05 * Math.sin(index * 2.3));
sheet.computeVertexNormals();
const panelSkin = plain(0.36, DoubleSide);
const onPanel = positionGeometry as Any;
//  Caked from the wheel arch up, creased and scraped, so it reads as metal.
const caked = smoothstep(0.62, 0.36, length(onPanel.xy.sub(vec2(0.02, -0.26))).add(sin(onPanel.x.mul(31)).mul(0.035)).add(sin(onPanel.x.mul(13).add(onPanel.y.mul(17))).mul(0.05))) as Any;
const creased = sin(onPanel.x.mul(9).add(onPanel.y.mul(14))).mul(0.16).add(0.62) as Any;
panelSkin.colorNode = select(frontFacing, vec3(mix(creased, 0.12, caked)), vec3(0.1)) as Any;
const panels = makePieces(sheet, panelSkin, 8, 0.05, 0.38, 0.3);

/** Bare, what is lost off a car is one draw of plain boxes, each laid where its own piece would lie. */
const small = [strips, mirrors, panels, ...Object.values(luggage)];
const boxes = new InstancedMesh(new BoxGeometry(1, 1, 1), plain(0.6), 96);
boxes.instanceMatrix.setUsage(often);
boxes.instanceColor = new InstancedBufferAttribute(new Float32Array(96 * 3).fill(1), 3);
boxes.frustumCulled = false;
boxes.visible = false;
withAir(boxes.material as MeshStandardNodeMaterial);
const sides = small.map(({ mesh }) => {
    mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox!;
    return { wide: max.clone().sub(min), middle: max.clone().add(min).multiplyScalar(0.5) };
});
function boxUp(isBare: boolean) {
    let to = 0;
    if (isBare)
        for (const [index, { mesh }] of small.entries()) {
            const { wide, middle } = sides[index]!;
            const from = mesh.instanceMatrix.array;
            mesh.visible = false;
            for (let each = 0; each < mesh.count && to < 96; each++, to++) {
                const [at, into] = [each * 16, to * 16];
                const place = boxes.instanceMatrix.array;
                for (let part = 0; part < 4; part++) {
                    const [x, y, z] = [from[at + part]!, from[at + 4 + part]!, from[at + 8 + part]!];
                    place[into + part] = x * wide.x;
                    place[into + 4 + part] = y * wide.y;
                    place[into + 8 + part] = z * wide.z;
                    place[into + 12 + part] = from[at + 12 + part]! + x * middle.x + y * middle.y + z * middle.z;
                }
                for (let part = 0; part < 3; part++) boxes.instanceColor!.array[to * 3 + part] = mesh.instanceColor!.array[each * 3 + part]!;
            }
        }
    boxes.visible = to > 0;
    if (!to) return;
    boxes.count = to;
    boxes.instanceMatrix.needsUpdate = true;
    boxes.instanceColor!.needsUpdate = true;
}

const pools: ReturnType<typeof makePieces>[] = [lumps, tufts, shards, strips, mirrors, panels, ...Object.values(luggage)];
/** Everything here that is drawn. The cars' group holds it (car/carsView.ts). */
export const soil = new Group();
soil.add(boxes, cloud.mesh, trail.mesh, ...pools.map((pool) => pool.mesh));

export function stepSoil(seconds: number) {
    for (const pool of pools) pool.step(seconds);
    boxUp(drawing.isBare);
    cloud.flush();
    trail.flush();
}

type Way = { x: number; y: number; z: number };
/** A car came down at x, y, z going `way`: the ground goes up ahead of it and
 *  to both sides. `hard` 1 is a fall from the funnel. */
export function burstGround(x: number, y: number, z: number, way: Way, hard: number) {
    const ground = readUnder(x, z);
    const pace = Math.hypot(way.x, way.z) || 1;
    const fx = way.x / pace;
    const fz = way.z / pace;
    /** A push out from the blow: mostly ahead and aside, little of it back. */
    const fan = (least: number, reach: number) => {
        const angle = any(2.1);
        const kick = least + Math.random() * reach;
        const c = Math.cos(angle) * kick;
        const s = Math.sin(angle) * kick * 1.25;
        return [fx * c - fz * s, fz * c + fx * s] as const;
    };
    const solid = ground.isPaved ? 0.6 : 1;
    for (let each = 0; each < (ground.isPaved ? 0 : 120) * hard; each++) {
        const [ox, oz] = fan(2.5, 8.5);
        //  The lens rides with the car, so most of it goes along; the rest stays.
        const keep = Math.random() < 0.7 ? 0.62 + Math.random() * 0.45 : 0.1 + Math.random() * 0.4;
        const isGrown = Math.random() < ground.green * 0.3;
        if (isGrown) {
            cloud.add(x + ox * 0.12, y + 0.2, z + oz * 0.12, way.x * keep + ox, (2 + Math.random() * 6) * (0.5 + hard * 0.5), way.z * keep + oz, 0.7 + Math.random() * 0.6, 0.45 + Math.random() * 0.6, 0.72, 0.85, chaff(ground));
            continue;
        }
        cloud.add(x + ox * 0.12, y + 0.1, z + oz * 0.12, way.x * keep + ox, (3 + Math.random() * 8.5) * (0.5 + hard * 0.5), way.z * keep + oz, 0.7 + Math.random() * 0.75, (0.8 + Math.random() * 1.5) * (0.55 + hard * 0.45), 1, 0.95, ground.soil);
    }
    for (let each = 0; each < 17 * hard; each++) {
        const [ox, oz] = fan(1.5, 6);
        const keep = Math.random() < 0.65 ? 0.6 + Math.random() * 0.5 : 0.05 + Math.random() * 0.4;
        cloud.add(x + ox * 0.2, y + 0.4, z + oz * 0.2, way.x * keep + ox, 0.8 + Math.random() * 4 * hard, way.z * keep + oz, 1.3 + Math.random() * 1, (1.7 + Math.random() * 1.9) * (0.5 + hard * 0.5), 0, 0.62, ground.dust);
    }
    for (let each = 0; each < 85 * hard * solid; each++) {
        const [ox, oz] = fan(1.5, 7.5);
        const keep = 0.3 + Math.random() * 0.75;
        lumps.add(x + ox * 0.1, y + 0.15, z + oz * 0.1, way.x * keep + ox, 2.5 + Math.random() * 8 * (0.4 + hard * 0.6), way.z * keep + oz, (0.035 + Math.random() ** 3 * 0.19) * (ground.isPaved ? 0.45 : 1), 5 + Math.random() * 9, ground.soil);
    }
    for (let each = 0; each < 80 * hard * ground.green; each++) {
        const [ox, oz] = fan(1.5, 6);
        const keep = 0.5 + Math.random() * 0.6;
        tufts.add(x + ox * 0.1, y + 0.2, z + oz * 0.1, way.x * keep + ox, 3 + Math.random() * 7, way.z * keep + oz, 0.16 + Math.random() * 0.28, 2 + Math.random() * 3, chaff(ground));
    }
}

/** A puff of the same dust over a truck's load, for a third of a second: it goes along with the truck, so what changes there changes behind it.
 *  Before my own truck all dust is thin (`readClearing`), so that one takes more of it. */
export function hideLoad({ position: { x, y, z }, yaw, velocity: way, isMine }: ShownCar) {
    const { dust } = readUnder(x, z);
    for (let each = 0; each < (isMine ? 40 : 14); each++) {
        const [out, along] = [any(0.8), any(1.2) + 0.8];
        cloud.add(x + Math.cos(yaw) * out + Math.sin(yaw) * along, y + 0.6 + Math.random() * 1.3, z - Math.sin(yaw) * out + Math.cos(yaw) * along, way.x * 1.35 + any(0.8), way.y + 0.6 + Math.random(), way.z * 1.35 + any(0.8), 0.36 + Math.random() * 0.16, 1.6 + Math.random() * 0.8, 0, 1, dust, 0.03);
    }
}

/** What a tire tears loose as it is dragged, `much` 0 to 1, for one bit of it. */
export function tearGround(x: number, y: number, z: number, way: Way, much: number, ground: Under) {
    const keep = 0.35 + Math.random() * 0.5;
    const size = 0.55 + much * 0.75;
    if (!ground.isPaved && Math.random() < 0.62)
        cloud.add(x + any(0.2), y + 0.05, z + any(0.2), way.x * keep + any(2.2), 1.4 + Math.random() * 4.2 * (0.35 + much), way.z * keep + any(2.2), 0.4 + Math.random() * 0.5, (0.5 + Math.random() * 0.9) * size, 1, 0.9, Math.random() < ground.green * 0.12 ? chaff(ground) : ground.soil);
    else cloud.add(x + any(0.3), y + 0.3, z + any(0.3), way.x * keep * 0.7 + any(1.2), 0.5 + Math.random() * 1.4, way.z * keep * 0.7 + any(1.2), 0.9 + Math.random() * 0.8, (1.1 + Math.random() * 1.2) * size, 0, 0.42, ground.dust, 0.0005, y);
    if (ground.isPaved) return;
    if (Math.random() < 0.55 * much) lumps.add(x, y + 0.1, z, way.x * keep + any(2.5), 1.5 + Math.random() * 5 * much, way.z * keep + any(2.5), 0.03 + Math.random() ** 3 * 0.1, 1.4 + Math.random() * 2, ground.soil);
    if (Math.random() < 0.4 * much * ground.green) tufts.add(x, y + 0.15, z, way.x * keep + any(2.5), 2 + Math.random() * 4 * much, way.z * keep + any(2.5), 0.13 + Math.random() * 0.2, 1.4 + Math.random() * 2, chaff(ground));
}

//  What drivers strapped on, by kind and level, once its file is in (car/carsView.ts). It is drawn whole on a phone too.
//  The scene of each level is kept, so both may have theirs here.
type Pieces = ReturnType<typeof makePieces>;
const strapped = new Map<string, Pieces>();
const keyOf = (kind: string, isBare: boolean) => (isBare ? `${kind}.bare` : kind);
export function holdLoose(kind: string, geometry: BufferGeometry, material: NodeMaterial, isBare: boolean, isFluttering = false) {
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    //  It lies on whichever side it came to rest on, so its middle is half its least side up.
    const low = Math.min(max.x - min.x, max.y - min.y, max.z - min.z) / 2;
    const made = makePieces(geometry, material, isFluttering ? 40 : 12, low, isFluttering ? 0.05 : 0.32, isFluttering ? 1.9 : 0.1, !isBare, isBare ? withPlainAir : withAir);
    //  Three would lay the tone over all of it: the skin takes it, for the cloth alone (car/gear.ts).
    geometry.setAttribute("paint", made.mesh.instanceColor!);
    made.mesh.instanceColor = null;
    const key = keyOf(kind, isBare);
    strapped.set(key, made);
    pools.push(made);
    soil.add(made.mesh);
    //  On a page built anew the next ones may be here before these go.
    const drop = () => {
        if (strapped.get(key) === made) strapped.delete(key);
        pools.splice(pools.indexOf(made), 1);
        soil.remove(made.mesh);
        geometry.dispose();
        material.dispose();
        made.mesh.dispose();
    };
    //  Its mesh, for a warm copy where the file came late.
    return Object.assign(drop, { mesh: made.mesh });
}
/** One of them goes off a roof with the car's own speed and a throw: `up` for how high, `paint` for its cloth. */
export function throwLoose(kind: string, size: number, at: Way, way: Way, up: number, paint: readonly [number, number, number]) {
    strapped.get(keyOf(kind, drawing.isBare))?.add(at.x, at.y + 2.2, at.z, way.x * (0.8 + Math.random() * 0.2) + any(2.5), up * (0.85 + Math.random() * 0.3), way.z * (0.8 + Math.random() * 0.2) + any(2.5), size, 11, paint, 7, true);
}

/** The luggage off one body's roof, and the glass out of its back window. */
export function loseLoad(body: string, x: number, y: number, z: number, way: Way) {
    //  A sold truck's own things are thrown by carEffects.ts.
    for (const [kind, tone] of readLoad(body)) luggage[kind].add(x + any(0.4), y + 1.7, z + any(0.5), way.x * (0.75 + Math.random() * 0.5) + any(3.5), 4 + Math.random() * 4.5, way.z * (0.75 + Math.random() * 0.5) + any(3.5), 1, 9 + Math.random() * 3, tone, 11);
    for (let each = 0; each < 60; each++) shards.add(x + any(0.8), y + 1.2 + any(0.3), z + any(0.8), way.x * (0.5 + Math.random() * 0.5) + any(4), 1.5 + Math.random() * 5, way.z * (0.5 + Math.random() * 0.5) + any(4), 0.03 + Math.random() * 0.06, 1.6 + Math.random() * 2, [0.45, 0.52, 0.5], 24);
}

/** Flakes of a car's paint, bits of its glass and dry mud, off a hit there:
 *  out to both sides of the seam and back along it. */
export function chipOff(x: number, y: number, z: number, way: Way, seam: { nx: number; nz: number; bx: number; bz: number }, tone: readonly [number, number, number]) {
    for (let each = 0; each < 26; each++) {
        const kind = each % 4;
        const place = any(1.3);
        const out = any(4.5);
        const slow = Math.random() * 8;
        const keep = 0.75 + Math.random() * 0.25;
        const color = kind === 0 ? ([0.45, 0.52, 0.5] as const) : kind === 1 ? tone : dry;
        shards.add(
            x + seam.bx * place,
            y + any(0.35),
            z + seam.bz * place,
            way.x * keep + seam.nx * out + seam.bx * slow,
            0.8 + Math.random() * 4.2,
            way.z * keep + seam.nz * out + seam.bz * slow,
            kind > 1 ? 0.03 + Math.random() * 0.07 : 0.02 + Math.random() * 0.04,
            1.2 + Math.random() * 1.6,
            color,
            24,
        );
    }
}

/** A blow tears a car open: a panel in its paint goes over it, one thing off
 *  its rack goes with it, and a window bursts out over the seam. */
export function tearOpen(body: string | undefined, car: Struck, seam: Seam, tone: readonly [number, number, number]) {
    const { x: vx, z: vz } = car.velocity;
    const y = car.position.y;
    //  Up and back from the seam, so it is seen over both cars.
    const fling = (keep: number, out: number, slow: number) => [vx * keep + seam.nx * out + seam.bx * slow, vz * keep + seam.nz * out + seam.bz * slow] as const;
    const [px, pz] = fling(0.86, any(1.5), 1 + Math.random() * 2);
    panels.add(seam.x, y + 1.25, seam.z, px, 6 + Math.random() * 2, pz, 1, 7, tone, 13);
    const kinds = body ? readLoad(body) : [];
    const one = kinds[Math.floor(Math.random() * kinds.length)];
    if (one) {
        const [kind, color] = one;
        const [lx, lz] = fling(0.88, -1 - Math.random() * 2, 1 + Math.random() * 3);
        luggage[kind].add(car.position.x, y + 1.9, car.position.z, lx, 4.5 + Math.random() * 2.5, lz, 1, 8, color, 10);
    }
    for (let each = 0; each < 54; each++) {
        const place = any(1.1);
        const [gx, gz] = fling(0.8 + Math.random() * 0.2, any(4.5), any(5));
        shards.add(seam.x + seam.bx * place, y + 1.25 + any(0.2), seam.z + seam.bz * place, gx, 1.5 + Math.random() ** 1.5 * 7, gz, 0.035 + Math.random() * 0.065, 1 + Math.random() * 1.2, bright, 26);
    }
}
const bright = [1.5, 1.8, 1.75] as const;

/** The ground both cars stood on goes up in clods: from under their sills,
 *  higher at the ends of the seam than between the two. */
export function throwSheet(seam: Seam, way: Way) {
    const ground = readUnder(seam.x, seam.z);
    for (let each = 0; each < 64; each++) {
        const place = any(2.4);
        const isOut = each % 3 !== 0;
        const off = (each % 2 ? 1 : -1) * (isOut ? 1.9 + Math.random() * 0.4 : 0.2);
        const x = seam.x + seam.bx * place + seam.nx * off;
        const z = seam.z + seam.bz * place + seam.nz * off;
        const keep = 0.7 + Math.random() * 0.28;
        const out = Math.sign(off) * (0.6 + Math.random() * 3);
        const gx = way.x * keep + seam.nx * out + seam.bx * place * 1.4;
        const gz = way.z * keep + seam.nz * out + seam.bz * place * 1.4;
        const up = isOut ? 4.5 + Math.random() * 5.5 : 2 + Math.random() * 3;
        const y = readHeight(x, z) + 0.12;
        //  Clods and turf that fall again: dust would hide the two trucks.
        if (each % 6 === 0 && !ground.isPaved) cloud.add(x, y, z, gx, up, gz, 0.3 + Math.random() * 0.2, 0.4 + Math.random() * 0.5, 1, 0.9, ground.soil, 0.01);
        if (each % 3 === 0) tufts.add(x, y, z, gx, up, gz, 0.15 + Math.random() * 0.25, 1.4 + Math.random(), chaff(ground));
        lumps.add(x, y, z, gx, up * 1.1, gz, (0.03 + Math.random() ** 3 * 0.14) * (ground.isPaved ? 0.4 : 1), 2 + Math.random() * 3, ground.soil);
    }
}

interface Struck {
    position: Vector3;
    velocity: Way;
    yaw: number;
}
type Seam = { x: number; z: number; nx: number; nz: number; bx: number; bz: number; long: number };

/** Dust and dry mud a blow shakes off a whole car: it stands in the air in the
 *  car's shape for a moment, while the car goes on from under it. */
export function knockLoose(seam: Seam, y: number, way: Way, car: Struck) {
    const c = Math.cos(car.yaw);
    const s = Math.sin(car.yaw);
    for (let each = 0; each < 34; each++) {
        const isSeam = each < 16;
        const keep = 0.72 + Math.random() * 0.2;
        if (isSeam) {
            //  Out of the seam as it shuts: over it, under it, out of its ends.
            const place = any(seam.long * 1.15);
            const isOver = each % 2 === 0;
            const out = any(2.6);
            cloud.add(seam.x + seam.bx * place, y + (isOver ? 0.95 : 0.4), seam.z + seam.bz * place, way.x * keep + seam.nx * out + seam.bx * (1 + place * 2), isOver ? 1.8 + Math.random() * 3.4 : 0.2 + Math.random(), way.z * keep + seam.nz * out + seam.bz * (1 + place * 2), 0.5 + Math.random() * 0.6, 0.45 + Math.random() * 0.6, 0, 0.62, dustOff, 0.035 + Math.random() * 0.03);
            continue;
        }
        const across = any(0.95);
        const along = any(2);
        const high = 0.45 + Math.random() * (Math.abs(along) > 1 ? 0.5 : 1.1);
        cloud.add(car.position.x + c * across + s * along, y + high, car.position.z - s * across + c * along, way.x * keep + any(1.1), 0.5 + Math.random() * 1.1, way.z * keep + any(1.1), 0.45 + Math.random() * 0.6, 0.45 + Math.random() * 0.55, 0, 0.42, dustOff, 0.04);
    }
    //  What was caked in its arches and on its sills drops out in lumps.
    for (let each = 0; each < 22; each++) {
        const across = (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.2);
        const along = each % 3 ? (each % 2 ? -1.36 : 1.32) + any(0.45) : any(0.8);
        lumps.add(car.position.x + c * across + s * along, y + 0.35 + Math.random() * 0.35, car.position.z - s * across + c * along, way.x * (0.8 + Math.random() * 0.2) + any(2), any(1.4), way.z * (0.8 + Math.random() * 0.2) + any(2), 0.025 + Math.random() ** 3 * 0.09, 2.5 + Math.random() * 3, dry);
    }
}
const dustOff = [0.2, 0.15, 0.1] as const;

/** `car` is shoved sideways off its own tires: those on its far side plow the
 *  ground up in front of them, sheets of it, clods and turf. */
export function kickGround(car: Struck, seam: Seam, much: number) {
    const ground = readUnder(car.position.x, car.position.z);
    const c = Math.cos(car.yaw);
    const s = Math.sin(car.yaw);
    const side = Math.sign(seam.nx * c - seam.nz * s) || 1;
    const { x: vx, z: vz } = car.velocity;
    for (const along of [-1.36, 1.32]) {
        const x = car.position.x + c * side * 0.95 + s * along;
        const z = car.position.z - s * side * 0.95 + c * along;
        const y = readHeight(x, z);
        const spray = (least: number, reach: number) => {
            const kick = least + Math.random() * reach;
            const slew = any(0.55) * kick;
            const keep = 0.55 + Math.random() * 0.45;
            return [vx * keep + seam.nx * kick + seam.bx * slew, vz * keep + seam.nz * kick + seam.bz * slew] as const;
        };
        for (let each = 0; each < (ground.isPaved ? 0 : 7) * much; each++) {
            const [ox, oz] = spray(1.5, 6.5);
            cloud.add(x + any(0.25), y + 0.12, z + any(0.25), ox, 1.8 + Math.random() * 4.6, oz, 0.5 + Math.random() * 0.5, 0.5 + Math.random() * 0.95, 1, 0.95, Math.random() < ground.green * 0.15 ? chaff(ground) : ground.soil, 0.03 + Math.random() * 0.025);
        }
        //  On tar it is the tires that smoke.
        for (let each = 0; each < (ground.isPaved ? 5 : 2) * much; each++) {
            const [ox, oz] = spray(0.8, 3.5);
            cloud.add(x + any(0.4), y + 0.25, z + any(0.4), ox, 0.4 + Math.random() * 1.6, oz, 0.7 + Math.random() * 0.7, 0.8 + Math.random() * 0.9, 0, 0.48, ground.dust, 0.05);
        }
        for (let each = 0; each < 26 * much; each++) {
            const [ox, oz] = spray(1, 6);
            lumps.add(x + any(0.3), y + 0.12, z + any(0.3), ox, 1.8 + Math.random() * 5, oz, (0.03 + Math.random() ** 3 * 0.15) * (ground.isPaved ? 0.35 : 1), 2.5 + Math.random() * 4, ground.soil);
        }
        for (let each = 0; each < 26 * much * ground.green; each++) {
            const [ox, oz] = spray(1, 5);
            tufts.add(x + any(0.3), y + 0.2, z + any(0.3), ox, 2 + Math.random() * 4.5, oz, 0.15 + Math.random() * 0.26, 1.6 + Math.random() * 2.4, chaff(ground));
        }
    }
}

/** One rear tire digs in as the boost comes on: a rooster tail off soil, a
 *  sheet of water and a scorch of rubber off tar. `back` is
 *  behind the car and `out` away from its middle. */
export function digIn(x: number, y: number, z: number, way: Way, back: { x: number; z: number }, out: { x: number; z: number }, ground: Under) {
    const throwOff = (least: number, reach: number, spread: number) => {
        const kick = least + Math.random() * reach;
        const keep = 0.72 + Math.random() * 0.22;
        const aside = Math.random() ** 1.5 * (2.2 + kick * 0.6);
        return [way.x * keep + back.x * kick + out.x * aside + any(spread * 0.6), way.z * keep + back.z * kick + out.z * aside + any(spread * 0.6)] as const;
    };
    if (ground.isPaved) {
        for (let each = 0; each < 26; each++) {
            const [ox, oz] = throwOff(0.5, 4.5, 1.6);
            cloud.add(x + any(0.2), y + 0.15, z + any(0.2), ox, 1.2 + Math.random() * 3.6, oz, 0.4 + Math.random() * 0.35, 0.45 + Math.random() * 0.75, 1, 0.62, mist);
        }
        for (let each = 0; each < 8; each++) {
            const [ox, oz] = throwOff(0, 2.4, 0.9);
            cloud.add(x + any(0.25), y + 0.3, z + any(0.25), ox, 0.5 + Math.random() * 1.1, oz, 0.7 + Math.random() * 0.6, 0.7 + Math.random() * 0.7, 0, 0.34, smoke, 0.03);
        }
        return;
    }
    for (let each = 0; each < 34; each++) {
        const [ox, oz] = throwOff(0.5, 5.5, 1.5);
        cloud.add(x + any(0.18), y + 0.08, z + any(0.18), ox, 1.8 + Math.random() * 5.4, oz, 0.5 + Math.random() * 0.5, 0.5 + Math.random() * 1, 1, 0.95, Math.random() < ground.green * 0.2 ? chaff(ground) : ground.soil);
    }
    for (let each = 0; each < 7; each++) {
        const [ox, oz] = throwOff(0.5, 3, 1.2);
        cloud.add(x + any(0.3), y + 0.35, z + any(0.3), ox, 0.7 + Math.random() * 1.8, oz, 0.8 + Math.random() * 0.7, 1 + Math.random() * 0.9, 0, 0.42, ground.dust, 0.03, y);
    }
    for (let each = 0; each < 26; each++) {
        const [ox, oz] = throwOff(0.5, 5, 1.6);
        lumps.add(x, y + 0.12, z, ox, 2 + Math.random() * 5, oz, 0.03 + Math.random() ** 3 * 0.12, 1.6 + Math.random() * 2, ground.soil);
        if (Math.random() < ground.green * 0.7) tufts.add(x, y + 0.15, z, ox, 2.2 + Math.random() * 4, oz, 0.13 + Math.random() * 0.2, 1.4 + Math.random() * 1.6, chaff(ground));
    }
}
/** Pale smoke out of a chimney, that hangs where the truck was. */
export function smokeFrom(x: number, y: number, z: number, way: Way, much: number) {
    trail.add(x + any(0.05), y + 0.1, z + any(0.05), way.x * 0.55 + any(0.5), 1.1 + Math.random() * 0.9, way.z * 0.55 + any(0.5), 0.9 + Math.random() * 0.6, 0.5 + much * 0.6, 0, 0.32 + much * 0.18, steam);
}
const steam = [0.62, 0.6, 0.57] as const;
/** Half-burnt fuel behind a pipe. */
export function sootFrom(x: number, y: number, z: number, way: Way, back: { x: number; z: number }, much: number) {
    trail.add(x + any(0.08), y + any(0.08), z + any(0.08), way.x * 0.7 + back.x * 3 + any(0.6), 0.35 + Math.random() * 0.7, way.z * 0.7 + back.z * 3 + any(0.6), 0.45 + Math.random() * 0.45, 0.45 + much * 0.6, 0, 0.1 + much * 0.16, soot);
}
const soot = [0.055, 0.05, 0.047] as const;
/** What the rush of a fast car draws along its flank, low down. */
export function drawAlong(x: number, y: number, z: number, way: { x: number; z: number }, ground: Under) {
    trail.add(x, y + 0.3 + Math.random() * 0.3, z, way.x, 0.3 + Math.random() * 1, way.z, 0.5 + Math.random() * 0.4, 0.85 + Math.random() * 0.6, 0, ground.isPaved ? 0.34 : 0.55, ground.isPaved ? mist : ground.dust, 0.0005, y);
}

/** Burnt rubber, paler than what a rubbing fender makes. */
const burnt = [0.48, 0.48, 0.5] as const;
/** Off a rear tire that slides, a bit of it: white smoke off tar, that hangs
 *  where it was made, and a bank of dust with clods in it off a field. */
export function slideOff(x: number, y: number, z: number, way: { x: number; z: number }, much: number, ground: Under) {
    //  Some of it goes along with the car, so its own driver sees it boil.
    const keep = Math.random() < 0.6 ? 0.55 + Math.random() * 0.4 : 0.1 + Math.random() * 0.4;
    if (ground.isPaved) {
        //  Thin enough that the marks show through it.
        if (Math.random() < 0.4) return;
        trail.add(x + any(0.25), y + 0.25, z + any(0.25), way.x * keep + any(1.6), 0.5 + Math.random() * 1.1, way.z * keep + any(1.6), 0.9 + Math.random() * 0.9, 1.1 + Math.random() * 1.1 + much * 0.9, 0, 0.28 + much * 0.3, burnt, 0.01, y);
        return;
    }
    if (Math.random() < 0.5) trail.add(x + any(0.3), y + 0.35, z + any(0.3), way.x * keep + any(2), 0.8 + Math.random() * 1.8, way.z * keep + any(2), 0.7 + Math.random() * 0.7, 1.4 + Math.random() * 1.2 + much, 0, 0.45 + much * 0.25, ground.dust, 0.01, y);
    //  Half as heavy as a clod: a whole one is thinned away this near the lens.
    else trail.add(x + any(0.2), y + 0.15, z + any(0.2), way.x * (keep + 0.2) + any(2.4), 2 + Math.random() * 4.5 * much, way.z * (keep + 0.2) + any(2.4), 0.45 + Math.random() * 0.5, 0.6 + Math.random() * (0.6 + much), 0.45, 1, Math.random() < ground.green * 0.2 ? chaff(ground) : ground.soil, 0.0005, y);
}

/** Smoke off a tire that a bent fender rubs. */
export function rubTire(x: number, y: number, z: number, way: Way, much: number) {
    trail.add(x + any(0.12), y + any(0.12), z + any(0.12), way.x * 0.62 + any(0.6), 0.7 + Math.random() * 0.9, way.z * 0.62 + any(0.6), 0.7 + Math.random() * 0.5, 0.5 + much * 0.55, 0, 0.12 + much * 0.17, smoke);
}
const smoke = [0.36, 0.36, 0.37] as const;

/** A lamp at one corner in bits: clear in front, red behind. */
export function loseLamp(car: Struck, corner: number) {
    const c = Math.cos(car.yaw);
    const s = Math.sin(car.yaw);
    const across = corner % 2 ? 0.7 : -0.7;
    const along = corner > 1 ? 2.1 : -2.1;
    for (let each = 0; each < 26; each++) {
        const keep = 0.74 + Math.random() * 0.28;
        shards.add(car.position.x + c * across + s * along + any(0.15), car.position.y + 0.85 + any(0.12), car.position.z - s * across + c * along + any(0.15), car.velocity.x * keep + c * across * Math.random() * 4 + any(1), 0.8 + Math.random() * 3.4, car.velocity.z * keep - s * across * Math.random() * 4 + any(1), 0.02 + Math.random() * 0.045, 1.4 + Math.random() * 1.6, corner > 1 && each % 4 ? [0.5, 0.02, 0.012] : [0.62, 0.7, 0.68], 26);
    }
}

/** The mirror and the strip off a door, and its pane in a thousand grains. */
export function loseSide(car: Struck, side: number, isPane: boolean) {
    const c = Math.cos(car.yaw);
    const s = Math.sin(car.yaw);
    const { x: vx, z: vz } = car.velocity;
    const put = (across: number, along: number) => [car.position.x + c * across * side + s * along, car.position.z - s * across * side + c * along] as const;
    const [mx, mz] = put(1.0, -0.45);
    const y = car.position.y;
    const slow = () => 0.7 + Math.random() * 0.2;
    mirrors.add(mx, y + 1.2, mz, vx * slow() + c * side * 1.5, 3.4 + Math.random() * 1.6, vz * slow() - s * side * 1.5, 1, 6, [0.03, 0.03, 0.032], 16);
    const [tx, tz] = put(1.0, -0.1);
    strips.add(tx, y + 0.9, tz, vx * slow() + c * side * 1.2, 2.6 + Math.random() * 2, vz * slow() - s * side * 1.2, 1, 6, [0.028, 0.028, 0.03], 13);
    if (!isPane) return;
    for (let each = 0; each < 80; each++) {
        const [x, z] = put(0.8, -0.1 + any(0.4));
        //  Most of it over the roof and out, some of it through the car.
        const out = (Math.random() < 0.7 ? 1 : -1) * side * Math.random() * 3.4;
        const keep = 0.72 + Math.random() * 0.25;
        shards.add(x, y + 1.3 + any(0.2), z, vx * keep + c * out + any(0.9), 0.6 + Math.random() * 3.8, vz * keep - s * out + any(0.9), 0.016 + Math.random() * 0.03, 1.2 + Math.random() * 1.4, [0.62, 0.74, 0.7], 26);
    }
}
