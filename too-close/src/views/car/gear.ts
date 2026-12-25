import { BufferAttribute, BufferGeometry, MeshLambertNodeMaterial, MeshStandardNodeMaterial, type Texture } from "three/webgpu";
import { abs, attribute, cameraPosition, clamp, cos, dot, float, floor, fract, length, max, mix, normalGeometry, normalize, positionGeometry, positionWorld, pow, reflect, select, sin, smoothstep, step, texture, transformNormalToView, uv, varying, vec2, vec3 } from "three/tsl";
import { CarMode } from "../../car/drive";
import { shown, type ShownCar } from "../scene";
import { readRow, readSeen, Row, turnBy } from "./carData";
import { loadModel } from "./carModel";
import { iceCode, litCode, litGlow } from "./carShape";
import { dustColor, eyeWay, layMud, readGrimeAt, readRim } from "./carSkin";
import { readMirror } from "./mirror";
import type { SoldTruck } from "./trucks/kind";

//  What a driver straps to the roof: who wears what is `ShownCar.gear`, and `gearDev` in development.

type Any = any;
export const gearNames = ["cow", "couch", "tub", "dancer"] as const;
export type GearName = (typeof gearNames)[number];
/** A roof piece, or the top of a sold truck (trucks/kind.ts), which has a shader of its own for all of them. */
type PieceName = GearName | "top";
/** The pieces' files are fetched and packed in development alone while the shop has none of them (shop/onRoof.ts): a build
 *  packs every file a module it reaches names. */
export async function loadGear(name: GearName, isBare = false) {
    if (!import.meta.env.DEV) throw new Error("The pieces for the roof are not in this build.");
    const { files, plainFiles } = await import("./gearFiles");
    return loadModel((isBare ? plainFiles : files)[name]);
}

type BodyName = "wagon" | "pickup" | "hatch";
type Place = readonly [number, number, number];
/** The middle of each body's roof, ahead of the case the mast climbs out of. */
const roofs: Record<BodyName, Place> = { wagon: [0, 1.803, 0.5], pickup: [0, 1.08, 1.62], hatch: [0, 1.668, 0.34] };
/** The front of it, to one side of the driver's own view: the pickup's cab. */
const fronts: Record<BodyName, Place> = { wagon: [-0.32, 1.803, 0.18], pickup: [-0.26, 1.803, 0.04], hatch: [-0.3, 1.668, 0.3] };
/** The case hides what is lower than its lid from whoever follows. */
const raised: Partial<Record<GearName, number>> = { tub: 0.03 };
export const mountOf = (gear: GearName, body: BodyName): Place => {
    const [x, y, z] = (gear === "dancer" ? fronts : roofs)[body];
    return [x, y + (body === "pickup" ? 0 : (raised[gear] ?? 0)), z];
};
/** How large it is to the others, and to its own driver at the wheel: the lens stands 2.15 m up, as high as the
 *  luggage every truck carries, so to its driver a piece hides little more than that luggage does. */
export const sizes: Record<GearName, readonly [others: number, own: number]> = { cow: [0.88, 0.62], couch: [0.88, 0.45], tub: [0.95, 0.72], dancer: [0.6, 0.38] };
/** At the wheel in a round, where nothing may hide the way ahead. */
export const isDriven = (car: ShownCar) => car.mode === CarMode.Ground && !shown.isLined;
export const sizeOf = (gear: GearName, car: ShownCar) => sizes[gear][car.isMine && isDriven(car) ? 1 : 0];

const readDev = (car: ShownCar) => (import.meta.env?.DEV && typeof window !== "undefined" ? (window as unknown as { gearDev?: Record<string, string> }).gearDev?.[car.name] : undefined);
/** What a car wears on its roof. A name this version does not know is nothing. */
export const gearOf = (car: ShownCar) => {
    const worn = readDev(car) ?? car.gear;
    return worn ? gearNames.find((name) => name === worn) : undefined;
};
/** How fast the wind takes it. It stands on the line and in the funnel. At the wheel the others' lean back, and the
 *  driver's own lies along the roof, out of the lens. */
export const paceOf = (car: ShownCar) => (isDriven(car) ? (car.isMine ? 18 : 8.5) : shown.isLined ? 0 : 3);

/** The part a hard blow takes off by itself, by the mark model/gear.py gives it. */
export const bits = { tub: 22, couch: 23 } as const;
export type BitOf = keyof typeof bits;
export const hasBit = (gear: PieceName | undefined): gear is BitOf => gear === "tub" || gear === "couch";

const codes = { cloth: 14, plaid: 15, face: 17, hide: 18, ice: iceCode };

const readMark = () => (attribute("make", "vec4") as Any).z.mul(255) as Any;
/** Where a corner stands on its car, and the way it faces. */
function placeGear(name: PieceName, stirs?: SoldTruck["stirs"]) {
    const wind = readRow(Row.Wind);
    const mount = readRow(Row.Gear);
    let p: Any = positionGeometry;
    let n: Any = normalGeometry;
    if (stirs) ({ at: p, way: n } = stirs(p, n, readMark(), wind));
    //  What a blow took off is folded away.
    if (hasBit(name)) p = select(readMark().sub(bits[name]).abs().lessThan(0.5).and(wind.w.greaterThan(0.5)), vec3(0, 0.05, 0), p);
    if (name === "dancer") {
        //  Filled by its blower it stands and folds. At speed the wind lays it back along the roof.
        const isCloth = readMark().sub(21).abs().lessThan(0.5);
        const h = max(p.y.sub(0.26), 0) as Any;
        const pace = smoothstep(1, 16, wind.x) as Any;
        const t = wind.y as Any;
        const k = mix(sin(t.mul(2.1)).mul(0.42).add(sin(t.mul(3.7)).mul(0.2)), float(0.46).add(sin(t.mul(9)).mul(0.05)), pace) as Any;
        const safe = select(k.abs().lessThan(0.02), float(0.02), k) as Any;
        const lay = pace.mul(1.02) as Any;
        const angle = safe.mul(h).add(lay) as Any;
        const side = sin(t.mul(3.1).add(h.mul(2.6))).mul(h).mul(mix(float(0.24), float(0.07), pace)).add(sin(t.mul(14).sub(h.mul(9))).mul(h).mul(pace).mul(0.045)) as Any;
        const arm = max(abs(p.x).sub(0.13), 0) as Any;
        const flap = arm.mul(sin(t.mul(5.3).add(p.x.sign().mul(1.4)).sub(arm.mul(5)))).mul(mix(float(0.75), float(0.35), pace)) as Any;
        const c = vec3(side, sin(angle).sub(sin(lay)).div(safe).add(0.26), cos(lay).sub(cos(angle)).div(safe)) as Any;
        const out = p.z.sub(arm.mul(pace).mul(-0.5)) as Any;
        const lifted = vec3(c.x.add(p.x.mul(mix(float(1), float(0.8), smoothstep(0.13, 0.6, abs(p.x)).mul(pace)))), c.y.sub(sin(angle).mul(out)).add(flap.mul(cos(angle))), c.z.add(cos(angle).mul(out)).add(flap.mul(sin(angle)))) as Any;
        p = select(isCloth, lifted, p);
        const m = vec3(n.x, n.y.mul(cos(angle)).sub(n.z.mul(sin(angle))), n.z.mul(cos(angle)).add(n.y.mul(sin(angle)))) as Any;
        n = select(isCloth, normalize(m.add(vec3(0, sin(positionGeometry.y.mul(46).add(sin(positionGeometry.x.mul(20)))).mul(0.17), 0))), n);
    }
    //  A blow slides it like any load, and the springs throw it a little.
    //  A truck's top is made lower alone, so that it still meets the walls, and slides less.
    const isTop = name === "top";
    const slide = isTop ? readRow(Row.Loose).z.mul(0.35) : wind.z;
    //  Its loose parts, rig 30 on, are folded into its foot as they come off. `w` is how many have, and past the point its height.
    if (isTop) p = select(readMark().sub(29.5).greaterThan(0).and(readMark().sub(29.5).lessThan(floor(mount.w))), vec3(0, 0.02, 0), p);
    p = p.mul(isTop ? vec3(1, fract(mount.w).mul(1.25), 1) : mount.w);
    p = p.add(vec3(slide.mul(0.7), abs(slide).mul(0.08), 0)).add(mount.xyz);
    if (isTop) {
        //  It goes in and down with the wall under it (readCrush in carData.ts). One in a pickup's bed stands on no wall.
        const hurt = readRow(Row.Hurt);
        const side = p.x.lessThan(0).select(hurt.z, hurt.w) as Any;
        const gave = smoothstep(0.5, 0.76, side).mul(abs(p.x).div(0.7).min(1)).mul(p.z.add(1.1).div(0.8).clamp(0, 1)).mul(mount.y.sub(0.98).div(0.5).clamp(0, 1.15)) as Any;
        p = p.sub(vec3(p.x.sign().mul(gave).mul(0.17), gave.mul(0.15), 0));
    }
    return { place: turnBy(readRow, Row.Body, p, 1), way: varying(n) as Any };
}

const band = (value: Any, at: number, wide: number) => smoothstep(wide, wide * 0.7, abs(fract(value).sub(at))) as Any;
/** A sofa's plaid, of the brown years. */
const readPlaid = (at: Any, way: Any) => {
    const a = abs(way) as Any;
    const isSide = step(max(a.y, a.z), a.x) as Any;
    const isTop = step(a.z, a.y).mul(isSide.oneMinus()) as Any;
    const spot = mix(mix(vec2(at.x, at.y), vec2(at.x, at.z), isTop), vec2(at.z, at.y), isSide).mul(5.2) as Any;
    let color: Any = vec3(0.68, 0.24, 0.022);
    for (const along of [spot.x, spot.y] as Any[]) {
        color = mix(color, vec3(0.74, 0.62, 0.36), band(along, 0.3, 0.15).mul(0.72));
        color = mix(color, vec3(0.2, 0.035, 0.012), band(along, 0.68, 0.075).mul(0.72));
        color = mix(color, vec3(0.03, 0.1, 0.075), band(along, 0.86, 0.03).mul(0.8));
    }
    return color as Any;
};

/** What a corner is made of, before the dirt. */
function readStuff(grime: Any, way: Any, name: PieceName, own: Any = readSeen(Row.Tint).rgb, hair?: Any) {
    const tone = attribute("tone", "vec4") as Any;
    const make = attribute("make", "vec4") as Any;
    const code = floor(make.x.mul(255).add(0.5)) as Any;
    const is = (which: number) => code.sub(which).abs().lessThan(0.5) as Any;
    const plain = tone.rgb.mul(tone.rgb) as Any;
    const worn = smoothstep(0.62, 0.7, make.y.mul(0.45).add(grime.g.mul(0.3)).add(grime.b.mul(0.4))) as Any;
    let color: Any = mix(plain, is(1).select(vec3(0.16, 0.075, 0.035), plain.mul(0.5).add(0.05)), worn.mul(0.7));
    //  A top's own look is laid over the driver's paint.
    if (name === "top") color = is(codes.cloth).select(own.mul(plain).mul(grime.g.mul(0.35).add(0.72)), color);
    if (name === "cow" || name === "top") {
        //  model/gear.py lays down how deep in a dark patch and how far down the nose a corner is: the edges are drawn here, sharp from close to.
        const spot = uv() as Any;
        //  With hair to it the edges are ragged, and neither the light coat nor the dark one is one color.
        const coat = (hair
            ? mix(mix(vec3(0.44, 0.39, 0.3), vec3(0.62, 0.59, 0.51), smoothstep(0.35, 0.65, hair)), mix(vec3(0.014, 0.012, 0.011), vec3(0.045, 0.036, 0.029), smoothstep(0.4, 0.7, hair)), smoothstep(0.42, 0.58, spot.x.add(hair.sub(0.5).mul(0.55))))
            : mix(vec3(0.56, 0.53, 0.45), vec3(0.022, 0.02, 0.019), smoothstep(0.48, 0.52, spot.x))) as Any;
        color = is(codes.hide).select(mix(coat, vec3(0.42, 0.2, 0.17), smoothstep(0.44, 0.56, spot.y)).mul(grime.g.mul(0.3).add(0.8)), color);
    }
    if (name === "couch") color = is(codes.plaid).select(readPlaid(positionGeometry, way).mul(grime.g.mul(0.5).add(0.62)), color);
    if (name === "dancer") {
        const cloth = own.mul(grime.g.mul(0.3).add(0.78)) as Any;
        const spot = uv() as Any;
        //  Two eyes and a grin, front and back.
        const eye = length(vec2(spot.x.sub(0.42).mul(0.13), spot.y.sub(0.66).mul(0.42))) as Any;
        const grin = length(vec2(spot.x.mul(0.13), spot.y.sub(0.36).mul(0.42))) as Any;
        const isMouth = smoothstep(0.093, 0.088, grin).mul(smoothstep(0.37, 0.355, spot.y)) as Any;
        const teeth = isMouth.mul(smoothstep(0.27, 0.285, spot.y)) as Any;
        let face: Any = mix(cloth, vec3(0.7, 0.68, 0.6), smoothstep(0.05, 0.046, eye));
        face = mix(face, vec3(0.012), smoothstep(0.024, 0.021, length(vec2(spot.x.sub(0.36).mul(0.13), spot.y.sub(0.64).mul(0.42)))));
        face = mix(mix(face, vec3(0.012), isMouth), vec3(0.7, 0.68, 0.6), teeth);
        color = is(codes.face).select(face, is(codes.cloth).select(cloth, color));
    }
    const isCloth = (name === "top" ? is(codes.ice) : is(codes.cloth).or(is(codes.face))) as Any;
    //  A top's lit window burns in its own color, dirt or none.
    const lit = (name === "top" ? is(litCode).select(plain.mul(litGlow), vec3(0)) : vec3(0)) as Any;
    return { color, tone, make, isMetal: is(1), isCloth, lit };
}

/** Where on the grime sheet the hair of a coat lies: streaks that run down off the middle of her back, a little aslant. */
const readHairAt = (at: Any) => {
    const down = at.y.sub(abs(at.z.sub(0.05))) as Any;
    return vec2(down.mul(0.7), at.x.add(at.z.mul(0.6)).add(down.mul(0.3)).add(sin(down.mul(9)).mul(0.012)).mul(2.4)) as Any;
};
/** Metres from the lens at which the hair begins to go and where it is gone, before it could shimmer. */
const hairGoes = [11, 26] as const;

export function makeGear(sheet: Texture, name: PieceName, { stirs, isHairy }: Pick<SoldTruck, "stirs" | "isHairy"> = {}) {
    const material = new MeshStandardNodeMaterial();
    const { place, way: seen } = placeGear(name, stirs);
    material.positionNode = place;
    const smoothWay = normalize(seen) as Any;
    const at = positionGeometry as Any;
    const spot = readGrimeAt(at.add(vec3(0.3, 0.1, 0.7)), smoothWay) as Any;
    const grime = (texture(sheet) as Any).sample(spot) as Any;
    //  A top's one finer grain: ice cream torn open by the scoop, or the hair of a hide.
    const isHide = (isHairy ? floor((attribute("make", "vec4") as Any).x.mul(255).add(0.5)).sub(codes.hide).abs().lessThan(0.5) : undefined) as Any;
    const grain = (name === "top" ? (texture(sheet) as Any).sample(isHide ? select(isHide, readHairAt(at), spot.mul(3.1)) : spot.mul(3.1)) : undefined) as Any;
    const isNear = (isHide ? smoothstep(hairGoes[1], hairGoes[0], length(positionWorld.sub(cameraPosition))) : undefined) as Any;
    //  Less the sheet's own broad stains, which are no hair: what is left is even all over her, and goes by itself as she gets small.
    const hair = isHide && clamp(grain.g.sub((texture(sheet) as Any).sample(readHairAt(at)).level(5).g).mul(1.6).mul(isNear).add(0.5), 0, 1);
    const stuff = readStuff(grime, smoothWay, name, undefined, hair);
    const { tone, make, isMetal, isCloth, lit } = stuff;
    let way = smoothWay;
    let color = stuff.color;
    if (name === "top") {
        const lies = isHide ? isHide.select(vec3(0.5, 0.4, -0.3).mul(hair.sub(0.5)), vec3(0)) : vec3(0);
        way = normalize(smoothWay.add(isCloth.select(vec3(grain.r.sub(0.5), grain.g.sub(0.5), grain.b.sub(0.2)).mul(0.3), lies))) as Any;
        color = color.mul(isCloth.select(grain.g.mul(0.3).add(0.85), 1));
    }
    const world = normalize(turnBy(readSeen, Row.Body, way, 0)) as Any;
    material.normalNode = transformNormalToView(world);
    //  Dirt lies on what looks up and in every corner, and the wheels' spray reaches the lowest of it.
    const much = readSeen(Row.Worn).x.mul(smoothstep(0.5, 0.0, at.y).mul(0.42).add(0.14)) as Any;
    const spots = smoothstep(much.oneMinus().sub(0.05), much.oneMinus().add(0.07), grime.r.mul(0.93).add(0.02)) as Any;
    const film = smoothstep(0.18, 0.95, much.add(grime.g.sub(0.5).mul(0.5))).mul(0.5) as Any;
    const dust = clamp(smoothstep(0.2, 0.9, way.y).mul(0.26).add(0.05).add(tone.a.oneMinus().mul(0.3)).mul(smoothstep(0.1, 0.8, grime.g)), 0, 0.7).mul(isCloth.select(0.3, 1)) as Any;
    const dirty = layMud(mix(color, dustColor.mul(0.8), dust), { film, spots }, grime, isCloth.select(0.25, 1)).mul(mix(0.4, 1, smoothstep(0.05, 0.5, tone.a))) as Any;
    material.colorNode = dirty;
    material.aoNode = tone.a;
    const dull = max(max(film, spots), dust) as Any;
    material.roughnessNode = clamp(mix(make.w.add(grime.g.sub(0.5).mul(0.2)), float(0.96), dull), 0.12, 1);
    material.metalness = 0;
    const facing = clamp(dot(eyeWay.negate(), world), 0, 1) as Any;
    const gloss = isMetal.select(color.mul(0.95).add(0.03), vec3(make.w.oneMinus().mul(0.05)).add(pow(facing.oneMinus(), 4).mul(make.w.oneMinus().mul(0.45).add(0.03)))) as Any;
    material.emissiveNode = readMirror(reflect(eyeWay, world), clamp(make.w, 0.05, 1)).mul(gloss).mul(dull.oneMinus()).mul(tone.a.mul(tone.a))
        //  In shade it takes the light of the sky it faces, as the panels do, and thin cloth lets some of the sun through.
        .add(dirty.mul(readMirror(normalize(world.add(vec3(0, 0.22, 0))), float(0.8))).mul(tone.a).mul(isCloth.select(1.5, 0.7)))
        .add(dirty.mul(isCloth.select(0.22, 0)))
        .add(dirty.mul(0.75).add(0.02).mul(vec3(1.25, 0.95, 0.7)).mul(readRim(world)))
        .add(lit);
    return material;
}

/** The same for the plainest level: worked out at the corners where it can be. */
export function makeBareGear(sheet: Texture, name: PieceName, { stirs }: Pick<SoldTruck, "stirs"> = {}) {
    const material = new MeshLambertNodeMaterial();
    const { place, way: seen } = placeGear(name, stirs);
    material.positionNode = place;
    const way = normalize(seen) as Any;
    const world = normalize(turnBy(readSeen, Row.Body, way, 0)) as Any;
    material.normalNode = transformNormalToView(world);
    const grime = (texture(sheet) as Any).sample(readGrimeAt(positionGeometry, way)) as Any;
    const { color, tone, make, isCloth, lit } = readStuff(grime, way, name);
    const dirty = mix(color, dustColor.mul(0.8), clamp(way.y.mul(0.2).add(0.1), 0, 0.3).mul(grime.g).mul(isCloth.select(0.4, 1))).mul(mix(0.45, 1, tone.a)) as Any;
    material.colorNode = dirty;
    const rim = pow(clamp(dot(eyeWay.negate(), world), 0, 1).oneMinus(), 2.2) as Any;
    material.emissiveNode = dirty.mul(isCloth.select(vec3(0.42), vec3(0.24, 0.26, 0.29))).add(vec3(0.2, 0.19, 0.18).mul(rim).mul(make.w.oneMinus()).mul(tone.a)).add(lit);
    return material;
}

/** One piece on its own, with no car under it: the marks in `only`, or all but those in `not`, round its own middle. */
export function cutLoose(whole: BufferGeometry, { only, not }: { only?: number; not?: number } = {}) {
    const marks = whole.getAttribute("make");
    const from = whole.getIndex();
    if (!from) throw new Error("A roof piece has no index.");
    const kept: number[] = [];
    for (let each = 0; each < from.count; each += 3) {
        const mark = Math.round(marks.getZ(from.getX(each)) * 255);
        if (only !== undefined ? mark === only : mark !== not) kept.push(from.getX(each), from.getX(each + 1), from.getX(each + 2));
    }
    const piece = new BufferGeometry();
    for (const [name, list] of Object.entries(whole.attributes)) if (name !== "position") piece.setAttribute(name, list);
    const at = whole.getAttribute("position");
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (const corner of kept) for (let k = 0; k < 3; k++) {
        const value = at.getComponent(corner, k);
        low[k] = Math.min(low[k]!, value);
        high[k] = Math.max(high[k]!, value);
    }
    const places = new Float32Array(at.count * 3);
    for (let corner = 0; corner < at.count; corner++) for (let k = 0; k < 3; k++) places[corner * 3 + k] = at.getComponent(corner, k) - (low[k]! + high[k]!) / 2;
    piece.setAttribute("position", new BufferAttribute(places, 3));
    piece.setIndex(kept);
    return piece;
}
/** The tube man with no air in him: folded over himself, his blower still on. */
function goLimp(piece: BufferGeometry) {
    const at = piece.getAttribute("position");
    for (let corner = 0; corner < at.count; corner++) {
        const [x, y, z] = [at.getX(corner), at.getY(corner) + 0.7, at.getZ(corner)];
        const h = Math.max(0, y);
        const turn = h * 1.5;
        at.setXYZ(corner, x * (1 - 0.35 * Math.min(1, h)) + Math.sin(h * 3) * 0.12, y < 0 ? y - 0.7 : Math.sin(turn) / 1.5 - Math.sin(turn) * z - 0.7, y < 0 ? z : (1 - Math.cos(turn)) / 1.5 + Math.cos(turn) * z);
    }
    piece.computeVertexNormals();
    return piece;
}
/** What flies off each: the whole piece, and the part a blow takes by itself. */
export const makeLoose = (whole: BufferGeometry, name: GearName) => ({
    whole: name === "dancer" ? goLimp(cutLoose(whole)) : cutLoose(whole, hasBit(name) ? { not: bits[name] } : {}),
    bit: hasBit(name) ? cutLoose(whole, { only: bits[name] }) : undefined,
});
/** What it is drawn with on its way: its own colors, and the tube man's cloth in his driver's paint (`holdLoose`). */
export function makeLooseSkin(sheet: Texture, name: PieceName, isBare: boolean) {
    const material = isBare ? new MeshLambertNodeMaterial() : new MeshStandardNodeMaterial({ metalness: 0 });
    const way = varying(normalGeometry) as Any;
    const grime = (texture(sheet) as Any).sample(readGrimeAt(positionGeometry, way)) as Any;
    const { color, tone, make } = readStuff(grime, way, name, attribute("paint", "vec3"));
    material.colorNode = mix(color, dustColor.mul(0.8), grime.g.mul(0.25)).mul(mix(0.45, 1, tone.a)) as Any;
    if (!isBare) (material as MeshStandardNodeMaterial).roughnessNode = max(make.w, float(0.3)) as Any;
    return material;
}
