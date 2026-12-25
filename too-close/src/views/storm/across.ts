import { Vector4 } from "three";
import { clamp, dot, length, max, smoothstep, uniform, vec2 } from "three/tsl";
import { canBeMany } from "./storms";

//  What flies round two storms as they join goes round both of them, across the gap and back.

/** The middle between the two feet, xz, and the way from there to one of them, zw; and how much of what flies takes both. */
export const across = { pair: uniform(new Vector4(0, 0, 1, 0)) as any, much: uniform(0) as any };

/** Where a thing at `angle` round `foot` is taken to by the other, from there, xz. */
export const readAcross = (foot: any, angle: any): any => {
    if (!canBeMany) return vec2(0, 0);
    const { pair, much } = across;
    const over = pair.xy.sub(foot) as any;
    const share = dot(angle, pair.zw.div(max(length(pair.zw), 1))) as any;
    return over.add(pair.zw.mul(clamp(share.mul(1.7), -1, 1))).mul(much).mul(smoothstep(90, 60, length(over)));
};
