import { birth, stepBirth } from "./birth";
import { Vector4 } from "three";
import { Break, clamp, dot, exp, float, floor, Fn, If, int, length, Loop, max, min, mix, pow, renderGroup, select, smoothstep, texture3D, uniform, uniformArray, vec2, vec3, vec4 } from "three/tsl";
import { fire as rule, makeTrail, mostPoints, readBurn, readLit, readTrail } from "../../royale/fire";
import { readStorms, type StormMoment } from "../../storm/path";
import { shown } from "../scene";
import { meetsAt } from "./join";
import { readStormNoise } from "./noise";
import { canBeMany, storms } from "./storms";
import { workedOut } from "../where";

//  The last storm of a match burns: it glows from inside, from the foot up, and leaves a strip of burning ground.

export const fire = {
    /** How much of the storm burns, 0 to 1. */
    heat: uniform(0).setGroup(renderGroup),
    /** Metres up to which it does. */
    climb: uniform(0).setGroup(renderGroup),
    /** The light deep inside it as it starts, 0 to 1. */
    pulse: uniform(0).setGroup(renderGroup),
    /** The flame that stands in its foot meanwhile, 0 to 1. */
    foot: uniform(0).setGroup(renderGroup),
    /** The storm that does, by its number in the round's list. */
    own: 0,
};
/** The middle line of what burns behind it, by the rule that slows a truck there (royale/fire.ts): x, z, and how old its
 *  fire is, 0 to 1. The oldest is first. */
const line = Array.from({ length: mostPoints }, () => new Vector4());
const lineNodes = (uniformArray(line, "vec4") as any).setGroup(renderGroup);
/** A round about all of it: x, z and its metres, and how many points the line has. */
const about = uniform(new Vector4()).setGroup(renderGroup) as any;

/** Its look, for trials: the glow on the wall, the light on the land, the cloud's, and the ground's. */
export const fireLook = new Vector4(1, 1.7, 1, 1);
export const around = (uniform(fireLook) as any).setGroup(renderGroup);
if (import.meta.env?.DEV && typeof window !== "undefined") Object.assign(window, { fireLookDev: fireLook });

/** Fire by how hot it is, 0 to 1: from a red that hardly shows to the yellow of its heart. */
export const readFlame = (hot: any): any =>
    mix(mix(vec3(0.02, 0.001, 0), vec3(1.15, 0.1, 0.007), smoothstep(0, 0.4, hot)), mix(vec3(4.4, 0.95, 0.07), vec3(8.5, 4.1, 0.8), smoothstep(0.72, 1, hot)), smoothstep(0.32, 0.78, hot));

/** Of a place on the ground: metres inside the burning strip's edge, below 0 outside, and how old its fire is, 0 to 1. */
export const readStrip = (place: any): any =>
    Fn(() => {
        const said = vec2(-1e3, 0).toVar() as any;
        If(length(place.sub(about.xy)).lessThan(about.z), () => {
            Loop({ start: int(1), end: int(about.w), type: "int", condition: "<", name: "part" } as any, ({ part }: any) => {
                const [from, to] = [lineNodes.element(int(part).sub(1)), lineNodes.element(part)].map((node) => node.toVar()) as any[];
                const way = to.xy.sub(from.xy) as any;
                const along = clamp(dot(place.sub(from.xy), way).div(max(dot(way, way), 0.0001)), 0, 1).toVar() as any;
                const inside = float(rule.half).sub(length(place.sub(from.xy).sub(way.mul(along)))) as any;
                If(inside.greaterThan(said.x), () => {
                    said.assign(vec2(inside, mix(from.z, to.z, along)));
                });
            });
        });
        return said;
    })();

/** How much of a spot is burned black, by its place in the strip and a grain of 0 to 1 that frays the edge: all of what
 *  slows a truck, and nothing beside it, on the soil and on what grows there alike. */
export const readBlack = (strip: any, grain: any): any => smoothstep(-0.2, 0.2, strip.x.add(grain.sub(0.5).mul(0.5)));

/** Metres from the strip's edge that its light still reaches a spot of the picture. */
const aside = 9;
/** Metres of ground to each plate of the scorched crust. */
const plate = 1.5;
/** How brightly the crust glows between its plates at a spot, seen from `far` metres. A crack thinner than a dot of the picture
 *  is drawn wider and dimmer, or it flickers. */
const readCracks = (p: any, bend: any, far: any): any =>
    Fn(() => {
        const q = p.div(plate).add(bend).toVar() as any;
        const own = floor(q).toVar() as any;
        const [first, second] = [float(9).toVar(), float(9).toVar()] as any[];
        Loop({ start: int(0), end: int(9), type: "int", condition: "<", name: "corner" } as any, ({ corner }: any) => {
            const place = own.add(vec2(float(corner.mod(int(3))).sub(1), float(corner.div(int(3))).sub(1))).toVar() as any;
            const chance = vec2(0, 37.7).add(place.x.mod(61).mul(12.9898)).add(place.y.mod(67).mul(78.233)).sin().mul(43758.5453).fract() as any;
            const away = length(place.add(chance.mul(0.8).add(0.1)).sub(q)).toVar() as any;
            second.assign(min(second, max(first, away)));
            first.assign(min(first, away));
        });
        const gap = second.sub(first) as any;
        const wide = max(far.mul(0.0035), 0.075).toVar() as any;
        return smoothstep(wide, wide.mul(0.2), gap).mul(float(0.075).div(wide)).add(smoothstep(0.42, 0, gap).mul(0.07));
    })();

/** Whether `p` lies in the round about all of the strip. */
export const mayBurn = (p: any): any => length(p.sub(about.xy)).lessThan(about.z);
/** The ground of the strip at `p`: its light, and last what is left of its own color. `crumb` is its smallest light and dark,
 *  `far` its metres from the eye. It is a black crust that glows between its plates, and no flame stands on it. */
export const readBurningLand = (p: any, _eye: any, fine: any, grit: any, seconds: any, isBare = false, _heave: any = float(0), crumb: any = grit, far: any = float(20)): any =>
    Fn(() => {
        const said = vec4(0, 0, 0, 1).toVar() as any;
        const small = workedOut(crumb, float(0));
        If(mayBurn(p), () => {
            const noise = readStormNoise();
            const read = (x: any, y: any, z: any): any => texture3D(noise, vec3(x, y, z), 0).r;
            const low = readStrip(p).toVar() as any;
            const drift = read(p.x.div(6.1), seconds.mul(0.16), p.y.div(6.1)).toVar() as any;
            const isIn = readBlack(low, fine).toVar() as any;
            const young = low.y.oneMinus() as any;
            //  What the glow throws on the soil round it.
            const lit = smoothstep(-6, 1, low.x).mul(young.mul(0.75).add(0.25)).mul(smoothstep(1, 0.8, low.y)).mul(drift.mul(1.3).add(0.2)).mul(isIn.oneMinus()) as any;
            //  Burnt stubble, brown in one place and gone to gray in the next, as fine as the soil under it.
            const fleck = smoothstep(0.15, 0.95, isBare ? small : small.mul(0.7).add(grit.mul(0.3))).toVar() as any;
            const ash = mix(vec3(0.019, 0.0115, 0.0065), vec3(0.032, 0.031, 0.03), smoothstep(0.3, 0.68, fine)).mul(fleck.add(0.16)).mul(isIn) as any;
            const light = vec3(1, 0.27, 0.02).mul(lit).mul(fine.mul(0.6).add(grit.mul(0.7))).mul(0.16).add(ash).toVar() as any;
            If(low.x.greaterThan(-0.2), () => {
                const alive = smoothstep(0.36, 0.66, read(p.x.div(8.3), seconds.mul(0.09), p.y.div(8.3))).mul(0.92).add(0.08).add(smoothstep(0.35, 0, low.y).mul(0.4)) as any;
                //  Hottest right behind the storm, and it cools to a dark red.
                const heat = pow(young.max(0), 1.7).toVar() as any;
                light.addAssign(mix(vec3(0.55, 0.05, 0), vec3(5, 1.6, 0.05), heat).mul(readCracks(p, vec2(fine, grit).sub(0.5).mul(0.7).add(vec2(read(p.x.div(5.3), 0.31, p.y.div(5.3)), read(p.y.div(4.7), 0.77, p.x.div(4.7))).sub(0.5).mul(1.6)), far)).mul(alive).mul(heat.mul(0.6).add(0.4)).mul(isIn));
            });
            //  Beside it the soil is singed, and nothing more: that slows nobody.
            const singed = smoothstep(-1.9, 0.1, low.x.add(fine.add(grit).sub(1).mul(1.2))).mul(0.55) as any;
            said.assign(vec4(light.mul(around.w).mul(smoothstep(0, 0.1, fire.heat)), mix(singed.oneMinus(), float(0.04), isIn)));
        });
        return said;
    })();

const trail = makeTrail();
const moments: StormMoment[] = [];
/** In development a storm can be lit by hand, so many seconds ago: `window.fireDev`. */
function lightByHand(seconds: number) {
    trail.count = 0;
    for (let age = Math.min(seconds, rule.ends); age >= rule.catches; age -= 0.25) {
        const { x, z } = readStorms(shown.plan, Math.max(0, shown.stormClock - age), moments)[fire.own]!;
        [trail.x[trail.count], trail.z[trail.count], trail.age[trail.count++]] = [x, z, age];
    }
}

/** Once a picture, before the storm is drawn. */
export function stepFire() {
    const { plan, stormClock, news } = shown;
    const byHand = import.meta.env?.DEV ? (globalThis as { fireDev?: number }).fireDev : undefined;
    const since = byHand ?? (shown.isMatch && canBeMany ? stormClock - readLit(plan) : -Infinity);
    stepBirth(since);
    fire.heat.value = birth.glow;
    fire.climb.value = birth.height;
    fire.pulse.value = birth.pulse;
    fire.foot.value = birth.foot;
    storms.isBurning = since >= 0;
    about.value.set(0, 0, 0, 0);
    trail.count = 0;
    //  The day darkens round it before it burns.
    if (since >= 0 || birth.hush > 0) fire.own = byHand === undefined ? plan.storms.findIndex(({ into }) => into < 0) : news.storms.findIndex((storm) => storm.share === 1);
    //  By the rule the ground burns from the join. Nothing of it shows before the blow lights the storm: until then it all lies under the two.
    if (since < meetsAt) return;
    if (byHand === undefined) readTrail(plan, stormClock, trail);
    else lightByHand(byHand);
    const { count, x, z, age } = trail;
    if (count < 2) return;
    let [low, high, near, far] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let at = 0; at < count; at++) {
        line[at]!.set(x[at]!, z[at]!, (age[at]! - rule.catches) / (rule.ends - rule.catches), 0);
        [low, high, near, far] = [Math.min(low, x[at]!), Math.max(high, x[at]!), Math.min(near, z[at]!), Math.max(far, z[at]!)];
    }
    about.value.set((low + high) / 2, (near + far) / 2, Math.hypot(high - low, far - near) / 2 + rule.half + aside, count);
}

/** Seconds that the ground at a place has burned, or -1. */
export const readBurnAt = (x: number, z: number) => (storms.isBurning ? readBurn(trail, x, z) : -1);
