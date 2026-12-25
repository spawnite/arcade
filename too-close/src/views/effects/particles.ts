import {
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    AdditiveBlending,
    DoubleSide,
    Mesh,
    MeshBasicNodeMaterial,
    PlaneGeometry,
    Vector3,
    Vector4,
} from "three/webgpu";
import {
    attribute,
    cameraPosition,
    cameraProjectionMatrix,
    cameraViewMatrix,
    clamp,
    cos,
    exp,
    float,
    length,
    max,
    mix,
    normalize,
    positionGeometry,
    pow,
    sin,
    smoothstep,
    texture3D,
    renderGroup,
    uniform,
    uv,
    varying,
    vec2,
    vec3,
    vec4,
    select,
} from "three/tsl";
import { readAir, readPlainAir } from "../air";
import { plainNodes } from "../plainly";
import { readBefore } from "../storm/behind";
import { readPull } from "../storm/near";
import { readStormNoise } from "../storm/noise";
import { makeFresh, often } from "./send";

//  Puffs and sparks. A particle is written once, as it is born; the shader
//  carries it from there: its own speed, the drag of the air, its rise, and
//  the funnel's wind.

export const particleClock = uniform(0).setGroup(renderGroup);

interface Pool {
    mesh: Mesh;
    spawn(
        x: number,
        y: number,
        z: number,
        vx: number,
        vy: number,
        vz: number,
        life: number,
        size: number,
        r: number,
        g: number,
        b: number,
        alpha: number,
    ): void;
    flush(): void;
}

/** My own car: dust between it and the camera thins out. */
export const keptInSight = uniform(new Vector3());
/** The blow nearest the lens: dust before its two cars thins too, by `w`. */
export const blowInSight = uniform(new Vector4());

function makePool(most: number, isSpark: boolean): Pool {
    const plane = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute("position", plane.getAttribute("position"));
    geometry.setAttribute("uv", plane.getAttribute("uv"));
    const make = () => {
        const each = new InstancedBufferAttribute(new Float32Array(most * 4), 4);
        each.setUsage(often);
        return each;
    };
    const birth = make();
    const way = make();
    const look = make();
    for (let index = 0; index < most; index++) birth.setW(index, -1000);
    geometry.setAttribute("birth", birth);
    geometry.setAttribute("way", way);
    geometry.setAttribute("look", look);
    geometry.instanceCount = most;

    const born = attribute("birth", "vec4") as any;
    const going = attribute("way", "vec4") as any;
    const drawn = attribute("look", "vec4") as any;
    const age = particleClock.sub(born.w) as any;
    const life = max(going.w, 0.01);
    const share = clamp(age.div(life), 0, 1) as any;
    const drag = isSpark ? 1.1 : 1.9;
    const carried = float(1).sub(exp(age.mul(-drag))).div(drag);
    const start = born.xyz;
    //  The funnel takes hold of what floats: round and in, more the longer
    //  it hangs.
    const { inward, far } = readPull(start.xz);
    const pull = clamp(float(46).div(far), 0, 1.3).mul(isSpark ? 0.3 : 1);
    const wind = vec3(
        inward.y.mul(0.9).add(inward.x.mul(0.35)),
        isSpark ? 0 : 0.22,
        inward.x.mul(-0.9).add(inward.y.mul(0.35)),
    ).mul(pull.mul(age).mul(age).mul(6));
    const middle = start
        .add(going.xyz.mul(carried))
        .add(wind)
        .add(vec3(0, isSpark ? age.mul(age).mul(-6) : age.mul(0.5), 0)) as any;
    const size = drawn.w;
    const isAlive = age.greaterThan(0).and(age.lessThan(life));
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    material.fog = false;
    const corner = positionGeometry;
    const packed = drawn.z;
    const fromEye = middle.sub(cameraPosition);
    if (isSpark) {
        material.blending = AdditiveBlending;
        //  Its width is laid across the look, so its back faces the eye.
        material.side = DoubleSide;
        const now = going.xyz.mul(exp(age.mul(-drag))).add(vec3(0, age.mul(-12), 0)) as any;
        const along = normalize(now) as any;
        const side = normalize(along.cross(fromEye));
        const place = middle
            .add(along.mul(corner.y.mul(size).mul(clamp(length(now).mul(0.04), 0.3, 1.5))))
            .add(side.mul(corner.x.mul(size).mul(0.032)));
        material.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(select(isAlive, place, vec3(0, -9999, 0)) as any, 1)));
        //  Next to the lens a spark would be a bar over the picture.
        const fade = varying(pow(share.oneMinus(), 1.5).mul(smoothstep(2.5, 7, length(fromEye))).mul(readBefore(middle))) as any;
        const edge = smoothstep(0.5, 0.1, uv().x.sub(0.5).abs()).mul(smoothstep(0.5, 0.2, uv().y.sub(0.5).abs()));
        material.colorNode = (varying(drawn.xyz) as any).mul(fade).mul(edge);
        material.opacityNode = float(1);
    } else {
        const seed = varying(born.w.mul(17.3).add(start.x)) as any;
        const turn = born.w.mul(9).add(start.z).add(age.mul(0.7));
        const c = cos(turn);
        const s = sin(turn);
        const grown = size.mul(mix(float(0.42), float(1.9), pow(share, 0.6)));
        const view = cameraViewMatrix.mul(vec4(middle, 1)) as any;
        const flat = vec2(corner.x.mul(c).sub(corner.y.mul(s)), corner.x.mul(s).add(corner.y.mul(c))).mul(grown);
        const placed = vec4(view.x.add(flat.x), view.y.add(flat.y), view.z, 1);
        material.vertexNode = select(isAlive, cameraProjectionMatrix.mul(placed), vec4(0, 0, 2, 1));
        const across = uv().sub(0.5) as any;
        const shape = texture3D(readStormNoise(), vec3(across.x.mul(0.55), across.y.mul(0.55), seed.mul(0.137).add((varying(age) as any).mul(0.05)))).r;
        const round = smoothstep(0.5, 0.08, length(across).add(shape.sub(0.5).mul(0.34)));
        const toMine = keptInSight.sub(cameraPosition) as any;
        const along = fromEye.dot(toMine).div(max(toMine.dot(toMine), 1)) as any;
        const offLine = length(fromEye.sub(toMine.mul(along)));
        const clearing = float(1).sub(
            smoothstep(8, 3, offLine).mul(smoothstep(1.12, 0.92, along)).mul(smoothstep(0, 0.05, along)).mul(0.85),
        );
        const toBlow = blowInSight.xyz.sub(cameraPosition) as any;
        const nearBlow = fromEye.dot(toBlow).div(max(toBlow.dot(toBlow), 1)) as any;
        const opened = float(1).sub(
            smoothstep(8.5, 4, length(fromEye.sub(toBlow.mul(nearBlow)))).mul(smoothstep(1.3, 1, nearBlow)).mul(blowInSight.w),
        );
        const alpha = varying(packed.mul(smoothstep(0, 0.08, share)).mul(pow(share.oneMinus(), 1.4)).mul(smoothstep(2, 11, length(fromEye))).mul(clearing).mul(opened).mul(readBefore(middle))) as any;
        const placeSeen = varying(middle) as any;
        //  Lit from the low sun's side and dark under.
        const sunSide = clamp(across.y.mul(0.9).add(0.55).add(shape.sub(0.5).mul(0.8)), 0, 1);
        const lit = mix(vec3(0.42, 0.45, 0.47), vec3(1.55, 1.24, 0.86), sunSide);
        const hue = varying(drawn.x) as any;
        const dirt = mix(vec3(0.125, 0.088, 0.055), vec3(0.2, 0.2, 0.19), hue);
        const color = dirt.mul(lit).mul(varying(drawn.y)) as any;
        material.colorNode = readAir(color, placeSeen);
        plainNodes(material, { colorNode: readPlainAir(color, middle) });
        material.opacityNode = round.mul(alpha);
    }
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = isSpark ? 32 : 24;
    let next = 0;
    const fresh = makeFresh(most, [birth, way, look]);
    return {
        mesh,
        spawn(x, y, z, vx, vy, vz, life, size, r, g, b, alpha) {
            birth.setXYZW(next, x, y, z, particleClock.value - 0.0005);
            way.setXYZW(next, vx, vy, vz, life);
            look.setXYZW(next, r, g, isSpark ? b : alpha, size);
            fresh.note(next);
            next = (next + 1) % most;
        },
        flush() {
            fresh.send();
        },
    };
}

export const puffs = makePool(2600, false);
export const sparks = makePool(900, true);

let share = 1;
let owed = 0;
/** The share of the puffs that fly, each the larger for those it stands for. */
export function setPuffShare(much: number) {
    share = much;
}

/** A puff of dirt; `gray` 0 is soil, 1 is spray off the road. */
export function puff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    alpha: number,
    gray = 0,
    light = 1,
) {
    owed += share;
    if (owed < 1) return;
    owed %= 1;
    puffs.spawn(x, y, z, vx, vy, vz, life, size * share ** -0.3, gray, light, 0, alpha);
}

export function spark(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    r: number,
    g: number,
    b: number,
) {
    sparks.spawn(x, y, z, vx, vy, vz, life, size, r, g, b, 1);
}
