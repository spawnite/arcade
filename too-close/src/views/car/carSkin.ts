import { DoubleSide, MeshBasicNodeMaterial, MeshLambertNodeMaterial, MeshStandardNodeMaterial, type Node, type Texture } from "three/webgpu";
import {
    abs,
    attribute,
    cameraPosition,
    cameraViewMatrix,
    clamp,
    dot,
    exp,
    float,
    floor,
    Fn,
    fract,
    fwidth,
    length,
    max,
    min,
    mix,
    normalize,
    normalWorld,
    positionGeometry,
    positionWorld,
    pow,
    property,
    reflect,
    select,
    sign,
    smoothstep,
    step,
    texture,
    transformNormalToView,
    uniform,
    uv,
    varying,
    vec2,
    vec3,
} from "three/tsl";
import { Vector2, Vector3 } from "three/webgpu";
import type { Hinge } from "./trucks/kind";
import { axleFront, axleRear, iceCode, litCode, litGlow, tireRadius } from "./carShape";
import { readStrip } from "./fitName";
import { readGloss, readMirror, readMirrorWhere } from "./mirror";
import { sampleWhere } from "../where";
import { cornerGoes, kept, lampGoes, nameCells, readBent, readCreases, readCrushed, readFolds, readName, readNumber, readRow, readSeen, Row, sideGoes, slotNode, turnBy } from "./carData";
import { readBoostLight } from "../effects/boost";
import { readGrindLight } from "../effects/grind";
import { readBefore } from "../storm/behind";

//  How a car is lit: old paint under dust and mud, bare metal, lamps with a
//  bulb in a dish, and glass that shows both the sky and the cabin.

type Any = any;
/** Thin mud dries pale; where it is thick it stays dark. */
export const mudColor = vec3(0.092, 0.06, 0.036);
export const dustColor = vec3(0.24, 0.178, 0.112);

export const eyeWay = normalize(positionWorld.sub(cameraPosition)) as Any;

/** Where one body wears what: held in uniforms, so all bodies share shaders. */
export interface Fit {
    /** The door's number: z, y, its size. */
    number: [number, number, number];
    /** The gate's number: y, its size, 0 for none. */
    gate: [number, number];
    /** The plate's height. */
    plate: number;
    /** Above this, and behind this (z, over the floor), a part is out in the weather. */
    out: [number, number];
    /** The driver's name on the back window: y, how wide its strip is, and how tall if not as its cell is (`readStrip`). */
    name: [number, number, number?];
    wipers: { front: [[number, number, number], [number, number, number]]; rear: [number, number, number] };
    /** A sold truck's own moving parts (trucks/kind.ts), and whether they go with its top. */
    hinge?: Hinge | undefined;
    foldsSwings?: boolean | undefined;
}
const held = (...n: number[]) => (n.length > 2 ? uniform(new Vector3(...n)) : uniform(new Vector2(...n))) as Any;

export interface SkinSheets {
    lines: Texture;
    grime: Texture;
    numbers: Texture;
    words: Texture;
}

function place(material: MeshBasicNodeMaterial | MeshLambertNodeMaterial | MeshStandardNodeMaterial, neck: Any, foot: Any, fit: Fit, isSkin = false) {
    const bent = readBent(neck, foot, isSkin, fit);
    material.positionNode = turnBy(readRow, Row.Body, bent.place, 1);
    //  The pixel's own normal, in the car's space.
    const way = bent.normal as Any;
    return { normal: normalize(isSkin ? way.add(readFolds(positionGeometry).mul(bent.dent)) : way) as Any, bend: bent.bend };
}
export const toWorld = (normal: Any) => normalize(turnBy(readSeen, Row.Body, normal, 0)) as Any;

/** Where mud flies: up from each wheel and back, and off the sills. */
const readMud = (at: Any, grime: Any) => {
    const plume = (axle: number) => {
        const back = at.z.sub(axle) as Any;
        const high = at.y.sub(0.42) as Any;
        const reach = select(back.greaterThan(0), float(0.85), float(0.34)) as Any;
        return exp(back.div(reach).pow(2).negate()).mul(exp(max(high.sub(back.max(0).mul(0.22)), 0).div(0.36).pow(2).negate())) as Any;
    };
    const wheels = max(plume(axleFront), plume(axleRear));
    const sill = smoothstep(0.92, 0.36, at.y);
    const tail = smoothstep(1.7, 2.1, at.z).mul(smoothstep(1.35, 0.5, at.y)).mul(0.85);
    const much = max(max(wheels.mul(0.95), sill.mul(0.8)), tail).mul(readSeen(Row.Worn).x) as Any;
    //  A thin dried film first, then the spots that dried on top of it.
    const film = smoothstep(0.18, 0.95, much.add(grime.g.sub(0.5).mul(0.5))).mul(0.62);
    const spots = smoothstep(much.oneMinus().sub(0.05), much.oneMinus().add(0.07), grime.r.mul(0.93).add(0.02)).mul(smoothstep(0.02, 0.12, much));
    return { film, spots, all: max(film, spots) } as { film: Any; spots: Any; all: Any };
};
export const layMud = (color: Any, mud: { film: Any; spots: Any }, grime: Any, share: Any = float(1)) => {
    const thick = mix(mudColor, mudColor.mul(1.9), smoothstep(0.45, 0.95, grime.g)) as Any;
    const thin = mix(thick, dustColor.mul(0.72), smoothstep(0.75, 0.25, mud.film)) as Any;
    return mix(mix(color, dustColor.mul(0.62), mud.film.mul(share)), thin, mud.spots.mul(share).mul(0.93)) as Any;
};
/** The dirt's own sheet laid on from the side, the top or the end. */
export const readGrimeAt = (at: Any, way: Any) => {
    const a = abs(way) as Any;
    const isSide = step(max(a.y, a.z), a.x);
    const isTop = step(a.z, a.y).mul(isSide.oneMinus());
    return mix(mix(vec2(at.x, at.y).add(vec2(0.31, 0.17)), vec2(at.z, at.x), isTop), vec2(at.z.add(sign(at.x).mul(0.41)), at.y.negate()), isSide).div(1.15) as Any;
};

/** Inside an arch it is dark: old black liner, and the wheel shuts out the
 *  sky. `out` is where the opening begins, from the middle. */
const readShut = (at: Any, out: number) => {
    const from = (axle: number) => length(vec2(at.y.sub(0.45), at.z.sub(axle)));
    return smoothstep(0.54, 0.5, min(from(axleFront), from(axleRear))).mul(smoothstep(out, out - 0.04, abs(at.x))).mul(0.86).oneMinus() as Any;
};
const inside = (gap: Any) => clamp(float(0.5).sub(gap.div(max(fwidth(gap), 1e-4))), 0, 1) as Any;
const between = (value: Any, low: Any, high: Any) => inside(max(float(low).sub(value), value.sub(high)));

/** How much of its own color clean paint keeps in shade. */
const ownLight = 0.1;
/** 1 for a car the wind has: over the dust and the trees it stands in the open
 *  sky, whose light runs round its edges and brings its paint back. */
const aloft = smoothstep(6, 15, positionWorld.y) as Any;
export const readRim = (world: Any) => pow(clamp(dot(eyeWay.negate(), world), 0, 1).oneMinus(), 2.2).mul(aloft) as Any;

export function makeSkin(sheets: SkinSheets, neck: Any, foot: Any, fit: Fit) {
    const material = new MeshStandardNodeMaterial();
    const { normal: smoothWay, bend } = place(material, neck, foot, fit, true);
    const at = positionGeometry as Any;
    const where = uv() as Any;
    const tone = attribute("tone", "vec4") as Any;
    const make = attribute("make", "vec4") as Any;
    const lines = texture(sheets.lines) as Any;
    const here = lines.sample(where) as Any;
    //  The panel lines' slope, along the sheet's two axes on the car.
    const reach = max(fwidth(where), vec2(1 / 2048)).mul(0.75) as Any;
    const slopeU = lines.sample(where.add(vec2(reach.x, 0))).r.sub(lines.sample(where.sub(vec2(reach.x, 0))).r).div(reach.x.mul(8.8)).mul(0.012) as Any;
    const slopeV = lines.sample(where.add(vec2(0, reach.y))).r.sub(lines.sample(where.sub(vec2(0, reach.y))).r).div(reach.y.mul(8.8)).mul(0.012) as Any;
    const down = where.y.mul(4.4) as Any;
    const isSide = step(down, 1.45);
    const isTop = step(1.45, down).mul(step(down, 2.45)) as Any;
    const isEnd = step(2.45, down) as Any;
    const across = vec3(sign(at.x), 0, 0) as Any;
    const alongU = mix(vec3(0, 0, 1), across, isEnd) as Any;
    const alongV = mix(vec3(0, -1, 0), across, isTop) as Any;
    const grimeSheet = texture(sheets.grime) as Any;
    const grimeSpot = readGrimeAt(at, smoothWay) as Any;
    const grime = grimeSheet.sample(grimeSpot) as Any;
    const broad = grimeSheet.sample(grimeSpot.mul(0.31).add(0.13)) as Any;
    const splash = readMud(at, grime);
    const mud = splash.all as Any;
    //  Old panels are never flat: slow waves pull the mirrored sky about.
    const slow = vec3(broad.r.sub(0.5), broad.g.sub(0.5), broad.b.sub(0.2)).mul(0.035);
    const cut = alongU.mul(slopeU).add(alongV.mul(slopeV)) as Any;
    const way = normalize(smoothWay.sub(cut.sub(smoothWay.mul(dot(cut, smoothWay)))).add(slow)) as Any;
    const world = toWorld(way) as Any;
    material.normalNode = transformNormalToView(world);

    const row = readSeen(Row.Tint) as Any;
    //  A panel the maker gave a color of its own keeps it: white takes the driver's paint.
    const own = select(min(min(tone.r, tone.g), tone.b).greaterThan(0.98), row.rgb, tone.rgb.mul(tone.rgb)) as Any;
    const panel = floor(make.x.mul(255).add(0.5)) as Any;
    const style = row.w as Any;
    const lum = dot(own, vec3(0.3, 0.6, 0.1)) as Any;
    //  Sun has bleached what looks up; one panel came off another car.
    let color: Any = mix(own, vec3(lum), 0.06).mul(mix(0.54, 0.92, smoothstep(0.08, 0.92, broad.g.mul(0.65).add(grime.g.mul(0.35)))));
    //  Where the polish wore off, the paint has gone chalky in patches with
    //  soft edges: paler, dull, still its own color.
    const chalk = smoothstep(0.52, 0.74, broad.r.mul(0.62).add(grime.g.mul(0.38))).mul(smoothstep(-0.2, 0.8, way.y).mul(0.65).add(0.3)) as Any;
    color = mix(color, color.mul(0.86).add(mix(vec3(lum), own, 0.7).mul(0.12)).add(0.024), chalk.mul(0.4));
    //  Years of dirt sit where no cloth gets: along trim, seals and seams.
    const corner = smoothstep(0.84, 0.4, tone.a.add(grime.g.sub(0.5).mul(0.25)).sub(here.b.mul(0.16))) as Any;
    color = mix(color, color.mul(0.3).add(vec3(0.03, 0.021, 0.012)), corner.mul(0.75));
    //  Rain has washed the dirt down the panels in streaks.
    const streak = grimeSheet.sample(vec2(mix(at.x, at.z, isSide).mul(1.9), at.y.mul(0.11))).g as Any;
    const washed = smoothstep(0.52, 0.86, streak).mul(isTop.oneMinus()).mul(smoothstep(1.45, 0.75, at.y).mul(0.62).add(0.12)).mul(readSeen(Row.Worn).y) as Any;
    color = mix(color, color.mul(0.35).add(vec3(0.02, 0.0145, 0.009)), washed);
    color = mix(color, mix(color.mul(1.1), vec3(0.34, 0.26, 0.18), 0.16), smoothstep(0.55, 1, way.y).mul(broad.r.mul(0.7).add(0.3)));
    const odd = style.mod(10).sub(panel).abs().lessThan(0.5).select(1, 0) as Any;
    const other = style.greaterThan(9.5).select(vec3(0.34, 0.335, 0.31), vec3(0.15, 0.145, 0.14)) as Any;
    color = mix(color, other, odd.mul(panel.greaterThan(0.5).select(0.94, 0)));
    //  The number each car wears on its doors, sprayed on by hand.
    const mark = readNumber(readSeen(Row.Worn).w) as Any;
    const door = held(...fit.number);
    const gate = held(...fit.gate);
    const isGate = isEnd.mul(step(0, at.z)).mul(step(0.01, gate.y)) as Any;
    const spot = mix(vec2(at.z.sub(door.x).mul(sign(at.x).negate()), at.y.sub(door.y)).div(door.z), vec2(at.x, at.y.sub(gate.x)).div(max(gate.y, 0.01)), isGate).add(0.5) as Any;
    const isOn = between(spot.x, 0, 1).mul(between(spot.y, 0, 1)).mul(max(isSide, isGate)) as Any;
    const inCell = clamp(spot, 0.01, 0.99) as Any;
    const ink = isOn.mul(sampleWhere(sheets.numbers, isOn.greaterThan(0), vec2(mark.mod(4).add(inCell.x).div(4), float(1).sub(floor(mark.div(4)).add(inCell.y.oneMinus()).div(3)))).r).mul(smoothstep(0.16, 0.3, grime.g)) as Any;
    //  Dark ink on a pale door, pale ink on a dark one, whichever door it wears.
    const isOdd = odd.mul(panel.greaterThan(0.5).select(1, 0)).greaterThan(0.5) as Any;
    const pale = mix(lum, style.greaterThan(9.5).select(1, 0), isOdd.select(1, 0)).greaterThan(0.42) as Any;
    const inked = pale.select(vec3(0.03, 0.03, 0.034), vec3(0.72, 0.69, 0.6)) as Any;
    color = mix(color, inked, ink.mul(0.93));
    //  Stones and years: primer round the edges, rust inside it.
    const frail = max(here.b.mul(0.85), make.y).add(bend.mul(0.35)) as Any;
    const gone = frail.mul(0.62).add(grime.g.mul(0.42)).add(broad.r.mul(0.2)).add(grime.r.mul(0.1)) as Any;
    const chip = smoothstep(0.83, 0.86, gone) as Any;
    const rust = smoothstep(0.88, 0.95, gone) as Any;
    const scrape = smoothstep(0.42, 0.75, grime.b).mul(0.22).mul(broad.g).add(smoothstep(0.35, 0.6, grime.b).mul(clamp(bend, 0, 1)).mul(0.7)) as Any;
    //  Fresh scrapes in a dent are gray steel: pale ones turn to cream in the sun.
    color = mix(color, mix(vec3(0.38, 0.36, 0.33), vec3(0.15, 0.148, 0.146), smoothstep(0.05, 0.35, bend)), clamp(scrape, 0, 0.8));
    color = mix(color, vec3(0.27, 0.25, 0.225), chip);
    color = mix(color, mix(vec3(0.07, 0.026, 0.011), vec3(0.17, 0.066, 0.022), grime.r), rust);
    //  Where another car dragged along it: long bright scores to the metal,
    //  black rubber between them.
    const hurt = readSeen(Row.Hurt) as Any;
    const isFlank = isSide.mul(smoothstep(0.48, 0.6, at.y)).mul(smoothstep(1.12, 0.94, at.y)).mul(smoothstep(2.0, 1.2, abs(at.z))) as Any;
    const isFace = isEnd.mul(smoothstep(1.1, 0.95, at.y)) as Any;
    const dragged = at.x.lessThan(0).select(hurt.z, hurt.w).mul(isFlank).add(at.z.lessThan(0).select(hurt.x, hurt.y).mul(isFace)).max(readCrushed(at).mul(1.25)).min(1) as Any;
    const along = mix(at.x, at.z, isSide) as Any;
    //  Both show where it was dragged along and nowhere else.
    const isDragged = dragged.greaterThanEqual(0.05) as Any;
    const wide = sampleWhere(sheets.grime, isDragged, vec2(along.mul(0.09).add(at.y.mul(0.03)), at.y.mul(1.6))) as Any;
    const fine = sampleWhere(sheets.grime, isDragged, vec2(along.mul(0.15).add(at.y.mul(0.06)).add(0.4), at.y.mul(4.7))) as Any;
    const into = clamp(bend, 0, 1) as Any;
    const pressed = dragged.mul(smoothstep(0.03, 0.4, into).mul(0.6).add(0.4)) as Any;
    const isHurt = step(0.05, dragged) as Any;
    const torn = pressed.mul(0.44).add(fine.g.mul(0.36)).add(wide.g.mul(0.16)).add(readCreases(at).mul(into.min(0.5)).mul(0.44)) as Any;
    color = color.mul(into.mul(dragged).mul(0.6).oneMinus());
    color = mix(color, vec3(0.02, 0.019, 0.018), smoothstep(0.55, 0.85, pressed.mul(0.6).add(wide.g.mul(0.5))).mul(0.6).mul(isHurt));
    color = mix(color, vec3(0.105, 0.087, 0.072), smoothstep(0.74, 0.79, torn).mul(isHurt));
    const bare = smoothstep(0.81, 0.87, torn).mul(isHurt) as Any;
    color = mix(color, vec3(0.2, 0.195, 0.19).mul(fine.r.mul(0.8).add(0.35)), bare);
    //  The other car's paint, scuffed on where it was pushed in.
    const rubbed = readSeen(Row.Rubbed) as Any;
    const smear = smoothstep(0.56, 0.7, fine.g.mul(0.5).add(grime.g.mul(0.32)).add(pressed.mul(0.2))).mul(smoothstep(0.1, 0.42, into)).mul(isHurt).mul(rubbed.w).mul(0.6) as Any;
    color = mix(color, rubbed.rgb.mul(fine.g.mul(0.5).add(0.5)), smear);
    //  A scraped number is still read.
    color = mix(color, inked, ink.mul(0.86).mul(step(0.05, dragged)).mul(bare.mul(0.6).oneMinus()));
    color = mix(color, vec3(0.018, 0.018, 0.019), here.g);
    const gap = smoothstep(0.42, 0.04, here.r) as Any;
    color = color.mul(gap.mul(0.93).oneMinus());
    //  Dust: on what looks up, low down, and in every corner.
    const lie = smoothstep(0.35, 0.95, way.y).mul(0.2).add(smoothstep(1.2, 0.5, at.y).mul(0.34)).add(tone.a.oneMinus().mul(0.3)).add(0.05) as Any;
    const dust = clamp(lie.mul(smoothstep(0.3, 0.95, grime.g.mul(0.6).add(broad.g.mul(0.5)))).mul(readSeen(Row.Worn).y), 0, 0.85) as Any;
    color = mix(color, dustColor.mul(0.85), dust);
    //  A bed's side stands bare between the wheel and the load.
    const shut = mix(float(1), readShut(at, 0.9), step(0, way.x.mul(sign(at.x)).sub(0.3)).mul(step(at.y, 0.93))) as Any;
    material.colorNode = layMud(color, splash, grime).mul(shut);
    const dull = max(max(dust.mul(1.15), mud), max(max(rust, gap), chalk.mul(0.42))) as Any;
    material.roughnessNode = clamp(mix(mix(float(0.24), float(0.46), broad.g), float(0.96), max(dull, isHurt.mul(into.mul(1.6).min(1)).mul(0.75))), 0.2, 1);
    material.metalness = 0;
    material.aoNode = tone.a;
    const facing = clamp(dot(eyeWay.negate(), world), 0, 1) as Any;
    //  A coat of clear lacquer over the color, and dirt that breaks it up.
    const coat = readGloss(facing, 0.15, 0.95, 3.2).mul(pow(clamp(dull.oneMinus(), 0, 1), 1.5)).mul(here.g.mul(0.6).oneMinus()).mul(max(chip.mul(0.7), smoothstep(0.74, 0.79, torn).mul(isHurt)).oneMinus())
        //  Crushed lacquer is crazed: its facets show no clean piece of sky.
        .mul(isHurt.mul(into.mul(1.6).min(1)).mul(0.72).oneMinus()).add(bare.mul(0.16)) as Any;
    material.emissiveNode = readMirror(reflect(eyeWay, world), broad.g.mul(0.12).add(chalk.mul(0.25)).add(isHurt.mul(into.min(0.6)).mul(0.7))).mul(coat).mul(shut).mul(tone.a.mul(0.85).add(0.15))
        //  Out of the sun a panel takes the light of the sky it faces: cold
        //  on one flank, warm on the other.
        .add(color.mul(readMirror(normalize(world.add(vec3(0, 0.22, 0))), float(0.8))).mul(tone.a).mul(shut).mul(0.7))
        //  In the storm's shade the light is all one blue-gray, and paints
        //  sink into it. Clean paint keeps a little of its own color there.
        .add(color.mul(own).mul(dull.oneMinus().max(0)).mul(tone.a).mul(lum.mul(-0.75).add(1)).mul(aloft.mul(2.2).add(1)).mul(ownLight))
        .add(color.mul(0.75).add(0.02).mul(vec3(1.25, 0.95, 0.7)).mul(readRim(world)))
        //  The light of the sparks that jump off it.
        .add(color.mul(0.8).add(0.03).mul((readGrindLight(world) as Any).add(readBoostLight(at, smoothWay))));
    return material;
}

/** Everything bolted on or sat in: rubber, metal, cloth, lamps, a driver. */
export function makeParts(sheets: SkinSheets, neck: Any, foot: Any, fit: Fit) {
    const material = new MeshStandardNodeMaterial();
    const { normal: way, bend } = place(material, neck, foot, fit);
    const at = positionGeometry as Any;
    const tone = attribute("tone", "vec4") as Any;
    const make = attribute("make", "vec4") as Any;
    const world = toWorld(way) as Any;
    material.normalNode = transformNormalToView(world);
    const code = floor(make.x.mul(255).add(0.5)) as Any;
    const is = (which: number) => code.sub(which).abs().lessThan(0.5) as Any;
    const grimeSheet = texture(sheets.grime) as Any;
    const grime = grimeSheet.sample(readGrimeAt(at, way)) as Any;
    const open = held(...fit.out);
    const isOutside = max(step(max(abs(at.x).sub(0.8), max(at.y.sub(open.x), abs(at.z).sub(1.95))), 0).oneMinus(), step(open.y, at.z).mul(step(0.64, at.y))) as Any;
    const low = smoothstep(0.75, 0.5, at.y) as Any;
    const splash = readMud(at, grime);
    const share = max(isOutside, low).mul(code.greaterThan(1.5).select(code.greaterThan(3.5).and(code.lessThan(5.5)).select(0.35, code.greaterThan(9.5).select(code.greaterThan(12.5).select(1, 0.6), 0)), 1)).mul(smoothstep(0.1, 0.5, tone.a)) as Any;
    const mud = splash.all.mul(share) as Any;
    const dust = clamp(smoothstep(0.2, 0.9, way.y).mul(0.38).add(0.1).add(tone.a.oneMinus().mul(0.14)).mul(smoothstep(0.1, 0.8, grime.g)).mul(readSeen(Row.Worn).y).mul(max(isOutside, 0.12)), 0, 0.8) as Any;
    const row = readSeen(Row.Tint) as Any;
    const lamps = readSeen(Row.Lamps) as Any;
    const corner = readSeen(Row.Corner) as Any;
    const plain = tone.rgb.mul(tone.rgb) as Any;
    const worn = smoothstep(0.62, 0.7, make.y.mul(0.45).add(grime.g.mul(0.3)).add(grime.b.mul(0.4)).add(bend.mul(0.3))) as Any;
    const isMetal = is(1) as Any;
    const lit = readShut(at, 0.9);
    const dull = max(mud, dust) as Any;
    material.aoNode = tone.a.mul(lit);
    material.roughnessNode = clamp(mix(make.w.add(grime.g.sub(0.5).mul(0.2)), float(0.96), dull), 0.12, 1);
    material.metalness = 0;
    const spot = uv() as Any;
    //  A crushed corner's lamp is out, and half its lens is gone.
    const taken = at.z.lessThan(0).select(at.x.lessThan(0).select(corner.x, corner.y), at.x.lessThan(0).select(corner.z, corner.w)) as Any;
    const isLit = step(taken, lampGoes) as Any;
    //  A tail lamp: ribbed red plastic over two bulbs, a clear one between.
    const rib = abs(fract(spot.y.mul(15)).sub(0.5)).mul(2) as Any;
    const isClear = between(spot.y, 0.34, 0.5) as Any;
    const isEdge = max(between(spot.y, 0.325, 0.345), between(spot.y, 0.495, 0.515)) as Any;
    const lens = mix(vec3(0.075, 0.002, 0.0015), vec3(0.26, 0.23, 0.19), isClear).mul(rib.mul(0.45).add(0.62)).mul(isEdge.mul(0.85).oneMinus()) as Any;
    const hole = isLit.oneMinus().mul(smoothstep(0.4, 0.44, sampleWhere(sheets.grime, isLit.lessThan(0.5).and(is(4).or(is(2))), spot.mul(vec2(0.21, 0.33)).add(readNumber(readSeen(Row.Worn).w).mul(0.37))).g)) as Any;
    const plateFoot = held(fit.plate, 0);
    //  Its own color, which the light it gives back reads: three works the color out first.
    const base = property("vec3", "partsBase") as Any;
    material.colorNode = Fn(() => {
        let color: Any = kept(mix(plain, isMetal.select(vec3(0.16, 0.075, 0.035), plain.mul(1.9).add(0.03)), worn.mul(0.75)));
        color = kept(is(7).select(mix(row.rgb.mul(0.32), vec3(0.085, 0.078, 0.068), 0.6), color));
        //  Hay: long pale straws over dark gaps, crossing at a slant.
        const over = at.y.add(at.x.mul(0.45)) as Any;
        const long = at.z.add(at.x.mul(0.3)) as Any;
        const straw = max(sampleWhere(sheets.grime, is(13), vec2(over.mul(14).add(long.mul(2)), long.mul(1.3))).g, sampleWhere(sheets.grime, is(13), vec2(over.mul(11).sub(long.mul(3.4)), long.mul(1.2).add(0.4))).g) as Any;
        color = kept(is(13).select(plain.mul(mix(0.45, 1.35, smoothstep(0.3, 0.85, straw))), color));
        color = kept(is(4).select(mix(lens, vec3(0.012, 0.011, 0.011), hole), is(5).select(vec3(0.3, 0.085, 0.006).mul(rib.mul(0.4).add(0.6)), color)));
        //  A head lamp that is out is an empty dish.
        color = kept(is(2).or(is(3)).select(mix(vec3(0.035, 0.033, 0.03), color, isLit), color));
        //  The plate's number.
        const mark = readNumber(readSeen(Row.Worn).w) as Any;
        const plateSpot = vec2(at.x.div(0.2).add(0.5), at.y.sub(plateFoot.x).div(0.125).add(0.5)) as Any;
        const digits = sampleWhere(sheets.numbers, is(10), vec2(mark.mod(4).add(clamp(plateSpot.x, 0.01, 0.99)).div(4), float(1).sub(floor(mark.div(4)).add(clamp(plateSpot.y, 0.01, 0.99).oneMinus()).div(3)))).r.mul(between(plateSpot.x, 0, 1)).mul(between(plateSpot.y, 0, 1)) as Any;
        color = kept(is(10).select(mix(vec3(0.6, 0.58, 0.5), vec3(0.03, 0.04, 0.09), digits), color));
        color = kept(mix(color, dustColor.mul(0.8), dust.mul(code.greaterThan(1.5).and(code.lessThan(12.5)).select(0.35, 1))));
        base.assign(color);
        return layMud(color, splash, grime, share).mul(mix(0.35, 1, smoothstep(0.05, 0.5, tone.a))).mul(lit);
    })();
    material.emissiveNode = Fn(() => {
        const facing = clamp(dot(eyeWay.negate(), world), 0, 1) as Any;
        const mirror = readMirror(reflect(eyeWay, world), clamp(make.w, 0.05, 1)) as Any;
        const isLens = is(4).or(is(5)) as Any;
        const sheen = isMetal.select(plain.mul(0.95).add(0.03), vec3(isLens.select(0.045, 0.012)).add(pow(facing.oneMinus(), 4).mul(isLens.select(0.5, make.w.oneMinus().mul(0.35).add(0.04))))) as Any;
        let glow: Any = kept(mirror.mul(sheen).mul(dull.oneMinus()).mul(worn.mul(0.5).oneMinus()).mul(tone.a.mul(tone.a)).mul(lit));
        //  Lamps. A dish burns by how squarely it is looked into.
        const off = spot.sub(0.5).mul(2) as Any;
        const far = length(off) as Any;
        const flute = abs(fract(off.x.mul(4.5)).sub(0.5)).mul(2) as Any;
        const isLeft = step(at.x, 0) as Any;
        const aim = pow(facing, 2) as Any;
        const dish = vec3(1.5, 1.18, 0.74).mul(aim.mul(1.35).add(0.06)).mul(flute.mul(0.75).add(0.3)).mul(exp(far.mul(far).mul(-4.6)).mul(1.7).add(smoothstep(1, 0.72, far).mul(0.13))) as Any;
        glow = kept(is(4).or(is(2)).select(glow.mul(hole.oneMinus()), glow));
        glow = kept(is(2).select(mirror.mul(mix(0.5, 0.2, smoothstep(0.35, 1, far))).mul(mix(hole.oneMinus().mul(0.4), 1, isLit)).add(dish.mul(isLit)), glow));
        const flare = max(lamps.y.sub(1), 0) as Any;
        glow = kept(is(2).select(glow.add(dish.mul(isLit).mul(flare).mul(1.6)), glow));
        glow = kept(is(3).select(vec3(9.5, 7.4, 4.8).mul(isLit).mul(flare.mul(1.5).add(1)).add(0.05), glow));
        //  A window with somebody home: its own color, burning.
        glow = kept(is(litCode).select(plain.mul(litGlow).mul(facing.mul(0.35).add(0.65)), glow));
        glow = kept(is(8).select(vec3(3.4, 2.3, 1.05).mul(lamps.y.mul(0.8).add(0.2)).mul(aim.mul(0.8).add(0.2)), glow));
        const bulbAt = (y: number, tall: number) => exp(length(vec2(spot.x.sub(0.42).mul(0.75), spot.y.sub(y).mul(tall))).pow(2).mul(-14)) as Any;
        const brake = lamps.x as Any;
        const burn = bulbAt(0.76, 1.15).mul(brake.mul(8).add(0.12)).add(bulbAt(0.16, 1.7).mul(brake.mul(4).add(0.08))) as Any;
        glow = kept(is(4).select(glow.add(vec3(1.0, 0.03, 0.006).mul(burn.mul(isLit).mul(isClear.mul(0.9).oneMinus()).mul(rib.mul(0.5).add(0.6)))).add(vec3(0.02, 0.0006, 0.0003).mul(isLit)), glow));
        const blink = mix(lamps.w, lamps.z, isLeft) as Any;
        glow = kept(is(5).select(glow.add(vec3(1.7, 0.5, 0.02).mul(blink).mul(rib.mul(0.6).add(0.5)).mul(exp(length(spot.sub(0.5)).pow(2).mul(-5)).add(0.25))).add(vec3(0.05, 0.017, 0.001)), glow));
        glow = kept(is(6).select(vec3(0.08, 0.9, 0.42).mul(step(0.5, fract(at.y.mul(70))).mul(0.6).add(0.4)), glow));
        glow = kept(is(9).select(mirror.mul(0.85), glow));
        //  The instrument's lamp and its lens burn in the driver's color.
        const burns = readSeen(Row.Loose).w as Any;
        const own = mix(row.rgb.div(max(max(row.r, row.g), max(row.b, 0.05))), vec3(1), 0.0).pow(1.6) as Any;
        glow = kept(is(11).select(own.mul(burns.mul(1.7).add(0.05)), glow));
        glow = kept(is(12).select(mirror.mul(0.4).add(own.mul(burns).mul(aim.mul(12).add(1.5))), glow));
        //  Daylight through the panes falls on whoever sits there.
        const rig = floor(make.z.mul(255).add(0.5)) as Any;
        const isPerson = rig.equal(3).or(rig.equal(11)) as Any;
        const window = readMirrorWhere(isPerson.or(is(iceCode)), normalize(world.add(vec3(0, 0.35, 0))), float(0.9)).mul(1.1).add(vec3(0.05, 0.056, 0.064)) as Any;
        glow = kept(isPerson.select(glow.mul(0.3).add(base.mul(window).mul(smoothstep(0.05, 0.75, tone.a).mul(0.8).add(0.2)).mul(way.z.mul(-0.35).add(way.y.mul(0.3)).add(0.65))), glow));
        //  Ice cream that ran down the body is as soft as the scoops it ran from (makeGear in gear.ts).
        glow = kept(is(iceCode).select(glow.add(base.mul(window.mul(tone.a).mul(1.3).add(0.17))), glow));
        //  Thrown, the floor pan turns to a bright ground: its own shade was
        //  worked out for a car that stands on its wheels.
        const belly = smoothstep(0.66, 0.5, at.y).mul(smoothstep(-0.15, -0.65, way.y)) as Any;
        glow = kept(glow.add(base.add(0.012).mul(readMirrorWhere(belly.greaterThan(0), world, float(0.9)).add(vec3(0.16, 0.13, 0.1))).mul(belly).mul(mix(0.7, 2.5, smoothstep(0.2, 0.8, grime.g)))));
        return glow.add(base.add(0.05).mul(vec3(0.9, 0.7, 0.52)).mul(readRim(world))).add(base.add(0.02).mul(tone.a).mul(readGrindLight(world))).add(base.mul(is(4).select(5, 1)).add(0.012).mul(readBoostLight(at, way)));
    })();
    return material;
}

/** Panes and lamp covers: the sky on them, dust in them, the cabin behind. */
export function makeGlass(sheets: SkinSheets, neck: Any, foot: Any, fit: Fit) {
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const { normal: smoothWay, bend } = place(material, neck, foot, fit);
    const at = positionGeometry as Any;
    const make = attribute("make", "vec4") as Any;
    const code = floor(make.x.mul(255).add(0.5)) as Any;
    const is = (which: number) => code.sub(which).abs().lessThan(0.5) as Any;
    const grimeSheet = texture(sheets.grime) as Any;
    const grime = grimeSheet.sample(readGrimeAt(at, smoothWay)) as Any;
    const spot = uv() as Any;
    const isCover = is(3) as Any;
    const isGlowCorner = code.sub(4).abs().lessThan(0.5) as Any;
    const flute = abs(fract(spot.x.mul(9)).sub(0.5)).mul(2) as Any;
    const world = toWorld(normalize(smoothWay.add(isCover.select(vec3(flute.sub(0.5).mul(0.3), 0, 0), vec3(0))))) as Any;
    const facing = clamp(dot(eyeWay.negate(), world), 0, 1) as Any;
    const mirror = readGloss(facing, 0.05, 0.97, 3.8) as Any;
    //  Wipers keep their arcs clean, and leave a ridge where they turn.
    const arc = (turned: [number, number, number]) => {
        const about = held(...turned);
        return length(vec2(at.x.sub(about.x), at.y.sub(about.y).mul(1.12))).sub(about.z) as Any;
    };
    const frontGap = fit.wipers.front.map(arc).reduce((a, b) => min(a, b)) as Any;
    const gap = is(0).select(frontGap, is(2).select(arc(fit.wipers.rear), float(1))) as Any;
    const swept = smoothstep(0.012, -0.012, gap) as Any;
    const ridge = smoothstep(0.03, 0.0, abs(gap)).mul(0.35) as Any;
    const film = smoothstep(0.2, 0.95, grime.g).mul(0.09).add(smoothstep(0.6, 0.9, grime.r).mul(0.22)).add(0.01).mul(readSeen(Row.Worn).y) as Any;
    const edge = isCover.select(float(0), smoothstep(1.28, 1.08, at.y).mul(0.22)) as Any;
    const dust = clamp(film.add(edge).mul(swept.mul(0.86).oneMinus()).add(ridge.mul(grime.g)), 0, 0.85).mul(isCover.select(0.35, 1)) as Any;
    //  The driver's name along the top of the back window.
    const cell = readName(readSeen(Row.Worn).w).add(nameCells.signs) as Any;
    const strip = readStrip(fit.name);
    const label = held(strip.high, strip.wide, strip.tall);
    const nameAt = vec2(at.x.div(label.y).add(0.5), at.y.sub(label.x).div(label.z).add(0.5)) as Any;
    const isName = between(nameAt.x, 0, 1).mul(between(nameAt.y, 0, 1)).mul(is(2).select(1, 0)) as Any;
    const letter = clamp(nameAt, 0.004, 0.996) as Any;
    const name = sampleWhere(sheets.words, isName.greaterThan(0), vec2(cell.mod(2).add(letter.x).div(2), float(1).sub(floor(cell.div(2)).add(letter.y.oneMinus()).div(nameCells.rows)))).r.mul(isName).mul(0.8) as Any;
    //  Struck glass: rays out from the blow, and rings between them.
    const hit = vec2(at.x.sub(0.2), at.y.sub(1.3)) as Any;
    const round = length(hit) as Any;
    const turn = (hit.y as Any).atan(hit.x).mul(2.2) as Any;
    const ray = abs(fract(turn.add(grime.g.mul(0.25))).sub(0.5)) as Any;
    const crack = smoothstep(0.012, 0, min(ray.mul(round), abs(fract(round.mul(7).add(grime.g.mul(0.5))).sub(0.5)).mul(0.14))).mul(smoothstep(0.55, 0.85, readSeen(Row.Hurt).y.mul(is(2).select(1, 0)).add(readSeen(Row.Hurt).x.mul(is(0).select(1, 0)))) as Any).mul(smoothstep(0.75, 0.1, round)).mul(isCover.select(0, 1)) as Any;
    //  The back window over a crushed corner is crazed white from that side in.
    const back = readSeen(Row.Corner) as Any;
    const crazed = (much: Any, side: number) => step(cornerGoes, much).mul(smoothstep(much.mul(-0.75).add(0.72), 1, at.x.mul(side).add(0.4).add(grime.g.sub(0.5).mul(0.35))));
    const frost = crazed(back.z, -1).max(crazed(back.w, 1)).mul(is(2).select(1, 0)).mul(grime.r.mul(0.35).add(0.5)) as Any;
    //  A pane that fell out leaves its rim: long teeth of it, bright at the break.
    const broken = readSeen(Row.Broken) as Any;
    const isOut = is(2).and(broken.y.greaterThan(0.5)).or(is(1).and(broken.x.mul(at.x).greaterThan(0.02)).and(at.z.lessThan(0.6)))
        //  And the ones a slam broke, the front one first.
        .or(is(1).and(at.x.lessThan(0).select(readSeen(Row.Hurt).z, readSeen(Row.Hurt).w).greaterThan(at.z.lessThan(0.45).select(sideGoes.pane, sideGoes.next))))
        //  And a dead head lamp's cover.
        .or(isCover.and(at.z.lessThan(0)).and(at.x.lessThan(0).select(back.x, back.y).greaterThan(lampGoes))) as Any;
    const teeth = (spot: Any) => abs(fract(spot).sub(0.5)).mul(2) as Any;
    const tall = teeth(at.x.add(at.z).mul(3.7).add(at.y.mul(1.3))).mul(teeth(at.y.mul(3.3).add(at.x.mul(1.9)).add(0.2))).pow(1.5).mul(0.6).add(grime.g.mul(0.05)).add(0.04) as Any;
    //  Nothing holds up the middle of it.
    const isMiddle = is(2).and(abs(at.x).lessThan(0.5)).and(abs(at.y.sub(label.x).add(0.13)).lessThan(0.12)) as Any;
    const rim = isMiddle.select(float(1), make.y.sub(tall)) as Any;
    const isLeft = isOut.select(smoothstep(0.03, 0, rim), float(1)) as Any;
    const broke = isOut.select(smoothstep(-0.022, -0.002, rim).mul(0.26), float(0)) as Any;
    const white = clamp(isOut.select(broke, name.max(frost).add(crack.mul(0.3))), 0, 1) as Any;
    const tint = isCover.select(float(0.06), float(0.36)) as Any;
    const seen = float(1).sub(mirror.mul(dust.oneMinus()).oneMinus().mul(dust.oneMinus()).mul(tint.oneMinus()).mul(white.oneMinus())) as Any;
    const sun = clamp(world.y.mul(0.35).add(0.75), 0.4, 1.2) as Any;
    const light = readMirror(reflect(eyeWay, world), float(0)).mul(mirror).mul(dust.oneMinus()).add(dustColor.mul(dust).mul(0.4).mul(sun)).add(vec3(0.004, 0.005, 0.005)) as Any;
    //  The glow about the instrument's lamp.
    const isGlow = is(4) as Any;
    const row = readSeen(Row.Tint) as Any;
    const own = row.rgb.div(max(max(row.r, row.g), max(row.b, 0.05))).pow(1.6) as Any;
    const halo = pow(clamp(float(1).sub(length(spot.sub(0.5)).mul(2)), 0, 1), 2.4) as Any;
    material.colorNode = isGlow.select(own.mul(2.2).add(0.05), mix(light, vec3(0.6, 0.57, 0.49), white).div(max(seen, 0.02)));
    //  Drawn after the storm, so what stands behind it goes with the truck.
    const before = varying(readBefore(positionWorld)) as Any;
    material.opacityNode = isGlow.select(halo.mul(0.6).mul(readSeen(Row.Loose).w), seen.mul(isLeft)).mul(before);
    //  Its card faces the lens, and never gets smaller than the eye can find.
    const stood = material.positionNode as Any;
    const flat = uv().sub(0.5) as Any;
    const seenFrom = cameraViewMatrix as Any;
    const right = vec3(seenFrom.element(0).x, seenFrom.element(1).x, seenFrom.element(2).x) as Any;
    const over = vec3(seenFrom.element(0).y, seenFrom.element(1).y, seenFrom.element(2).y) as Any;
    material.positionNode = Fn(() => {
        const placed = kept(stood);
        const wide = max(length(placed.sub(cameraPosition)).mul(0.034), 0.6) as Any;
        return isGlowCorner.select(placed.add(right.mul(flat.x).add(over.mul(flat.y)).mul(wide)), placed);
    })();
    return material;
}

/** Tires and wheels, each placed by its own rows. */
export function makeWheel(sheets: SkinSheets) {
    const material = new MeshStandardNodeMaterial({ side: DoubleSide });
    const at = positionGeometry as Any;
    const which = attribute("wheel", "float") as Any;
    const row = which.add(0.5).toInt().mul(3).add(Row.Wheels) as Any;
    const read = (r: Any) => readRow(r);
    //  Where it bears on the ground the tire is flat, and stands out beside.
    const bears = readRow(Row.Tires) as Any;
    const flat = which.lessThan(1.5).select(which.lessThan(0.5).select(bears.x, bears.y), which.lessThan(2.5).select(bears.z, bears.w)) as Any;
    const stood = turnBy(read, row, at, 1) as Any;
    const low = dot(at, readRow(float(row).toInt().add(1)).xyz) as Any;
    const pushed = max(flat.sub(tireRadius).sub(low), 0) as Any;
    const beside = vec3(readRow(row).x, readRow(float(row).toInt().add(1)).x, readRow(float(row).toInt().add(2)).x).mul(sign(at.x)) as Any;
    const bulge = smoothstep(-0.16, -0.36, low).mul(flat).mul(0.75) as Any;
    material.positionNode = stood.add(vec3(0, pushed, 0)).add(beside.mul(bulge));
    //  Turning fast, all round it runs together.
    const blur = varying(readRow(Row.Broken).w) as Any;
    const facet = attribute("normal", "vec3") as Any;
    const round = vec3(0, at.z.negate(), at.y).div(length(vec2(at.y, at.z)).max(0.01)) as Any;
    const spun = readRow(Row.Broken).w as Any;
    const out = length(vec2(at.y, at.z)) as Any;
    //  Its holes and its lugs are gone from the light too.
    const smooth = step(0.115, out).mul(step(out, 0.2)).mul(0.9).add(smoothstep(0.35, 0.39, out).mul(0.6)).mul(spun) as Any;
    const even = mix(facet.sub(round.mul(dot(facet, round)).mul(spun)), vec3(sign(at.x).mul(0.8), at.y.mul(0.6), at.z.mul(0.6)), smooth) as Any;
    const seen = varying(turnBy(read, row, even, 0)) as Any;
    const world = normalize(seen) as Any;
    material.normalNode = transformNormalToView(world);
    const tone = attribute("tone", "vec4") as Any;
    const make = attribute("make", "vec4") as Any;
    const shut = mix(tone.a, 0.72, blur.mul(0.95)) as Any;
    const far = length(vec2(at.y, at.z)) as Any;
    //  The dish's eight holes make one gray ring.
    const isDish = step(far, 0.235).mul(step(0.1, far)) as Any;
    const holes = max(float(1).sub(abs(far.sub(0.158)).div(0.028)), 0).sqrt().mul(0.45) as Any;
    const ring = mix(vec3(0.105, 0.1, 0.09), vec3(0.008), holes) as Any;
    const plain = mix(mix(tone.rgb.mul(tone.rgb), ring, blur.mul(isDish)), vec3(0.022, 0.021, 0.02), blur.mul(smoothstep(0.33, 0.37, far)).mul(0.9)) as Any;
    const own = vec2(varying(slotNode.mul(0.37).add(which.mul(0.21))) as Any, 0.2) as Any;
    const sheet = texture(sheets.grime) as Any;
    const grime = mix(sheet.sample(vec2(at.y, at.z).div(0.9).add(own)), sheet.sample(vec2(far.div(0.9), at.x.mul(0.4)).add(own)), blur.mul(0.85)) as Any;
    const worn = readSeen(Row.Worn) as Any;
    const outward = mix(float(0.42), float(0.8), smoothstep(0.24, 0.42, far) as Any) as Any;
    const much = clamp(worn.x.mul(outward).add(shut.oneMinus().mul(0.25)), 0, 1) as Any;
    const soft = blur.mul(0.16).add(0.06) as Any;
    const mud = smoothstep(much.oneMinus().sub(soft), much.oneMinus().add(soft), grime.r) as Any;
    const dust = clamp(grime.g.mul(0.5).add(shut.oneMinus().mul(0.4)).mul(worn.y), 0, 0.7) as Any;
    const isMetal = make.x.mul(255).sub(1).abs().lessThan(0.5) as Any;
    const rust = smoothstep(0.6, 0.72, make.y.mul(0.4).add(grime.g.mul(0.45))) as Any;
    let color: Any = mix(plain, vec3(0.13, 0.058, 0.026), rust.mul(isMetal.select(0.8, 0)));
    color = mix(color, dustColor.mul(0.42), dust.mul(0.62));
    material.colorNode = mix(color, mix(mudColor.mul(0.5), mudColor.mul(1.15), grime.g), mud.mul(0.9));
    material.roughnessNode = mix(make.w, float(0.97), max(mud, dust));
    material.metalness = 0;
    material.aoNode = shut;
    const facing = clamp(dot(eyeWay.negate(), world), 0, 1) as Any;
    material.emissiveNode = readMirror(reflect(eyeWay, world), float(0.5)).mul(isMetal.select(0.16, 0.012)).add(pow(facing.oneMinus(), 4).mul(0.03)).mul(max(mud, dust).oneMinus()).mul(shut);
    return material;
}
export const neckNode = (neck: readonly number[]) => uniform(new Vector3(...neck));
void normalWorld;
export type { Node };
