import { HalfFloatType, NearestFilter, RenderTarget, Texture, Vector2 } from "three/webgpu";
import { abs, float, floor, Fn, fract, If, length, max, min, mix, mod, property, renderGroup, screenUV, select, smoothstep, texture, uniform, vec2, vec4 } from "three/tsl";

//  Every second dot of the storm's picture is worked out a frame, as on the dark fields of a board of chess, and the next frame the
//  light ones. They lie side by side in a picture half as wide, and a second pass, which costs next to nothing, makes it whole.

/** Dots of the whole picture. */
export const laceSize = uniform(new Vector2(960, 540)).setGroup(renderGroup) as any;
/** Which of the two halves this frame is, 0 or 1. */
export const laceTurn = uniform(0).setGroup(renderGroup) as any;
/** How much the storm's light changed since the last frame, 0 to 1: what a dot showed in another light says little of it now. */
export const laceFresh = uniform(0).setGroup(renderGroup) as any;
/** What a dot says of its past: x and y lead to where it stood in the last picture, z is how much of that it keeps, and w is 1 where
 *  there is a past at all. */
export const laceWay = property("vec4", "laceWay") as any;
/** The middle of the dot in the whole picture for which one in the half picture stands: one over on every other line. */
export const readPlace = (spot: any, turn: any = laceTurn) => {
    const line = floor(spot.y) as any;
    return vec2(floor(spot.x).mul(2).add((mod as any)(line.add(turn), 2)).add(0.5), line.add(0.5)) as any;
};
/** 1 where a dot of the whole picture is one of this frame's. */
export const isWorkedOut = (dot: any, turn: any = laceTurn) => abs((mod as any)(dot.x, 2).sub((mod as any)(dot.y.add(turn), 2))).lessThan(0.5) as any;
/** The grain that hides the steps, 0 to 1. It goes along the board's own diagonals, or among the dots of one frame it would stand in
 *  rows, and any few dots side by side have it spread evenly. */
export const readGrain = (place: any, frame: any, turn: any = laceTurn) => {
    const [along, across] = [floor(place.x.add(place.y).mul(0.5)), floor(place.x.sub(place.y).mul(0.5))] as any[];
    return fract(along.mul(0.7548777).add(across.mul(0.5698403)).add(floor(frame.mul(0.5)).mul(0.618034)).add(turn.mul(0.5))) as any;
};

const colors = texture(new Texture());
const ways = texture(new Texture());
export const makeLaceTarget = () => new RenderTarget(480, 540, { count: 2, type: HalfFloatType, depthBuffer: false, magFilter: NearestFilter, minFilter: NearestFilter });
export const setLaceTarget = (target: RenderTarget) => {
    colors.value = target.textures[0]!;
    ways.value = target.textures[1]!;
};

/** The whole picture. A dot that was worked out is mixed with its past, as ever. One that waits is its own past, moved on with its four
 *  neighbors and changed by as much as they changed in this frame: so it keeps its detail, and gets neither darker nor late. It leans on
 *  their mean a little, or the two halves stand out as a weave where soft clouds are lit, and all the way as lightning changes the
 *  light. Where one of them has no past, as after a cut, it is their mean. */
export const makeWhole = (history: any) => () => (Fn(() => {
    const dot = floor(screenUV.mul(laceSize)).toVar() as any;
    const readPast = (spot: any, other: any) => {
        const past = history.sample(spot).level(0).toVar() as any;
        //  One bad number would live in the history for good.
        return select(past.r.greaterThanEqual(0).and(past.r.lessThan(1000)), past, other).toVar() as any;
    };
    const readAt = (x: number, y: number) => {
        //  Past the border it is the one on the other side of the dot: that one was worked out too.
        const last = laceSize.sub(1);
        const at = last.sub(abs(last.sub(abs(dot.add(vec2(x, y)))))) as any;
        const spot = vec2(floor(at.x.div(2)).add(0.5).div(laceSize.x.div(2)), at.y.add(0.5).div(laceSize.y));
        const now = (colors.sample(spot) as any).level(0).toVar() as any;
        const way = (ways.sample(spot) as any).level(0).toVar() as any;
        return { now, way, spot: at.add(0.5).div(laceSize) as any };
    };
    /** What a dot of this frame shows: its look, and as much of its past as it keeps. */
    const mixIn = ({ now, way }: { now: any; way: any }, past: any) => {
        //  In a fast swing the past of a dot by the funnel's edge can be the funnel where now there is sky: such a past is let go, or
        //  the edge leaves steps behind it.
        const isStale = smoothstep(0.12, 0.45, abs(past.w.sub(now.w))).mul(smoothstep(3, 12, length(way.xy.mul(vec2(960, 540))))) as any;
        return mix(now, past, way.z.mul(float(1).sub(isStale))) as any;
    };
    const whole = vec4(0).toVar() as any;
    If(isWorkedOut(dot), () => {
        const mine = readAt(0, 0);
        const round = ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([x, y]) => readAt(x, y).now).reduce((a: any, b: any) => a.add(b)).mul(0.25).toVar() as any;
        //  With no past it is one look, all grain: the mean with the four next to it shows none. In a new light it is nearly that. The
        //  funnel keeps its streaks, and soft sky gives some of its grain away.
        const openSky = smoothstep(0.05, 0.4, mine.now.w).oneMinus() as any;
        mine.now.assign(mix(mine.now, round, select(mine.way.w.lessThan(0.5), float(0.8), max(openSky.mul(0.4), laceFresh.mul(0.8)))));
        whole.assign(mixIn(mine, readPast(mine.spot.add(mine.way.xy), mine.now)));
    }).Else(() => {
        const near = ([[-1, 0], [1, 0], [0, -1], [0, 1]] as const).map(([x, y]) => readAt(x, y));
        const all = (read: (one: (typeof near)[number]) => any, join: (a: any, b: any) => any) => near.map(read).reduce((a, b) => join(a, b));
        const mean = all((one) => one.now, (a, b) => a.add(b)).mul(0.25).toVar();
        whole.assign(mean);
        If(all((one) => one.way.w, min).greaterThan(0.5), () => {
            const pasts = near.map(({ spot, way, now }) => readPast(spot.add(way.xy), now));
            const shown = near.map((one, n) => mixIn(one, pasts[n]).toVar());
            const past = readPast(screenUV.add(all((one) => one.way.xy, (a, b) => a.add(b)).mul(0.25)), mean);
            const change = shown.map((one, n) => one.sub(pasts[n])).reduce((a, b) => a.add(b)).mul(0.25);
            const level = shown.reduce((a: any, b: any) => a.add(b)).mul(0.25).toVar() as any;
            const lean = max(mix(float(0.2), float(0.1), smoothstep(0.05, 0.4, level.w)), laceFresh) as any;
            //  Any light, but a funnel's share of one at the most: over it, it would take light from what stands behind.
            whole.assign(min(max(mix(past.add(change), level, lean), 0), vec4(60000, 60000, 60000, 1)));
        });
    });
    return whole;
}) as any)();
