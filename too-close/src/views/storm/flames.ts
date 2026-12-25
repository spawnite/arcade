import { AdditiveBlending, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Vector2, Vector3 } from "three/webgpu";
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, float, fract, length, max, mix, normalize, positionGeometry, renderGroup, select, sin, smoothstep, uniform, uv, varying, vec2, vec3, vec4 } from "three/tsl";
import { readHeight } from "../../world/land";
import { shown } from "../scene";
import { makeAxis, makeRadius, stormUniforms } from "./atmosphere";
import { fire } from "./fire";
import { storms } from "./storms";

//  The embers that the storm that glows throws.

const u = stormUniforms;

/** The storm they are on. */
const spot = { foot: uniform(new Vector3(0, 0, 1)).setGroup(renderGroup), lean: uniform(new Vector2()).setGroup(renderGroup), own: uniform(0).setGroup(renderGroup), growth: uniform(0).setGroup(renderGroup) };
const readAxis = /*@__PURE__*/ makeAxis(spot);
const readRadius = /*@__PURE__*/ makeRadius(spot);
/** The land's height at its foot. */
const floorAt = uniform(0).setGroup(renderGroup) as any;

/** How many go round the storm, and how many blow past the eye. */
const [roundIt, pastEye] = [300, 170];
/** Metres to each side of the eye in which they do. */
const near = 34;

function createEmbers() {
    const plane = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute("position", plane.getAttribute("position"));
    geometry.setAttribute("uv", plane.getAttribute("uv"));
    const many = roundIt + pastEye;
    const seeds = new Float32Array(many * 4);
    let state = 77;
    for (let at = 0; at < seeds.length; at++) seeds[at] = (state = (state * 16807) % 2147483647) / 2147483647;
    geometry.setAttribute("seed", new InstancedBufferAttribute(seeds, 4));
    const kind = new Float32Array(many).map((_, at) => (at < roundIt ? 0 : 1));
    geometry.setAttribute("kind", new InstancedBufferAttribute(kind, 1));
    geometry.instanceCount = many;
    const seed = attribute("seed", "vec4") as any;
    const isPast = (attribute("kind", "float") as any).greaterThan(0.5) as any;
    const t = u.seconds as any;
    //  Round the storm: out of its foot, up and out as it goes.
    const lives = seed.x.mul(2.6).add(1.8) as any;
    const goneBy = (later: number): any => {
        const age = fract(t.add(later).div(lives).add(seed.y)) as any;
        const h = age.mul(seed.z.mul(52).add(14)).add(age.mul(7).add(seed.w.mul(40)).sin().mul(1.2)) as any;
        const wide = float(10).add(seed.w.mul(8)).add(age.mul(seed.w.mul(30).add(5))) as any;
        const turn = seed.w.mul(97).add(t.add(later).mul(float(19).div(wide))) as any;
        const hub = readAxis(h) as any;
        return vec3(hub.x.add(cos(turn).mul(wide)), floorAt.add(h), hub.y.add(sin(turn).mul(wide)));
    };
    //  Past the eye: on the wind that goes round the storm, in a box that goes with it.
    const away = vec2(cameraPosition.x, cameraPosition.z).sub(vec2(spot.foot.x, spot.foot.y)) as any;
    const far = max(length(away), 1) as any;
    const wind = vec3(away.y.negate().div(far), 0.1, away.x.div(far)).mul(15) as any;
    const past = (later: number): any => {
        const time = t.add(later) as any;
        const free = seed.xyz.mul(near * 2).add(wind.mul(time).mul(seed.w.mul(0.5).add(0.75))).add(vec3(time.mul(2.1).add(seed.x.mul(50)).sin(), time.mul(2.9).add(seed.y.mul(50)).sin(), time.mul(1.7).add(seed.z.mul(50)).cos()).mul(0.7)) as any;
        return cameraPosition.add(fract(free.sub(cameraPosition).div(near * 2)).sub(0.5).mul(near * 2));
    };
    const [now, then] = [0, -0.03].map((later) => select(isPast, past(later), goneBy(later))) as any[];
    const seen = cameraViewMatrix.mul(vec4(now, 1)) as any;
    const moved = seen.sub(cameraViewMatrix.mul(vec4(then, 1))) as any;
    //  One that has just begun again would be drawn across the picture.
    const long = clamp(length(moved.xyz).mul(0.25), 0.02, 0.12) as any;
    const along = normalize(moved.xy.add(1e-5)) as any;
    const size = select(isPast, seed.w.mul(0.007).add(0.005), seed.w.mul(seed.w).mul(0.12).add(0.035)) as any;
    const corner = positionGeometry as any;
    const spread = along.mul(corner.y.mul(long.add(size))).add(vec2(along.y, along.x.negate()).mul(corner.x.mul(size))) as any;
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending });
    material.fog = false;
    material.vertexNode = cameraProjectionMatrix.mul(vec4(seen.xy.add(spread), seen.z, 1)) as any;
    const age = fract(t.div(lives).add(seed.y)) as any;
    const flicker = t.mul(seed.x.mul(9).add(9)).add(seed.y.mul(60)).sin().mul(0.35).add(0.75) as any;
    const lit = varying(flicker.mul(fire.heat).mul(select(isPast, smoothstep(170, 60, far).mul(smoothstep(0.6, 3, seen.z.negate())), smoothstep(0, 0.05, age).mul(smoothstep(1, 0.6, age))))) as any;
    const heat = varying(select(isPast, seed.x, float(1).sub(age.mul(0.8)))) as any;
    const off = (uv() as any).sub(0.5).mul(2) as any;
    const round = smoothstep(1, 0.2, length(off)) as any;
    material.outputNode = vec4(mix(vec3(1.6, 0.25, 0), vec3(4, 1.5, 0.05), heat).mul(lit).mul(round), 1) as any;
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = 22;
    mesh.frustumCulled = false;
    mesh.name = material.name = "storm embers";
    return mesh;
}

export function createFlames(isBare: boolean) {
    const object = new Group();
    object.add(createEmbers());
    object.visible = false;
    return {
        object,
        /** Once a picture, after the fire's own step. */
        update() {
            object.visible = storms.areReady && storms.isBurning && fire.heat.value > 0;
            const storm = shown.storms[fire.own];
            if (!object.visible || !storm) return;
            spot.foot.value.set(storm.x, storm.z, 1);
            spot.lean.value.set(storm.leanX, storm.leanZ);
            spot.own.value = fire.own;
            spot.growth.value = storms.growth[fire.own] ?? 0;
            floorAt.value = readHeight(storm.x, storm.z);
        },
    };
}
