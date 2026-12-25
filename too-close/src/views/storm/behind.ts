import { cameraPosition, cameraProjectionMatrix, cameraViewMatrix, dot, float, Fn, length, max, select, smoothstep, vec2, vec4 } from "three/tsl";
import { atmosphere } from "../sky";
import { rings } from "./ring";

//  What is drawn after the funnel's veil, which writes no depth, would lie on top of it from behind and from inside.

/** Metres past a funnel's middle, as the eye looks: where it starts to take an effect, and where it has it whole. */
const [starts, ends] = [-6, 10];

/** The share of an effect at `place` that the storms leave, 1 for all: less by as much funnel as the picture has there,
 *  once the place is past the middle of one of the two nearest. Made to be worked out at the corners. */
export const readBefore = /*@__PURE__*/ Fn(([place]: [any]) => {
    const to = place.xz.sub(cameraPosition.xz).toVar() as any;
    const far = max(length(to), 0.01).toVar() as any;
    const way = to.div(far).toVar() as any;
    const behind = rings
        .map(({ foot }) => {
            const middle = vec2(foot.x, foot.y).sub(cameraPosition.xz) as any;
            const along = dot(middle, way) as any;
            const off = middle.x.mul(way.y).sub(middle.y.mul(way.x)).abs() as any;
            return smoothstep(starts, ends, far.sub(along)).mul(smoothstep(0, 4, along)).mul(smoothstep(60, 40, off)).mul(foot.z.clamp(0, 1)) as any;
        })
        .reduce((a, b) => max(a, b));
    const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(place, 1))).toVar() as any;
    const at = clip.xy.div(max(clip.w, 0.01)).mul(vec2(0.5, -0.5)).add(0.5) as any;
    const much = (atmosphere.picture.sample(at) as any).level(0).a as any;
    return float(1).sub(behind.mul(select(clip.w.greaterThan(0), much, float(0)))) as any;
});
