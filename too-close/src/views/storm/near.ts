import { Vector2 } from "three";
import { float, Fn, fract, If, length, max, min, mix, renderGroup, smoothstep, uniform, vec2, vec4 } from "three/tsl";
import { shown } from "../scene";
import { stormUniforms } from "./atmosphere";
import { slots, unborn, type Slot } from "./nearest";
import { readStroke, rings } from "./ring";
import { canBeMany } from "./storms";

//  What a place on the land has of the storms: of the one it stands nearer to, or of both between them, out of the two
//  nearest to the eye (nearest.ts). With one storm the second counts for nothing, and all of it is as the first alone
//  would have it. A page that can meet no second has the first's part alone in its shaders.

const [first, second] = rings;
/** Metres from `place` to a ring's storm, more for one that is not all there. */
const awayFrom = (place: any, { foot }: (typeof rings)[number]): any => length(place.sub(vec2(foot.x, foot.y))).add(float(1).sub(foot.z).mul(unborn));

/** Metres from a place on the ground to the nearest foot. */
export const readFootAway = (place: any): any =>
    canBeMany
        ? min(awayFrom(place, first), awayFrom(place, second))
        : length(place.sub(vec2(first.foot.x, first.foot.y)));

/** Where the foot nearer to a place on the ground stands. */
export const readFootBy = (place: any): any => {
    if (!canBeMany) return vec2(first.foot.x, first.foot.y);
    return awayFrom(place, second).lessThan(awayFrom(place, first)).select(vec2(second.foot.x, second.foot.y), vec2(first.foot.x, first.foot.y));
};

/** The way in to the storm that a place feels, xy, shorter between two that pull against each other; and metres to it, z. */
export const readPull = (place: any): { inward: any; far: any } => {
    const [toFirst, toSecond] = [first, second].map(({ foot }) => vec2(foot.x, foot.y).sub(place)) as any[];
    const far = max(length(toFirst), 1).toVar() as any;
    if (!canBeMany) return { inward: toFirst.div(far), far };
    const away = max(length(toSecond), 1).toVar() as any;
    const [one, two] = [away.mul(away).mul(first.foot.z), far.mul(far).mul(second.foot.z)] as any[];
    const share = two.div(one.add(two).add(0.01)) as any;
    const [near, other] = [first, second].map(({ foot }, at) => (at ? away : far).add(float(1).sub(foot.z).mul(unborn))) as any[];
    return { inward: mix(toFirst.div(far), toSecond.div(away), smoothstep(0.1, 0.9, share)), far: min(near, other) };
};

/** The line round each storm that its funnel takes a car over, on the ground at `place`: `draw` says what one gives
 *  from the metres outside it and its strokes there. `carry` hands those from a corner to its pixels, both in one: grass
 *  has no room for more. */
export const readRings = (place: any, draw: (out: any, stroke: any) => any, carry?: (value: any) => any): any => {
    const [one, two] = rings.map((ring) => () => vec2(length(place.sub(vec2(ring.foot.x, ring.foot.y))).sub(ring.radius), readStroke(place, ring))) as (() => any)[];
    const light = (ring: (typeof rings)[number], at: any) => (ring.color as any).mul(draw(at.x, at.y)).mul(ring.strength);
    if (!canBeMany) return light(first, carry ? carry(one!()) : one!());
    const seen = carry?.(vec4(one!(), two!()));
    return Fn(() => {
        const said = light(first, seen ? seen.xy : one!().toVar()).toVar();
        //  With one storm nothing of the second is worked out.
        If(second.strength.greaterThan(0), () => {
            said.addAssign(light(second, seen ? seen.zw : two!().toVar()));
        });
        return said;
    })();
};

/** What flies round the two nearest storms: each one's top's offset, and the share of all that flies that is the second's. */
const flown = { leans: [uniform(new Vector2()).setGroup(renderGroup), uniform(new Vector2()).setGroup(renderGroup)] as const, part: uniform(0).setGroup(renderGroup) };
/** What a flying thing goes round: a storm's foot and its lean. */
export interface Flown {
    foot: any;
    lean: any;
}
/** The storm that what goes round for good goes round, by a number of its own from 0 to 1. */
export const readShared = (seed: any): Flown => {
    if (!canBeMany) return { foot: stormUniforms.foot, lean: stormUniforms.lean };
    const isSecond = fract(seed.mul(7.31)).lessThan(flown.part) as any;
    return { foot: isSecond.select(vec2(second.foot.x, second.foot.y), vec2(first.foot.x, first.foot.y)), lean: isSecond.select(flown.leans[1], flown.leans[0]) };
};
/** The second's share of what flies round two storms: the nearer to the eye has more, and one that is not all there none. */
export function shareFlown([first, second]: readonly [Slot, Slot], aways: readonly [number, number]) {
    const [one, two] = [first, second].map(({ weight }, at) => (weight < 1 ? 0 : 1 / (aways[at]! + 30) ** 2)) as [number, number];
    return one + two === 0 ? (second.weight > first.weight ? 1 : 0) : two / (one + two);
}
/** Once a picture, after the rings. */
export function stepFlown(eye: { x: number; z: number }) {
    if (!canBeMany) return;
    const standing = slots.map(({ own }) => shown.storms[own]);
    for (const [at, storm] of standing.entries()) if (storm) flown.leans[at]!.value.set(storm.leanX, storm.leanZ);
    const goal = shareFlown(slots, standing.map((storm) => (storm ? Math.hypot(storm.x - eye.x, storm.z - eye.z) : 0)) as [number, number]);
    flown.part.value = slots[1].own < 0 ? 0 : flown.part.value + (goal - flown.part.value) * Math.min(1, shown.delta * 1.2);
}

/** The storm that is down nearest to a place, or the round's first. */
export const readStormBy = (x: number, z: number) =>
    shown.storms.reduce((nearest, storm) => (storm.isUp && Math.hypot(storm.x - x, storm.z - z) < Math.hypot(nearest.x - x, nearest.z - z) ? storm : nearest), shown.storms[0]!);
