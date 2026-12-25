import {
    BoxGeometry,
    BufferAttribute,
    BufferGeometry,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    Mesh,
    MeshLambertNodeMaterial,
    MeshStandardNodeMaterial,
} from "three/webgpu";
import {
    abs,
    attribute,
    cameraPosition,
    clamp,
    cos,
    cross,
    dot,
    float,
    fract,
    length,
    max,
    min,
    mix,
    normalGeometry,
    normalize,
    positionGeometry,
    sin,
    sign,
    smoothstep,
    step,
    transformNormalToView,
    uv,
    varying,
    vec2,
    vec3,
} from "three/tsl";
import { often, sendAll, sendPart } from "../effects/send";
import { withAir } from "../air";
import { particleClock } from "../effects/particles";
import { stormUniforms } from "../storm/atmosphere";
import { shineOn } from "../storm/fireShine";
import { readShared } from "../storm/near";
import { axisOf, goneRound, goneRoundFor, hidesFoot, layAlong, orbitAt, passOver, takenAt, turnBy } from "./flight";
import { Builder, Skin } from "./pieces";
import { clearOfSight, paintLoot } from "./propMaterial";
import { readSprays } from "./sprays";
import { growTree, Shape } from "./trees";
import { plank } from "./walls";
import { Ground, readGroundScan } from "./scans";

//  Everything torn loose: boards, sheets and posts. The shader carries each
//  from the place it stood, out along its own throw, and then either down
//  to the ground or up and round in the funnel.

/** Clods, leaves and straw, and the splinters of what breaks. */
const most = 900;
const splinterMost = 1500;
const straws = 520;

/** What goes round in the funnel, each a thing with a name: a few small
 *  things, and the big ones one at a time. Air between them lets each be read. */
const loot: readonly { count: number; size: readonly [number, number]; weather?: number; isBig?: boolean; bend?: number; build(made: Builder): void }[] = [
    //  Boards with split ends, painted and bare.
    { count: 11, size: [0.9, 1.5], build: (made) => board(made, red, 2.6) },
    { count: 9, size: [0.8, 1.4], weather: 0.9, build: (made) => board(made, red, 3) },
    { count: 4, size: [0.9, 1.2], build: (made) => board(made, [0.42, 0.4, 0.355], 2.1) },
    //  Roof tin, bent where it tore.
    { count: 9, size: [1, 1.5], bend: 0.75, build: (made) => {
        const at = (i: number, j: number): readonly [number, number, number, number, number] => {
            const x = (i / 3 - 0.5) * 1.1;
            const z = (j / 5 - 0.5) * 2.7;
            return [x, 0.5 * (j / 5) ** 2.4 + x * z * 0.16, z, x + 1, z + 2];
        };
        for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) if (i + j < 7) made.face([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], [0.2, 0.208, 0.212], Skin.Tin, true);
    } },
    //  A strip of shingles still nailed together.
    { count: 5, size: [0.8, 1.2], bend: 0.35, build: (made) => {
        for (let course = 0; course < 4; course++) {
            const [z, l, r] = [(course - 2) * 0.27, -0.6 + made.any(0.22), 0.6 + made.any(0.22)];
            made.face([[l, 0.03, z - 0.02, l, z], [l, 0, z + 0.27, l, z + 0.27], [r, 0, z + 0.27, r, z + 0.27], [r, 0.03, z - 0.02, r, z]], [0.075, 0.066, 0.06], Skin.Shingles, true);
        }
        for (const x of [-0.36, 0.05, 0.42]) plank(made, x, -0.03, made.any(0.2), 1.1 + made.random() * 0.6, 0, 0, [0.12, 0.094, 0.07], Skin.Timber);
    } },
    //  Siding off a house, still on its stud.
    { count: 4, size: [0.8, 1.2], bend: 0.12, build: (made) => {
        for (let lap = 0; lap < 4; lap++) plank(made, (lap - 1.5) * 0.215, 0, made.any(0.35), 1.7 + made.random() * 0.9, 0, 0, pale, Skin.Siding);
        made.box(0.95, 0.09, 0.05, 0, -0.07, made.any(0.3), [0.12, 0.094, 0.07], Skin.Timber);
    } },
    //  A torn bough.
    { count: 5, size: [0.9, 1.7], build: (made) => {
        const bark = [0.07, 0.056, 0.042] as const;
        made.rod([0, 0, -1.3], [0.12, 0.1, 0.1], 0.07, 0.05, 5, bark, Skin.Bark, true).rod([0.12, 0.1, 0.1], [-0.05, 0.3, 1.2], 0.05, 0.012, 4, bark, Skin.Bark);
        for (const [z, x, y] of [[-0.4, 0.7, 0.3], [0, -0.75, 0.4], [0.35, 0.6, 0.7], [0.7, -0.5, 0.2]] as const) {
            made.rod([0.08, 0.08, z], [x, y, z + 0.7], 0.03, 0.006, 3, bark, Skin.Bark);
            for (let leaf = 0; leaf < 22; leaf++) {
                const share = 0.35 + made.random() * 0.75;
                const spot = [x * share + made.any(0.2), y * share + made.any(0.16), z + 0.7 * share + made.any(0.2)] as const;
                const way = made.random() * 6.283;
                const long = 0.13 + made.random() * 0.14;
                const [dx, dy, dz] = [Math.cos(way) * long, made.any(0.14), Math.sin(way) * long];
                const [sx, sz] = [-dz * 0.3, dx * 0.3];
                const tint = made.random() < 0.3 ? ([0.1, 0.085, 0.03] as const) : ([0.05, 0.06, 0.022] as const);
                made.face([[spot[0], spot[1], spot[2], 0, 0], [spot[0] + dx * 0.45 + sx, spot[1] + dy * 0.6, spot[2] + dz * 0.45 + sz, 1, 0], [spot[0] + dx, spot[1] + dy, spot[2] + dz, 1, 1], [spot[0] + dx * 0.45 - sx, spot[1] + dy * 0.6, spot[2] + dz * 0.45 - sz, 0, 1]], tint, Skin.Plain, true);
            }
        }
    } },
    //  A fence post trailing its wire.
    { count: 3, size: [1, 1.3], build: (made) => {
        made.rod([0, 0, -0.8], [0, 0, 0.8], 0.085, 0.075, 6, [0.13, 0.11, 0.088], Skin.Bark, true);
        for (const y of [-0.3, 0.1, 0.5]) for (let step = 0; step < 5; step++) made.rod([Math.sin(step) * 0.3 + step * 0.5, step * 0.12 * y, y + Math.sin(step * 1.7 + y) * 0.2], [Math.sin(step + 1) * 0.3 + (step + 1) * 0.5, (step + 1) * 0.12 * y, y + Math.sin((step + 1) * 1.7 + y) * 0.2], 0.014, 0.014, 3, [0.1, 0.09, 0.08]);
    } },
    //  A barn door with its cross.
    { count: 2, size: [1, 1.1], isBig: true, build: (made) => {
        for (let each = 0; each < 9; each++) {
            //  One corner of it has been torn off.
            const short = each > 5 ? (each - 5) * (0.3 + made.random() * 0.12) : 0;
            plank(made, (each - 4) * 0.222, 0, -short / 2, 3 - short, 0, 0, red, Skin.Boards);
        }
        for (const side of [-1, 1]) {
            made.box(0.16, 0.14, 3, side * 0.92, 0, 0, pale).box(2, 0.14, 0.16, 0, 0, side * 1.42, pale).box(0.15, 0.13, 3.3, 0, 0, 0, pale, Skin.Plain, [0, side * 0.55, 0]);
        }
    } },
    //  A window torn out in its frame.
    { count: 2, size: [1, 1.2], build: (made) => {
        for (const side of [-1, 1]) made.box(0.1, 0.1, 1.5, side * 0.45, 0, 0, pale).box(1, 0.1, 0.1, 0, 0, side * 0.72, pale);
        made.box(0.05, 0.06, 1.4, 0, 0, 0, pale).box(0.9, 0.06, 0.05, 0, 0, 0, pale);
    } },
    //  Rafters.
    { count: 4, size: [0.9, 1.3], build: (made) => made.box(0.16, 0.2, 3.8, 0, 0, 0, [0.12, 0.094, 0.07], Skin.Timber).box(0.12, 0.16, 1.4, 0.5, 0, 0.9, [0.12, 0.094, 0.07], Skin.Timber, [0, 0.8, 0]) },
    //  A farm gate: five bars, a brace, and its hinge post still on it.
    { count: 2, size: [1, 1.1], isBig: true, build: (made) => {
        const grey = [0.2, 0.205, 0.205] as const;
        for (let bar = 0; bar < 5; bar++) made.rod([(bar - 2) * 0.3, 0, -2.1], [(bar - 2) * 0.3, 0, 2.1], 0.032, 0.032, 5, grey, Skin.Tin);
        for (const z of [-2.1, -0.7, 0.7, 2.1]) made.rod([-0.64, 0, z], [0.64, 0, z], 0.036, 0.036, 5, grey, Skin.Tin);
        made.rod([-0.6, 0.03, -2.1], [0.6, 0.03, 0.7], 0.026, 0.026, 5, grey, Skin.Tin).rod([-1.3, 0, -2.3], [0.95, 0, -2.3], 0.11, 0.1, 7, [0.13, 0.11, 0.088], Skin.Bark, true);
    } },
    //  A whole slope of a roof: tin on its rafters, one corner peeled back.
    { count: 2, size: [1, 1.15], isBig: true, bend: 0.2, build: (made) => {
        for (let sheet = 0; sheet < 5; sheet++) {
            const x = (sheet - 2) * 1.02;
            const long = 2.3 + made.random() * 0.5;
            const curl = sheet > 2 ? 0.9 : 0.06;
            const at = (i: number, j: number): readonly [number, number, number, number, number] => [x + (i - 0.5) * 1.05, 0.14 + curl * Math.max(0, j / 4 - 0.35) ** 2 * 2.2, (j / 4 - 0.5) * long * 2, x + i, j * long * 0.5];
            for (let j = 0; j < 4; j++) made.face([at(0, j), at(0, j + 1), at(1, j + 1), at(1, j)], [0.2, 0.208, 0.212], Skin.Tin, true);
        }
        for (const x of [-2.1, -0.7, 0.7, 2]) made.box(0.09, 0.2, 4.4 + made.any(0.5), x, 0, made.any(0.3), [0.12, 0.094, 0.07], Skin.Timber);
        for (const z of [-1.7, 0, 1.6]) made.box(5 + made.any(0.4), 0.07, 0.14, 0, 0.1, z, [0.12, 0.094, 0.07], Skin.Timber);
    } },
];
const red = [0.215, 0.034, 0.024] as const;
const pale = [0.4, 0.38, 0.33] as const;

/** Three boards on a batten, their ends split along the grain. */
function board(made: Builder, tint: readonly [number, number, number], long: number) {
    for (let each = 0; each < 3; each++) {
        const x = (each - 1) * 0.225;
        const a = -long / 2 + made.random() * 0.7;
        const b = long / 2 - made.random() * 0.7;
        const bow = (z: number) => 0.09 * z * z * 0.4;
        for (const side of [1, -1]) {
            const y = side * 0.02;
            const top = [[x - 0.1, bow(a) + y, a, 0, a], [x, bow(a + 0.22) + y, a + 0.22, 0.1, a], [x + 0.1, bow(a) + y, a + 0.05, 0.2, a], [x + 0.1, bow(b) + y, b - 0.16, 0.2, b], [x + 0.02, bow(b) + y, b, 0.1, b], [x - 0.1, bow(b) + y, b - 0.24, 0, b]] as const;
            const spots = top.map(([px, py, pz, u, v]): readonly [number, number, number, number, number] => [px, py, pz, u + each * 0.2, v]);
            made.face(side > 0 ? [...spots].reverse() : spots, tint, Skin.Boards);
        }
    }
    made.box(0.7, 0.05, 0.12, 0, -0.045, long * 0.18, [0.12, 0.094, 0.07], Skin.Timber);
}

type Going = { shape: BufferGeometry; count: number; size: readonly [number, number]; weather?: number; isBig?: boolean; bend?: number };

/** Things going round and up for good. Every copy is written out into one
 *  shape, since a draw for each kind costs the page more than its corners. */
function makeOrbit(kinds: readonly Going[], isLeafy = false) {
    const total = (pick: (shape: BufferGeometry) => number) => kinds.reduce((sum, { shape, count }) => sum + pick(shape) * count, 0);
    const corners = total((shape) => shape.getAttribute("position").count);
    const sizes = { position: 3, normal: 3, uv: 2, tint: 4 } as const;
    const names = Object.keys(sizes) as (keyof typeof sizes)[];
    const lists = Object.fromEntries(names.map((name) => [name, new Float32Array(corners * sizes[name])])) as Record<keyof typeof sizes, Float32Array>;
    const ways = new Float32Array(corners * 4);
    const owns = new Float32Array(corners * 4);
    const bends = new Float32Array(corners);
    const order = new Uint32Array(total((shape) => shape.index?.count ?? shape.getAttribute("position").count));
    let corner = 0;
    let slot = 0;
    let number = 0;
    for (const { shape, count, size, weather = 0, isBig = false, bend = 0 } of kinds) {
        const long = shape.getAttribute("position").count;
        for (let copy = 0; copy < count; copy++, number++) {
            const seed = (number * 0.6180339) % 1;
            const way = isBig ? [22 + Math.random() * 9, 52 + Math.random() * 30, 5 + Math.random() * 5, 9 + Math.random() * 4] : [14 + Math.random() * 17, 26 + Math.random() * 74, 0.6 + Math.random() * 5, 6 + Math.random() * 7];
            const own = [size[0] + (size[1] - size[0]) * Math.random(), seed, weather, isBig ? 1 : 0];
            for (const name of names) lists[name].set(shape.getAttribute(name).array as Float32Array, corner * sizes[name]);
            for (let at = 0; at < long; at++) {
                ways.set(way, (corner + at) * 4);
                owns.set(own, (corner + at) * 4);
                bends[corner + at] = bend;
            }
            const turns = shape.index?.count ?? long;
            for (let at = 0; at < turns; at++) order[slot++] = corner + (shape.index ? shape.index.getX(at) : at);
            corner += long;
        }
    }
    const geometry = new BufferGeometry();
    for (const name of names) geometry.setAttribute(name, new BufferAttribute(lists[name], sizes[name]));
    geometry.setAttribute("way", new BufferAttribute(ways, 4));
    geometry.setAttribute("own", new BufferAttribute(owns, 4));
    geometry.setAttribute("bend", new BufferAttribute(bends, 1));
    geometry.setIndex(new BufferAttribute(order, 1));
    const way = attribute("way", "vec4") as any;
    const own = attribute("own", "vec4") as any;
    const seed = own.y;
    const age = stormUniforms.seconds.add(seed.mul(50)) as any;
    const cycle = fract(age.div(way.w)) as any;
    const lift = cycle.mul(way.y) as any;
    const reach = way.x.add(cycle.mul(9)).add(sin(age.mul(1.3).add(seed.mul(30))).mul(2.5)) as any;
    //  What is heavy goes slower.
    const angle = seed.mul(60).add(goneRoundFor(age, way.x, way.w, mix(float(34), float(24), own.w))) as any;
    const round = orbitAt(readShared(seed), reach, lift, way.z, angle);
    const big = own.w;
    const place = mix(round, passOver(round), big) as any;
    //  Laid along the wind, rolling, its nose hunting up and down.
    const along = normalize(vec3((sin(angle) as any).negate(), 0.18, cos(angle))) as any;
    const turn = age.mul(mix(float(0.7).add(seed.mul(1.3)), float(0.35).add(seed.mul(0.4)), big)).add(seed.mul(40)) as any;
    const nod = sin(age.mul(1.3).add(seed.mul(50))).mul(0.42) as any;
    const sway = sin(age.mul(0.9).add(seed.mul(80))).mul(0.4) as any;
    //  Near ones a little large, so the wind has a front and a back.
    const near = mix(float(1.3), float(0.92), smoothstep(24, 80, length(place.sub(cameraPosition)))) as any;
    const shown = smoothstep(0, 0.06, cycle).mul(smoothstep(1, 0.8, cycle)).mul(smoothstep(mix(float(12), float(isLeafy ? 17 : 11), big), mix(float(26), float(isLeafy ? 28 : 20), big), length(place.sub(cameraPosition)))).mul(clearOfSight(place, mix(float(5), float(isLeafy ? 13 : 9), big)))
        //  A crown is for near by: it must not hide the foot, and far off it is a gray blot.
        .mul(isLeafy ? smoothstep(120, 85, length(place.sub(cameraPosition))).mul(hidesFoot(place).oneMinus()) : 1);
    const material = (isLeafy ? new MeshLambertNodeMaterial({ side: 2 }) : new MeshStandardNodeMaterial({ roughness: 0.88 })) as MeshStandardNodeMaterial;
    //  What is thin buckles along its length, and never lies still.
    const by = (attribute("bend", "float") as any).mul(seed.mul(0.5).add(0.65).add(sin(age.mul(seed.mul(2.5).add(3.5))).mul(0.5))).max(0.004) as any;
    const curved = by.mul(positionGeometry.z) as any;
    const s = sin(curved) as any;
    const co = cos(curved) as any;
    const buckled = (vec3 as any)(positionGeometry.x, positionGeometry.y.mul(co).add(co.oneMinus().div(by)), (s.div(by) as any).sub(positionGeometry.y.mul(s))) as any;
    const facing = (vec3 as any)(normalGeometry.x, normalGeometry.y.mul(co).add(normalGeometry.z.mul(s)), normalGeometry.z.mul(co).sub(normalGeometry.y.mul(s))) as any;
    material.positionNode = place.add(layAlong(buckled.mul(own.x).mul(near).mul(shown), along, turn, nod, sway));
    material.normalNode = normalize(transformNormalToView(varying(layAlong(facing, along, turn, nod, sway))));
    const seen = varying(attribute("tint", "vec4")) as any;
    if (isLeafy) {
        const spray = readSprays(uv()) as any;
        const isLeaf = step(Skin.Leaf - 0.5, seen.w) as any;
        const leaf = seen.xyz.mul(spray.r.mul(2.6)) as any;
        material.colorNode = mix(seen.xyz, mix((vec3 as any)(dot(leaf, vec3(0.3, 0.5, 0.2))), leaf, 0.78), isLeaf);
        material.maskNode = isLeaf.lessThan(0.5).or(spray.a.greaterThan(0.5));
    } else {
        const paint = paintLoot(seen, uv(), varying(positionGeometry), varying(seed), varying(own.z)).toVar() as any;
        material.colorNode = paint;
        //  The sky lights what turns its dark side to us, or it is a black slab.
        material.emissiveNode = paint.mul(0.12);
    }
    shineOn(material, place);
    withAir(material, float(1));
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    return mesh;
}

export function createDebris(isBare: boolean) {
    const makeAttribute = (count: number) => {
        const made = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
        made.setUsage(often);
        return made;
    };
    const makeMesh = (count: number, isOrbit: boolean, plank: BufferGeometry) => {
        const geometry = new InstancedBufferGeometry();
        geometry.index = plank.index;
        geometry.setAttribute("position", plank.getAttribute("position"));
        geometry.setAttribute("normal", plank.getAttribute("normal"));
        const names = ["start", "throwBy", "shape", "hue"] as const;
        const values = names.map((name) => {
            const made = makeAttribute(count);
            geometry.setAttribute(name, made);
            return made;
        });
        geometry.instanceCount = count;
        const start = attribute("start", "vec4") as any;
        const throwBy = attribute("throwBy", "vec4") as any;
        const shape = attribute("shape", "vec4") as any;
        const hue = attribute("hue", "vec4") as any;
        const seed = shape.w;
        const material = new MeshStandardNodeMaterial({ roughness: 0.88 });
        const age = isOrbit
            ? stormUniforms.seconds.add(seed.mul(50))
            : max(particleClock.sub(start.w), 0);
        const storm = isOrbit ? readShared(seed) : takenAt(start.xz, age);
        const foot = vec3(storm.foot.x, 0, storm.foot.y);
        //  Round and up in the funnel: a turn every two seconds or so, low
        //  ones wide, high ones lost in the cloud.
        const cycle = isOrbit ? fract(age.div(throwBy.w)) : clamp(age.div(throwBy.w), 0, 1);
        const lift = isOrbit ? cycle.mul(throwBy.y) : cycle.mul(cycle).mul(throwBy.y.mul(3).add(46));
        //  Which side of the foot it was taken from, and how far in it goes.
        const taken = start.xz.sub("was" in storm ? storm.was : storm.foot) as any;
        const last = float(17).add(seed.mul(16)) as any;
        //  A long board goes slower than a chip, and turns over slower still.
        const heft = clamp(shape.z, 0.25, 2) as any;
        const reach = isOrbit
            ? throwBy.x.add(cycle.mul(9)).add(sin(age.mul(1.3).add(seed.mul(30))).mul(2.5))
            : mix(mix(length(taken), last, smoothstep(0, 0.45, cycle)), 3, smoothstep(0.5, 0.8, cycle));
        const first = isOrbit
            ? seed.mul(60)
            : (taken.y as any).atan(taken.x);
        const angle = first.add(isOrbit ? goneRoundFor(age, throwBy.x, throwBy.w, float(38)) : goneRound(age, length(taken), last, throwBy.w.mul(0.45), mix(float(37), float(27), smoothstep(0.3, 1.6, heft))));
        const share = clamp(lift.div(165), 0, 1);
        const orbit = foot.add(
            vec3(
                (cos(angle) as any).mul(reach).add(storm.lean.x.mul(share)),
                (lift as any).add(isOrbit ? throwBy.z : start.y),
                (sin(angle) as any).mul(reach).add(storm.lean.y.mul(share)),
            ),
        ) as any;
        let place: any = orbit;
        /** 1 for what lies on the land: it hides nothing, and stays however near the lens comes. */
        let lying: any = float(0);
        let grown: any = isOrbit ? smoothstep(0, 0.06, cycle).mul(smoothstep(1, 0.8, cycle)) : float(1);
        //  Each starts at a turn of its own, or a burst is a stack of sticks.
        const spun = seed.mul(97) as any;
        let tumble: any = age.mul(isOrbit ? float(1.4).add(seed.mul(2.4)) : float(1.6).add(seed.mul(2.8)).div(heft.add(0.5))).add(spun);
        if (!isOrbit) {
            //  hue.w: 1 the funnel's, 0 thrown, then down to lie, 2 the same by a truck.
            const isTaken = step(0.5, hue.w).mul(step(hue.w, 1.5)) as any;
            const gravity = 15;
            //  One that falls carries its height over the land in throwBy.w.
            const drop = throwBy.y
                .add(throwBy.y.mul(throwBy.y).add(throwBy.w.mul(isTaken.oneMinus()).mul(2 * gravity)).sqrt())
                .div(gravity) as any;
            const down = min(age, drop);
            const flown = start.xyz
                .add(vec3(throwBy.x, 0, throwBy.z).mul(down.mul(float(1).sub(down.mul(0.12)))))
                .add(vec3(0, throwBy.y.mul(down).sub(down.mul(down).mul(gravity / 2)), 0));
            const outward = start.xyz.add(vec3(throwBy.x, throwBy.y.mul(0.5), throwBy.z).mul(age.mul(0.6)));
            const caught = mix(outward, orbit, smoothstep(0, 1.1, age));
            place = mix(flown, caught, isTaken);
            //  It ends in the funnel's dust or in the land, never in the open.
            place = place.sub((vec3 as any)(0, smoothstep(40, 47, age).mul(isTaken.oneMinus()).mul(1.6), 0));
            grown = mix(step(age, 47), smoothstep(1, 0.86, age.div(throwBy.w)), isTaken).mul(age.greaterThan(0).select(1, 0));
            lying = smoothstep(drop, drop.add(0.2), age).mul(isTaken.oneMinus());
            tumble = mix(down.mul(float(3).add(seed.mul(5)).div(heft.add(0.5))).add(spun), tumble, isTaken);
        }
        const axis = normalize(vec3(sin(seed.mul(91)), cos(seed.mul(57)), sin(seed.mul(33).add(1))).add(0.01));
        //  One that comes at the lens is gone before it fills it.
        //  A truck's flies about it, and only the way from the lens to its back stays free.
        const away = length(place.sub(cameraPosition)) as any;
        const seen = mix(smoothstep(9, 24, away).mul(clearOfSight(place, float(3.5))), smoothstep(2, 4.5, away).mul(clearOfSight(place, float(1.4), -2.4)), isOrbit ? float(0) : step(1.5, hue.w)).max(lying.mul(smoothstep(1, 2.4, away))) as any;
        //  Wood is torn, not sawn: straight, with its ends split along the
        //  grain. What is nearly as wide as long is earth: a rough lump that
        //  crumbs hang from.
        const lump = smoothstep(0.3, 0.48, shape.x.div(shape.z)).mul(smoothstep(0.06, 0.12, shape.y)) as any;
        const lane = positionGeometry.x.mul(3).add(seed.mul(17)).add(sign(positionGeometry.z).mul(5));
        const split = fract((sin(lane.mul(12.9898)) as any).mul(43758.5));
        const isEnd = step(0.49, abs(positionGeometry.z));
        const bite = ((min as any)(0.42, shape.x.div(shape.z).mul(1.9)) as any).mul(split).mul(isEnd);
        const torn = (vec3 as any)(positionGeometry.x, positionGeometry.y, positionGeometry.z.mul(bite.oneMinus()));
        const ball = normalize(positionGeometry) as any;
        const rough = sin(ball.x.mul(7.1).add(seed.mul(40))).mul(sin(ball.y.mul(6.3).add(seed.mul(23)))).mul(sin(ball.z.mul(8.7).add(seed.mul(61)))) as any;
        const clod = ball.mul(rough.mul(0.2).add(0.52));
        const local = mix(torn, clod, lump).mul(shape.xyz).mul(grown).mul(seen) as any;
        //  Straw goes by as streaks: along the wind, drawn out by its speed.
        const along = normalize(vec3((sin(angle) as any).negate(), 0.12, cos(angle))) as any;
        const turned = (v: any): any => (isOrbit ? layAlong(v, along, tumble, sin(age.mul(2.3).add(spun)).mul(0.3), sin(age.mul(1.7).add(spun)).mul(0.3)) : turnBy(v, axis, tumble));
        material.positionNode = place.add(turned(isOrbit ? local.mul((vec3 as any)(1, 1, 1.7)) : local));
        const facing = normalize(mix(normalGeometry, ball.add(rough.mul(0.35)), lump));
        material.normalNode = normalize(transformNormalToView(varying(turned(facing))));
        const pick = varying(vec3(hue.x, hue.y, hue.z)) as any;
        const grain = varying(positionGeometry.x.mul(7).add(seed.mul(40))) as any;
        const wear = fract((sin(grain.floor().mul(78.233)) as any).mul(43758.5));
        const dull = pick.x.mul(0.3).add(pick.y.mul(0.5)).add(pick.z.mul(0.2));
        const earth = (vec3 as any)(dull, dull.mul(0.82), dull.mul(0.66)).mul(0.8);
        const isEarth = varying(lump) as any;
        const local2 = varying(positionGeometry) as any;
        const soil = readGroundScan(local2.xz.add(local2.y).mul(0.42).add(varying(seed)), float(Ground.Mud));
        material.colorNode = mix(mix(pick, earth, 0.35).mul(wear.mul(0.75).add(0.5)), pick.mul(soil).mul(1.15), isEarth);
        withAir(material, isOrbit ? float(1) : undefined);
        const mesh = new Mesh(geometry, material);
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        return { mesh, values };
    };
    const loose = makeMesh(most, false, isBare ? new BoxGeometry(1, 1, 1, 2, 2, 2) : new BoxGeometry(1, 1, 1, 3, 3, 4));
    const splinter = makeMesh(splinterMost, false, new BoxGeometry(1, 1, 1, 2, 1, 1));
    const makePool = ({ values }: typeof loose, count: number) => {
        const [start, throwBy, shape, hue] = values as [InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute];
        for (let index = 0; index < count; index++) start.setW(index, 1e9);
        return { start, throwBy, shape, hue, count, next: 0, first: 0, fresh: 0 };
    };
    const meshes = [loose.mesh, splinter.mesh];
    const lumps = makePool(loose, most);
    const slivers = makePool(splinter, splinterMost);
    const orbit = makeMesh(straws, true, new BoxGeometry(1, 1, 1, 2, 1, 1));
    {
        const [at, way, form, tint] = orbit.values as [
            InstancedBufferAttribute,
            InstancedBufferAttribute,
            InstancedBufferAttribute,
            InstancedBufferAttribute,
        ];
        for (let index = 0; index < straws; index++) {
            const seed = (index * 0.6180339) % 1;
            at.setXYZW(index, 0, 0, 0, 0);
            way.setXYZW(
                index,
                12 + Math.random() * 26,
                9 + Math.random() ** 2 * 44,
                0.4 + Math.random() * 5,
                4 + Math.random() * 7,
            );
            form.setXYZW(index, 0.022 + Math.random() * 0.02, 0.012, 0.3 + Math.random() * 0.55, seed);
            tint.setXYZW(index, 0.3, 0.21, 0.09, 1);
        }
    }
    void vec2;
    const round = [
        makeOrbit(loot.map(({ count, size, weather, isBig, bend, build }, index) => {
            const made = new Builder(300 + index);
            build(made);
            return { shape: made.finish(), count, size, weather, isBig, bend };
        })),
        //  Now and then a whole tree.
        makeOrbit([{ shape: growTree(Shape.Oak, false).translate(0, -4, 0).rotateX(-Math.PI / 2), count: 1, size: [0.7, 0.9], isBig: true }], true),
    ];
    return {
        objects: [loose.mesh, splinter.mesh, orbit.mesh, ...round],
        /** How much of the straw goes round, and how much of what is torn loose is drawn at once. */
        setShare(share: number) {
            [lumps, slivers].forEach((pool, index) => {
                pool.count = Math.round([most, splinterMost][index]! * Math.max(share, 0.25));
                pool.next = pool.first = pool.fresh = 0;
                (meshes[index]!.geometry as InstancedBufferGeometry).instanceCount = pool.count;
            });
            (orbit.mesh.geometry as InstancedBufferGeometry).instanceCount = Math.round(straws * share);
        },
        /** Tears one board loose. `isTaken` sends it round the funnel. One that
         *  is not falls to the land, which it leaves from `high` above. `isBlow`: a truck threw it. */
        tear(
            x: number,
            y: number,
            z: number,
            vx: number,
            vy: number,
            vz: number,
            w: number,
            h: number,
            l: number,
            r: number,
            g: number,
            b: number,
            isTaken: boolean,
            delay = 0,
            high = 0,
            isBlow = false,
        ) {
            //  Of the clods the foot digs up, one in three, and none a boulder.
            if (h > 0.08 && w / l > 0.42) {
                if (Math.random() < 0.67) return;
                const less = Math.min(1, 0.5 / l);
                w *= less;
                h *= less;
                l *= less;
            }
            const pool = w / l < 0.3 ? slivers : lumps;
            pool.start.setXYZW(pool.next, x, y, z, particleClock.value + delay);
            pool.throwBy.setXYZW(pool.next, vx, vy, vz, isTaken ? 5 + Math.random() * 4 : high);
            pool.shape.setXYZW(pool.next, w, h, l, Math.random());
            pool.hue.setXYZW(pool.next, r, g, b, isTaken ? 1 : isBlow ? 2 : 0);
            pool.next = (pool.next + 1) % pool.count;
            pool.fresh++;
        },
        flush() {
            for (const pool of [lumps, slivers]) {
                if (!pool.fresh) continue;
                //  Only the new ones go to the card.
                const run = Math.min(pool.fresh, pool.count - pool.first);
                for (const each of [pool.start, pool.throwBy, pool.shape, pool.hue]) {
                    if (pool.fresh >= pool.count) sendAll(each);
                    else {
                        sendPart(each, pool.first * 4, run * 4);
                        if (run < pool.fresh) sendPart(each, 0, (pool.fresh - run) * 4);
                    }
                }
                pool.first = pool.next;
                pool.fresh = 0;
            }
        },
        clear() {
            for (const pool of [lumps, slivers]) {
                for (let index = 0; index < pool.count; index++) pool.start.setW(index, 1e9);
                pool.fresh = pool.count;
            }
        },
    };
}
