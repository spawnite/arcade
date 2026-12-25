import { AdditiveBlending, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Vector3, Vector4 } from "three/webgpu";
import { abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, exp, float, Fn, If, length, max, mix, normalize, positionGeometry, positionWorld, renderGroup, select, smoothstep, uniform, uv, varying, vec3, vec4 } from "three/tsl";
import { stormUniforms } from "../storm/atmosphere";
import { readBefore } from "../storm/behind";
import { particleClock } from "./particles";
import { isWarming } from "../warm";
import { makeFresh, often } from "./send";

//  Steel on steel: grains that leave white hot and cool to orange, each drawn
//  as the line it moves while a shutter stands open, and the light they throw
//  on the two flanks they come from.

type Any = any;
const most = 560;
/** Seconds the shutter stands open. */
const open = 0.021;
/** How the lens itself moves: it rides along, and lines are drawn against it. */
const lensWay = uniform(new Vector3()).setGroup(renderGroup) as Any;

function makeGrains() {
    const plane = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute("position", plane.getAttribute("position"));
    geometry.setAttribute("uv", plane.getAttribute("uv"));
    geometry.instanceCount = most;
    const [birth, way, look] = ["birth", "way", "look"].map((name) => {
        const list = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(often) as InstancedBufferAttribute;
        geometry.setAttribute(name, list);
        return list;
    }) as [InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute];
    for (let index = 0; index < most; index++) birth.setW(index, -1000);
    const born = attribute("birth", "vec4") as Any;
    const going = attribute("way", "vec4") as Any;
    //  How hot, how thick, and how high the ground lies there.
    const drawn = attribute("look", "vec4") as Any;
    const age = particleClock.sub(born.w) as Any;
    const share = clamp(age.div(max(going.w, 0.01)), 0, 1) as Any;
    const at = (t: Any) => {
        const spot = born.xyz.add(going.xyz.mul(float(1).sub(exp(t.mul(-1.3))).div(1.3))).add(vec3(0, t.mul(t).mul(-4.9), 0)) as Any;
        //  It bounces once, low.
        const under = drawn.z.sub(spot.y).max(0) as Any;
        return vec3(spot.x, spot.y.add(under.mul(1.32)), spot.z) as Any;
    };
    const back = age.min(open) as Any;
    const head = at(age) as Any;
    const tail = at(age.sub(back)).add(lensWay.mul(back)) as Any;
    const long = positionGeometry.y.add(0.5) as Any;
    const middle = mix(tail, head, long) as Any;
    const fromEye = middle.sub(cameraPosition) as Any;
    const reach = length(fromEye) as Any;
    const side = normalize(head.sub(tail).add(vec3(0, 0.0005, 0)).cross(fromEye)) as Any;
    const thick = max(drawn.y, reach.mul(0.0016)) as Any;
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending });
    material.fog = false;
    const isAlive = age.greaterThan(0).and(age.lessThan(going.w)) as Any;
    material.vertexNode = select(isAlive, cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(middle.add(side.mul(positionGeometry.x.mul(thick))), 1) as Any)), vec4(0, 0, 2, 1));
    const across = abs(uv().x.sub(0.5)).mul(2) as Any;
    const ahead = uv().y as Any;
    //  White at its head while it is young, orange behind and as it cools.
    const cool = varying(share) as Any;
    const heat = varying(drawn.x) as Any;
    const hot = clamp(ahead.mul(1.35).sub(0.25).sub(cool.mul(0.75)).add(heat.sub(1).mul(0.35)), 0, 1) as Any;
    const core = smoothstep(0.55, 0.05, across).mul(hot) as Any;
    const tone = mix(mix(vec3(1.5, 0.2, 0.012), vec3(4.6, 1.25, 0.1), hot), vec3(12, 8.6, 4.4), core) as Any;
    const fade = varying(smoothstep(1, 0.55, share).mul(smoothstep(2, 5, reach)).mul(readBefore(middle))) as Any;
    material.colorNode = tone.mul(heat).mul(smoothstep(1, 0.35, across)).mul(smoothstep(0, 0.45, ahead)).mul(smoothstep(1, 0.96, ahead)).mul(fade);
    material.opacityNode = float(1);
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 32;
    let next = 0;
    let until = 0;
    const fresh = makeFresh(most, [birth, way, look]);
    return {
        mesh,
        add(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, heat: number, thick: number, ground: number) {
            birth.setXYZW(next, x, y, z, particleClock.value - Math.random() * 0.016);
            way.setXYZW(next, vx, vy, vz, life);
            look.setXYZW(next, heat, thick, ground, 0);
            fresh.note(next);
            next = (next + 1) % most;
            until = Math.max(until, particleClock.value + life);
        },
        flush() {
            mesh.visible = isWarming() || particleClock.value < until;
            fresh.send();
        },
    };
}
export const grains = makeGrains();

// ---- the light of it ----

/** Two blows at a time can light what is by them: where, and how strong. */
const lights = [0, 1].map(() => ({
    at: uniform(new Vector4()).setGroup(renderGroup) as Any,
    /** The way the seam runs, and half of how long it is. */
    along: uniform(new Vector4()).setGroup(renderGroup) as Any,
    left: 0,
}));
let turn = 0;

/** What a surface that faces `normal` gets of it. */
export const readGrindLight = /*@__PURE__*/ Fn(([normal]: [Any]) => {
    const sum = vec3(0).toVar() as Any;
    for (const { at, along } of lights)
        If(at.w.greaterThan(0), () => {
            const from = positionWorld.sub(at.xyz) as Any;
            const place = clamp(from.dot(along.xyz), along.w.negate(), along.w) as Any;
            const to = along.xyz.mul(place).sub(from) as Any;
            const far = to.dot(to) as Any;
            const faces = clamp(normal.dot(to.div(far.add(0.0001).sqrt())).mul(0.75).add(0.25), 0, 1) as Any;
            sum.addAssign(vec3(1, 0.42, 0.11).mul(at.w).mul(faces).div(far.mul(2.6).add(0.14)).mul(smoothstep(6, 1, far)));
        });
    return sum;
});

/** A blow at the seam lights both flanks for `strength`'s sake, and dies off. */
export function lightSeam(x: number, y: number, z: number, bx: number, bz: number, long: number, strength: number, isNew: boolean) {
    if (isNew) turn = 1 - turn;
    const light = lights[turn];
    if (!light) return;
    light.at.value.set(x, y, z, light.at.value.w);
    light.along.value.set(bx, 0, bz, long);
    light.left = Math.max(light.left, strength);
}

const was = new Vector3();
export function stepGrind(seconds: number) {
    const eye = stormUniforms.eye.value as Vector3;
    if (seconds > 0) {
        lensWay.value.copy(eye).sub(was).divideScalar(seconds);
        //  A cut to another place is no movement.
        if (lensWay.value.lengthSq() > 120 * 120) lensWay.value.set(0, 0, 0);
    }
    was.copy(eye);
    for (const light of lights) {
        light.left *= Math.exp(-seconds * 13);
        if (light.left < 0.02) light.left = 0;
        light.at.value.w = light.left * (0.55 + Math.random() * 0.75);
    }
    grains.flush();
}
