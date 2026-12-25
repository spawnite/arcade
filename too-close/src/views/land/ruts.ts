import { atan, clamp, cos, dot, float, floor as floorOf, Fn, If, length, max, min, mix, normalize, sin, smoothstep, step, texture3D, vec2, vec3, vec4 } from "three/tsl";
import { stormUniforms } from "../storm/atmosphere";
import { readStormNoise } from "../storm/noise";
import { bareReach, bareSheet, readBarePress, readBareRutAt, readBareWayAt, readClose, readPress, readRutAt, readWayAt, rutStep } from "./tracks";

//  What a tire leaves in a field: a floor pressed into the soil, a broken
//  crumb along both its sides, and what grew there pushed out of the way. The
//  low sun lies in it as in any ditch: the wall it meets is lit, the one it
//  comes over is dark, and so is the floor.

type Any = any;

/** Metres the floor lies under the field, and its crumbs stand over it. */
const deep = 0.085;
const heaped = 0.036;
/** How near the line (tracks.ts) the floor ends, its wall ends, and the crumb is highest and ends. */
const floorAt = readClose(0.1);
const wallAt = readClose(0.225);
const crumbAt = readClose(0.31);
const outAt = readClose(0.52);

/** The rise of smoothstep(low, high, value), per unit of value. */
const riseOf = (low: number, high: number, value: Any): Any => {
    const t = clamp(value.sub(low).div(high - low), 0, 1) as Any;
    return t.mul(t.oneMinus()).mul(6 / (high - low));
};

const steps = Math.PI / 32;
/** The way at p, or any where none went, told in steps of a few degrees: far from the middle of the
 *  land, any smaller turn would run the bars into rings. */
const readHeading = (way: Any): Any => {
    const turn = floorOf(atan(way.y, way.x.add(step(length(way), 0.001))).div(steps).add(0.5)).mul(steps) as Any;
    return vec2(cos(turn), sin(turn)).mul(length(way));
};
/** Metres from one bar of the tread to the next. */
const apart = 0.19;
/** The bars a tire printed across its way, -1 to 1, gone past a few lengths and
 *  wherever the soil crumbled. */
const readTread = (p: Any, way: Any, clod: Any, far: Any, holds: Any = float(0)): Any =>
    cos(dot(p, way).mul((Math.PI * 2) / apart)).mul(smoothstep(0.5, 0.9, length(way))).mul(smoothstep(0.62, 0.4, clod.sub(holds))).mul(smoothstep(17, 8, far));

/** What the wheels left at p. `rough` 0 to 1 and `clod` 0 to 1 are noises as
 *  broad as a wheel and as a fist, `far` metres to the lens, `packed` 1 where
 *  bare soil takes a tire's print whole. */
export function readRuts(p: Any, rough: Any, clod: Any, far: Any, isClose: boolean, packed: Any) {
    const here = readRutAt(p).toVar() as Any;
    const at = (x: number, z: number): Any => readRutAt(p.add(vec2(x * rutStep, z * rutStep))).x;
    //  Toward the line, across a texel each way, so no texel's edge shows.
    const inward = vec2(at(1, 0).sub(at(-1, 0)), at(0, 1).sub(at(0, -1))).div(rutStep * 2).toVar() as Any;
    const fresh = here.y;
    //  An old one falls in from its edges. None is as wide in one place as in the next.
    const close = here.x.add(rough.sub(0.5).mul(0.17)).add(clod.sub(0.5).mul(0.2)).sub(fresh.oneMinus().mul(0.22)).toVar() as Any;
    const isNear = smoothstep(75, 22, far) as Any;
    const floor = smoothstep(wallAt, floorAt, close).mul(step(0.02, here.x)).toVar() as Any;
    const crumb = smoothstep(outAt, crumbAt, close).mul(floor.oneMinus()).mul(step(0.02, here.x)).toVar() as Any;
    const steep = riseOf(outAt, crumbAt, close).mul(heaped).mul(smoothstep(0.3, 0.7, clod).mul(1.3).add(0.35)).sub(riseOf(wallAt, floorAt, close).mul(deep)) as Any;
    const sun = normalize(vec2(stormUniforms.sun.x, stormUniforms.sun.z)) as Any;
    const tilted = inward.mul(steep).mul(clod.mul(0.9).add(0.4)).mul(fresh).mul(isNear).toVar() as Any;
    //  The sun is so low that a slope this small burns: a wall turned to it is broken soil, never a bright line.
    const slope = tilted.add(sun.mul(max(dot(tilted, sun).negate().sub(mix(float(0.05), float(0.22), clod)), 0))).toVar() as Any;
    //  Metres from the line toward the sun, or past it.
    const sunward = dot(inward, sun).mul(-0.28) as Any;
    const shade = floor.mul(smoothstep(-0.17, 0.08, sunward).mul(0.29).add(0.12)).mul(isNear.mul(0.55).add(0.45)).mul(fresh.mul(0.7).add(0.3)) as Any;
    /** Whether the soil lies open here, for the scan that is laid on it. */
    const isOpen = floor.add(crumb.mul(clod)).mul(fresh).greaterThan(0.42) as Any;
    const tread = isClose ? readTread(p, readHeading(readWayAt(p)), clod, far, packed.mul(0.16)).mul(floor).mul(fresh).toVar() : float(0);
    return { floor, crumb, slope, shade, fresh, isOpen, tread };
}

/** The land with its ruts in it. `soil` what lies under what grows, `bared` how
 *  much of that a wheel lays open, 0 to 1. */
export function paintRuts(land: Any, ruts: ReturnType<typeof readRuts>, soil: Any, bared: Any, rough: Any, clod: Any): Any {
    const open = smoothstep(0.62, 0.3, rough.mul(0.6).add(clod.mul(0.4)).sub(bared.mul(0.62)).add(0.12)).mul(ruts.fresh.mul(0.6).add(0.4)) as Any;
    //  Where the roots held, it is only pressed flat: duller, and a little darker.
    const trodden = land.mul(vec3(0.72, 0.63, 0.52)) as Any;
    //  Bare soil is rough all over, so there a rut is told by its shade, deepest while it is new.
    const soft = smoothstep(0.55, 0.85, bared).mul(ruts.fresh.mul(0.9).add(0.3)).add(1) as Any;
    const floor = mix(trodden, soil.mul(vec3(1.3, 1.1, 0.92)).mul(mix(float(0.95), float(1.35), clod)), open) as Any;
    const crumbs = mix(land.mul(vec3(0.92, 0.86, 0.78)), soil.mul(mix(float(0.8), float(1.5), clod)), smoothstep(0.4, 0.62, clod.add(bared.sub(0.5).mul(0.4)))) as Any;
    return mix(mix(land, crumbs, ruts.crumb.mul(ruts.fresh).mul(0.85)), floor, ruts.floor.mul(ruts.fresh.mul(0.5).add(0.5)).mul(0.94)).mul(ruts.shade.mul(soft).oneMinus()).mul((ruts.tread as Any).mul(bared.mul(0.28).add(0.24)).add(1));
}

/** How near a phone's line is, how fresh it is, how near it is a step toward
 *  the sun, and the grain of what lies there: the tread's bars in a rut, and
 *  beside it the combed straw. */
const readBareSeen: Any = /*@__PURE__*/ Fn(([p, clod, far]: [Any, Any, Any]) => {
    const sun = normalize(vec2(stormUniforms.sun.x, stormUniforms.sun.z)) as Any;
    const seen = vec4(0).toVar() as Any;
    If(bareSheet.greaterThan(0.5), () => {
        const here = readBareRutAt(p).toVar() as Any;
        const way = readBareWayAt(p).toVar() as Any;
        const heading = readHeading(way).toVar() as Any;
        const grain = float(0).toVar() as Any;
        If(length(way).greaterThan(0.3), () => {
            const across = dot(p, vec2(heading.y.negate(), heading.x)) as Any;
            const straw = (texture3D(readStormNoise(), vec3(across.div(0.62), 0.4, dot(p, heading).div(5)), 0) as Any).g.sub(0.5) as Any;
            grain.assign(mix(straw.mul(1.5).mul(smoothstep(24, 9, far)), readTread(p, heading, clod, far.mul(1.25)).mul(0.28), smoothstep(0.8, 0.93, here.x)));
        });
        seen.assign(vec4(here, readBareRutAt(p.add(sun.mul(0.22))).x, grain));
    });
    return seen;
});
/** The same for a phone, from two looks at its own small sheet. Its texels are
 *  as wide as a tire, so the line stays whole and only its soil is broken. */
export function readBareRuts(p: Any, rough: Any, clod: Any, far: Any) {
    const seen = readBareSeen(p, clod, far).toVar() as Any;
    const much = seen.y.mul(smoothstep(bareReach - 1, bareReach - 14, far)).mul(step(0.02, seen.x)) as Any;
    const close = seen.x.add(rough.sub(0.5).mul(0.1)).add(clod.sub(0.5).mul(0.12)).sub(seen.y.oneMinus().mul(0.08)) as Any;
    const floor = smoothstep(0.79, 0.9, close).mul(much).toVar() as Any;
    const side = smoothstep(outAt, crumbAt, close).mul(much) as Any;
    //  Over 0 where the line lies toward the sun: that wall is lit.
    const faced = clamp(seen.z.sub(seen.x).mul(3.6), -1, 1).mul(side).toVar() as Any;
    const open = smoothstep(0.38, 0.6, rough.mul(0.45).add(clod.mul(0.55))).mul(0.75).add(0.2).toVar() as Any;
    return { floor, faced, open, grain: seen.w.mul(much), isOpen: floor.mul(open).greaterThan(0.5) as Any };
}
export const paintBareRuts = (land: Any, { floor, faced, open, grain }: ReturnType<typeof readBareRuts>, soil: Any, clod: Any): Any =>
    mix(land, mix(land.mul(vec3(0.62, 0.55, 0.47)), soil.mul(mix(float(0.85), float(1.3), clod)), open), floor.mul(0.9)).mul(float(1).add(max(faced, 0).mul(1.25)).add(faced.min(0).mul(0.6))).mul(clamp(grain, -0.28, 0.28).add(1));

/** How a plant at p stands after the wheels: xy the way it leans, in radians,
 *  z the share of its height that is left, w 1 where it lies flat. `own` 0 to 1
 *  is the plant's own, `cut` 1 where only short stalks stand: those break off. */
export const readTrod = (p: Any, own: Any, cut: Any, isBare: boolean): Any =>
    (Fn(() => {
        const press = (isBare ? readBarePress(p) : readPress(p)).toVar() as Any;
        const laid = clamp(length(press.xy), 0, 1).toVar() as Any;
        const close = press.w.add(own.sub(0.5).mul(0.12)) as Any;
        const under = smoothstep(crumbAt - 0.04, floorAt, close).mul(laid) as Any;
        //  Beside a wheel it is shoved outward. Under the body it bows and half stands up again.
        const beside = smoothstep(0.12, 0.62, close).mul(under.oneMinus()) as Any;
        const step1 = isBare ? 0.26 : rutStep * 1.5;
        const read = (x: number, z: number): Any => (isBare ? readBareRutAt(p.add(vec2(x * step1, z * step1))) : readRutAt(p.add(vec2(x * step1, z * step1)))).x;
        const inward = vec2(read(1, 0).sub(read(-1, 0)), read(0, 1).sub(read(0, -1))) as Any;
        const outward = inward.div(max(length(inward), 0.02)).negate() as Any;
        const bowed = press.xy.mul(mix(own.mul(0.55).add(mix(float(0.42), float(0.75), cut)), float(0.4), beside)).add(outward.mul(beside.mul(0.95))) as Any;
        //  A tall card that bows to the ground shows as a torn sheet, so none goes past a half fall.
        const lean = bowed.mul(min(float(1), mix(float(0.8), float(2), cut).div(max(length(bowed), 0.01)))) as Any;
        const left = under.mul(0.9).oneMinus().mul(mix(float(1), own.mul(0.26).add(isBare ? mix(float(0.42), float(0.36), cut) : 0.19).mul(cut.mul(0.35).oneMinus()).mul(step(isBare ? mix(float(0.12), float(0.4), cut) : mix(float(0.3), float(0.7), cut), own)), laid)) as Any;
        //  Short stalks lie combed the way the car went. A tall crop does under the wheels alone.
        const combed = max(step(0.5, under), step(0.5, laid).mul(cut)) as Any;
        return vec4(mix(lean, press.xy.mul(1.6), under), left, combed);
    }) as Any)().toVar();
