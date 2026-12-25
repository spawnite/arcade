import { isSeen, sight } from "../sight";
import { often, sendPart } from "../effects/send";
import { BufferGeometry, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, LineBasicNodeMaterial, LineSegments, Mesh, type MeshStandardNodeMaterial, type PerspectiveCamera } from "three/webgpu";
import { CarMode } from "../../car/drive";
import { readHeight } from "../../world/land";
import { PropKind, props, Tree, visitProps } from "../../world/props";
import { isHeavyAt, readCost, readNear, readTimes, solids } from "../../world/solids";
import { halfLong } from "../../car/bodies";
import { readWall, wayOut } from "../../car/walls";
import { withAir } from "../air";
import { particleClock, puff, spark } from "../effects/particles";
import { ChaseEvent, emit } from "../events";
import { shown, type ShownCar } from "../scene";
import { readStormBy } from "../storm/near";
import { strikeArc } from "../storm/lightning";
import type { createDebris } from "./debris";
import { buildBale, propShapes } from "./farm";
import { makePropMaterial, mineAt, opening, packBlow, rammedShare, Stand } from "./propMaterial";
import { isInSight, lookFrom } from "./seen";
import { noteFeet } from "./flight";
import { growTree, Shape, shapeOf } from "./trees";

//  Everything that stands on the land, drawn a kind at a time, and what
//  happens when the storm or a car takes one apart. Trees near the camera
//  are grown whole, far ones from a few big sprays.

/** Seconds a kind takes to go, from its first piece to its last. */
const goSeconds: Partial<Record<PropKind, number>> = {
    [PropKind.Barn]: 1.9,
    [PropKind.Silo]: 1.5,
    [PropKind.House]: 1.8,
    [PropKind.Tower]: 1.4,
    [PropKind.Shed]: 1.3,
    [PropKind.Elevator]: 2.4,
    [PropKind.Church]: 1.8,
    [PropKind.Tree]: 1.1,
    [PropKind.Fence]: 0.2,
    [PropKind.Bale]: 0.9,
    [PropKind.Pole]: 0.1,
};
/** Metres to which a tree is grown whole. */
const treeReach = 125;
/** Metres to which a fence is drawn, and a building throws its shade. */
const fenceReach = 330;
const shadowReach = 170;
/** Metres to which a bale shows its loose straw. */
const baleReach = 75;

/** Kinds whose far shape is a plainer one. */
const hasFar = new Set([PropKind.Bale, PropKind.Barn, PropKind.House, PropKind.Shed, PropKind.Elevator, PropKind.Church]);
/** Pieces of one building whose going throws splinters and dust. */
const partingMost = 44;

/** Where each piece of a shape lets go and when, 0 first to 1 last. */
function readPartings(shape: BufferGeometry): Float32Array[] {
    const pivot = shape.getAttribute("pivot");
    const found = new Map<string, Float32Array>();
    const { array } = pivot;
    for (let corner = 0; corner < pivot.count; corner++) {
        //  A piece's corners follow one another, and only the first is news.
        const at = corner * 4;
        if (corner && array[at] === array[at - 4] && array[at + 1] === array[at - 3] && array[at + 2] === array[at - 2] && array[at + 3] === array[at - 1]) continue;
        const spot = Float32Array.of(pivot.getX(corner), pivot.getY(corner), pivot.getZ(corner), pivot.getW(corner));
        if ((spot[3] ?? 9) <= 1) found.set(spot.join(), spot);
    }
    const all = [...found.values()].sort((a, b) => (a[3] ?? 0) - (b[3] ?? 0));
    const every = Math.max(1, all.length / partingMost);
    return Array.from({ length: Math.min(all.length, partingMost) }, (_, index) => all[Math.floor(index * every)] ?? new Float32Array(4));
}

/** A truck that goes through a thing: its speed, and where its nose met it, from the thing's middle: metres along its
 *  own way, and across it. */
interface Rammed {
    vx: number;
    vz: number;
    along: number;
    aside: number;
}
type ShownList = NonNullable<typeof shown.gone>;
/** A truck met something on the land: how hard, by the speed it cost, metres a second, and which way, from the truck. */
function knockCar(car: ShownCar, speed: number, x: number, z: number, isWall: boolean) {
    if (car.wallAge < 0.12 && car.wallSpeed > speed) return;
    Object.assign(car, { wallAge: 0, wallSpeed: speed, wallX: x, wallZ: z, isWall });
}
const stillAir = { vx: 0, vz: 0 };
const place = { x: 0, z: 0, yaw: 0 };
/** Seconds after the touch that a part at a place, from the thing's middle, lets go: as the shader has it. */
function readOpening({ vx, vz, along, aside }: Rammed, x: number, high: number, z: number) {
    const pace = Math.hypot(vx, vz) || 1;
    const ahead = (x * vx + z * vz) / pace - along - opening.ahead;
    const beside = Math.abs((z * vx - x * vz) / pace - aside) - opening.wide;
    return Math.min(opening.most, Math.max(0, ahead) / pace + Math.max(0, beside) * opening.perAside + Math.max(0, high - opening.high) * opening.perHigh);
}

const any = (spread: number) => (Math.random() - 0.5) * 2 * spread;
const never = 1e9;
/** Trees past the land a car can reach: a few long low lines. */
const beyondCount = 380;

/** One shape, drawn at each of its places. */
function makeCrowd(shape: BufferGeometry, material: MeshStandardNodeMaterial, count: number) {
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(shape.index);
    for (const name of Object.keys(shape.attributes)) geometry.setAttribute(name, shape.getAttribute(name));
    const [stand, broke, own] = ["stand", "broke", "own"].map((name) => {
        const made = new InstancedBufferAttribute(new Float32Array(Math.max(1, count) * 4), 4);
        made.setUsage(often);
        geometry.setAttribute(name, made);
        return made;
    }) as [InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute];
    geometry.instanceCount = count;
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return { mesh, geometry, stand, broke, own };
}
type Crowd = ReturnType<typeof makeCrowd>;

export function createProps(debris: ReturnType<typeof createDebris>, isBare: boolean) {
    const group = new Group();
    const plain = makePropMaterial(Stand.Plain, isBare);
    const thin = makePropMaterial(Stand.Thin, isBare);
    const leafy = makePropMaterial(Stand.Leafy, isBare);
    /** Every kind, and every tree's species, as a near crowd that throws
     *  shadows and a far one that does not. */
    const partings = new Map<PropKind, Float32Array[]>();
    /** Dust that is still to burst out, by the second it does. */
    const owed: { at: number; blow(): void }[] = [];
    const herds: { members: number[]; near: Crowd; far?: Crowd; reach: number }[] = [];
    const muster = (members: number[], material: MeshStandardNodeMaterial, near: BufferGeometry, far: BufferGeometry | undefined, reach: number) => {
        const herd = { members, near: makeCrowd(near, material, members.length), far: far && makeCrowd(far, material, members.length), reach };
        group.add(herd.near.mesh);
        if (herd.far) {
            herd.far.mesh.castShadow = false;
            group.add(herd.far.mesh);
        }
        herds.push(herd);
        return herd;
    };
    const find = (kind: PropKind) => props.flatMap((prop, index) => (prop.kind === kind ? [index] : []));
    for (const kind of Object.keys(propShapes).map(Number) as PropKind[]) {
        if (kind === PropKind.Tree) continue;
        const shape = propShapes[kind]();
        partings.set(kind, readPartings(shape));
        const isFence = kind === PropKind.Fence;
        const isOne = isBare && !isFence && !hasFar.has(kind);
        const far = isFence || isOne ? undefined : isBare && kind === PropKind.Bale ? buildBale(true, true) : hasFar.has(kind) ? propShapes[kind](true) : shape;
        //  Bare, nothing throws a shadow, so what looks the same near and far is one crowd.
        const herd = muster(find(kind), kind === PropKind.Pole ? thin : plain, shape, far, isOne ? Infinity : isFence ? fenceReach : kind === PropKind.Bale ? baleReach : shadowReach);
        if (isFence) herd.near.mesh.castShadow = false;
    }
    const trees = find(PropKind.Tree).map((index) => ({ index, prop: props[index] }));
    //  Bare, a tree is one of four: each more is two draws.
    const like: Partial<Record<Shape, Shape>> = isBare ? { [Shape.Elm]: Shape.Oak, [Shape.Willow]: Shape.Cottonwood, [Shape.Spruce]: Shape.Cedar } : {};
    const grownAs = (prop: (typeof props)[number]) => {
        const shape = shapeOf(prop.look, prop.x, prop.z, prop.seed);
        return like[shape] ?? shape;
    };
    for (const shape of [Shape.Cottonwood, Shape.Oak, Shape.Elm, Shape.Cedar, Shape.Spruce, Shape.Willow, Shape.Dead].filter((each) => like[each] === undefined))
        muster(trees.flatMap(({ index, prop }) => (prop && grownAs(prop) === shape ? [index] : [])), leafy, growTree(shape, false), growTree(shape, true), treeReach);
    //  Tree lines past the land a car can reach, for the sky line.
    let beyondMesh: Mesh | undefined;
    {
        const beyond = makeCrowd(growTree(Shape.Oak, true), leafy, beyondCount);
        let state = 77;
        const random = () => {
            state = (state * 16807) % 2147483647;
            return state / 2147483647;
        };
        for (let slot = 0; slot < beyondCount; ) {
            //  A line of trees along a field, seldom a lone one.
            const isAlongZ = random() < 0.5;
            const out = 890 + random() ** 1.4 * 1100;
            const angle = random() * Math.PI * 2;
            const x = Math.cos(angle) * out;
            const z = Math.sin(angle) * out;
            const line = (Math.floor((isAlongZ ? x : z) / 220) + (random() < 0.5 ? 0.07 : 0.5)) * 220;
            const long = 6 + Math.floor(random() * 20);
            for (let tree = 0; tree < long && slot < beyondCount; tree++, slot++) {
                const along = (isAlongZ ? z : x) + tree * 11 + any(3);
                const px = isAlongZ ? line + any(3) : along;
                const pz = isAlongZ ? along : line + any(3);
                beyond.stand.setXYZW(slot, px, readHeight(px, pz), pz, random() * 6);
                beyond.own.setXYZW(slot, 0.7 + random() * 0.35, random(), 0, 1);
                beyond.broke.setXYZW(slot, never, 0, 0, 0);
            }
        }
        beyond.mesh.castShadow = false;
        beyondMesh = beyond.mesh;
        group.add(beyond.mesh);
    }
    /** What each prop's shader reads of its breaking: when, and the blow. */
    const blows = new Float32Array(props.length * 4);
    const isGone = new Uint8Array(props.length);
    let breakTimes: Float64Array = new Float64Array(props.length).fill(Infinity);
    let order: number[] = [];
    let stormCount = 0;
    let isTold = false;
    let next = 0;
    let seed = -1;
    let clock = -1;
    /** Which round's list of broken things is drawn, and how far it was read. */
    let drawnKey = -1;
    let read = -1;
    let list: ShownList | undefined;

    //  Wires between the poles that still stand.
    const poles = props.map((prop, index) => ({ prop, index })).filter(({ prop }) => prop.kind === PropKind.Pole);
    const spans: { a: number; b: number }[] = [];
    for (let index = 1; index < poles.length; index++) {
        const a = poles[index - 1];
        const b = poles[index];
        if (a && b && a.prop.x === b.prop.x && b.prop.z - a.prop.z < 100 && b.prop.z > a.prop.z) spans.push({ a: a.index, b: b.index });
    }
    const wireSteps = 8;
    const wirePoints = new Float32BufferAttribute(new Float32Array(spans.length * 3 * wireSteps * 2 * 3), 3);
    const wires = new LineSegments(new BufferGeometry(), withAir(new LineBasicNodeMaterial({ color: 0x050505 })));
    wires.geometry.setAttribute("position", wirePoints);
    wires.frustumCulled = false;
    group.add(wires);
    function stringWires() {
        let slot = 0;
        for (const { a, b } of spans) {
            const from = props[a];
            const to = props[b];
            if (!from || !to) continue;
            const isCut = isGone[a] || isGone[b];
            for (const x of [-1.15, 0.6, 1.15])
                for (let step = 0; step < wireSteps; step++)
                    for (const end of [step, step + 1]) {
                        const share = end / wireSteps;
                        const sag = 4 * share * (1 - share) * 1.5;
                        wirePoints.setXYZ(slot++, from.x + x, isCut ? -50 : from.y + (to.y - from.y) * share + 9 - sag, from.z + (to.z - from.z) * share);
                    }
        }
        wirePoints.needsUpdate = true;
    }

    //  What never changes of each prop, in the order its shader reads it.
    const stands = new Float32Array(props.length * 4);
    const owns = new Float32Array(props.length * 4);
    props.forEach((prop, index) => {
        stands.set([prop.x, prop.y - 0.05, prop.z, prop.yaw], index * 4);
        owns.set([prop.size, prop.seed, prop.look * 0.45, goSeconds[prop.kind] ?? 0.6], index * 4);
    });
    /** Where each prop is drawn now: its slot, and whether in the near crowd. */
    const slots = new Int32Array(props.length).fill(-1);
    const isNearNow = new Uint8Array(props.length);
    const herdOf = new Uint8Array(props.length);
    herds.forEach(({ members }, herd) => members.forEach((index) => (herdOf[index] = herd)));

    /** Writes one prop at `slot` of a crowd. */
    function write(crowd: Crowd, slot: number, index: number) {
        const stand = crowd.stand.array;
        const own = crowd.own.array;
        const broke = crowd.broke.array;
        for (let part = 0, to = slot * 4, from = index * 4; part < 4; part++, to++, from++) {
            stand[to] = stands[from] ?? 0;
            own[to] = owns[from] ?? 0;
            broke[to] = blows[from] ?? 0;
        }
        slots[index] = slot;
    }
    const send = (crowd: Crowd, count: number) => {
        crowd.geometry.instanceCount = count;
        crowd.mesh.visible = count > 0;
        for (const each of [crowd.stand, crowd.broke, crowd.own]) {
            each.clearUpdateRanges();
            each.addUpdateRange(0, count * 4);
            each.needsUpdate = count > 0;
        }
    };
    /** The share of its way out to which a thing is drawn whole, and of the
     *  bits that fly off it. */
    let whole = 1;
    let bits = 1;
    /** Metres to which anything stands. */
    let view = Infinity;
    /** Metres to which a herd is drawn whole. */
    const readReach = ({ far, reach }: { far?: Crowd; reach: number }) => (far || reach === Infinity ? reach * whole : Math.min(reach, view * 0.3));
    const planted = { x: Infinity, y: 0, z: 0, ax: 0, ay: 0, az: 0, fov: 0, aside: 0 };
    /** The next herd to plant, or their number when all stand. */
    let planting = herds.length;
    /** How far the camera has left the view the land was last planted for:
     *  0 not enough to matter, 1 some, 2 too far to take it in turns. */
    function readLag(camera: PerspectiveCamera) {
        const { x, y, z } = camera.position;
        const e = camera.matrixWorld.elements;
        const turned = (e[8] ?? 0) * planted.ax + (e[9] ?? 0) * planted.ay + (e[10] ?? 0) * planted.az;
        const gone = Math.hypot(x - planted.x, y - planted.y, z - planted.z);
        const zoomed = Math.abs(camera.fov - planted.fov);
        //  Millimetres that the lens stands aside: a picture shifted beside a menu shows other land.
        const shifted = Math.abs(camera.filmOffset - planted.aside);
        if (gone > 12 || turned < 0.996 || zoomed > 6 || shifted > 3) return 2;
        return gone > 5 || turned < 0.9988 || zoomed > 2 ? 1 : 0;
    }
    /** Sorts what the camera could see into near and far, a share of it each
     *  frame while the view moves slowly. */
    function plant(camera: PerspectiveCamera, isWhole: boolean) {
        const { x, y, z } = camera.position;
        if (planting >= herds.length || isWhole) {
            const e = camera.matrixWorld.elements;
            Object.assign(planted, { x, y, z, ax: e[8] ?? 0, ay: e[9] ?? 0, az: e[10] ?? 0, fov: camera.fov, aside: camera.filmOffset });
            planting = 0;
        }
        lookFrom(camera);
        for (let left = isWhole ? Infinity : props.length / 4; planting < herds.length && left > 0; planting++) {
            const herd = herds[planting];
            if (!herd) continue;
            const { members, near, far } = herd;
            const reach = readReach(herd);
            left -= members.length;
            const shade = near.mesh.castShadow ? 55 : 0;
            let nearCount = 0;
            let farCount = 0;
            for (const index of members) {
                const px = stands[index * 4] ?? 0;
                const py = stands[index * 4 + 1] ?? 0;
                const pz = stands[index * 4 + 2] ?? 0;
                const dx = Math.abs(px - x);
                const dz = Math.abs(pz - z);
                const age = particleClock.value - (blows[index * 4] ?? never);
                //  What lies of a broken thing is its near shape's: the plainer one has other pieces.
                const isNear = (dx < reach && dz < reach) || (age > -1 && hasFar.has(props[index]!.kind) && dx < reach * 2 && dz < reach * 2);
                slots[index] = -1;
                if ((!isNear && !far) || dx > view || dz > view) continue;
                //  Room for the turn until the next planting, for the long
                //  shade of a thing beside the picture, and for its pieces.
                const isFlying = age > -1 && age < 16;
                const spare = 18 + (dx + dz) * 0.09 + (isNear ? shade : 0) + (age > -1 ? 40 : 0);
                if (!isFlying && !isInSight(px, py + 8, pz, spare)) continue;
                isNearNow[index] = isNear ? 1 : 0;
                if (isNear) write(near, nearCount++, index);
                else if (far) write(far, farCount++, index);
            }
            send(near, nearCount);
            if (far) send(far, farCount);
        }
    }
    /** Tells the shader of one prop's breaking, and plants it if its place is
     *  out of sight, for its pieces may fly into it. */
    function tellBroken(index: number) {
        const herd = herds[herdOf[index] ?? 0];
        const eye = sight.camera?.position;
        if (!herd || !eye) return;
        const slot = slots[index] ?? -1;
        const reach = readReach(herd) * (hasFar.has(props[index]!.kind) ? 2 : 1);
        const isNear = Math.abs((stands[index * 4] ?? 0) - eye.x) < reach && Math.abs((stands[index * 4 + 2] ?? 0) - eye.z) < reach;
        if (slot >= 0 && isNear && !isNearNow[index] && herd.far && hasFar.has(props[index]!.kind)) {
            //  Its plainer shape has not the pieces that will lie there: that one goes, and the near one breaks.
            herd.far.own.array[slot * 4] = 0;
            sendPart(herd.far.own, slot * 4, 4);
        } else if (slot >= 0) {
            const { broke } = isNearNow[index] || !herd.far ? herd.near : herd.far;
            for (let part = 0; part < 4; part++) broke.array[slot * 4 + part] = blows[index * 4 + part] ?? 0;
            sendPart(broke, slot * 4, 4);
            return;
        }
        const crowd = isNear ? herd.near : herd.far;
        if (!crowd) return;
        const count = crowd.mesh.visible ? crowd.geometry.instanceCount : 0;
        isNearNow[index] = isNear ? 1 : 0;
        write(crowd, count, index);
        send(crowd, count + 1);
    }
    /** A push to the nearer side for what breaks between the eye and the
     *  funnel's foot, so its pieces leave the storm in sight. */
    function clearOfStorm(index: number): [number, number] {
        const prop = props[index];
        const eye = sight.camera?.position;
        if (!prop || !eye) return [0, 0];
        const storm = readStormBy(prop.x, prop.z);
        const toX = storm.x - eye.x;
        const toZ = storm.z - eye.z;
        const far = Math.hypot(toX, toZ) || 1;
        const along = ((prop.x - eye.x) * toX + (prop.z - eye.z) * toZ) / far;
        const aside = ((prop.x - eye.x) * -toZ + (prop.z - eye.z) * toX) / far;
        if (far > 130 || along < 0 || along > far || Math.abs(aside) > 16) return [0, 0];
        const by = (aside < 0 ? -30 : 30) * (1 - Math.abs(aside) / 20);
        return [(-toZ / far) * by, (toX / far) * by];
    }
    function breakAt(index: number, when: number, vx: number, vz: number, by: Rammed | undefined) {
        const [sideX, sideZ] = by ? [0, 0] : clearOfStorm(index);
        blows.set([when, vx + sideX, vz + sideZ, by ? packBlow(by.along, by.aside) : 1], index * 4);
        tellBroken(index);
    }
    /** When each prop goes, by every storm the round has by now. */
    function readOrder() {
        stormCount = shown.plan.storms.length;
        breakTimes = readTimes(shown.plan, shown.ends);
        order = [...breakTimes.keys()].filter((index) => breakTimes[index] !== Infinity).sort((a, b) => (breakTimes[a] ?? 0) - (breakTimes[b] ?? 0));
        next = 0;
    }
    function restore(newSeed: number) {
        seed = newSeed;
        isGone.fill(0);
        for (let index = 0; index < props.length; index++) blows.set([never, 0, 0, 0], index * 4);
        planted.x = Infinity;
        readOrder();
        debris.clear();
        owed.length = 0;
        stringWires();
    }

    /** Takes a prop apart where it stands: by the funnel, or by a truck that goes through it. */
    function burst(index: number, by: Rammed | undefined, isQuiet: boolean) {
        const prop = props[index];
        if (!prop || isGone[index]) return;
        isGone[index] = 1;
        const isTaken = !by;
        const { vx, vz } = by ?? stillAir;
        breakAt(index, isQuiet ? particleClock.value - 60 : particleClock.value, vx * rammedShare, vz * rammedShare, by);
        if (prop.kind === PropKind.Pole) stringWires();
        if (isQuiet) return;
        const { x, y, z, size } = prop;
        const c = Math.cos(prop.yaw);
        const s = Math.sin(prop.yaw);
        const push = isTaken ? 7 : 0.8;
        const throwAt = (lx: number, ly: number, lz: number, w: number, h: number, l: number, tint: readonly [number, number, number], delay = 0) => {
            const px = (lx * c + lz * s) * size;
            const pz = (-lx * s + lz * c) * size;
            const out = Math.hypot(px, pz) || 1;
            const shade = 0.75 + Math.random() * 0.5;
            debris.tear(
                x + px, y + ly * size, z + pz,
                isTaken ? (px / out) * push + any(4) : vx * push * (0.5 + Math.random() * 0.7) + any(4),
                isTaken ? 5 + Math.random() * 9 : 4 + Math.random() * 5,
                isTaken ? (pz / out) * push + any(4) : vz * push * (0.5 + Math.random() * 0.7) + any(4),
                w, h, l, tint[0] * shade, tint[1] * shade, tint[2] * shade, isTaken, delay, ly * size, !!by,
            );
        };
        const tin = [0.17, 0.176, 0.18] as const;
        const wood = [0.12, 0.09, 0.065] as const;
        const straw = [0.36, 0.25, 0.1] as const;
        const told = (isWall = false) => emit({ kind: ChaseEvent.Broke, isSeen: isSeen(x, y + 4, z), seat: -1, by: -1, prop, isWall });
        if (prop.kind === PropKind.Tree || prop.kind === PropKind.Pole) told();
        /** Dust and chaff that burst out of a building. */
        const cough = (count: number, wide: number, high: number, long: number) => {
            for (let each = 0; each < count * bits; each++) {
                const angle = Math.random() * Math.PI * 2;
                puff(x + any(wide), y + Math.random() * high, z + any(long), Math.cos(angle) * 8, 2 + Math.random() * 4, Math.sin(angle) * 8, 1.8 + Math.random() * 1.4, 4.2, 0.4, 0.25, 1.1);
            }
        };
        /** Each part that lets go throws its splinters and a burst of dust, and
         *  the whole comes down in a skirt of it. */
        const comeApart = (tints: readonly (readonly [number, number, number])[], wide: number, long: number, dust = 1) => {
            const seconds = goSeconds[prop.kind] ?? 1;
            //  The way the wind goes round there, or the car went.
            const storm = readStormBy(x, z);
            const toX = storm.x - x;
            const toZ = storm.z - z;
            const far = Math.hypot(toX, toZ) || 1;
            const [windX, windZ] = isTaken ? [(toZ / far) * 11 + (toX / far) * 3, (-toX / far) * 11 + (toZ / far) * 3] : [vx * 0.9, vz * 0.9];
            //  Dust hangs where a truck went through, and its boards do not.
            const haze = by ? 0.27 : 0.7;
            for (const [lx = 0, ly = 0, lz = 0, order = 0] of partings.get(prop.kind) ?? []) {
                const px = x + (lx * c + lz * s) * size;
                const py = y + ly * size;
                const pz = z + (-lx * s + lz * c) * size;
                const delay = by ? readOpening(by, px - x, py - y, pz - z) : order * seconds;
                for (let each = 0; each < 9 * bits; each++) {
                    const tint = tints[Math.floor(Math.random() * tints.length)] ?? wood;
                    const shade = 0.7 + Math.random() * 0.6;
                    const isUp = isTaken && Math.random() < 0.4;
                    debris.tear(
                        px + any(0.7), py + any(0.6), pz + any(0.7),
                        windX * (0.4 + Math.random() * 0.8) + any(5), 1 + Math.random() * 7, windZ * (0.4 + Math.random() * 0.8) + any(5),
                        0.03 + Math.random() ** 2 * 0.09, 0.016 + Math.random() * 0.02, 0.28 + Math.random() ** 2 * 1.2,
                        tint[0] * shade, tint[1] * shade, tint[2] * shade, isUp, delay + Math.random() * (by ? 0.05 : 0.12), Math.max(0, py - y), !!by,
                    );
                }
                owed.push({
                    at: particleClock.value + delay,
                    blow: () => {
                        for (let each = 0; each < 3 * bits; each++) puff(px + any(1.2), py + any(0.8), pz + any(1.2), windX * haze + any(5), 0.5 + Math.random() * 3.5, windZ * haze + any(5), 1.3 + Math.random() * 1.5, 2.2 + Math.random() * 2.2, 0.36 * dust, 0.36, 1.45);
                    },
                });
            }
            for (let ring = 0; ring < 3; ring++)
                owed.push({
                    at: particleClock.value + seconds * (0.55 + ring * 0.24),
                    blow: () => {
                        for (let each = 0; each < 12 * bits; each++) {
                            const angle = Math.random() * Math.PI * 2;
                            const [ox, oz] = [Math.cos(angle), Math.sin(angle)];
                            puff(x + ox * wide * 0.8, y + 0.5 + Math.random() * 1.4, z + oz * long * 0.8, ox * 9 + windX * haze * 0.4, 0.4 + Math.random() * 1.6, oz * 9 + windZ * haze * 0.4, 2.4 + Math.random() * 2, 4.4 + Math.random() * 2.4, 0.34 * dust, 0.26, 1.25);
                        }
                    },
                });
            owed.sort((a, b) => a.at - b.at);
        };
        /** What the nose goes into: big pieces out to both sides and up, two over the hood, and one burst of dust. */
        const ramThrough = (tints: readonly (readonly [number, number, number])[], count: number, wide: number, thick: number, long: number, light: number) => {
            if (!by) return;
            const pace = Math.hypot(vx, vz) || 1;
            const wayX = vx / pace;
            const wayZ = vz / pace;
            const noseX = x + wayX * by.along - wayZ * by.aside;
            const noseZ = z + wayZ * by.along + wayX * by.aside;
            for (let each = 0; each < count; each++) {
                const isOver = each < 2;
                const side = each % 2 ? 1 : -1;
                const off = side * (isOver ? 0.3 : 0.5 + Math.random() * 1.2);
                const out = side * (isOver ? 0.8 : 4 + Math.random() * 8);
                const on = pace * (isOver ? 0.62 : 0.6 + Math.random() * 0.6);
                const high = isOver ? 1.5 : 0.5 + Math.random() * 2.2;
                const tint = tints[each % tints.length] ?? wood;
                const shade = 0.8 + Math.random() * 0.4;
                debris.tear(
                    noseX - wayZ * off + wayX * 0.4, y + high, noseZ + wayX * off + wayZ * 0.4,
                    wayX * on - wayZ * out, isOver ? 7.5 : 4 + Math.random() * 6, wayZ * on + wayX * out,
                    wide * (0.8 + Math.random() * 0.5), thick, long * (0.6 + Math.random() * 0.7),
                    tint[0] * shade, tint[1] * shade, tint[2] * shade, false, Math.random() * (isOver ? 0.02 : 0.1), high, true,
                );
            }
            for (let each = 0; each < 14 * bits; each++) {
                const out = any(1);
                puff(noseX - wayZ * out * 1.2, y + 0.3 + Math.random() * 1.6, noseZ + wayX * out * 1.2, wayX * pace * 0.45 - wayZ * out * 7, 1 + Math.random() * 3.5, wayZ * pace * 0.45 + wayX * out * 7, 0.7 + Math.random() * 0.7, 1.7 + Math.random(), 0.4, 0.2, light);
            }
        };
        const raw = [0.56, 0.4, 0.23] as const;
        const redPaint = [0.2, 0.034, 0.024] as const;
        const white = [0.4, 0.385, 0.345] as const;
        const isWeathered = prop.look > 0;
        switch (prop.kind) {
            case PropKind.Barn:
                comeApart(isWeathered ? [raw, wood, wood] : [raw, redPaint, redPaint, wood], 5, 7);
                for (let each = 0; each < 18; each++) throwAt(any(4), Math.random() * 4, any(6), 0.07, 0.03, 0.4 + Math.random() * 0.4, straw, Math.random() * 1.4);
                ramThrough(isWeathered ? [raw, wood] : [redPaint, raw, redPaint], 12, 0.24, 0.035, 2.3, 1.2);
                cough(24, 5, 6, 7);
                told(true);
                break;
            case PropKind.Silo:
            case PropKind.Bin:
                comeApart([tin, straw, straw], 2.4, 2.4, 0.8);
                cough(9, 2, 8, 2);
                told();
                break;
            case PropKind.House:
            case PropKind.Church:
                comeApart([raw, white, white, wood], 4, 5);
                for (let each = 0; each < 16; each++) throwAt(any(3.4), 5.5 + Math.random() * 2, any(4.6), 0.3, 0.025, 0.42, [0.06, 0.054, 0.05], Math.random() * 0.9);
                cough(16, 4, 5, 4);
                told(true);
                break;
            case PropKind.Elevator:
                comeApart([raw, white, wood], 6, 6, 1.3);
                cough(30, 6, 24, 6);
                told(true);
                break;
            case PropKind.Shed:
                comeApart([wood, tin], 5, 3, 0.7);
                ramThrough([wood, raw], 10, 0.2, 0.03, 1.9, 1.2);
                cough(9, 5, 3, 3);
                told();
                break;
            case PropKind.Tower:
                //  The water comes down and out.
                for (let each = 0; each < 90; each++) {
                    const angle = Math.random() * 6.3;
                    const out = 3 + Math.random() * 11;
                    puff(x + any(3), y + 14 + Math.random() * 9, z + any(3), Math.cos(angle) * out, -2 - Math.random() * 9, Math.sin(angle) * out, 1.5 + Math.random() * 1.2, 3.2, 0.5, 1, 1.9);
                }
                told();
                break;
            case PropKind.Pump:
            case PropKind.Tank:
            case PropKind.Wash:
                break;
            case PropKind.Tree:
                for (let each = 0; each < 4; each++) throwAt(any(1.6), 2 + Math.random() * 5, any(1.6), 0.05, 0.04, 0.4 + Math.random() * 0.8, wood, Math.random() * 0.4);
                //  Its leaves, off in a cloud.
                if (prop.look !== Tree.Dead) for (let each = 0; each < 18; each++) throwAt(any(3.6), 3 + Math.random() * 6, any(3.6), 0.13, 0.012, 0.16 + Math.random() * 0.08, each % 3 ? [0.07, 0.078, 0.03] : [0.16, 0.12, 0.045], Math.random() * 0.6);
                break;
            case PropKind.Pole:
                strikeArc(x, y + 8.2, z);
                spark(x, y + 8.4, z, 0, 0, 0, 0.22, 9, 1.6, 6.5, 8);
                spark(x + any(0.6), y + 8.2, z, 0, 0, 0, 0.5, 4, 1.2, 5, 6);
                for (let each = 0; each < 60; each++) spark(x + any(1), y + 8.7, z, any(6), Math.random() * 5, any(6), 0.5 + Math.random() * 0.5, 1, 3, 5, 8);
                break;
            case PropKind.Fence:
                ramThrough([wood], 4, 0.11, 0.09, 1.3, 1.2);
                puff(x, y + 0.5, z, vx * 0.3, 1, vz * 0.3, 0.9, 1.6, 0.35);
                break;
            case PropKind.Bale:
                //  It comes off its roll in clumps, of which one in three is drawn, and a cloud of straws.
                ramThrough([[0.62, 0.45, 0.19], [0.5, 0.36, 0.15]], 42, 0.46, 0.3, 0.6, 1.9);
                for (let each = 0; each < 170; each++) throwAt(any(0.7), 0.2 + Math.random() * 1.3, any(0.7), 0.03 + Math.random() ** 3 * 0.2, 0.03, 0.3 + Math.random() * 0.6, straw);
                for (let each = 0; each < 7; each++) puff(x + any(0.6), y + 0.8, z + any(0.6), vx * 0.4 + any(3), 1.6 + Math.random() * 2, vz * 0.4 + any(3), 1.3, 2.2, 0.42, 0, 1.9);
                break;
        }
    }

    /** What the room says is broken and this page has not seen go: with a burst where it is news, and gone already for
     *  a page that comes late. */
    function hearRoom() {
        const { gone, landClock } = shown;
        if (gone !== list) read = -1;
        list = gone;
        if (!gone || gone.version === read) return;
        const tell = (index: number, tick: number) => {
            if (tick === 0 || isGone[index]) return;
            const { yaw } = props[index]!;
            burst(index, { vx: -Math.sin(yaw) * 14, vz: -Math.cos(yaw) * 14, along: 0, aside: 0 }, landClock * 60 - tick > 90);
        };
        const isKnown = read >= 0 && gone.forEachChange(read, ({ from, to, value }) => {
            for (let index = from; index <= to; index++) tell(index, value);
        });
        if (!isKnown) gone.values.forEach((tick, index) => tell(index, tick));
        read = gone.version;
    }

    /** What is light goes as a truck is drawn touching it, by its true shape: the picture before the touch would be
     *  one too early, and the picture after has its nose inside. */
    function ram(car: ShownCar) {
        const { position, velocity, yaw } = car;
        const { x, y, z } = position;
        const pace = Math.hypot(velocity.x, velocity.z);
        let isAtWall = false;
        for (const at of readNear(x, z)) {
            const solid = solids[at]!;
            if (isGone[solid.prop] || y > solid.top) continue;
            place.x = x;
            place.z = z;
            place.yaw = yaw;
            const isHeavy = isHeavyAt(solid.prop);
            if (readWall(place, solid) < (isHeavy ? -0.3 : -pace * 0.008)) continue;
            if (isHeavy) {
                //  What it lost of its way into the wall since the last pictures is the blow.
                const lost = (velocity.x - car.wasX) * wayOut.x + (velocity.z - car.wasZ) * wayOut.z;
                if (!car.isAtWall && lost > 2 && !car.isTumbling) knockCar(car, lost, -wayOut.x, -wayOut.z, true);
                isAtWall ||= car.isAtWall || lost > 2;
                continue;
            }
            const prop = props[solid.prop]!;
            knockCar(car, Math.max(1, pace * readCost(prop)), velocity.x / (pace || 1), velocity.z / (pace || 1), false);
            //  One that stands or rolls pushes with its nose.
            const [wayX, wayZ] = pace > 2 ? [velocity.x / pace, velocity.z / pace] : [-Math.sin(yaw), -Math.cos(yaw)];
            const offX = x - prop.x;
            const offZ = z - prop.z;
            const by = { vx: wayX * Math.max(pace, 2), vz: wayZ * Math.max(pace, 2), along: offX * wayX + offZ * wayZ + halfLong, aside: offZ * wayX - offX * wayZ };
            burst(solid.prop, by, false);
        }
        car.isAtWall = isAtWall;
        //  Its speed of a few pictures ago: the room's word of another's comes in steps.
        car.wasX += (velocity.x - car.wasX) * Math.min(1, shown.delta * 14);
        car.wasZ += (velocity.z - car.wasZ) * Math.min(1, shown.delta * 14);
    }

    return {
        object: group,
        setLevel(newWhole: number, newBits: number, newView: number) {
            if (newWhole !== whole || newView !== view) planted.x = Infinity;
            [whole, bits, view] = [newWhole, newBits, newView];
            if (beyondMesh) beyondMesh.visible = view > 890;
        },
        update() {
            if (shown.mine) mineAt.value.copy(shown.mine.position).setY(shown.mine.position.y + 1);
            placeViewDev();
            noteFeet(shown.delta);
            const now = shown.stormClock;
            if (shown.seed !== seed || shown.landKey !== drawnKey) {
                drawnKey = shown.landKey;
                restore(shown.seed);
                read = -1;
            }
            //  A storm that was added: what is gone stays gone.
            //  In the picture after the one that worked out its way: a phone has not the time for both in one.
            else if (shown.plan.storms.length !== stormCount) {
                if (isTold) readOrder();
                isTold = !isTold;
            }
            const isLate = now > clock + 1.5;
            clock = now;
            while (next < order.length && (breakTimes[order[next] ?? 0] ?? Infinity) <= now) {
                const index = order[next++];
                if (index !== undefined) burst(index, undefined, isLate);
            }
            while (owed[0] && owed[0].at <= particleClock.value) owed.shift()?.blow();
            for (const car of shown.cars) {
                car.wallAge += shown.delta;
                if (car.mode !== CarMode.Lifted) ram(car);
            }
            hearRoom();
            const hit = import.meta.env?.DEV ? (window as unknown as { breakDev?: number[] }).breakDev : undefined;
            if (hit) {
                //  In development, a blow at a place, for a look at one thing breaking.
                const [x = 0, z = 0, vx = 0, vz = 0] = hit;
                (window as unknown as { breakDev?: number[] }).breakDev = undefined;
                const pace = Math.hypot(vx, vz) || 1;
                visitProps(x, z, (index) => {
                    const { x: px, z: pz } = props[index]!;
                    burst(index, { vx, vz, along: ((x - px) * vx + (z - pz) * vz) / pace, aside: ((x - px) * -vz + (z - pz) * vx) / pace }, false);
                });
            }
            const { camera } = sight;
            const lag = camera ? readLag(camera) : 0;
            if (camera && (lag > 0 || planting < herds.length)) plant(camera, lag > 1);
            debris.flush();
        },
    };
}

/** In development, tools/views.mjs looks at the land from a place of its own. */
function placeViewDev() {
    const view = import.meta.env?.DEV ? (window as unknown as { viewDev?: number[] }).viewDev : undefined;
    const { camera } = sight;
    if (!view || !camera) return;
    const [x = 0, high = 2, z = 0, tx = 0, ty = 0, tz = 0, fov = 62, , carX, carZ] = view;
    //  A car to stand at a place, for the crowns that thin over it.
    if (carX !== undefined && carZ !== undefined) mineAt.value.set(carX, readHeight(carX, carZ) + 1, carZ);
    camera.position.set(x, readHeight(x, z) + high, z);
    camera.lookAt(tx, readHeight(tx, tz) + ty, tz);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
}
