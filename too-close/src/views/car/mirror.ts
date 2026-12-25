import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from "three/webgpu";
import { abs, atan, clamp, dot, exp, float, Fn, fwidth, If, length, log2, max, mix, normalize, positionWorld, pow, rtt, sign, smoothstep, sqrt, step, texture3D, uniform, uv, vec2, vec3 } from "three/tsl";
import { makeAxis, makeRadius, skyBehind, stormUniforms } from "../storm/atmosphere";
import { scanSpot } from "../storm/scan";
import { readStormNoise } from "../storm/noise";
import { workedOut } from "../where";

//  What paint, glass and chrome mirror: the whole round of the land and the
//  sky in one small picture, drawn now and then, so a panel shows banks of
//  cloud over a hard horizon for the price of one look. The funnel is laid
//  over it for each pixel, since it stands near and moves.

type Any = any;
const wide = 1024;
const tau = Math.PI * 2;
const u = stormUniforms;
/** The storm my truck is on. */
const [readAxis, readRadius] = [/*@__PURE__*/ makeAxis(scanSpot), /*@__PURE__*/ makeRadius(scanSpot)];
/** Seconds and pictures between two drawings of it, at the least: at full
 *  speed a tenth of a second moves the paint by under half a step in 255. */
const rest = 0.095;
/** The same on the plainest level, whose picture is a quarter as wide: whole, it holds more dots than a phone's screen does. */
const bareRest = 0.25;
let isPlain = false;
/** Dots across the picture as it is now drawn. */
const across = uniform(wide);
const every = 4;

/** Half of its height is the sky, and most of that the low sky, where the
 *  flanks of a car look. */
const drawRound = /*@__PURE__*/ Fn(() => {
    const noise = readStormNoise();
    const spot = uv() as Any;
    const t = spot.y.mul(2).sub(1) as Any;
    const up = sign(t).mul(t).mul(t).toVar() as Any;
    const angle = spot.x.sub(0.5).mul(tau) as Any;
    const flat = vec2(angle.cos(), angle.sin()) as Any;
    const high = max(up, 0) as Any;
    const way = vec3(flat.x.mul(sqrt(high.mul(high).oneMinus().max(0))), high, flat.y.mul(sqrt(high.mul(high).oneMinus().max(0)))).toVar() as Any;
    const sunFlat = normalize(vec2(u.sun.x, u.sun.z)) as Any;
    const toward = dot(flat, sunFlat).mul(0.5).add(0.5) as Any;
    //  Banks of cloud, lit on the side of the sun.
    const plane = vec2(way.x, way.z).div(high.mul(0.62).add(0.44)).mul(1.25) as Any;
    const read = (at: Any) =>
        texture3D(noise, vec3(at.x.mul(0.17), high.mul(0.35).add(u.seconds.mul(0.0012)), at.y.mul(0.17)), 0).r.mul(0.6)
            .add(texture3D(noise, vec3(at.x.mul(0.46), high.mul(0.9).add(0.4), at.y.mul(0.46)), 0).r.mul(0.4)) as Any;
    const here = read(plane).toVar() as Any;
    const cover = smoothstep(0.4, 0.5, here).mul(smoothstep(0.01, 0.07, high)) as Any;
    const lit = clamp(here.sub(read(plane.add(sunFlat.mul(0.24)))).mul(6.5).add(0.32), 0, 1) as Any;
    const shade = mix(vec3(0.034, 0.05, 0.07), vec3(0.19, 0.095, 0.1), smoothstep(0.45, 0.97, toward));
    const fire = mix(vec3(0.3, 0.3, 0.33), vec3(2.4, 1.05, 0.38), smoothstep(0.4, 0.95, toward));
    const open = mix(skyBehind(way), mix(shade, fire, lit.mul(lit)), cover.mul(0.9)) as Any;
    //  The storm's own deck hangs over whoever is near it, dark and lumpy.
    const over = vec2(u.eye.x, u.eye.z).add(flat.mul(float(125).div(max(high, 0.02)))) as Any;
    const away = length(over.sub(vec2(u.foot.x, u.foot.y))).add(here.sub(0.45).mul(420)) as Any;
    const lump = texture3D(noise, vec3(over.x.div(240), 0.3, over.y.div(240)), 0).r as Any;
    const deck = mix(vec3(0.01, 0.0165, 0.022), vec3(0.075, 0.095, 0.105), smoothstep(0.42, 0.72, lump)) as Any;
    const sky = mix(open, deck, smoothstep(470, 190, away).mul(smoothstep(0.1, 0.26, high)).mul(0.94)) as Any;
    //  Trees and roofs along the horizon, in clumps.
    const clump = texture3D(noise, vec3(flat.x.mul(0.9), 0.63, flat.y.mul(0.9)), 0).r as Any;
    const leaf = texture3D(noise, vec3(flat.x.mul(5), 0.2, flat.y.mul(5)), 0).r as Any;
    const trees = smoothstep(0.48, 0.62, clump).mul(0.034).add(leaf.sub(0.35).mul(0.03)).max(0.004) as Any;
    const above = mix(vec3(0.014, 0.0145, 0.012), sky, smoothstep(trees.sub(0.003), trees.add(0.004), up)) as Any;
    //  Stubble to the horizon, darker underfoot.
    const field = mix(vec3(0.085, 0.062, 0.034), vec3(0.03, 0.024, 0.015), smoothstep(0.02, 0.55, up.negate())).mul(leaf.mul(0.9).add(0.55)) as Any;
    //  Lacquer gives back a tenth of it: only what stands out is seen there.
    const seen = mix(field, above, step(0, up)).max(0) as Any;
    return seen.mul(smoothstep(0.05, 0.75, dot(seen, vec3(0.3, 0.6, 0.1))).mul(1.15).add(0.4));
});

export const round = /*@__PURE__*/ rtt(drawRound(), wide, 256, {
    type: HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    magFilter: LinearFilter,
    minFilter: LinearMipmapLinearFilter,
    wrapS: RepeatWrapping,
    autoUpdate: false,
} as Any) as Any;
let count = every;
let age = rest;
export function setMirror(isBare: boolean) {
    if (isBare === isPlain) return;
    isPlain = isBare;
    across.value = isBare ? wide / 4 : wide;
    round.setResolutionScale(isBare ? 0.25 : 1);
}
/** Once a picture. */
export function stepMirror(seconds: number) {
    age += seconds;
    if (++count < every || age < (isPlain ? bareRest : rest)) return;
    count = age = 0;
    round.textureNeedsUpdate = true;
}

/** What a polished thing sees along `ray`; `soft` 0 is a mirror, 1 a blur. */
export const readMirror = (ray: Any, soft: Any) => readAlong(ray, soft, leastOf(ray));
/** The same where `is` holds, and nothing elsewhere. */
export const readMirrorWhere = (is: Any, ray: Any, soft: Any): Any =>
    (Fn(() => {
        const least = workedOut(leastOf(ray), float(0));
        const said = vec3(0).toVar() as Any;
        If(is, () => {
            said.assign(readAlong(ray, soft, least));
        });
        return said;
    }) as Any)().toVar();
//  From the ray itself: the picture's own place jumps where it closes.
const leastOf = (ray: Any): Any => log2(length(fwidth(ray)).mul(across.div(tau)).max(0.5));
const readAlong = (ray: Any, soft: Any, least: Any) => {
    const at = vec2(atan(ray.z, ray.x).div(tau).add(0.5), sign(ray.y).mul(sqrt(abs(ray.y).add(1e-6))).mul(0.5).add(0.5)) as Any;
    const seen = round.sample(at).level(max(least, (soft as Any).mul(7))).rgb as Any;
    //  The funnel's dark column, on the side that faces it.
    const level = length(ray.xz).max(0.03) as Any;
    const toFoot = (scanSpot.foot as Any).xy.add((scanSpot.lean as Any).mul(0.3)).sub(positionWorld.xz) as Any;
    const along = dot(toFoot, ray.xz).div(level.mul(level)) as Any;
    const height = clamp(positionWorld.y.add(ray.y.mul(max(along, 0))), 0, 150) as Any;
    const toAxis = readAxis(height).sub(positionWorld.xz) as Any;
    const miss = abs(ray.x.mul(toAxis.y).sub(ray.z.mul(toAxis.x))).div(level) as Any;
    const reach = readRadius(height) as Any;
    const blur = (soft as Any).mul(length(toAxis)).mul(0.5).add(3.5) as Any;
    const isIn = smoothstep(reach.add(blur), reach.sub(blur), miss).mul(step(0, along)).mul(smoothstep(-0.02, 0.01, ray.y)).mul((scanSpot.foot as Any).z) as Any;
    const wall = mix(vec3(0.02, 0.027, 0.032), vec3(0.05, 0.036, 0.024), exp(height.div(-9))) as Any;
    const flash = vec3(0.62, 0.74, 1).mul(u.flash.z).mul(0.12).mul(smoothstep(0, 0.2, ray.y)) as Any;
    return mix(seen, wall, isIn).add(flash) as Any;
};

/** How much of it a clear coat or a pane gives back, seen that squarely. */
export const readGloss = (facing: Any, least: number, most: number, power = 5) => float(least).add(pow(clamp((facing as Any).oneMinus(), 0, 1), power).mul(most - least)) as Any;
