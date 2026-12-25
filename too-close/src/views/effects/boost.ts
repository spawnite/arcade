import { AdditiveBlending, BoxGeometry, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry, type BufferGeometry } from "three/webgpu";
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, dot, exp, float, Fn, fract, length, Loop, max, min, mix, normalize, positionGeometry, screenCoordinate, smoothstep, texture3D, uv, varying, vec2, vec3, vec4 } from "three/tsl";
import { CarMode } from "../../car/drive";
import { most, readRow, readSeen, Row, slotNode, turnBy } from "../car/carData";
import type { ShownCar } from "../scene";
import { readBefore } from "../storm/behind";
import { readStormNoise } from "../storm/noise";
import { particleClock } from "./particles";
import { isWarming } from "../warm";
import { often } from "./send";

//  The boost: fire out of both tail pipes. It bangs on the press, burns as a
//  steady jet while held, and coughs as it runs dry.

type Any = any;

/** The mouths of the pipes, in the car's own space (model/parts.py). */
export const pipes = [[-0.5, 0.42, 2.17], [0.5, 0.42, 2.17]] as const;
const { x: pipeX, y: pipeY, z: pipeZ } = { x: pipes[1][0], y: pipes[1][1], z: pipes[1][2] };

export interface Boost {
    /** How hard it burns, 0 to 1 and a little over. */
    power: number;
    /** The bang of the press, 1 and dying off. */
    kick: number;
    /** Set for the one picture in which it is pressed, or coughs. */
    isPressed: boolean;
    isCough: boolean;
    off: number;
    isDry: boolean;
    beat: number;
    feed: number;
}
const kept = new Map<unknown, Boost>();
const none: Boost = { power: 0, kick: 0, isPressed: false, isCough: false, off: 9, isDry: false, beat: 0, feed: 1 };
export const readBoost = (entity: unknown) => kept.get(entity) ?? none;

export function stepBoost(car: ShownCar, seconds: number): Boost {
    let burn = kept.get(car.entity);
    if (!burn) kept.set(car.entity, (burn = { ...none }));
    const isOn = car.isBoosting && car.mode !== CarMode.Lifted;
    //  Out of fuel it goes on and off by itself: that is no new press.
    burn.isPressed = isOn && burn.off > 0.45;
    burn.isCough = false;
    if (burn.isPressed) burn.kick = 1;
    if (isOn) burn.isDry = car.boost < 0.2;
    burn.off = isOn ? 0 : burn.off + seconds;
    const dry = burn.isDry ? (isOn ? 1 - car.boost / 0.2 : 1) : 0;
    burn.beat -= seconds;
    if (burn.beat <= 0) {
        burn.beat = 0.035 + Math.random() * 0.075;
        const was = burn.feed;
        burn.feed = Math.random() < dry * 0.72 ? 0.06 : 1;
        burn.isCough = dry > 0.25 && was < 0.5 && burn.feed === 1 && burn.off < 0.5;
        if (burn.isCough) burn.kick = Math.max(burn.kick, 0.4);
    }
    const isBurning = isOn || (burn.isDry && burn.off < 0.5);
    const wanted = isBurning ? burn.feed * (0.88 + Math.random() * 0.24) * (isOn ? 1 : 0.7) : 0;
    burn.power += (wanted - burn.power) * Math.min(1, seconds * (wanted > burn.power ? 38 : 17));
    if (burn.power < 0.012) burn.power = 0;
    burn.kick = burn.kick < 0.015 ? 0 : burn.kick * Math.exp(-seconds * 6.5);
    return burn;
}

/** What the fire lights on the car's own tail, at a place on it that faces
 *  `way`, both in the car's space. */
export const readBoostLight = /*@__PURE__*/ Fn(([at, way]: [Any, Any]) => {
    const row = readSeen(Row.Boost) as Any;
    const strength = row.x.add(row.y.mul(1.7)) as Any;
    const to = vec3(float(pipeX).sub(at.x.abs()), float(pipeY).sub(at.y), float(pipeZ + 0.3).sub(at.z)) as Any;
    const far = dot(to, to) as Any;
    const faces = clamp(dot(vec3(way.x.mul(at.x.sign()), way.y, way.z), to.div(far.add(0.001).sqrt())).mul(0.8).add(0.2), 0, 1) as Any;
    return vec3(0.68, 0.3, 0.09).mul(strength).mul(faces).div(far.mul(3.4).add(0.16)).mul(smoothstep(4, 0.5, far));
});

const shape = (from: BufferGeometry, each: number) => {
    const made = new InstancedBufferGeometry();
    made.index = from.index;
    for (const name of ["position", "uv"]) made.setAttribute(name, from.getAttribute(name));
    const slots = new InstancedBufferAttribute(new Float32Array(most * each), 1).setUsage(often) as InstancedBufferAttribute;
    made.setAttribute("slot", slots);
    made.instanceCount = 0;
    return { made, slots };
};
const plain = () => {
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
    material.fog = false;
    material.opacityNode = float(1);
    return material;
};
const toClip = (place: Any) => cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(place, 1) as Any)) as Any;
/** Rows of the car's matrix, and a place in the world seen from the car. */
const intoCar = (v: Any) => (readRow(Row.Body) as Any).xyz.mul(v.x).add((readRow(Row.Body + 1) as Any).xyz.mul(v.y)).add((readRow(Row.Body + 2) as Any).xyz.mul(v.z)) as Any;
const outOfCar = (at: Any, w = 1) => turnBy(readRow, float(Row.Body).toInt(), at, w) as Any;
const half = 0.42;

/** The fire: a small box behind each pipe, walked through pixel by pixel, so
 *  it is round and has depth from every side. */
function makeJets() {
    const { made, slots } = shape(new BoxGeometry(1, 1, 1), 2);
    const side = new InstancedBufferAttribute(new Float32Array(most * 2).map((_, index) => (index % 2 ? 1 : -1)), 1);
    made.setAttribute("side", side);
    const material = plain();
    const row = readRow(Row.Boost) as Any;
    const which = attribute("side", "float") as Any;
    const mouth = vec3(which.mul(pipeX), pipeY, pipeZ) as Any;
    const origin = vec3((readRow(Row.Body) as Any).w, (readRow(Row.Body + 1) as Any).w, (readRow(Row.Body + 2) as Any).w) as Any;
    const eye = intoCar(cameraPosition.sub(origin)).sub(mouth) as Any;
    //  Far off it is drawn a little larger, or it would be a dot.
    const far = length(eye) as Any;
    const grown = clamp(far.sub(11).div(30), 0, 1).mul(1.6).add(1) as Any;
    const long = row.x.mul(0.95).add(row.y.mul(0.95)).add(0.02).mul(grown) as Any;
    const box = vec3((positionGeometry as Any).xy.mul(half * 2).mul(grown), (positionGeometry as Any).z.add(0.5).mul(long).sub(0.02)) as Any;
    material.vertexNode = toClip(outOfCar(mouth.add(box)));
    const start = varying(box) as Any;
    const from = varying(eye) as Any;
    const size = varying(vec4(long, grown, which, slotNode)) as Any;
    const seen = readSeen(Row.Boost) as Any;
    const before = varying(readBefore(outOfCar(mouth))) as Any;
    const steps = 14;
    material.colorNode = Fn(() => {
        const way = normalize(start.sub(from)).toVar() as Any;
        const flip = vec3(1).div(way) as Any;
        const lo = vec3(size.y.mul(-half), size.y.mul(-half), -0.02) as Any;
        const hi = vec3(size.y.mul(half), size.y.mul(half), size.x) as Any;
        const near = lo.sub(start).mul(flip) as Any;
        const past = hi.sub(start).mul(flip) as Any;
        const leaves = max(near, past) as Any;
        const deep = max(min(leaves.x, min(leaves.y, leaves.z)), 0) as Any;
        const stride = deep.div(steps).toVar() as Any;
        const grain = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))))) as Any;
        const at = start.add(way.mul(stride.mul(grain))).toVar() as Any;
        const sum = vec3(0).toVar() as Any;
        const clock = particleClock.add(size.w.mul(3.7)).add(size.z.mul(0.61)).toVar() as Any;
        Loop(steps, () => {
            const u = at.z.div(size.x).toVar() as Any;
            const n = texture3D(readStormNoise(), vec3(at.x.mul(0.9).add(clock.mul(0.3)), at.y.mul(0.9), at.z.mul(0.42).sub(clock.mul(3.1))), 0).toVar() as Any;
            //  It is whipped about more the further it is from the pipe, and
            //  left behind by a car that slides.
            const off = at.xy.div(size.y).add(vec2(n.r.sub(0.5), n.g.sub(0.5)).mul(u.mul(0.52))).sub(vec2(seen.z.mul(u).mul(u), u.mul(u).mul(0.1))) as Any;
            const wide = mix(float(0.04), float(0.15), smoothstep(0, 0.5, u)).mul(seen.y.mul(0.75).add(1)).mul(u.mul(-0.35).add(1)) as Any;
            const out = length(off).div(wide).toVar() as Any;
            const torn = u.add(n.g.sub(0.5).mul(2.1)).add(n.r.sub(0.5).mul(1.1)) as Any;
            const sheath = smoothstep(1, 0.15, out).mul(smoothstep(0.98, 0.3, torn)) as Any;
            const core = smoothstep(0.62, 0.05, out).mul(smoothstep(0.62, 0.08, u)).toVar() as Any;
            //  The knots a hard jet stands in, close behind the pipe.
            const knots = cos(at.z.div(size.y).mul(38)).mul(0.5).add(0.5) as Any;
            const lip = smoothstep(1.15, 0.2, out).mul(exp(u.mul(-9))) as Any;
            const tone = mix(vec3(4.6, 0.85, 0.07), vec3(8, 2.7, 0.45), smoothstep(0.75, 0.1, out).mul(smoothstep(0.9, 0.2, u))) as Any;
            sum.addAssign(tone.mul(sheath).add(vec3(20, 12, 5.5).mul(core).mul(knots.mul(0.6).add(0.55))).add(vec3(3, 5.5, 13).mul(lip)).mul(stride));
            at.addAssign(way.mul(stride));
        });
        return sum.mul(min(seen.x.add(seen.y.mul(1.4)), 1.7)).mul(2.1).div(size.y).mul(before);
    })();
    return finish(made, slots, material, 31, 2);
}

/** The light of it on the ground behind the car and in the dust round it. */
function makeHalo() {
    const { made, slots } = shape(new PlaneGeometry(1, 1), 1);
    const material = plain();
    const row = readRow(Row.Boost) as Any;
    const strength = row.x.mul(0.75).add(row.y.mul(1.5)) as Any;
    const middle = outOfCar(vec3(0, pipeY - 0.05, pipeZ + 0.35)) as Any;
    const toEye = cameraPosition.sub(middle) as Any;
    const view = cameraViewMatrix as Any;
    const right = vec3(view.element(0).x, view.element(1).x, view.element(2).x) as Any;
    const over = vec3(view.element(0).y, view.element(1).y, view.element(2).y) as Any;
    const wide = row.y.mul(1.3).add(3.4).add(clamp(length(toEye).sub(12).div(30), 0, 1).mul(2.2)) as Any;
    const placed = middle.add(right.mul((positionGeometry as Any).x.mul(wide))).add(over.mul((positionGeometry as Any).y.mul(wide).mul(0.56).add(max(wide.mul(0.28).sub(0.62), 0).mul(smoothstep(8, 16, length(toEye))))));
    //  It stands some metres nearer than it is, or ground and grass would cut it.
    const clip = toClip(placed).toVar() as Any;
    const nearer = toClip(middle.add(normalize(toEye).mul(length(toEye).mul(0.17).add(2)))) as Any;
    material.vertexNode = vec4(clip.xy, nearer.z.div(nearer.w).mul(clip.w), clip.w);
    const across = uv().sub(0.5).mul(2) as Any;
    const out = length(across) as Any;
    //  From in front the car stands before it.
    const back = varying(smoothstep(-0.2, 0.5, dot(normalize(toEye), outOfCar(vec3(0, 0, 1), 0)))) as Any;
    material.colorNode = vec3(0.34, 0.125, 0.032).mul(exp(out.mul(out).mul(-4.5)).sub(0.011).max(0)).mul(varying(strength.mul(readBefore(middle)))).mul(back);
    return finish(made, slots, material, 30, 1);
}

function finish(made: InstancedBufferGeometry, slots: InstancedBufferAttribute, material: MeshBasicNodeMaterial, order: number, each: number) {
    const mesh = new Mesh(made, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    let count = 0;
    /** Pictures it is drawn cold at the start, so no press waits for its shader. */
    return {
        mesh,
        begin() {
            count = 0;
        },
        put(slot: number) {
            for (let copy = 0; copy < each; copy++) {
                if (slots.array[count] !== slot) {
                    slots.array[count] = slot;
                    slots.needsUpdate = true;
                }
                count++;
            }
        },
        flush() {
            made.instanceCount = isWarming() ? Math.max(count, 1) : count;
            mesh.visible = made.instanceCount > 0;
        },
    };
}

/** The fire of every car, by its slot in the rows of carData.ts. */
export function makeBoosts() {
    const group = new Group();
    group.name = "boosts";
    const parts = [makeHalo(), makeJets()];
    group.add(...parts.map(({ mesh }) => mesh));
    return {
        group,
        begin: () => parts.forEach((part) => part.begin()),
        put: (slot: number) => parts.forEach((part) => part.put(slot)),
        flush: () => parts.forEach((part) => part.flush()),
    };
}
