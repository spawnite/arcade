import { BufferGeometry, Float32BufferAttribute, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshStandardNodeMaterial, Vector2, type PerspectiveCamera } from "three/webgpu";
import { attribute, cos, float, floor, fract, length, max, min, mix, normalize, positionGeometry, sin, smoothstep, step, transformNormalToView, uniform, varying, vec2, vec3 } from "three/tsl";
import { roadHalf } from "../../world/land";
import { withAir } from "../air";
import { forFilm } from "../film";
import { shown } from "../scene";
import { readFootAway } from "../storm/near";
import { readHeightNode, readRoadOff } from "./heightNodes";
import { weld } from "./pieces";
import { isTornNear, readScar } from "./scar";
import { Ground, readGroundScan } from "./scans";
import { readHeave } from "./soil";
import { isWarming } from "../warm";

//  What lies loose on the ground the funnel has torn: crumbs, clods and a few
//  lumps as big as a wheel, and between them straw and torn roots.

const count = forFilm(27000, 9600);
const reach = forFilm(74, 44);

/** A lump and a handful of stalks in one shape. Each copy shows one of them:
 *  `kind` 0 is the lump, 1 a stalk. */
function buildLitter() {
    const at: number[] = [];
    const facing: number[] = [];
    const kind: number[] = [];
    const lump = new IcosahedronGeometry(1, 1);
    const ball = lump.getAttribute("position");
    for (let index = 0; index < ball.count; index++) {
        const x = ball.getX(index);
        const y = ball.getY(index);
        const z = ball.getZ(index);
        //  The same push for the same corner, so no face tears off.
        const push = 0.84 + 0.3 * Math.abs(Math.sin(x * 12.7 + y * 7.9 + z * 17.3) * Math.cos(x * 5.1 - z * 9.7));
        at.push(x * push * 1.15, y * push * 0.74, z * push);
        //  Round light over a rough outline, never a cut stone.
        facing.push(x, y, z);
        kind.push(0);
    }
    for (let stalk = 0; stalk < 6; stalk++) {
        const angle = stalk * 1.9 + 0.4;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const long = 0.34 + (stalk % 3) * 0.2;
        const ox = Math.sin(stalk * 4.1) * 1.3;
        const oz = Math.cos(stalk * 2.7) * 1.3;
        const point = (t: number, side: number) => {
            const along = (t - 0.5) * long * 2;
            const bow = Math.sin(t * Math.PI) * (0.04 + (stalk % 2) * 0.1) + 0.04;
            const aside = side * 0.026 * (1.2 - t) + Math.sin(t * 3 + stalk) * 0.14;
            at.push(ox + c * along - s * aside, bow, oz + s * along + c * aside);
            facing.push(-s * 0.3, 1, c * 0.3);
            kind.push(1);
        };
        for (const [a, b] of [[0, 0.34], [0.34, 0.68], [0.68, 1]] as const) {
            point(a, -1);
            point(a, 1);
            point(b, 1);
            point(a, -1);
            point(b, 1);
            point(b, -1);
        }
    }
    const made = new BufferGeometry();
    made.setAttribute("position", new Float32BufferAttribute(at, 3));
    made.setAttribute("facing", new Float32BufferAttribute(facing, 3));
    made.setAttribute("kind", new Float32BufferAttribute(kind, 1));
    return weld(made);
}

export function createClods() {
    const middle = uniform(new Vector2());
    const shape = buildLitter();
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(shape.index);
    for (const name of ["position", "facing", "kind"]) geometry.setAttribute(name, shape.getAttribute(name));
    const seeds = new Float32Array(count * 4);
    let state = 19;
    for (let index = 0; index < seeds.length; index++) {
        state = (state * 16807) % 2147483647;
        seeds[index] = state / 2147483647;
    }
    geometry.setAttribute("seed", new InstancedBufferAttribute(seeds, 4));
    geometry.instanceCount = count;
    const material = new MeshStandardNodeMaterial({ roughness: 1, side: 2 });
    const seed = attribute("seed", "vec4") as any;
    const kind = attribute("kind", "float") as any;
    const size = reach * 2;
    const spot = vec2(seed.x, seed.y).mul(size);
    const place = spot.add(floor(middle.sub(spot).div(size).add(0.5)).mul(size)) as any;
    const away = length(place.sub(middle));
    const off = readRoadOff(place) as any;
    const isField = step(roadHalf - 0.6, min(off.x, off.y));
    const fromFoot = readFootAway(place);
    const stands = max(smoothstep(0.12, 0.45, readScar(place) as any), smoothstep(35, 24, fromFoot).mul(0.7)).mul(smoothstep(reach, reach * 0.8, away)) as any;
    const own = fract(seed.z.mul(37)) as any;
    const isStalk = step(0.7, seed.w) as any;
    //  Three sizes: crumbs, clods as big as a fist or two, and a few great lumps.
    const lumpSize = seed.z.lessThan(0.66).select(mix(float(0.025), float(0.055), own), seed.z.lessThan(0.965).select(mix(float(0.07), float(0.14), own), mix(float(0.13), float(0.2), own))) as any;
    const big = mix(lumpSize, mix(float(0.16), float(0.44), own), isStalk).mul(stands).mul(isField.mul(0.75).add(0.25)).mul(step(kind.sub(isStalk).abs(), 0.5)) as any;
    const turn = fract(seed.w.mul(91)).mul(6.283);
    const c = cos(turn);
    const s = sin(turn);
    const turned = (v: any): any => vec3(v.x.mul(c).sub(v.z.mul(s)), v.y, v.x.mul(s).add(v.z.mul(c)));
    //  A lump sits in the earth it came from.
    const sunk = mix(big.mul(-0.24), float(0.01), isStalk);
    material.positionNode = vec3(place.x, (readHeightNode(place) as any).add(readHeave(place)).add(sunk).sub(stands.lessThan(0.05).select(4, 0)), place.y).add(turned(positionGeometry).mul(big));
    const facing = attribute("facing", "vec3") as any;
    material.normalNode = transformNormalToView(normalize(varying(turned(facing)) as any));
    const tone = varying(own) as any;
    const top = varying(facing.y) as any;
    const isDry = varying(isStalk) as any;
    const soil = mix(vec3(0.064, 0.043, 0.028), vec3(0.106, 0.072, 0.046), top.mul(0.42).add(0.34).add(tone.mul(0.24))).mul(mix(vec3(1), readGroundScan((varying(positionGeometry) as any).xz.add(positionGeometry.y).mul(0.4), float(Ground.Mud)), 0.55)) as any;
    const stalk = tone.lessThan(0.4).select(vec3(0.055, 0.036, 0.022), mix(vec3(0.2, 0.145, 0.07), vec3(0.32, 0.245, 0.125), tone)) as any;
    material.colorNode = mix(soil, stalk, isDry);
    withAir(material);
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    return {
        object: mesh,
        setShare(share: number) {
            geometry.instanceCount = Math.round(count * share);
            mesh.castShadow = share === 1;
        },
        update(camera: PerspectiveCamera) {
            const e = camera.matrixWorld.elements;
            const fx = -(e[8] ?? 0);
            const fz = -(e[10] ?? 1);
            const flat = Math.hypot(fx, fz) || 1;
            const { x, z } = camera.position;
            middle.value.set(x + (fx / flat) * 28, z + (fz / flat) * 28);
            const isBeside = shown.storms.some((storm) => storm.isUp && Math.hypot(storm.x - middle.value.x, storm.z - middle.value.y) < reach + 36);
            mesh.visible = isWarming() || (geometry.instanceCount > 0 && (isBeside || isTornNear(middle.value.x, middle.value.y, reach)));
        },
    };
}
