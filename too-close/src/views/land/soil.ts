import { cos, float, Fn, If, length, max, min, mix, sin, smoothstep, texture3D, vec2, vec3, vec4 } from "three/tsl";
import { roadHalf } from "../../world/land";
import { readFootAway } from "../storm/near";
import { readStormNoise } from "../storm/noise";
import { readRoadOff } from "./heightNodes";
import { readScar } from "./scar";

//  Earth the funnel has turned: furrows that wander and break off, heaped
//  between into lumps. The land stands by it and is lit by it.

const way = vec2(0.62, 0.785);
const apart = 1.75;

/** x how high the turned earth stands at p, 0 to 1, y and z its slope along x
 *  and z, a metre of rise a metre, w how broad basins lie. */
export const readFurrow = /*@__PURE__*/ Fn(([p]: [any]) => {
    const noise = readStormNoise();
    const wander = texture3D(noise, vec3(p.x.div(41), 0.27, p.y.div(41))) as any;
    const broken = texture3D(noise, vec3(p.x.div(7.9), 0.55, p.y.div(7.9))) as any;
    const lumpAt = (q: any): any => texture3D(noise, vec3(q.x.div(2.3), 0.13, q.y.div(2.3))).r.mul(0.65).add(texture3D(noise, vec3(q.y.div(0.83), 0.71, q.x.div(0.83))).r.mul(0.35));
    const lump = lumpAt(p).toVar() as any;
    const step = 0.11;
    const turn = p.dot(way).div(apart).add(wander.r.sub(0.5).mul(5)).add(broken.g.sub(0.5).mul(0.8)).mul(Math.PI * 2) as any;
    //  Whole in one place, trodden out in the next.
    const deep = smoothstep(0.24, 0.62, broken.r.mul(0.5).add(wander.g.mul(0.5))).mul(0.8).add(0.2) as any;
    const ridge = cos(turn).mul(0.5).add(0.5) as any;
    const high = mix(float(0.5), ridge, deep).mul(0.6).add(lump.mul(0.4));
    const slope = way.mul(sin(turn).mul(deep).mul(-0.44)).add(vec2(lumpAt(p.add(vec2(step, 0))).sub(lump), lumpAt(p.add(vec2(0, step))).sub(lump)).mul(0.17 / step)) as any;
    return vec4(high, slope.x, slope.y, wander.b);
});

/** The same, worked out only where `torn` is over nothing: most of the land is whole. */
export const readFurrowWhere = /*@__PURE__*/ Fn(([p, torn]: [any, any]) => {
    const found = (vec4 as any)(0.5, 0, 0, 0).toVar();
    If(torn.greaterThan(0.004), () => {
        found.assign(readFurrow(p));
    });
    return found;
});

/** How far the turned earth lifts the land at p, in metres: for corners only. */
export const readHeave = /*@__PURE__*/ Fn(([p]: [any]) => {
    const off = readRoadOff(p) as any;
    const fromFoot = readFootAway(p);
    const torn = max(smoothstep(0.2, 0.7, readScar(p)), smoothstep(34, 22, fromFoot).mul(0.8)) as any;
    return (readFurrow(p) as any).x.sub(0.45).mul(0.3).mul(torn).mul(smoothstep(roadHalf + 0.3, roadHalf + 1.8, min(off.x, off.y)));
});
