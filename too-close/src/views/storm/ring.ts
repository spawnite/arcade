import { Color, Vector3 } from "three";
import { atan, float, fract, renderGroup, smoothstep, uniform } from "three/tsl";
import { CarMode, liftRadius } from "../../car/drive";
import { RoundPhase } from "../../round/roundRecord";
import { shown } from "../scene";
import { readPaint } from "../car/paints";
import { stormUniforms } from "./atmosphere";
import { slots, stepNearest } from "./nearest";
import { canBeMany } from "./storms";

const makeRing = (foot: typeof stormUniforms.foot) => ({
    /** The storm it lies round: x, z, and how grown it is. */
    foot,
    /** A touch outside the true line: the band says where it gets
     *  dangerous, and the last metre is the driver's to feel. */
    radius: uniform(liftRadius + 1.3),
    color: uniform(new Color("#ff8a1c")),
    /** 0 where its storm is not down, or gone. */
    strength: uniform(0),
});

/** The one line on the ground: over it the funnel takes a car. It goes with
 *  the storm and never changes size, and it burns in the paint of whoever is
 *  closest, as the storm does: with nobody there, in its own. These two lie
 *  round the storms nearest to the eye (nearest.ts). */
const makeFoot = () => uniform(new Vector3(0, 0, 0)).setGroup(renderGroup) as typeof stormUniforms.foot;
export const rings = [makeRing(canBeMany ? makeFoot() : stormUniforms.foot), makeRing(makeFoot())] as const;

/** The line's broken strokes at a place on the ground, 0 to 1: they run round
 *  with the wind. */
export const readStroke = (at: any, { foot }: (typeof rings)[number]): any => {
    const round = atan(at.y.sub(foot.y), at.x.sub(foot.x)).mul(26 / (Math.PI * 2));
    const stroke = fract(round.sub((stormUniforms.seconds as any).mul(0.55))) as any;
    return float(smoothstep(0, 0.05, stroke).mul(smoothstep(0.72, 0.66, stroke)));
};

const own = new Color("#ff8a1c");
/** Of each storm of the round, in its list's order: the color its line turns to, the one it has, and how strong it is. */
const lines: { paint: Color; color: Color; seat: number; strength: number }[] = [];

/** The color of a storm of the round, by its number: its closest truck's paint, and its own with nobody there. Its line on
 *  the ground, its dust and its mark all take this one, so they never tell of two leaders. */
export const readStormColor = (storm: number): Color => lines[storm]?.color ?? own;
export const readStormPaint = (storm: number) => `#${readStormColor(storm).getHexString()}`;

/** Once a picture, for the storms as `eye` sees them. */
export function stepRings(eye: { x: number; z: number }) {
    const { mine } = shown;
    const isOn = shown.phase === RoundPhase.Storm || shown.phase === RoundPhase.Ready;
    for (const [index, storm] of shown.news.storms.entries()) {
        const last = (lines[index] ??= { paint: new Color(own), color: new Color(own), seat: -1, strength: 0 });
        const { paint } = last;
        const closest = shown.closests[index];
        const holds = closest && closest.mode === CarMode.Ground && shown.phase === RoundPhase.Storm ? closest : undefined;
        if ((holds?.seat ?? -1) !== last.seat) {
            last.seat = holds?.seat ?? -1;
            paint.copy(own);
            if (holds) {
                const { h, s } = paint.set(readPaint(holds.paint)).getHSL({ h: 0, s: 0, l: 0 });
                paint.setHSL(h, Math.min(1, s * 1.2), 0.55);
            }
        }
        last.color.lerp(paint, 1 - Math.exp(-shown.delta * 12));
        //  It burns up as I come to it, so the last metres are read off the ground.
        const away = mine ? Math.hypot(mine.position.x - storm.x, mine.position.z - storm.z) : Infinity;
        const near = mine && mine.mode === CarMode.Ground ? Math.max(0, Math.min(1, 1 - (away - liftRadius - 2) / 26)) : 0;
        const goal = isOn && storm.share === 1 ? 0.5 + near * near * 0.75 : 0;
        last.strength += (goal - last.strength) * Math.min(1, shown.delta * 4);
    }
    stepNearest(shown.news.storms, eye);
    for (const [at, ring] of rings.entries()) {
        const { own: index, weight } = slots[at]!;
        const [storm, line] = [shown.news.storms[index], lines[index]];
        ring.strength.value = line ? line.strength * weight : 0;
        if (line) ring.color.value.copy(line.color);
        if (canBeMany && storm) ring.foot.value.set(storm.x, storm.z, weight);
        else if (canBeMany) ring.foot.value.z = 0;
    }
}
