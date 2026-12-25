import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshLambertNodeMaterial, MeshStandardNodeMaterial, Vector2, type PerspectiveCamera } from "three/webgpu";
import { abs, cameraPosition, clamp, cos, dFdx, dFdy, dot, float, floor, Fn, fract, If, length, max, min, mix, normalize, positionLocal, positionWorld, pow, reflect, sin, smoothstep, step, texture3D, transformNormalToView, uniform, varying, vec2, vec3, vec4 } from "three/tsl";
import { roadHalf, roadSpacing } from "../../world/land";
import { withAir, withPlainAir } from "../air";
import { lookWhere, slopesOf } from "../where";
import { readReflectedSky } from "../sky";
import { stormUniforms } from "../storm/atmosphere";
import { readStormNoise } from "../storm/noise";
import { mayBurn, readBurningLand } from "../storm/fire";
import { readFootAway, readRings } from "../storm/near";
import { canBeMany } from "../storm/storms";
import { readNear, readTint, readWay } from "./fieldMap";
import { readGroundNormal, readHeightNode, readRoadOff } from "./heightNodes";
import { readScar } from "./scar";
import { isLandInSight, lookFrom } from "./seen";
import { readFurrowWhere, readHeave } from "./soil";
import { Ground, readGroundDetail, readGroundDetailWhere, readGroundScan, readGroundScanWhere } from "./scans";
import { readBared, readPale } from "./pale";
import { paintBareRuts, paintRuts, readBareRuts, readRuts } from "./ruts";
import { readTracks } from "./tracks";

const hash = /*@__PURE__*/ Fn(([p]: [any]) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453)));

/** One of `values` by the crop's number. */
export const byCrop = (crop: any, values: readonly number[]): any =>
    values.slice(1).reduce((held: any, value, index) => crop.greaterThan(index + 0.5).select(float(value), held), float(values[0] ?? 0));

/** The wild grass of verges, borders and creeks: gold in drifts, green in the
 *  low. */
export const readWildTint = /*@__PURE__*/ Fn(([p, creek]: [any, any]) => {
    const noise = readStormNoise();
    const drift = texture3D(noise, vec3(p.x.div(58), 0.22, p.y.div(58))).r;
    const ragged = texture3D(noise, vec3(p.x.div(9), 0.81, p.y.div(9))).r;
    const gold = smoothstep(0.3, 0.62, drift.mul(0.6).add(ragged.mul(0.4)));
    const dry = mix(vec3(0.074, 0.076, 0.032), vec3(0.2, 0.156, 0.075), gold);
    return mix(vec3(0.042, 0.058, 0.021), dry, smoothstep(3, 15, creek.add(ragged.mul(5))));
});

/** Metres a crop's border strays in or out at a place, from the fine noise
 *  there: no plow, seed or weed keeps to a line. */
export const readStray = (fine: any): any => fine.sub(0.5).mul(3.6).sub(0.35);

/** Light given back by water, kept under white: a low sun would burn a hole
 *  in the road. */
const readSheen = /*@__PURE__*/ Fn(([light]: [any]) => {
    const full = dot(light, vec3(0.3, 0.5, 0.2)) as any;
    const over = max(full.sub(0.3), 0) as any;
    return light.mul(min(full, 0.3).add(over.div(over.div(0.34).add(1))).div(max(full, 0.001)));
});

/** Low sun let through the cloud in wide slow pools: how much of it lies on p. */
export const readSunbreak = /*@__PURE__*/ Fn(([p]: [any]) => {
    const noise = readStormNoise();
    const drift = stormUniforms.seconds.mul(0.0016);
    const lit = texture3D(noise, vec3(p.x.div(760).add(drift), 0.44, p.y.div(520).sub(drift))).r;
    return mix(vec3(0.76, 0.8, 0.86), vec3(1.42, 1.26, 1.02), smoothstep(0.36, 0.64, lit));
});

/** Where a sheet's lines stand, along x and z alike. */
const evenly = (cells: number, size: number) => Array.from({ length: cells + 1 }, (_, line) => (line - cells / 2) * size);
/** Close together about the middle, so turned earth stands up round the car,
 *  and wider and wider toward the edge. */
function closing(inner: number, size: number, outer: number, count: number) {
    const lines = evenly(Math.round((inner * 2) / size), size);
    let grow = 1.0001;
    const spanOf = (by: number) => (size * by * (by ** count - 1)) / (by - 1);
    while (spanOf(grow) < outer - inner) grow += 0.0005;
    let at = inner;
    let gap = size;
    for (let line = 0; line < count; line++) {
        gap *= grow;
        at = line === count - 1 ? outer : at + gap;
        lines.push(at);
        lines.unshift(-at);
    }
    return lines;
}

/** The quarters of a sheet in turn round its middle, each the sides it lies on: x, z. */
const quarters = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
/** Those in the picture lie side by side round the middle, so they are one run of seven. */
const quarterRing = [0, 1, 2, 3, 0, 1, 2] as const;

/** A sheet of land, its triangles laid quarter by quarter in `quarterRing`. */
function makeGrid(lines: readonly number[]) {
    const geometry = new BufferGeometry();
    const at: number[] = [];
    const index: number[] = [];
    for (const z of lines) for (const x of lines) at.push(x, 0, z);
    const across = lines.length;
    const half = Math.floor((across - 1) / 2);
    const runs = [0];
    for (const quarter of quarterRing) {
        const [x, z] = quarters[quarter]!;
        for (let row = z < 0 ? 0 : half; row < (z < 0 ? half : across - 1); row++)
            for (let column = x < 0 ? 0 : half; column < (x < 0 ? half : across - 1); column++) {
                const a = row * across + column;
                index.push(a, a + across, a + 1, a + 1, a + across, a + across + 1);
            }
        runs.push(index.length);
    }
    geometry.setAttribute("position", new Float32BufferAttribute(at, 3));
    geometry.setIndex(index);
    return { geometry, runs, middle: lines[half]!, reach: lines[across - 1]! };
}

/** Where the quarters in the picture begin in `quarterRing`, and how many of them there are, by whether each is. */
export function pickQuarters(isSeen: readonly boolean[]): readonly [number, number] {
    const many = isSeen.filter(Boolean).length;
    if (many === 0 || many === 4) return [0, many];
    //  Two that lie across from each other take the one between them along.
    for (let long = many; long < 4; long++)
        for (let from = 0; from < 4; from++) if ([0, 1, 2, 3].every((at) => !isSeen[(from + at) % 4] || at < long)) return [from, long];
    return [0, 4];
}

/** The nested sheets: their lines, how far they reach, how far under the finer
 *  one each hides, and the steps it follows the camera in. */
const sheets = [
    { lines: closing(33, 0.42, 132, 48), reach: 132, inset: 0, drop: 0, stride: 6 },
    { lines: evenly(180, 5), reach: 450, inset: 10, drop: 0.5, stride: 30 },
    { lines: evenly(120, 50), reach: 3000, inset: 100, drop: 3, stride: 30 },
] as const;

/** The same three for a phone, an eighth of the corners. From a car the second is a strip a
 *  dozen dots high. */
const bareSheets = [
    { lines: closing(56, 2, 132, 17), reach: 132, inset: 0, drop: 0, stride: 6 },
    { lines: evenly(60, 15), reach: 450, inset: 15, drop: 0.5, stride: 30 },
    { lines: evenly(66, 90), reach: 2970, inset: 100, drop: 3, stride: 90 },
] as const;

/** Where a spot stands across its rows, and how much of that a step toward
 *  the sun adds. */
export function readRows(p: any, near: any, way: any, isBare = false) {
    const isAlongZ = way.y.greaterThan(0.5);
    const along = isAlongZ.select(p.y, p.x) as any;
    const isRound = way.w.greaterThan(30);
    const swing = isRound.select(0, way.w).mul(sin(along.mul((Math.PI * 2) / roadSpacing)));
    const straight = (isAlongZ.select(p.x, p.y) as any).sub(swing) as any;
    //  The last passes go round the field, along its border.
    const isTurned = near.x.lessThan(8.4).or(isRound);
    //  A rake, a plow and a combine are steered by eye: their rows wander, a
    //  planter's do not.
    const readDrift = () => (texture3D(readStormNoise(), vec3(p.x.div(34), 0.93, p.y.div(34)), 0).r as any).sub(0.5).mul(byCrop(way.x, [0, 0, 0, 0.5, 2.4, 0.7]));
    //  Bare, with so few looks in all, to ask first costs more than the one it saves.
    const drift = isBare ? readDrift() : lookWhere(way.x.greaterThan(2.5), float(0), readDrift);
    return { across: (isTurned.select(near.x, straight) as any).add(drift), along, isAlongZ, isTurned, straight };
}

const rakedApart = 6.6;
/** How much raked hay lies at a place, 0 to 1, by where it stands across the
 *  rows: long low heaps with cut ground between. */
export const readWindrow = (across: any, ragged: any): any =>
    smoothstep(0.62, 0.9, cos(across.div(rakedApart).mul(Math.PI * 2)).mul(0.5).add(0.5).add(ragged.sub(0.5).mul(0.16)));
const combineWide = 9.1;
/** x how much threshed straw lies behind the combine at a place, y its wheels'
 *  two lines beside it, both 0 to 1. */
export const readSwath = (across: any, ragged: any): any => {
    const off = abs(fract(across.div(combineWide)).sub(0.5)).mul(combineWide);
    const stray = ragged.sub(0.5).mul(1.1);
    return vec2(smoothstep(1.75, 0.35, off.add(stray)), smoothstep(0.42, 0.2, abs(off.sub(1.95)).add(stray.mul(0.25))));
};
/** Metres a heap of raked hay stands. */
export const rakedHigh = 0.32;

/** How far raked hay lifts the land's sheet at p: for corners only. */
const readRaked = /*@__PURE__*/ Fn(([p]: [any]) => {
    const near = readNear(p) as any;
    const way = readWay(p) as any;
    const lies = readWindrow(readRows(p, near, way).across, float(0.5)).mul(smoothstep(0.4, 2, near.x)).mul(step(abs(way.x.sub(4)), 0.5));
    return lies.mul(rakedHigh).mul((readTracks(p) as any).mul(0.8).oneMinus()).mul(smoothstep(0.3, 0.05, readScar(p)));
});

/** The ground for a phone: each field's own color, its rows, the road with its lines, the torn
 *  strip and the storm's ring, all of one coat. What is broad is worked out at the corners. */
function paintBare(sheet: { inset: number; drop: number; reach: number }, inner: number, middle: any, innerMiddle: any) {
    const material = new MeshLambertNodeMaterial();
    const flat = vec2(positionLocal.x, positionLocal.z).add(middle) as any;
    const fromInner = flat.sub(innerMiddle).abs() as any;
    const drop = sheet.drop === 0 ? float(0) : smoothstep(inner, inner - sheet.inset, max(fromInner.x, fromInner.y)).mul(sheet.drop);
    const noise = readStormNoise();
    material.positionNode = vec3(positionLocal.x, (readHeightNode(flat) as any).sub(drop), positionLocal.z);
    const p = varying(flat) as any;
    const light = varying(readSunbreak(flat) as any) as any;
    const slope = varying(readGroundNormal(flat) as any) as any;
    const vast = varying(texture3D(noise, vec3(flat.x.div(230), 0.3, flat.y.div(230)), 0).r) as any;
    const away = positionWorld.sub(cameraPosition) as any;
    const far = length(away).toVar() as any;
    const fine = texture3D(noise, vec3(p.x.div(7.3), 0.2, p.y.div(7.3))).toVar() as any;
    //  The sheet round the camera has a corner every two metres, which holds these whole.
    const isClose = sheet.drop === 0;
    const broad = (isClose ? varying(texture3D(noise, vec3(flat.x.div(27), 0.62, flat.y.div(27)), 0).r) : texture3D(noise, vec3(p.x.div(27), 0.62, p.y.div(27))).r.toVar()) as any;
    const sunFlat = normalize(vec2(stormUniforms.sun.x, stormUniforms.sun.z)) as any;
    const off = readRoadOff(p) as any;
    const road = min(off.x, off.y).toVar() as any;
    const near = readNear(p).toVar() as any;
    const tint = readTint(p).toVar() as any;
    const way = readWay(p).toVar() as any;
    const crop = way.x;
    const isHay = byCrop(crop, [0, 0, 0, 0, 1, 0]);
    const isStubble = byCrop(crop, [0, 0, 0, 0, 0, 1]);
    //  Its border shows where a car laid the grass over it, so it is ragged.
    const field = smoothstep(-0.3, 0.45, near.x.add(readStray(fine.r)).add(fine.b.sub(0.5).mul(2.4))).toVar() as any;
    const layer = field.greaterThan(0.5).select(byCrop(crop, [Ground.Turf, Ground.Straw, Ground.Soil, Ground.Soil, Ground.Straw, Ground.Straw]), float(Ground.Turf)) as any;
    const isCut = max(isHay, isStubble).mul(field) as any;
    const ruts = isClose ? readBareRuts(p, fine.g, fine.b, far) : undefined;
    const bared = readBared(isCut, isHay, fine.b, fine.g).toVar() as any;
    const shownLayer = (ruts ? ruts.isOpen.or(bared.greaterThan(0.5)) : bared.greaterThan(0.5)).select(float(Ground.Soil), layer) as any;
    const scan = mix(vec3(1), readGroundScan(p.div(2.3), road.lessThan(roadHalf).select(float(Ground.Asphalt), shownLayer)) as any, smoothstep(160, 15, far).mul(0.75)) as any;

    //  Rows: what the eye reads its own speed by.
    const { across } = readRows(p, near, way, true);
    const foot = length(vec2(dFdx(across), dFdy(across))) as any;
    const period = byCrop(crop, [3, 3, 0.94, 1.12, rakedApart, 0.8]);
    const crest = cos(across.div(period).mul(Math.PI * 2)).mul(0.5).add(0.5) as any;
    const shown = smoothstep(0.42, 0.14, foot.div(period)).mul(field).mul(byCrop(crop, [0, 0.16, 0.62, 0.5, 0.35, 0.34])) as any;
    //  And its passes, light and dark, from farther off.
    const pass = byCrop(crop, [9, 12, 7.5, 13, 13.2, 9.1]);
    const back = smoothstep(-0.12, 0.12, sin(across.div(pass).mul(Math.PI))).sub(0.5).mul(smoothstep(0.7, 0.3, foot.div(pass))).mul(byCrop(crop, [0, 0.12, 0.1, 0.14, 0.22, 0.2])).mul(field) as any;
    let grown: any = mix(tint.xyz, vec3(0.37, 0.275, 0.11), isHay.mul(crest).mul(0.5));
    grown = mix(grown, vec3(0.4, 0.31, 0.165), isStubble.mul(readSwath(across, fine.r).x).mul(0.4));
    grown = grown.mul(shown.mul(crest.sub(0.62)).mul(1.5).add(1)).mul(back.add(1));
    grown = mix(grown, vec3(0.165, 0.112, 0.068), bared.mul(0.6)).mul(mix(float(1), readPale(p, sunFlat, far, fine, broad, vast), isCut));
    //  Wild ground: gold in drifts, green in the low.
    const wild = mix(vec3(0.042, 0.058, 0.021), mix(vec3(0.074, 0.076, 0.032), vec3(0.2, 0.156, 0.075), smoothstep(0.34, 0.6, broad)), smoothstep(3, 15, near.z.add(fine.r.mul(5)))) as any;
    let land: any = mix(wild, grown, field).mul(fine.r.sub(0.5).mul(0.9).add(1)).mul(mix(float(1.06), float(0.76), smoothstep(0.62, 0.36, vast.mul(0.7).add(broad.mul(0.3)))));
    const dirt = mix(vec3(0.115, 0.078, 0.05), vec3(0.2, 0.15, 0.1), broad) as any;
    const isTrodden = max(smoothstep(2.35, 1.75, near.y.add(fine.r.sub(0.5).mul(0.9))).mul(0.7), smoothstep(-0.8, 1.6, near.w.add(fine.r.sub(0.5).mul(4))).mul(0.75)) as any;
    land = mix(land, dirt, isTrodden);
    const culvert = smoothstep(8.5, 11, road);
    const stream = near.z.add(broad.sub(0.5).mul(2.6)) as any;
    land = mix(land, vec3(0.05, 0.034, 0.023), smoothstep(4.4, 2.3, stream).mul(culvert).mul(0.85));
    land = mix(land, mix(vec3(0.085, 0.068, 0.05), vec3(0.15, 0.122, 0.09), broad), smoothstep(roadHalf + 1.9, roadHalf + 0.5, road.add(fine.r.sub(0.5).mul(1.5))).mul(0.94));

    //  Where the funnel has been, and where it stands.
    const scarred = (isClose ? varying(readScar(flat) as any) : readScar(p)) as any;
    const fromFoot = readFootAway(p);
    const pressed = smoothstep(38, 21, fromFoot.add(broad.sub(0.5).mul(22))) as any;
    const torn = max(smoothstep(0.15, 0.6, scarred.add(fine.r.sub(0.5).mul(0.75)).mul(step(0.02, scarred))), pressed.mul(0.9)).toVar() as any;
    land = mix(land, mix(vec3(0.05, 0.034, 0.0235), vec3(0.108, 0.076, 0.052), smoothstep(0.3, 0.7, fine.g)), torn);

    if (ruts) land = paintBareRuts(land, ruts, mix(vec3(0.105, 0.073, 0.046), vec3(0.058, 0.039, 0.026), byCrop(crop, [0.8, 0, 0.9, 1, 0.1, 0])), fine.b);

    const isRoadZ = off.x.lessThan(off.y);
    const side = isRoadZ.select(off.x, off.y) as any;
    const isLine = smoothstep(roadHalf + 3, roadHalf + 2, max(off.x, off.y)).oneMinus() as any;
    const wide = max(length(vec2(dFdx(side), dFdy(side))).mul(0.7), 0.012) as any;
    let tar: any = mix(vec3(0.026, 0.028, 0.031), vec3(0.046, 0.047, 0.05), broad);
    tar = mix(tar, vec3(0.46, 0.27, 0.035), smoothstep(wide.add(0.055), 0.05, abs(side.sub(0.13))).mul(isLine).mul(0.7));
    tar = mix(tar, vec3(0.4, 0.39, 0.36), smoothstep(wide.add(0.065), 0.06, abs(side.sub(roadHalf - 0.62))).mul(isLine).mul(0.65));
    tar = mix(tar, vec3(0.075, 0.052, 0.033), torn.mul(0.75));
    const paved = smoothstep(0.06, -0.03, road.sub(roadHalf).add(fine.r.sub(0.5).mul(0.6))) as any;
    material.colorNode = mix(land, tar, paved).mul(scan).mul(light).mul(mix(float(0.3), float(1), smoothstep(15, 33, fromFoot)));
    //  A crop stands up to the low sun, and is lit like a wall from its side.
    const eyeFlat = normalize(away.xz) as any;
    const upright = sunFlat.mul(smoothstep(0.35, -0.75, dot(eyeFlat, sunFlat)).mul(mix(float(0.16), float(0.42), smoothstep(0.08, 0.5, mix(float(0.5), tint.w, field)))).mul(paved.oneMinus()).mul(torn.oneMinus())) as any;
    material.normalNode = transformNormalToView(normalize(vec3(slope.x.add(upright.x), 1, slope.y.add(upright.y))));
    //  The line the funnel takes a car over.
    material.emissiveNode = readRings(p, drawRing);
    if (canBeMany) {
        const burning = readBurningLand(p, away.div(far), fine.r, fine.g, stormUniforms.seconds, true, float(0), scan.g.mul(0.5), far).toVar() as any;
        material.colorNode = (material.colorNode as any).mul(burning.w);
        material.emissiveNode = (material.emissiveNode as any).mul(burning.w).add(burning.xyz);
    }
    return withPlainAir(material);
}

/** The line on the ground, `out` metres outside it, and the light it throws in. */
const drawRing = (out: any, stroke: any): any => {
    const glow = smoothstep(-9, 0, out).mul(smoothstep(0.4, 0, out)).mul(0.08).add(smoothstep(2.6, 0, abs(out)).mul(0.1));
    return smoothstep(1.1, 0.25, abs(out)).mul(stroke).mul(1.05).add(glow);
};

export function createLand(isBare: boolean) {
    const group = new Group();
    const nested = isBare ? bareSheets : sheets;
    const middles = sheets.map(() => uniform(new Vector2()));
    const materials: MeshStandardNodeMaterial[] = [];
    const meshes: Mesh[] = [];
    const grids = nested.map(({ lines }) => makeGrid(lines));
    /** One sheet's ground. `isClose` shows what is smaller than a hand. */
    const paint = (level: number, isClose: boolean) => {
        const sheet = sheets[level] ?? sheets[0];
        const material = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
        const flat = vec2(positionLocal.x, positionLocal.z).add(middles[level] as any) as any;
        const inner = sheets[level - 1]?.reach ?? 0;
        const fromInner = flat.sub((middles[level - 1] ?? middles[0]) as any).abs() as any;
        const drop = level === 0 ? float(0) : smoothstep(inner, inner - sheet.inset, max(fromInner.x, fromInner.y)).mul(sheet.drop);
        //  Past 40 m the sheet's corners stand too far apart to hold a heap.
        const isNearBy = smoothstep(40, 25, max(abs(positionLocal.x), abs(positionLocal.z))) as any;
        const heave = level === 0 ? (readHeave(flat) as any).add((readRaked(flat) as any).mul(isNearBy)) : float(0);
        material.positionNode = vec3(positionLocal.x, (readHeightNode(flat) as any).add(heave).sub(drop), positionLocal.z);
        const p = vec2(positionWorld.x, positionWorld.z);
        const away = positionWorld.sub(cameraPosition);
        const far = length(away).toVar() as any;
        const eye = away.div(far);
        const slope = readGroundNormal(p) as any;
        const noise = readStormNoise();
        const fine = texture3D(noise, vec3(p.x.div(7.3), 0.2, p.y.div(7.3))).toVar() as any;
        const grit = (isClose ? texture3D(noise, vec3(p.x.div(1.7), 0.6, p.y.div(1.7))) : vec4(0.5)).toVar() as any;
        const broad = texture3D(noise, vec3(p.x.div(27), 0.62, p.y.div(27))).r.toVar() as any;
        const vast = texture3D(noise, vec3(p.x.div(230), 0.3, p.y.div(230))).toVar() as any;
        const sunFlat = normalize(vec2(stormUniforms.sun.x, stormUniforms.sun.z)) as any;
        const off = readRoadOff(p) as any;
        const road = min(off.x, off.y).toVar() as any;
        const isRoadZ = off.x.lessThan(off.y);
        const side = isRoadZ.select(off.x, off.y) as any;
        const run = isRoadZ.select(p.y, p.x) as any;
        const signed = isRoadZ.select(p.x, p.y) as any;
        //  Farther out than this no piece of the edge lies.
        const isBeside = road.lessThan(roadHalf + 2) as any;
        const crumble = lookWhere(isBeside, float(0), () => smoothstep(0.42, 0.7, texture3D(noise, vec3(run.div(17), 0.71, side.div(40)), 0).r));
        //  Long shallow bites where trucks have run off it: short ones are teeth.
        const bite = isClose ? lookWhere(isBeside, float(0), () => smoothstep(0.45, 0.85, texture3D(noise, vec3(run.div(15), 0.19, signed.div(23)), 0).r).mul(0.5)) : float(0);
        const pastEdge = road.sub(roadHalf).add(crumble.mul(0.55)).add(bite).add(grit.r.sub(0.5).mul(0.55)).add(fine.r.sub(0.5).mul(0.4)).toVar() as any;
        const paved = smoothstep(0.06, -0.03, pastEdge).toVar() as any;
        //  Under whole tar nothing of the land is seen, and past its edge nothing of the tar.
        const isLand = paved.lessThan(1) as any;
        const isTar = paved.greaterThan(0) as any;

        //  What stands here.
        const near = readNear(p).toVar();
        const tint = readTint(p).toVar();
        const way = readWay(p).toVar();
        //  Well inside a field with straight rows it says nothing.
        const sunward = lookWhere(isLand.and(near.x.lessThan(8.4).or(way.w.greaterThan(30))), near, () => readNear(p.add(sunFlat.mul(3))).level(0));
        const crop = way.x;
        const isWheat = byCrop(crop, [0, 1, 0, 0, 0, 0]);
        const isRows = byCrop(crop, [0, 0, 1, 0, 0, 0]);
        const isPlowed = byCrop(crop, [0, 0, 0, 1, 0, 0]);
        const isHay = byCrop(crop, [0, 0, 0, 0, 1, 0]);
        const isStubble = byCrop(crop, [0, 0, 0, 0, 0, 1]);
        const isPasture = byCrop(crop, [1, 0, 0, 0, 0, 0]);
        const field = smoothstep(-0.3, 0.45, near.x.add(grit.r.sub(0.5).mul(1.6)).add(readStray(fine.r))).toVar() as any;

        //  The scans, near and at a second size so no tile shows.
        const isCut = max(isHay, isStubble).mul(field) as any;
        const isTilled = isPlowed.mul(field).toVar() as any;
        const ruts = readRuts(p, fine.g, grit.r, far, isClose, isTilled);
        const grownOn = field.greaterThan(0.5).select(byCrop(crop, [Ground.Turf, Ground.Straw, Ground.Soil, Ground.Soil, Ground.Straw, Ground.Straw]), float(Ground.Turf)) as any;
        const bared = readBared(isCut, isHay, fine.b, grit.b).toVar() as any;
        const layer = ruts.isOpen.or(bared.greaterThan(0.5)).select(float(Ground.Soil), grownOn) as any;
        const turned = vec2(p.x.mul(0.8).add(p.y.mul(0.6)), p.y.mul(0.8).sub(p.x.mul(0.6)));
        const wideScan = readGroundScanWhere(isLand, turned.div(11.3), layer).mul(0.6).add(0.4) as any;
        const scan = isClose ? (readGroundScanWhere(isLand, p.div(2.3), layer) as any).mul(wideScan) : wideScan;
        const detail = (isClose ? readGroundDetailWhere(isLand.or(mayBurn(p)), p.div(2.3), layer) : vec3(0, 0, 0.5)).toVar() as any;
        const close = smoothstep(240, 25, far).toVar() as any;
        const grain = mix(vec3(1), scan, close.mul(0.6).add(0.4)) as any;

        //  Rows.
        const { across, along, isAlongZ, isTurned } = readRows(p, near, way);
        const toSun = isTurned.select(sunward.x.sub(near.x).div(3), isAlongZ.select(sunFlat.x, sunFlat.y)) as any;
        const foot = length(vec2(dFdx(across), dFdy(across))) as any;
        const period = byCrop(crop, [3, 3, 0.94, 1.12, rakedApart, 0.8]);
        const phase = across.div(period).add(fine.a.sub(0.5).mul(isPlowed.mul(0.26))).add(grit.g.sub(0.5).mul(isPlowed.mul(0.22)));
        //  Rows are for the car: from the air a field is one slow color.
        const shown = smoothstep(0.42, 0.14, foot.div(period)).mul(mix(float(0.3), float(1), smoothstep(max(period.mul(60), 120), max(period.mul(14), 25), far))).mul(smoothstep(42, 9, cameraPosition.y.sub(positionWorld.y)).mul(0.72).add(0.28)).mul(field).mul(max(max(isRows, isPlowed), max(isHay, isStubble))).toVar() as any;
        const wave = phase.mul(Math.PI * 2);
        const crest = cos(wave).mul(0.5).add(0.5) as any;
        const windrow = readWindrow(across, grit.r);
        const ridge = mix(crest, windrow, isHay) as any;
        const rise = byCrop(crop, [0, 0, 0.55, 0.4, 0.42, 0.2]).mul(mix(float(1), smoothstep(0.3, 0.7, crest).mul(1.4), isHay));
        const rowSlope = sin(wave).mul(rise).mul(shown).mul(toSun).mul(-1) as any;
        //  Passes of the machine, light and dark by the way it went.
        const pass = byCrop(crop, [9, 12, 7.5, 13, 13.2, 9.1]);
        const lane2 = across.div(pass.mul(2));
        const isBack = smoothstep(-0.12, 0.12, sin(lane2.mul(Math.PI * 2))).sub(0.5).mul(2).mul(smoothstep(0.7, 0.3, foot.div(pass)));
        const eyeFlat = normalize(eye.xz) as any;
        const facing = isAlongZ.select(eyeFlat.y, eyeFlat.x) as any;
        const combed = isBack.mul(facing.mul(byCrop(crop, [0, 0.03, 0.01, 0.035, 0.1, 0.08])).add(byCrop(crop, [0, 0.01, 0.01, 0.02, 0.05, 0.045]))).mul(field);
        const tram = abs(abs(fract(across.div(24)).sub(0.5).mul(24)).sub(1));
        const wheel = smoothstep(foot.mul(0.6).add(0.36), 0.16, tram).mul(clamp(float(0.4).div(foot.add(0.2)), 0, 1)).mul(max(isWheat, isRows)).mul(field);

        //  The color of it: dry and damp in slow drifts, never spots.
        const damp = smoothstep(0.62, 0.36, vast.r.mul(0.7).add(broad.mul(0.3))) as any;
        let grown: any = tint.xyz;
        const soil = mix(vec3(0.052, 0.031, 0.02), vec3(0.1, 0.064, 0.042), broad);
        const covered = mix(float(0.74), smoothstep(0.16, 0.5, crest.add(grit.r.sub(0.5).mul(0.35))), shown);
        grown = mix(grown, mix(soil, grown.mul(1.12), covered), isRows);
        grown = grown.mul(mix(float(1), mix(float(0.5), float(1.22), crest.mul(0.72).add(grit.r.mul(0.28))), isPlowed.mul(shown).mul(smoothstep(0.24, 0.5, fine.g).mul(0.6).add(0.4))));
        //  Plowed land dries in wide bands, and any crop far off shows how it
        //  was sown, so a field holds a grain past its rows.
        const afar = smoothstep(50, 150, far) as any;
        const band = lookWhere(isLand.and(isPlowed.greaterThan(0).or(afar.greaterThan(0))), float(0.5), () => texture3D(noise, isAlongZ.select((vec3 as any)(p.x.div(19), 0.13, p.y.div(210)), (vec3 as any)(p.x.div(210), 0.13, p.y.div(19))), 0).r);
        grown = grown.mul(mix(float(1), mix(float(0.74), float(1.2), smoothstep(0.32, 0.68, band)), max(isPlowed, afar)));
        grown = mix(grown, vec3(0.37, 0.275, 0.11), isHay.mul(mix(float(0.22), ridge, shown)).mul(0.85));
        grown = grown.mul(mix(float(1), mix(float(0.62), float(1.12), smoothstep(0.2, 0.6, crest)), isStubble.mul(shown)));
        //  Behind the combine: a swath of pale straw between its wheel lines,
        //  and soil showing through what it cut.
        const swath = readSwath(across, fine.r.mul(0.6).add(grit.r.mul(0.4))).mul(smoothstep(0.55, 0.2, foot.div(combineWide))).mul(isStubble).toVar() as any;
        const thin = smoothstep(0.5, 0.68, broad.mul(0.55).add(fine.g.mul(0.45)));
        grown = mix(grown, soil.mul(1.7), max(thin.mul(0.5), 0.2).mul(isStubble));
        grown = mix(grown, vec3(0.4, 0.31, 0.165), swath.x.mul(mix(float(0.3), float(0.6), smoothstep(110, 30, far))));
        grown = grown.mul(swath.y.mul(mix(float(0.12), float(0.42), smoothstep(110, 30, far))).oneMinus());
        //  Wheat laid over by the wind, in swirls.
        const laid = lookWhere(isLand.and(isWheat.greaterThan(0)), float(0), () => smoothstep(0.6, 0.72, texture3D(noise, vec3(p.x.div(64), 0.47, p.y.div(64)), 0).a.mul(0.75).add(fine.a.mul(0.25))));
        grown = mix(grown, grown.mul(vec3(1.2, 1.12, 1.05)), laid);
        const grazed = smoothstep(0.36, 0.68, broad.mul(0.45).add(vast.g.mul(0.42)).add(fine.r.mul(0.13)));
        grown = mix(grown, mix(vec3(0.062, 0.071, 0.027), vec3(0.138, 0.118, 0.052), grazed), isPasture.mul(0.8));
        //  Paths the cattle keep to.
        const trail = lookWhere(isLand.and(isPasture.mul(field).greaterThan(0)), float(0), () => smoothstep(0.012, 0.004, abs(texture3D(noise, vec3(p.x.div(120), 0.9, p.y.div(120)), 0).r.sub(0.5).add(fine.r.sub(0.5).mul(0.012)))).mul(field).mul(smoothstep(900, 300, far)));
        grown = mix(grown, vec3(0.15, 0.115, 0.07), trail.mul(0.7));
        grown = grown.mul(mix(vec3(1.08, 1.03, 1), vec3(0.72, 0.82, 0.78), damp)).mul(combed.add(1)).mul(wheel.mul(0.55).oneMinus());
        //  The broken sheen of a standing crop from above.
        const tops = lookWhere(isLand, float(0), () => fine.r.sub(texture3D(noise, vec3(p.x.add(sunFlat.x.mul(0.5)).div(7.3), 0.2, p.y.add(sunFlat.y.mul(0.5)).div(7.3)), 0).r));
        const near01 = smoothstep(380, 50, far).mul(0.75).add(0.25);
        grown = grown.mul(tops.mul(near01).mul(1.5).mul(isPasture.mul(0.22).add(isWheat.mul(0.7)).add(0.12)).add(1));
        grown = mix(grown, vec3(0.165, 0.112, 0.068), bared.mul(0.6)).mul(lookWhere(isLand.and(isCut.greaterThan(0)), float(1), () => mix(float(1), readPale(p, sunFlat, far, fine, broad, vast.g), isCut)));
        const lane = near.y;
        const isLane = smoothstep(2.35, 1.75, lane.add(fine.r.sub(0.5).mul(0.9))).toVar() as any;
        const yard = smoothstep(-0.8, 1.6, near.w.add(fine.r.sub(0.5).mul(4)).add(grit.r.sub(0.5).mul(1.5))).toVar() as any;
        const isWild = isLand.and(field.lessThan(1).or(isLane.greaterThan(0)).or(yard.greaterThan(0))) as any;
        const wild = lookWhere(isWild, vec3(0), () => (readWildTint(p, near.z) as any).mul(tops.mul(near01).mul(1.1).add(1)), tops);
        let land: any = mix(wild, grown, field).mul(grain);
        //  Nobody mows a border: from afar it is a dark weedy line.
        land = land.mul(mix(vec3(1), vec3(0.5, 0.53, 0.44), smoothstep(3.4, 0.6, abs(near.x.add(1.2).add(fine.r.sub(0.5).mul(3)))).mul(afar).mul(0.8)));
        //  A tall crop's edge throws its shade over the border, and shines where
        //  the sun meets it.
        const stands = (Fn(() => {
            const slopes = slopesOf(p);
            const said = float(0).toVar() as any;
            If(isLand.and(field.lessThan(1)), () => {
                said.assign(readTint(p.add(sunFlat.mul(3)), slopes).w);
            });
            return said;
        }) as any)().toVar();
        const shade = smoothstep(-0.4, 1.6, sunward.x).mul(field.oneMinus()).mul(smoothstep(0.2, 0.9, stands));
        const brow = smoothstep(0.4, -0.6, sunward.x).mul(field).mul(smoothstep(0.2, 0.9, tint.w));
        land = land.mul(shade.mul(0.5).oneMinus()).mul(brow.mul(0.4).add(1));

        //  Lanes, farmyards and creek banks.
        const culvert = smoothstep(8.5, 11, road);
        const stream = near.z.add(broad.sub(0.5).mul(2.6)).add(fine.r.sub(0.5).mul(0.9));
        const bank = smoothstep(4.4, 2.3, stream).mul(culvert).toVar() as any;
        const water = smoothstep(2.05, 1.85, stream).mul(culvert);
        const shoulder = smoothstep(roadHalf + 1.9, roadHalf + 0.5, road.add(fine.r.sub(0.5).mul(1.5)).add(grit.g.sub(0.5).mul(1.1))).toVar() as any;
        const scarred = readScar(p).toVar() as any;
        const scar = smoothstep(0.22, 0.62, scarred.add(fine.r.sub(0.5).mul(0.75)).add(grit.r.sub(0.5).mul(0.3))).mul(step(0.02, scarred)).toVar() as any;
        //  Gravel: on a lane, a yard, a bank and the shoulder, and on the tar where its edge breaks or the storm has been.
        const isLoose = isLand.and(isLane.add(yard).add(bank).add(shoulder).greaterThan(0)).or(isTar.and(scar.greaterThan(0).or(road.greaterThan(roadHalf - 2)))) as any;
        const loose = isClose ? readGroundScanWhere(isLoose, p.div(2.6), float(Ground.Gravel)) : vec3(1);
        const rut = smoothstep(0.62, 0.3, abs(lane.sub(0.88)).add(grit.r.sub(0.5).mul(0.2)));
        const dirt = mix(vec3(0.115, 0.078, 0.05), vec3(0.2, 0.15, 0.1), broad).mul(loose);
        land = mix(land, mix(wild.mul(0.8), dirt, rut.mul(0.8).add(0.16)), isLane);
        const trodden = smoothstep(0.32, 0.55, fine.r.mul(0.5).add(broad.mul(0.5)));
        land = mix(land, mix(wild.mul(0.75), dirt.mul(1.15), trodden.mul(0.75).add(0.25)), yard);
        land = mix(land, vec3(0.05, 0.034, 0.023).mul(loose), bank.mul(0.85));

        //  Verge and shoulder: gravel at the tar, then what grows there.
        const gravel = mix(vec3(0.085, 0.068, 0.05), vec3(0.15, 0.122, 0.09), broad).mul(loose);
        land = mix(land, gravel, shoulder.mul(0.94));

        //  Where the funnel has been: turned earth, wet in the low of it.
        const fromFoot = readFootAway(p);
        const pressed = smoothstep(38, 21, fromFoot.add(broad.sub(0.5).mul(22)).add(fine.r.sub(0.5).mul(8)));
        const earth = readFurrowWhere(p, max(scar, pressed)).toVar() as any;
        const isHigh = earth.x as any;
        const hem = smoothstep(0.02, 0.3, scarred.add(fine.g.sub(0.5).mul(0.3)).add(grit.g.sub(0.5).mul(0.16))).mul(step(0.01, scarred)).mul(scar.oneMinus()).toVar() as any;
        const isMuddy = isLand.and(scar.add(pressed).add(hem).greaterThan(0)) as any;
        const mud = mix(vec3(1), isClose ? readGroundScanWhere(isMuddy, p.div(3.4), float(Ground.Mud)) : vec3(1), 0.42) as any;
        const mudDetail = (isClose ? readGroundDetailWhere(isMuddy, p.div(3.4), float(Ground.Mud)) : vec3(0, 0, 0.5)).toVar() as any;
        //  Damp and dark in the low of it, dry crumb on the crests.
        const crumb = mix(vec3(0.082, 0.056, 0.038), vec3(0.108, 0.076, 0.052), broad) as any;
        const churned = mix(vec3(0.05, 0.034, 0.0235), crumb, smoothstep(0.12, 0.8, isHigh.add(mudDetail.z.sub(0.5).mul(0.16)))).mul(mud) as any;
        const mat = smoothstep(0.44, 0.7, fine.g.mul(0.7).add(broad.mul(0.3))).mul(pressed.oneMinus().mul(0.55).add(0.2));
        land = mix(land, mix(churned, land.mul(mix(vec3(0.4, 0.35, 0.28), vec3(0.62, 0.56, 0.46), isHigh)), mat), pressed.mul(0.96));
        land = mix(land, churned, scar.mul(0.95));
        //  Before it is torn out it is trampled and spattered: a brown hem, in
        //  patches, with stalks showing.
        land = mix(land, mix(churned.mul(1.25), land.mul(vec3(0.6, 0.5, 0.4)), smoothstep(0.35, 0.62, grit.r)), hem.mul(0.8));
        const torn = max(scar, pressed.mul(0.85)).toVar() as any;
        //  The storm stands on it: the light is gone right under the foot.
        land = land.mul(mix(float(0.3), float(1), smoothstep(15, 33, fromFoot.add(grit.r.sub(0.5).mul(5)))));
        const under = mix(vec3(0.15, 0.104, 0.066), vec3(0.062, 0.042, 0.027), byCrop(crop, [0.8, 0, 0.9, 1, 0.1, 0])).mul(broad.mul(0.5).add(0.85)).mul(grain) as any;
        land = paintRuts(land, ruts, under, mix(float(0.5), byCrop(crop, [0.35, 0.6, 1, 1, 0.45, 0.7]), field), fine.g, grit.r);

        //  The road: tar with its scan's own cracks, sealed and patched, its
        //  edge broken off, water in the wheel lines.
        const crossing = smoothstep(roadHalf + 3, roadHalf + 2, max(off.x, off.y)) as any;
        if (isClose) {
            //  The tar stands a hand above the gravel: its foot is in shade, and
            //  pieces of it lie about.
            const underLip = smoothstep(0.36, 0.05, pastEdge).mul(smoothstep(40, 12, far));
            const pieces = smoothstep(0.6, 0.66, grit.b).mul(smoothstep(1.5, 0.2, pastEdge)).mul(smoothstep(36, 14, far));
            land = land.mul(underLip.mul(0.62).oneMinus());
            land = mix(land, vec3(0.034, 0.034, 0.036), pieces.mul(0.85));
        }
        const tarUv = vec2(signed.div(3.9), run.div(3.9));
        const tarScan = isClose ? readGroundScanWhere(isTar, tarUv, float(Ground.Asphalt)) : vec3(1);
        const tarDetail = (isClose ? readGroundDetailWhere(isTar, tarUv, float(Ground.Asphalt)) : vec3(0, 0, 0.5)).toVar() as any;
        const tyre = max(smoothstep(0.62, 0.1, abs(side.sub(1.55))), smoothstep(0.62, 0.1, abs(side.sub(3.55)))).mul(crossing.oneMinus()) as any;
        const strip = floor(run.div(7.5));
        const patch = step(0.8, hash(vec2(strip, floor(signed.div(roadSpacing / 2).add(0.25))))).mul(step(0.3, hash(vec2(strip, step(0, signed.sub(floor(signed.div(roadSpacing).add(0.5)).mul(roadSpacing)))))));
        const inStrip = fract(run.div(7.5));
        const seam = smoothstep(0.016, 0.006, min(inStrip, inStrip.oneMinus())).mul(patch);
        const seal = isClose ? lookWhere(isTar, float(0), () => smoothstep(0.013, 0.006, abs((texture3D(noise, vec3(p.x.div(13), 0.52, p.y.div(13)), 0).a as any).sub(0.5).add(grit.r.sub(0.5).mul(0.02)))).mul(smoothstep(0.42, 0.56, broad)).mul(smoothstep(90, 40, far))) : float(0);
        const tar = mix(vec3(0.026, 0.028, 0.031), vec3(0.046, 0.047, 0.05), broad.mul(0.5).add(fine.r.mul(0.5)))
            .mul(tarScan)
            .mul(tyre.mul(0.2).oneMinus())
            .mul(mix(float(1), float(0.56), patch))
            .mul(max(seal, seam).mul(0.75).oneMinus());
        //  Crazed and gray toward its edge, the stone showing where it broke.
        const crazed = isClose ? lookWhere(isTar, float(0), () => smoothstep(0.03, 0.012, abs(texture3D(noise, vec3(p.x.div(2.9), 0.34, p.y.div(2.9)), 0).a.sub(0.5))).mul(smoothstep(-1.3, -0.25, pastEdge)).mul(smoothstep(45, 15, far))) : float(0) as any;
        const chipped = smoothstep(-0.2, -0.04, pastEdge) as any;
        const worn = smoothstep(0.2, 0.52, fine.g.mul(0.45).add(grit.r.mul(0.35)).add(tarDetail.z.mul(0.25)));
        const isLine = crossing.oneMinus();
        const wide = foot.mul(0).add(max(length(vec2(dFdx(side), dFdy(side))).mul(0.7), 0.012)) as any;
        const middleLine = smoothstep(wide.add(0.055), 0.05, abs(side.sub(0.13))).mul(isLine);
        const edgeLine = smoothstep(wide.add(0.065), 0.06, abs(side.sub(roadHalf - 0.62))).mul(isLine);
        let surface: any = mix(tar, vec3(0.46, 0.27, 0.035), middleLine.mul(worn).mul(0.88));
        surface = mix(surface, vec3(0.4, 0.39, 0.36), edgeLine.mul(worn).mul(0.85));
        surface = mix(surface, vec3(0.075, 0.052, 0.033).mul(loose), max(scar.mul(0.75), smoothstep(roadHalf - 0.55, roadHalf, road.add(fine.r.sub(0.5).mul(0.9))).mul(0.55)));
        surface = mix(surface.mul(crazed.mul(0.72).oneMinus()), vec3(0.1, 0.094, 0.086).mul(loose), chipped.mul(0.6));
        const color = (mix(land, surface, paved) as any).mul(readSunbreak(p)) as any;

        //  Water: long pools in the wheel lines, broader ones across a lane.
        const lie = lookWhere(isTar, float(0), () => (texture3D(noise, vec3(signed.div(4.2), 0.37, run.div(46)), 0).r as any).mul(0.84).add(broad.mul(0.08)).add(fine.r.mul(0.08)).add(tyre.mul(0.075)).sub(tarDetail.z.sub(0.5).mul(0.05)));
        const pool = smoothstep(0.655, 0.677, lie) as any;
        //  A finger deep at its rim, where the tar shows through it.
        const depth = mix(float(1), smoothstep(0.652, 0.745, lie).mul(0.62).add(0.38), paved) as any;
        const film = smoothstep(0.44, 0.655, lie).mul(0.4).add(0.05) as any;
        const wet = paved.mul(max(pool, film)).mul(scar.mul(0.7).oneMinus()) as any;
        const furrow = smoothstep(0.55, 0.62, broad.mul(0.6).add(vast.r.mul(0.4))).mul(isPlowed).mul(field).mul(smoothstep(0.34, 0.2, crest)).mul(shown).mul(paved.oneMinus());
        const rutWater = isLane.mul(rut).mul(smoothstep(0.5, 0.58, broad.mul(0.7).add(grit.r.mul(0.3)))).mul(paved.oneMinus()).mul(0.9);
        //  Water stands only in the low of a basin, with a clean rim.
        const mireLine = mix(float(-0.2), float(0.4), smoothstep(0.52, 0.72, earth.w.mul(0.65).add(broad.mul(0.35))));
        const mire = torn.mul(paved.oneMinus()).mul(smoothstep(0.03, -0.02, isHigh.sub(mireLine))).mul(0.9);
        const still = max(max(max(paved.mul(pool), furrow), max(rutWater, mire)), water.mul(paved.oneMinus())).toVar() as any;
        //  The soil round it is soaked: dark, with a dull shine.
        const soaked = torn.mul(paved.oneMinus()).mul(smoothstep(0.17, 0, isHigh.sub(mireLine))).mul(0.62);
        const shine = max(max(wet, still), soaked).toVar() as any;
        material.colorNode = mix(color.mul(shine.mul(0.42).oneMinus()), vec3(0.018, 0.017, 0.014), still.mul(0.8).mul(depth));

        const landBump = mix(mix(detail.xy.mul(isCut.mul(isHay.mul(-0.25).add(0.4)).add(0.55)), mudDetail.xy.mul(0.2), torn), tarDetail.xy.mul(0.7), paved) as any;
        const bump = landBump.mul(ruts.floor.mul(ruts.fresh).mul(isTilled.mul(0.2).add(0.72)).oneMinus()).mul(close).mul(still.oneMinus()) as any;
        const relief = sunFlat.mul(ruts.floor.mul(ruts.fresh).mul(0.8).oneMinus()).mul(rowSlope.negate().mul(torn.oneMinus()).mul(paved.oneMinus()).mul(yard.max(isLane).oneMinus())) as any;
        //  A crop stands up to the low sun: seen from the sun's side it is lit
        //  like a wall, and seen against it, from its shaded back.
        const isAwayFromSun = smoothstep(0.35, -0.75, dot(eyeFlat, sunFlat)) as any;
        const upright = isAwayFromSun.mul(mix(float(0.16), float(0.42), smoothstep(0.08, 0.5, mix(float(0.5), tint.w, field)))).mul(paved.oneMinus()) as any;
        const facedSun = sunFlat.mul(upright.mul(torn.oneMinus()));
        const heaved = earth.yz.mul(torn).mul(paved.oneMinus()).mul(still.oneMinus()).mul(mix(float(0.09), float(0.31), smoothstep(90, 10, far))).mul(-1) as any;
        const rutted = ruts.slope.mul(paved.oneMinus()) as any;
        material.normalNode = transformNormalToView(normalize(vec3(slope.x.add(bump.x).add(relief.x).add(facedSun.x).add(heaved.x).sub(rutted.x), 1, slope.y.sub(bump.y).add(relief.y).add(facedSun.y).add(heaved.y).sub(rutted.y))));
        //  Standing water is wind-shivered: its glint is wide and soft, where a
        //  smooth one would burn a hole in the road.
        const murk = max(max(mire, water), furrow).mul(paved.oneMinus()) as any;
        material.roughnessNode = mix(mix(float(0.97), float(0.3), shine), mix(float(0.48), float(0.74), murk), still);
        const mirrored = lookWhere(shine.greaterThan(0), vec3(0), () => {
            //  Wind shivers the water a little.
            const shiver = !isClose ? vec2(0) : vec2(texture3D(noise, vec3(p.x.div(2.1), stormUniforms.seconds.mul(0.21), p.y.div(2.1)), 0).r.sub(0.5), texture3D(noise, vec3(p.y.div(1.7), stormUniforms.seconds.mul(0.24), p.x.div(1.7)), 0).r.sub(0.5)).mul(smoothstep(80, 8, far).mul(0.03));
            const wetNormal = normalize(vec3(slope.x.mul(0.3).add(shiver.x).add(bump.x.mul(0.12)), 1, slope.y.mul(0.3).add(shiver.y).sub(bump.y.mul(0.12))));
            const glint = pow(clamp(float(1).add(dot(eye, wetNormal)), 0, 1), 4) as any;
            const mirror = still.mul(depth).mul(glint.mul(0.9).add(0.09)).add(shine.sub(still).max(0).mul(glint.mul(0.55).add(0.012)));
            //  Muddy water and a creek under its banks give back less of the sky.
            return (readSheen as any)(readReflectedSky(reflect(eye, wetNormal), float(0)).mul(mirror)).mul(mix(vec3(1), vec3(0.5, 0.43, 0.36), murk));
        });
        //  The line the funnel takes a car over.
        material.emissiveNode = mirrored.add(readRings(p, drawRing));
        if (canBeMany && !isBare) {
            const burning = readBurningLand(p, eye, fine.r, grit.r, stormUniforms.seconds, false, level === 0 ? varying(heave) : float(0), detail.z, far).toVar() as any;
            //  Char has no color of its own, or the storm's light makes it red.
            material.colorNode = mix(vec3(dot(material.colorNode as any, vec3(0.3, 0.6, 0.1))), material.colorNode as any, burning.w).mul(burning.w);
            //  Char and fire give back no sky.
            material.roughnessNode = mix(float(1), material.roughnessNode as any, burning.w);
            material.aoNode = burning.w;
            //  Soot gives back no light: it faces down, or the burning storm runs red over it.
            material.normalNode = mix(transformNormalToView(vec3(0, -1, 0)), material.normalNode as any, burning.w);
            material.emissiveNode = (material.emissiveNode as any).mul(burning.w).add(burning.xyz);
        }
        void along;
        withAir(material);
        return material;
    };
    nested.forEach((sheet, level) => {
        const material = isBare ? paintBare(sheet, nested[level - 1]?.reach ?? 0, middles[level], middles[level - 1] ?? middles[0]) : paint(level, level === 0);
        materials.push(material as MeshStandardNodeMaterial);
        const mesh = new Mesh(grids[level]!.geometry, material);
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        //  The land comes after what stands on it, which hides much of it.
        mesh.renderOrder = level + 50;
        group.add(mesh);
        meshes.push(mesh);
    });
    const fine = materials[0];
    let plain: MeshStandardNodeMaterial | undefined;
    return {
        object: group,
        /** Whether the sheet round the camera shows its smallest things. */
        setFine(isFine: boolean) {
            const [mesh] = meshes;
            if (!mesh || !fine || isBare) return;
            if (!isFine && !plain) materials.push((plain = paint(0, false)));
            mesh.material = isFine ? fine : (plain ?? fine);
        },
        update(camera: PerspectiveCamera) {
            lookFrom(camera);
            //  Each moves in steps of its own, so no corner of it swims.
            meshes.forEach((mesh, level) => {
                const stride = nested[level]?.stride ?? 30;
                const x = Math.round(camera.position.x / stride) * stride;
                const z = Math.round(camera.position.z / stride) * stride;
                middles[level]?.value.set(x, z);
                mesh.position.set(x, 0, z);
                const { runs, middle, reach } = grids[level]!;
                const [from, long] = pickQuarters(quarters.map(([atX, atZ]) => isLandInSight(atX < 0 ? x - reach : x + middle, atZ < 0 ? z - reach : z + middle, atX < 0 ? x + middle : x + reach, atZ < 0 ? z + middle : z + reach)));
                mesh.visible = long > 0;
                mesh.geometry.setDrawRange(runs[from]!, runs[from + long]! - runs[from]!);
            });
        },
        dispose() {
            for (const material of materials) material.dispose();
            for (const mesh of meshes) mesh.geometry.dispose();
        },
    };
}
