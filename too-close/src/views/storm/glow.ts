import { atan, clamp, cos, exp, float, If, length, max, min, mix, sin, smoothstep, texture3D, vec2, vec3, vec4 } from "three/tsl";
import { fire } from "./fire";
import { readStormNoise } from "./noise";

//  The storm that burns is the same storm with a fire in it: near white low down, orange, then deep red. Nothing is laid on its
//  outside. Its own wall folds across the fire and opens on it, by the broad strokes that the wall is drawn with and at their pace.

const tau = Math.PI * 2;
/** Metres up to which there is any. */
const highest = 104;

/** What the fire makes of one place in the storm: `open`, how far the wall stands open there; `deep`, how far in behind the wall
 *  it is; `light`, what it gives off to a metre; `ember`, how it lights the wall from behind. `arm` leads there from the axis,
 *  `inside` is the metres in from the wall's face. `heat` is how strong it burns and `pulse` a light deep inside it before it does,
 *  both 0 to 1, and `climb` the metres up that it has got. `wider` is how many times wider the storm has grown there: its wall's brush goes out with it. */
export function readGlow({ p, arm, h, radius, inside, seconds, heat: strength, climb: height, pulse, wider }: Record<"p" | "arm" | "h" | "radius" | "wider" | "inside" | "seconds" | "heat" | "climb" | "pulse", any>) {
    const turned = atan(arm.y, arm.x).div(tau).toVar() as any;
    const climb = p.y.div(110) as any;
    const noise = readStormNoise();
    const up = clamp(h.div(highest), 0, 1).toVar() as any;
    //  Wide as it is up there, it takes the wall's finer brush too, and its depth, or the light would hang in it like cloth.
    const high = smoothstep(0.2, 0.46, up).toVar() as any;
    const from = length(arm).div(wider).mul(high).toVar() as any;
    //  Over the fire and with no pulse at the foot there is no light for them to shape.
    const isLit = height.sub(h).greaterThan(-10.6).and(h.lessThan(highest)).or(pulse.mul(exp(h.div(19).mul(h.div(19)).negate())).greaterThan(0.0004)) as any;
    const [slow, fast] = [vec4(0.5).toVar(), vec4(0.5).toVar()] as any[];
    If(isLit, () => {
        slow.assign(texture3D(noise, vec3(turned.mul(2).add(climb.mul(2.9)).sub(seconds.mul(0.42)), climb.sub(seconds.mul(0.05)), from.div(95).add(0.37)), 0));
        fast.assign(texture3D(noise, vec3(turned.mul(5).add(climb.mul(7.2)).sub(seconds.mul(1.35)), climb.mul(2.1).sub(seconds.mul(0.16)), from.div(48).add(0.71)), 0));
    });
    const torn = vec2(0.5).toVar() as any;
    If(high.greaterThan(0.01).and(isLit), () => {
        const [broad, fine] = [[11, 15.7, 2.6, 5, 0.4, 24], [17, 24, 4.4, 13, 1.1, 13]].map(([round, winds, pace, rise, lifts, thick]) =>
            texture3D(noise, vec3(turned.mul(round!).add(climb.mul(winds!)).sub(seconds.mul(pace!)), climb.mul(rise!).sub(seconds.mul(lifts!)), from.div(thick!)), 0)) as any[];
        torn.assign(mix(vec2(0.5), broad.rg.mul(0.6).add(fine.rg.mul(0.4)), high));
    });
    const lit = smoothstep(0, 13, height.sub(h).add(slow.r.sub(0.5).mul(21))).mul(smoothstep(0, 5, height)).mul(smoothstep(1, 0.72, up)).toVar() as any;
    const beat = pulse.mul(exp(h.div(19).mul(h.div(19)).negate())).toVar() as any;
    const caught = max(lit, beat.mul(0.8)).toVar() as any;
    const force = max(lit.mul(strength), beat.mul(0.9)).toVar() as any;
    const folds = slow.a.mul(0.62).add(fast.r.mul(0.38)).add(exp(h.div(-13)).mul(fire.foot.mul(0.15).add(0.05))).sub(up.mul(0.105)).add(torn.x.sub(0.5).mul(0.55)).toVar() as any;
    const open = smoothstep(0.54, 0.612, folds).mul(caught).toVar() as any;
    const behind = smoothstep(3, 8, inside).toVar() as any;
    //  The heart writhes: it is no pillar.
    const writhes = vec2(sin(h.mul(0.13).sub(seconds.mul(2.1))), cos(h.mul(0.097).sub(seconds.mul(1.6)))).mul(radius).mul(0.3) as any;
    const out = length(arm.sub(writhes)).div(radius) as any;
    const heat = exp(out.mul(out).mul(-3.7)).mul(mix(1.08, 0.34, smoothstep(0, 0.55, up))).add(fast.a.sub(0.5).mul(0.7)).toVar() as any;
    const light = mix(mix(vec3(0.012, 0.0009, 0), vec3(0.15, 0.03, 0.0012), smoothstep(0.08, 0.5, heat)), vec3(0.7, 0.33, 0.062), smoothstep(0.58, 1, heat)).mul(behind).mul(force).mul(float(10).div(radius)).mul(mix(float(1), smoothstep(0.36, 0.62, torn.y).mul(1.9).add(0.12), high)) as any;
    //  The wall round it stays dark: the heat is in the heart, and a red rim shows where the wall opens.
    const ember = vec3(0.16, 0.02, 0.001).mul(mix(1, 0.3, up)).mul(force).mul(smoothstep(3, 10, inside).mul(0.12).add(smoothstep(0.515, 0.6, folds).mul(0.95))) as any;
    return { open, deep: behind.mul(caught), light, ember, smoke: smoothstep(0.42, 0.66, fast.r).add(smoothstep(0.44, 0.6, torn.x).mul(high).mul(1.6)) as any };
}

/** Whether a storm glows at all: `burns` is 1 for the one that does. */
export const isGlowing = (burns: any): any => burns.mul(fire.heat.add(fire.pulse)).greaterThan(0.001);
/** The dust at its foot, 0 to 1 of it: it parts before the heart, `beside` metres past the middle, and stands whole to both sides. */
export const thinDust = (burns: any, beside: any, wide: any): any =>
    burns.mul(max(fire.heat, fire.foot.mul(0.9))).mul(smoothstep(wide.mul(1.9), wide.mul(0.6), beside)).mul(-0.86).add(1);
/** And how that dust is lit, from its middle outwards, `h` metres up and `inside` the wall's face, below 0 before it. */
export const lightDust = (dust: any, h: any, inside: any): any =>
    vec3(0.62, 0.125, 0.003).mul(exp(h.div(-22))).mul(smoothstep(0, 0.6, dust)).mul(exp(min(inside, 0).div(11))).mul(max(fire.heat, fire.pulse.mul(0.7)));
