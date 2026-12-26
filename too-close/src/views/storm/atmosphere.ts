import {
    Color,
    HalfFloatType,
    LinearFilter,
    Matrix4,
    NodeMaterial,
    PerspectiveCamera,
    QuadMesh,
    RenderTarget,
    Scene,
    Vector2,
    Vector3,
    Vector4,
    Texture,
    type WebGPURenderer,
} from "three/webgpu";
import {
    abs,
    atan,
    clamp,
    cos,
    dot,
    exp,
    float,
    Fn,
    fract,
    If,
    length,
    log,
    Loop,
    max,
    min,
    mix,
    normalize,
    pow,
    screenCoordinate,
    sin,
    smoothstep,
    sqrt,
    texture,
    texture3D,
    renderGroup,
    uniform,
    screenUV,
    select,
    vec2,
    vec3,
    vec4,
    positionGeometry,
    Break,
    int,
    outputStruct,
    uniformArray,
} from "three/tsl";
import { filmStorm, forFilm, isFilm } from "../film";
import { readHeightNode } from "../land/heightNodes";
import { around, fire } from "./fire";
import { isGlowing, lightDust, readGlow, thinDust } from "./glow";
import { isGoneAt, isOneAt, joints, pairs, readRun } from "./join";
import { laceFresh, laceSize, laceTurn, laceWay, makeLaceTarget, makeWhole, readGrain, readPlace, setLaceTarget } from "./lace";
import { readRedNoise, readStormNoise } from "./noise";
import { areMany, detailOf, mostStorms, storms } from "./storms";

//  The sky, the cloud ceiling and the funnel as one ray-marched volume,
//  drawn at part of the screen's size before the scene. The sky dome and a
//  card at the funnel's own depth then sample the picture, so a barn before
//  the funnel hides it sharply and one behind it is hidden.

export const stormUniforms = {
    eye: uniform(new Vector3()).setGroup(renderGroup),
    /** Turns a clip-space point into a world direction. */
    unproject: uniform(new Matrix4()).setGroup(renderGroup),
    seconds: uniform(0).setGroup(renderGroup),
    /** The funnel's foot: x, z, and how grown it is, 0 to 1. */
    foot: uniform(new Vector3(0, 0, 1)).setGroup(renderGroup),
    /** The top's offset from the foot. */
    lean: uniform(new Vector2()).setGroup(renderGroup),
    /** Toward the low sun. */
    sun: uniform(new Vector3(-0.5, 0.125, -0.86).normalize()).setGroup(renderGroup),
    /** Lightning: where, xz, how bright, and its height's share. */
    flash: uniform(new Vector4(0, 0, 0, 0)).setGroup(renderGroup),
    frame: uniform(0).setGroup(renderGroup),
    /** The last frame's world to clip, for the history. */
    before: uniform(new Matrix4()).setGroup(renderGroup),
    /** How far the funnel went since the last frame, xz. */
    moved: uniform(new Vector2()).setGroup(renderGroup),
    /** How far round the funnel turned since the last frame, radians. */
    turned: uniform(0).setGroup(renderGroup),
    /** The land's height about the camera. */
    ground: uniform(0).setGroup(renderGroup),
    /** How much of the history a frame keeps. */
    keep: uniform(0).setGroup(renderGroup),
    /** The same for the funnel's own part, less of it from close by. */
    keepNear: uniform(0).setGroup(renderGroup),
    sunColor: uniform(new Color(1.0, 0.68, 0.3)).setGroup(renderGroup),
    /** What is left of the day's light, by its color: a storm that burns takes most of it (fire.ts). */
    dusk: uniform(new Vector3(1, 1, 1)).setGroup(renderGroup),
    /** How thick the torn vapor off the wall's face is, a metre of it. */
    veil: uniform(0.045).setGroup(renderGroup),
    /** How strong the full-size detail over the funnel's face is, 0 to 1. */
    crisp: uniform(1).setGroup(renderGroup),
};

/** Metres up where the funnel meets the cloud. */
export const cloudBase = 118;

const tau = Math.PI * 2;
const u = stormUniforms;

/** The strip of light under the cloud and the dark over it. */
const makeSkyBehind = (hasDisc: boolean) => Fn(([rd]: [any]) => {
    const up = rd.y;
    const flat = normalize(vec2(rd.x, rd.z).add(1e-5));
    const sunFlat = normalize(vec2(u.sun.x, u.sun.z));
    const toward = dot(flat, sunFlat).mul(0.5).add(0.5);
    const near = pow(toward, float(5));
    //  A band of clear air over the horizon, hot on the sun's side.
    const low = exp(max(up, 0).mul(-2.7));
    const cold = vec3(0.044, 0.064, 0.092);
    //  Slate away from the sun, mauve beside it, and fire only at it: the
    //  warm is worth something where most of the sky is cold.
    const strip = mix(
        mix(mix(vec3(0.24, 0.31, 0.38), vec3(0.52, 0.4, 0.49), smoothstep(0.3, 0.76, toward)), vec3(1.05, 0.5, 0.31), smoothstep(0.74, 0.97, toward)),
        vec3(2.05, 0.98, 0.36),
        near.mul(near).mul(0.4).add(near.mul(0.6)),
    );
    const sky = mix(cold, strip, low.mul(mix(float(0.85), float(1), toward)));
    const disc = pow(max(dot(rd, u.sun), 0), 1500).mul(16);
    const halo = pow(max(dot(rd, u.sun), 0), 22).mul(0.6);
    return sky.add(vec3(1.0, 0.62, 0.26).mul(hasDisc ? disc.add(halo) : halo)).mul(u.dusk);
});
export const skyBehind = /*@__PURE__*/ makeSkyBehind(true);
/** Without the sun's own disc, which is too small for a net's corners to hold. */
export const skyBroad = /*@__PURE__*/ makeSkyBehind(false);

/** The open sky past the storm: the strip, with banks of broken cloud whose
 *  sun side burns. Only the sky's picture draws it, never the air. */
const makeOpenSky = (isBare: boolean) => Fn(([rd]: [any]) => {
    const said = skyBehind(rd).toVar() as any;
    //  No bank hangs under the horizon, so there nothing is looked for.
    If(rd.y.greaterThan(0), () => {
        const noise = isBare ? readStormNoise() : readRedNoise();
        const up = max(rd.y, 0);
        const flat = normalize(vec2(rd.x, rd.z).add(1e-5));
        const sunFlat = normalize(vec2(u.sun.x, u.sun.z));
        const toward = dot(flat, sunFlat).mul(0.5).add(0.5);
        //  Banks that keep their round shape down to the horizon, where a flat
        //  deck would be drawn out into smears.
        const plane = vec2(rd.x, rd.z).div(up.mul(0.62).add(0.44)).mul(1.25);
        const t = u.seconds;
        //  Wind has pulled the banks about, so no edge runs straight.
        const pull = (isBare ? vec4(0.5) : texture3D(readStormNoise(), vec3(plane.x.mul(0.31), t.mul(0.0015).add(0.55), plane.y.mul(0.31)), 0)) as any;
        const spot = plane.add(vec2(pull.r, pull.a).sub(0.5).mul(0.16)).toVar();
        const bank = (at: any) =>
            texture3D(noise, vec3(at.x.mul(0.17), t.mul(0.0012).add(up.mul(0.35)), at.y.mul(0.17)), 0).r.mul(0.62)
                .add(texture3D(noise, vec3(at.x.mul(0.46), t.mul(0.002).add(0.4), at.y.mul(0.46)), 0).r.mul(0.38));
        const puff = (at: any) =>
            texture3D(noise, vec3(at.x.mul(1.25), t.mul(0.003).add(0.7), at.y.mul(1.25)), 0).r.mul(0.5)
                .add(texture3D(noise, vec3(at.x.mul(2.9), t.mul(0.004).add(0.2), at.y.mul(2.9)), 0).r.mul(0.32))
                .add(texture3D(noise, vec3(at.x.mul(6.7), t.mul(0.005).add(0.9), at.y.mul(6.7)), 0).r.mul(0.18));
        const big = bank(spot).toVar();
        const small = (isBare ? texture3D(noise, vec3(spot.x.mul(1.9), t.mul(0.003).add(0.7), spot.y.mul(1.9)), 0).r : puff(spot)).toVar();
        const here = big.add(small.sub(0.5).mul(0.34)).toVar();
        //  Lit on the side that faces the sun, the bank and each puff on it.
        //  Broken only where the sun gets in. Away from it the storm has shut the
        //  sky: one heavy lid, with a pale line of air left under it.
        const shut = smoothstep(0.86, 0.42, toward).toVar() as any;
        const open = shut.mul(0.2) as any;
        const cover = smoothstep(float(0.4).sub(open), float(0.465).sub(open.mul(0.55)), here).mul(mix(smoothstep(0.01, 0.06, up), smoothstep(0.035, 0.16, up.add(small.sub(0.5).mul(0.12))), shut)).toVar() as any;
        const readLit = () => clamp(big.sub(bank(spot.add(sunFlat.mul(0.24)))).mul(5.5).add(isBare ? small.sub(0.5) : small.sub(puff(spot.add(sunFlat.mul(0.055)))).mul(2.6)).add(0.34), 0, 1);
        const lit = (isBare ? readLit() : float(0).toVar()) as any;
        if (!isBare)
            If(cover.greaterThan(0), () => {
                lit.assign(readLit());
            });
        const shade = mix(vec3(0.034, 0.05, 0.07), vec3(0.19, 0.095, 0.1), smoothstep(0.45, 0.97, toward));
        const fire = mix(vec3(0.115, 0.135, 0.165), vec3(2.4, 1.05, 0.38), smoothstep(0.5, 0.96, toward));
        said.assign(mix(said, mix(shade, fire, lit.mul(lit)).mul(u.dusk), cover.mul(mix(float(0.9), float(0.97), shut))));
    });
    return said;
});

/** Which storm is meant: its foot (x, z, grown), its top's offset, and with more than one, what sets
 *  its sway and its streaks apart, its own dust (w its share), and how finely it is drawn, 0 to 1. */
export interface Spot {
    foot: any;
    lean: any;
    own?: any;
    dust?: any;
    detail?: any;
    /** Whether it is the one that burns, 0 or 1. */
    burns?: any;
    /** How many times it has grown by a joining, 0 to 2 and between (royale/fire.ts). */
    growth?: any;
    /** What a joining does to it (join.ts). */
    bend?: any;
    wrap?: any;
    late?: any;
}
export const mainSpot: Spot = { foot: u.foot, lean: u.lean };

//  The storms of a round with more than one, the nearest to the eye first: x, z, how grown, its own
//  number; the lean and how far it went since the last picture; its dust; and its detail.
const makeList = () => Array.from({ length: mostStorms }, () => new Vector4());
const [spotList, leanList, dustList, fineList] = [makeList(), makeList(), makeList(), makeList()];
//  Six to a storm in one, a program has room for few lists: its bend, its wrap and its dust now, then how its trunk stood in the last picture.
const perJoint = 6;
const jointList = Array.from({ length: perJoint }, makeList).flat();
const nodesOf = (list: Vector4[]) => (uniformArray(list, "vec4") as any).setGroup(renderGroup);
const [spotNodes, leanNodes, dustNodes, fineNodes] = [nodesOf(spotList), nodesOf(leanList), nodesOf(dustList), nodesOf(fineList)];
const jointNodes = nodesOf(jointList);
const stormCount = uniform(1, "int").setGroup(renderGroup);
const readSpot = (index: any): Spot & { moved: any } => {
    const [at, lean, dust, fine] = [spotNodes, leanNodes, dustNodes, fineNodes].map((nodes) => nodes.element(index).toVar()) as any[];
    const [bend, wrap, late] = [0, 1, 2].map((part) => jointNodes.element((index as any).mul(int(perJoint)).add(int(part))).toVar()) as any[];
    return { foot: at.xyz, own: at.w, lean: lean.xy, moved: lean.zw, dust, detail: fine.x, burns: fine.y, growth: fine.z, bend, wrap, late };
};
/** The same storm as it stood in the last picture. */
const readStood = (index: any, now: Spot): Spot => {
    const [bend, wrap, stands] = [3, 4, 5].map((part) => jointNodes.element((index as any).mul(int(perJoint)).add(int(part))).toVar()) as any[];
    return { ...now, foot: vec3(stands.z, stands.w, now.foot.z), lean: stands.xy, growth: wrap.w, bend, wrap };
};
/** Where the foot of the one that burns stands, xz, and how far its top leans from there. */
export const burning = uniform(new Vector4()).setGroup(renderGroup) as any;
/** Whether two of this picture's storms go into one. */
let hasPairNow = false;
const lastAt = new Map<number, Vector2>();
/** Its bend; its wrap, and how grown it was; its lean and its foot. */
const lastStood = new Map<number, Vector4[]>();
const [wrapNow, standsNow] = [new Vector4(), new Vector4()];
const own = { own: 0, x: 0, z: 0, leanX: 0, leanZ: 0, grown: 1, dust: [0, 0, 0, 0] as [number, number, number, number] };
const none = [0, 0, 0, 0] as const;
/** Lays out the storms for this picture, as `eye` sees them, and says how far off the nearest stands. */
function setStorms(eye: Vector3) {
    Object.assign(own, { x: u.foot.value.x, z: u.foot.value.y, grown: u.foot.value.z, leanX: u.lean.value.x, leanZ: u.lean.value.y, dust: storms.dust });
    const seen = [own, ...storms.others]
        .map((storm) => ({ storm, away: Math.hypot(storm.x - eye.x, storm.z - eye.z) + 12 * (joints[storm.own]?.wrap[3] ?? 0) }))
        .sort((a, z) => a.away - z.away)
        .slice(0, mostStorms);
    const aways = seen.map(({ away }) => away);
    const most = Math.max(0, ...storms.others.map(({ own, grown }) => grown * (1 - (joints[own]?.wrap[3] ?? 0))));
    seen.forEach(({ storm }, rank) => {
        const was = lastAt.get(storm.own) ?? new Vector2(storm.x, storm.z);
        const [x, z] = [storm.x - was.x, storm.z - was.y];
        const isJump = Math.abs(x) + Math.abs(z) > 12;
        spotList[rank]!.set(storm.x, storm.z, storm.grown, storm.own);
        leanList[rank]!.set(storm.leanX, storm.leanZ, isJump ? 0 : x, isJump ? 0 : z);
        //  Its own color comes and goes with the others: a storm alone is drawn without.
        dustList[rank]!.set(...storm.dust).w *= most;
        fineList[rank]!.set(detailOf(aways, rank), storm.own === fire.own ? 1 : 0, storms.growth[storm.own] ?? 0, 0);
        const joint = joints[storm.own];
        for (const [part, name] of (["bend", "wrap", "late"] as const).entries()) jointList[rank * perJoint + part]!.fromArray(joint?.[name] ?? none);
        const stood = lastStood.get(storm.own) ?? [new Vector4(), new Vector4(), new Vector4()];
        const now = [jointList[rank * perJoint]!, wrapNow.copy(jointList[rank * perJoint + 1]!).setW(storms.growth[storm.own] ?? 0), standsNow.set(storm.leanX, storm.leanZ, storm.x, storm.z)];
        for (const [part, each] of stood.entries()) {
            jointList[rank * perJoint + 3 + part]!.copy(isJump || !lastStood.has(storm.own) ? now[part]! : each);
            each.copy(now[part]!);
        }
        lastStood.set(storm.own, stood);
        if (storm.own === fire.own) burning.value.set(storm.x, storm.z, storm.leanX, storm.leanZ);
        lastAt.set(storm.own, was.set(storm.x, storm.z));
    });
    stormCount.value = seen.length;
    hasPairNow = false;
    const rankOf = (own: number) => seen.findIndex(({ storm }) => storm.own === own);
    //  Two that go into one are drawn as one cloud, by the one that stays: each holds the other's place in the list and one, and the one that goes holds it below 0.
    for (const { own, into } of pairs) {
        const [host, twin] = [rankOf(into), rankOf(own)];
        if (host < 0 || twin < 0 || fineList[host]!.w !== 0) continue;
        hasPairNow = true;
        fineList[host]!.w = twin + 1;
        fineList[twin]!.w = -host - 1;
    }
    return aways[0]!;
}

const secondsOf = (spot: Spot) => (spot.own ? u.seconds.add(spot.own.mul(7.3)) : u.seconds) as any;
/** Where a trunk that winds round another has its middle at height h, from the middle between the two, xz. */
const readWind = (spot: Spot, h: any) => {
    const angle = spot.bend.w.add(spot.wrap.y.mul(clamp(h.div(100), 0, 1.3))) as any;
    const wide = spot.bend.z.mul(smoothstep(20, 52, h).mul(0.3).add(1)).mul(smoothstep(58, 116, h).mul(-0.85).add(1)) as any;
    return vec2(cos(angle), sin(angle)).mul(wide) as any;
};
/** How much of a trunk is wound at height h: its foot stands where the round has it. */
const readWound = (spot: Spot, h: any) => smoothstep(2, 42, h).mul(spot.wrap.x) as any;
/** The funnel's axis at height h, xz. */
export const makeAxis = (spot: Spot) => Fn(([h]: [any]) => {
    const share = clamp(h.div(cloudBase), 0, 1.4);
    const seconds = secondsOf(spot);
    const readSway = (seconds: any) => vec2(
        sin(h.mul(0.034).add(seconds.mul(0.55))),
        cos(h.mul(0.029).add(seconds.mul(0.47))),
    ).mul(share.mul(5.5)) as any;
    //  One that goes into another comes to sway as that one does.
    const sway = spot.wrap ? mix(readSway(seconds), readSway((u.seconds as any).add(spot.late.y)), spot.wrap.z) : readSway(seconds);
    const plain = vec2(spot.foot.x, spot.foot.y).add(spot.lean.mul(pow(share, 1.35))).add(sway) as any;
    return spot.bend ? plain.add(spot.bend.xy.add(readWind(spot, h)).mul(readWound(spot, h))) : plain;
});
export const readAxis = /*@__PURE__*/ makeAxis(mainSpot);

/** Metres up to which a storm that grew is as wide as ever, so its foot and what the ring says of it stay true, and from
 *  which it is wider by the whole of `wider` for each time. */
const sameTo = 6;
const grownFrom = 30;
const wider = 0.8;
/** How many times wider a storm is at height h for having grown. */
const readWider = (spot: Spot, h: any) => {
    return smoothstep(sameTo, grownFrom, h).mul(spot.growth.mul(1.3).div(spot.growth.mul(0.3).add(1)).mul(wider)).add(1) as any;
};
/** Metres higher that it goes on before the cloud has it, for each time. */
const taller = 15;

/** The funnel's radius at height h. */
export const makeRadius = (spot: Spot) => Fn(([h]: [any]) => {
    const share = clamp(h.div(cloudBase), 0, 1.3);
    const plain = float(8.6)
        .add(share.mul(11))
        .add(pow(share, 2.4).mul(54))
        .mul(mix(float(0.35), float(1), spot.foot.z));
    return (spot.growth ? (plain as any).mul(readWider(spot, h)) : plain) as typeof plain;
});
export const readRadius = /*@__PURE__*/ makeRadius(mainSpot);

/** What `look` says, or `plain`, or between them by `detail`: at 0 the look is not made at all. */
const finer = (detail: any, plain: any, look: () => any) => {
    if (detail === undefined) return look();
    if (detail === 0) return plain;
    const said = plain.toVar();
    If(detail.greaterThan(0.002), () => {
        said.assign(mix(said, look(), detail));
    });
    return said;
};

/** The ring of dust that two storms throw out as they become one. */
const readRing = (spot: Spot, r: any, h: any, roll: any) => {
    const out = spot.late.x as any;
    return exp(readFromRing(out, r, h).negate()).mul(smoothstep(0.32, 0.58, roll)).mul(smoothstep(0, 0.12, out)).mul(pow(out.oneMinus(), 1.4)).mul(2.2);
};
/** How far a place is from the ring's crest: each one makes it thinner by e. Past `ringEnds` nothing of it shows. */
const readFromRing = (out: any, r: any, h: any) => {
    const from = r.sub(out.mul(26).add(18)).div(out.mul(6).add(7)) as any;
    return from.mul(from).add(max(h, 0).div(out.mul(5).add(4.5))) as any;
};
const ringEnds = 7;
/** Metres past its wall that a storm is seen at height h: its shreds, its dust, which goes farther seen from far off, and the
 *  ring of a joining, by how much of that is left. No more than that, or it takes the screen from a storm that stands beside it. */
const readClaim = (spot: Spot, h: any, radius: any) => {
    const far = smoothstep(45, 130, length(spot.foot.xy.sub(vec2(u.eye.x, u.eye.z)))) as any;
    const plain = smoothstep(46, 22, h).mul(far).mul(24).add(30) as any;
    if (!spot.late) return plain;
    const run = spot.late.x as any;
    const thick = smoothstep(0, 0.12, run).mul(pow(run.oneMinus(), 1.4)) as any;
    //  Under a density of about a hundredth nothing of it shows.
    const left = log(max(thick.mul(240), 1)).sub(max(h, 0).div(run.mul(5).add(4.5))).max(0) as any;
    const ring = run.mul(26).add(18).add(run.mul(6).add(7).mul(left.sqrt())).sub(radius) as any;
    return max(plain, ring.mul(smoothstep(0, 1, left)));
};

/** Density of the funnel at p: x its cloud, y its dust, z how deep inside
 *  the wall it is. Bare, half of its eight looks at the noise stand for two. Asked for its `depth` alone, or for the `shade` it throws (x and y), it reads only what that takes. Of a `pair`
 *  the streaks are read all round, since those of one go over into the other's. */
const makeFunnel = (isBare: boolean, spot: Spot = mainSpot, asks: "all" | "pair" | "depth" | "shade" = "all") => Fn(([p]: [any]) => {
    const [readAxis, readRadius] = [makeAxis(spot), makeRadius(spot)];
    /** A look of its own, as far as the storm is drawn finely; `plain` stands for the rest. */
    const lookFiner = (plain: any, look: () => any) => finer(isBare ? 0 : spot.detail, plain, look);
    const noise = isBare ? readStormNoise() : readRedNoise();
    /** The two widest are asked for their green too where storms join. */
    const wide = spot.late ? readStormNoise() : noise;
    const h = p.y;
    //  Read at a level of its own: beside a jittered march the card's guess is
    //  its blurriest, and the wall turns to haze.
    const level = clamp(length(p.sub(u.eye)).div(170), 0, 2);
    const off = vec2(p.x, p.z).sub(readAxis(h)).toVar();
    const r = length(off).toVar();
    const angle = atan(off.y, off.x).div(tau);
    //  What is on its face goes out with it as it grows, or it would change where it stands.
    const out = (spot.growth ? r.div(readWider(spot, h)).toVar() : r) as any;
    const t = secondsOf(spot);
    const radius = readRadius(h);
    const rough = mix(float(4.2), float(38), pow(clamp(h.div(cloudBase), 0, 1), 1.7)).toVar() as any;
    //  At the foot it flares into a collar of torn earth, all lumps.
    const collar = exp(max(h, 0).div(-6.8)).mul(spot.foot.z).toVar();
    //  The wider it gets the more of it is only vapor, until the cloud above
    //  and the funnel are one.
    const high = smoothstep(46, cloudBase, h).toVar() as any;
    //  From far off it stands in a wide low bank of what it tears up. Beside
    //  it that bank would hide the cars, so it thins as the eye comes near.
    const far = smoothstep(45, 130, length(vec2(spot.foot.x, spot.foot.y).sub(vec2(u.eye.x, u.eye.z)))) as any;
    //  Where there can be dust, and where there can be wall or a shred of it: elsewhere no look at the noise would show.
    const isNearFoot = r.lessThan(float(27).add(far.mul(20)).add(mix(float(13), float(23), far)).add(h.mul(0.3))) as any;
    //  The ring that a joining throws out goes farther than the rest, while it lasts.
    const hasRing = spot.late ? (spot.late.x.greaterThan(0).and(spot.late.x.lessThan(1)).and(readFromRing(spot.late.x, r, h).lessThan(ringEnds)) as any) : undefined;
    const isDusty = h.lessThan(mix(float(30), float(46), far)).and(hasRing ? isNearFoot.or(hasRing) : isNearFoot) as any;
    /** Metres that it has drawn back inside the other. */
    const back = spot.late ? (spot.wrap.w.mul(rough.add(radius).add(24)).toVar() as any) : float(0);
    const isWall = radius.sub(r).sub(back).add(collar.mul(8.5)).add(rough.add(collar.mul(13)).mul(1.5)).greaterThan(mix(float(-5), float(-40), high)) as any;
    /** A look where `is` holds, and the noise's middle elsewhere. */
    const lookIf = (is: any, look: () => any) => {
        if (!is) return look();
        const said = vec4(0.5).toVar();
        If(is, () => {
            said.assign(look());
        });
        return said as any;
    };
    //  The skirt: dust thrown out at the foot, thick low down, in curls.
    const roll = asks === "depth" ? (float(0.5) as any) : lookIf(isBare ? undefined : isDusty, () => {
        const curl = texture3D(
            noise,
            vec3(angle.mul(4).sub(t.mul(0.8)).add(r.div(60)), h.div(38).sub(t.mul(0.22)), r.div(42).sub(t.mul(0.1))),
            level,
        );
        const curl2 = lookFiner(curl, () => texture3D(
            noise,
            vec3(angle.mul(9).sub(t.mul(1.7)).add(r.div(21)), h.div(15).sub(t.mul(0.6)), r.div(16).sub(t.mul(0.25))),
            level,
        ));
        return vec4(curl.r.mul(0.58).add(curl2.r.mul(0.42))) as any;
    }).x.toVar();
    const reach = float(27).add(far.mul(20)).add(roll.sub(0.5).mul(mix(float(26), float(46), far))).add(h.mul(0.3));
    /** Whether there is a grain of dust here for the wall's streaks to color. */
    const hasDust = isDusty.and(roll.greaterThan(0.3)).and(hasRing ? r.lessThan(reach).or(hasRing) : r.lessThan(reach)) as any;
    const showsAt = asks === "all" ? isWall.or(hasDust) : asks === "shade" ? isWall : isWall.or(isDusty);
    //  Ropes of its cloud go from one storm that joins over to the other: `over` leads there, and `along` is how far that way a place is.
    const over = spot.late ? (mix(spot.bend.xy.mul(2), readWind(spot, h).mul(-2), readWound(spot, h)).toVar() as any) : undefined;
    const wayLong = over ? (max(length(over), 1).toVar() as any) : undefined;
    const along = over ? (dot(off, over).div(wayLong).toVar() as any) : undefined;
    const hasRopes = over ? (spot.late.z.greaterThan(0.01).and(h.greaterThan(6)).and(h.lessThan(105)).and(along.greaterThan(-6)).and(along.lessThan(wayLong.mul(0.75).add(6))) as any) : undefined;
    const looksAt = (isBare ? undefined : hasRopes ? showsAt.or(hasRopes) : showsAt) as any;
    //  Two shells of streaks that climb as they turn, the fine one faster.
    const climb = h.div(110);
    const [a, b, c, e] = [vec4(0.5).toVar(), vec4(0.5).toVar(), vec4(0.5).toVar(), vec4(0.5).toVar()] as any[];
    const readWall = () => {
        a.assign(texture3D(wide, vec3(angle.mul(2).add(climb.mul(2.9)).sub(t.mul(0.42)), climb.sub(t.mul(0.05)), out.div(95)), level));
        b.assign(texture3D(wide, vec3(angle.mul(5).add(climb.mul(7.2)).sub(t.mul(1.35)), climb.mul(2.1).sub(t.mul(0.16)), out.div(48)), level));
        c.assign(texture3D(noise, vec3(angle.mul(11).add(climb.mul(15.7)).sub(t.mul(2.6)), climb.mul(5).sub(t.mul(0.4)), out.div(24)), level));
        //  The finest one is what a driver beside it sees move.
        e.assign(lookFiner(c, () => texture3D(noise, vec3(angle.mul(17).add(climb.mul(24)).sub(t.mul(4.4)), climb.mul(13).sub(t.mul(1.1)), out.div(13)), level)));
    };
    if (looksAt) If(looksAt, readWall);
    else readWall();
    const ragged = a.r.sub(0.5).mul(1.3).add(b.r.sub(0.5).mul(0.75)).add(c.r.sub(0.5).mul(0.5)).add(e.r.sub(0.5).mul(0.42));
    //  A storm that comes hangs from the cloud first, a rope with a ragged end that reaches down, and goes the same way.
    const hangs = spot.own ? (smoothstep(-14, 26, h.sub(mix(float(190), float(-70), spot.foot.z)).add(b.r.sub(0.5).mul(34))).toVar() as any) : undefined;
    let thick = radius.sub(r).add(collar.mul(8.5)).add(ragged.mul(rough.add(collar.mul(13)))) as any;
    if (spot.late) {
        //  Once it stands in the other it draws back within that one's wall, where nobody sees it go.
        thick = thick.sub(back);
        //  Ropes of its cloud that the other draws across: they hang low from it, climb as they go over, and tear.
        thick = thick.toVar();
        If(hasRopes, () => {
            const far = wayLong;
            const way = over.div(far) as any;
            const aside = off.x.mul(way.y).sub(off.y.mul(way.x)) as any;
            const gone = clamp(along.div(far), 0, 1) as any;
            //  Each at a height and to a side of its own, bent round the way the storm turns.
            const wave = b.g.sub(0.5).mul(9).add(a.g.sub(0.5).mul(12)) as any;
            const rope = cos(h.sub(gone.mul(24)).add(wave).sub(t.mul(3)).mul(tau / 25)) as any;
            const side = aside.sub(sin(h.mul(0.21).add(t.mul(0.8))).mul(8)).add(sin(gone.mul(Math.PI)).mul(11)).abs() as any;
            const strand = rope.mul(7).sub(1.5).sub(side.mul(0.42)).add(ragged.mul(7)).sub(gone.sub(0.5).abs().mul(2).oneMinus().mul(7)).add(b.r.add(c.r).sub(1).mul(16)) as any;
            const reach = smoothstep(-6, 4, along).mul(smoothstep(far.mul(0.75).add(6), far.mul(0.5), along)) as any;
            thick.assign(max(thick, mix(float(-30), strand, reach.mul(spot.late.z))));
        });
    }
    const depth = hangs ? thick.sub(hangs.oneMinus().mul(radius.mul(1.1).add(6))) : thick;
    if (asks === "depth") return vec4(0, 0, depth, 0) as any;
    //  Down where the cars are its face is a wall. Higher up it frays: thin
    //  first, in the strands of the finest streaks, and solid only well in.
    const fray = clamp(h.sub(26).div(60), 0, 1).toVar();
    //  Looked at however lean the storm is: they set where its top ends, which shows from far off.
    //  Low down nothing of them shows.
    const lumps = (isBare ? a : lookIf(h.greaterThan(16), () => texture3D(noise, vec3(p.x.div(95), h.div(80).sub(t.mul(0.03)), p.z.div(95)), 0))).r as any;
    //  The cloud's belly hangs round it: over that the funnel is gone, in
    //  lumps, and the cloud goes on in its color.
    const melt = smoothstep(128, 52, (spot.growth ? h.sub(spot.growth.mul(taller)) : h).add(lumps.sub(0.5).mul(70))).toVar() as any;
    //  Where it tears the ground it is no wall: it boils out into its dust.
    const inside = smoothstep(mix(float(-0.4), float(-3), fray).sub(high.mul(12)).sub(collar.mul(1.5)), mix(float(2.6), float(8), fray).add(high.mul(44)).add(collar.mul(13)), depth);
    const cloud = mix(inside, inside.mul(inside).mul(smoothstep(0.36, 0.6, mix(c.r.mul(0.4).add(e.r.mul(0.6)), float(1), inside))), fray).mul(smoothstep(-3, 0.5, h));
    //  Vapor torn off the face, so its edge frays out and is no cut line.
    const veil = smoothstep(mix(float(-5), float(-40), high), -0.5, depth)
        .mul(smoothstep(0.46, 0.64, mix(c.r.mul(0.45).add(e.r.mul(0.55)), b.r.mul(0.6).add(c.r.mul(0.4)), high)))
        .mul(smoothstep(2, 14, h))
        .mul(u.veil);
    const dust = smoothstep(reach, reach.sub(17), r)
        .mul(mix(float(1.25), float(2.4), far))
        .mul(exp(h.div(mix(float(-4.6), float(-11), far)).mul(mix(float(1.8), float(0.7), roll))))
        .mul(smoothstep(0.3, 0.56, roll))
        .mul(smoothstep(46, 22, h))
        .mul(isBare ? 1 : select(isDusty, float(1), float(0)))
        .mul(spot.own ? smoothstep(0.55, 1, spot.foot.z) : spot.foot.z)
        .mul(spot.late ? spot.late.w.mul(0.8).add(1).mul(spot.wrap.w.oneMinus()) : 1)
        .add(spot.late ? readRing(spot, r, h, roll) : 0) as any;
    //  The streaks' own light and dark, which the eye reads the turn by.
    //  Up in the cloud they part into lumps, or they would ring it like a bowl.
    const wound = a.r.mul(0.42).add(b.r.mul(0.34)).add(c.r.mul(0.14)).add(e.r.mul(0.1)) as any;
    const streak = smoothstep(0.38, 0.62, mix(wound, lumps, smoothstep(40, 100, h).mul(0.7)));
    return (vec4 as any)(hangs ? cloud.add(veil).mul(melt).mul(smoothstep(0, 0.4, hangs)) : cloud.add(veil).mul(melt), dust, depth, streak);
});

/** Density of the ceiling at p. */
const makeCeiling = (isBare: boolean, spot: Spot = mainSpot) => Fn(([p]: [any]) => {
    const readAxis = makeAxis(spot);
    const noise = isBare ? readStormNoise() : readRedNoise();
    const t = u.seconds;
    const off = vec2(p.x, p.z).sub(readAxis(float(cloudBase))).toVar();
    const r = length(off).toVar();
    //  The ceiling turns with the funnel, slower farther out: a twist that
    //  falls off with the distance, plus the whole deck's slow turn.
    const twist = float(520).div(r.add(190)).add(t.mul(0.028));
    const c = cos(twist);
    const s = sin(twist);
    const turned = vec2(off.x.mul(c).sub(off.y.mul(s)), off.x.mul(s).add(off.y.mul(c)));
    const q = vec3(turned.x.div(560), p.y.div(330), turned.y.div(560));
    //  The wall cloud: the deck hangs lower round the funnel, in a step.
    const wall = smoothstep(210, 60, r).mul(58);
    //  It never parts right round the funnel, whose top would show there.
    const top = smoothstep(170, 70, r).mul(smoothstep(cloudBase - 62, cloudBase - 18, p.y)).mul(1.1).toVar() as any;
    /** How far into the deck p is, but for its finest lumps, by its two wide ones. */
    const readDeep = (big: any, lump: any, tornBig: any, tornLump: any) => {
        //  One storm's base, not a ceiling: past its ragged rim the sky is open,
        //  so the funnel stands dark on light.
        const rim = r.add(tornBig.sub(0.5).mul(330)).add(tornLump.sub(0.5).mul(150));
        const base = float(cloudBase + 38)
            .sub(wall)
            .add(smoothstep(330, 560, rim).mul(260))
            .sub(big.sub(0.42).mul(135))
            .sub(lump.sub(0.45).mul(74));
        return p.y.sub(base).div(26).add(top) as any;
    };
    const readLump = () => (texture3D(noise, q.mul(2.3).add(vec3(0.31, t.mul(0.003), 0.17))) as any).r;
    const [most, least] = [0.45 * 1.15, 0.55 * 1.15];
    if (isBare) {
        const [big, lump] = [(texture3D(noise, q) as any).r, readLump()];
        return clamp(readDeep(big, lump, big, lump).add(lump.sub(0.55).mul(1.15)), 0, 1);
    }
    //  Under all it could hang down to there is nothing to look for, and the finest lumps show only at its edge.
    const said = float(0).toVar();
    If(readDeep(float(1), float(1), float(0), float(0)).greaterThan(-most), () => {
        const [big, lump] = [(texture3D(noise, q) as any).r.toVar(), readLump().toVar()];
        const deep = readDeep(big, lump, big, lump).toVar();
        If(deep.greaterThan(1 + least), () => {
            said.assign(1);
        }).ElseIf(deep.greaterThan(-most), () => {
            said.assign(clamp(deep.add((texture3D(noise, q.mul(5.6).add(vec3(0, t.mul(0.004), 0))) as any).r.sub(0.55).mul(1.15)), 0, 1));
        });
    });
    return said;
});

/** Metres along a ray, over the land, to a storm's face; past 1e5 for one it goes by. */
const readFaceAt = (spot: Spot, rd: any, flat: any, flatSquared: any) => {
    const at = max(dot(spot.foot.xy.add(spot.lean.mul(0.25)).sub(vec2(u.eye.x, u.eye.z)), flat).div(flatSquared), 0).toVar() as any;
    const said = float(1e6).toVar() as any;
    for (let look = 0; look < 2; look++) {
        const h = clamp(u.eye.y.add(rd.y.mul(at)), 0, cloudBase + 20).toVar() as any;
        const hub = (makeAxis(spot)(h) as any).sub(vec2(u.eye.x, u.eye.z)).toVar() as any;
        const mid = dot(hub, flat).div(flatSquared).toVar() as any;
        const off = hub.sub(flat.mul(mid)) as any;
        const wide = (makeRadius(spot)(h) as any).add(exp(h.div(-7)).mul(10)).toVar() as any;
        const inside = wide.mul(wide).sub(dot(off, off)).toVar() as any;
        at.assign(mid.sub(inside.max(0).div(flatSquared).sqrt()));
        said.assign(select(inside.greaterThan(0), at, length(off).sub(wide).add(1e5)));
    }
    return said;
};
/** The storm of this picture's list that the ray `rd` meets first, or the one it goes by the closest; and how clear of the
 *  line where two cross. */
export const pickStorm = (rd: any) => {
    const which = int(0).toVar();
    const least = float(1e6).toVar();
    const flat = vec2(rd.x, rd.z) as any;
    const flatSquared = max(dot(flat, flat), 0.0004) as any;
    Loop({ start: int(0), end: stormCount as any, type: "int", condition: "<", name: "picked" } as any, ({ picked }: any) => {
        If(least.greaterThan(0), () => {
            const spot = readSpot(picked);
            const off = spot.foot.xy.add(spot.lean.mul(0.25)).sub(vec2(u.eye.x, u.eye.z)) as any;
            const at = max(dot(off, flat).div(flatSquared), 0).toVar() as any;
            const h = clamp(u.eye.y.add(rd.y.mul(at)), 0, cloudBase + 60) as any;
            const radius = makeRadius(spot)(h).toVar() as any;
            //  One that has only begun to come is no storm to lay the veil on. All of its dust is its own, or
            //  what lies past the line to the next storm would be laid at that one's depth, behind the land.
            const over = select(at.greaterThan(1), length(makeAxis(spot)(h).sub(vec2(u.eye.x, u.eye.z)).sub(flat.mul(at))).sub(radius).sub(readClaim(spot, h, radius)), float(1e5)).add(smoothstep(0.3, 0.1, spot.foot.z).mul(1e5)) as any;
            If(over.lessThan(least), () => {
                least.assign(over);
                which.assign(picked);
            });
        });
    });
    //  Of two that go into one it is the one whose face this ray meets, wherever they stand in the list.
    const held = abs((fineNodes.element(which) as any).w).toVar() as any;
    const clear = float(1).toVar() as any;
    If(held.greaterThan(0.5), () => {
        const other = int(held.sub(0.5)).toVar() as any;
        const [its, own] = [readSpot(other), readSpot(which)];
        const ahead = readFaceAt(own, rd, flat, flatSquared).sub(readFaceAt(its, rd, flat, flatSquared)).toVar() as any;
        //  Where their faces cross, the grain of both runs out, or a line would show there. Once they are one it is the same grain.
        const apart = length(its.foot.xy.sub(own.foot.xy)).toVar() as any;
        clear.assign(mix(float(1), clamp(abs(ahead).div(max(min(apart.mul(0.13), 1.5), 0.001)), 0, 1), smoothstep(0.05, 1, apart)));
        If(ahead.greaterThan(0), () => {
            which.assign(other);
        });
    });
    return { which, clear };
};
/** That storm itself. */
export const pickSpot = (rd: any) => {
    const { which, clear } = pickStorm(rd);
    return { ...readSpot(which), clear };
};
/** The same, where `known` may name it already: under 0 it is looked for. */
export const readPicked = (known: any, rd: any) => {
    const [which, clear] = [int(max(known, 0).add(0.5)).toVar(), float(1).toVar()] as any[];
    If(known.lessThan(-0.5), () => {
        const picked = pickStorm(rd);
        which.assign(picked.which);
        clear.assign(picked.clear);
    });
    return { ...readSpot(which), clear };
};

/** Metres from a place to the nearest storm's middle under the cloud. */
const nearestAxis = (p: any) => {
    const least = float(1e5).toVar();
    Loop({ start: int(0), end: stormCount as any, type: "int", condition: "<", name: "other" } as any, ({ other }: any) => {
        const spot = readSpot(other);
        least.assign(min(least, length(vec2(p.x, p.z).sub(spot.foot.xy).sub(spot.lean)).add(spot.foot.z.oneMinus().mul(420))));
    });
    return least as any;
};
/** The cloud over every storm: the nearest one's is read, and two only on the line between them. */
const makeDecks = (isBare: boolean, isMany: boolean) => {
    if (!isMany) return makeCeiling(isBare);
    /** How far one has gone into another. */
    const goneOf = (index: any) => jointNodes.element(index.mul(int(perJoint)).add(int(1))).w as any;
    return Fn(([p]: [any]) => {
        const said = float(0).toVar();
        const [first, second] = [int(0).toVar(), int(0).toVar()];
        const [least, next] = [float(1e5).toVar(), float(1e5).toVar()];
        Loop({ start: int(0), end: stormCount as any, type: "int", condition: "<", name: "deckOf" } as any, ({ deckOf }: any) => {
            const at = length(vec2(p.x, p.z).sub(spotNodes.element(deckOf).xy).sub(leanNodes.element(deckOf).xy)).toVar() as any;
            If(at.lessThan(least), () => {
                next.assign(least);
                second.assign(first);
                least.assign(at);
                first.assign(deckOf);
            }).ElseIf(at.lessThan(next), () => {
                next.assign(at);
                second.assign(deckOf);
            });
        });
        If(least.lessThan(820), () => {
            said.assign(makeCeiling(isBare, readSpot(first))(p));
            //  The cloud of one that comes thickens out of what hung there.
            const share = max(smoothstep(50, 0, next.sub(least)).mul(0.5).mul(smoothstep(0, 1, spotNodes.element(second).z)).mul(goneOf(second).oneMinus()), max(smoothstep(1, 0, spotNodes.element(first).z), goneOf(first))).toVar() as any;
            If(share.greaterThan(0.001), () => {
                said.assign(mix(said, makeCeiling(isBare, readSpot(second))(p), share));
            });
        });
        return said;
    });
};

/** A sheet of lightning is cold, and the light of a storm that starts to glow is warm. */
const flashColor = mix(vec3(0.62, 0.74, 1), vec3(1, 0.44, 0.13), u.flash.w) as any;
const marchSteps = uniform(60);
const deckSteps = uniform(20);
/** At 1 a ray saves looks where it goes a long way through vapor, which is where one looks up: for trials. */
export const thrift = uniform(forFilm(0, 1));
if (import.meta.env?.DEV && typeof window !== "undefined") Object.assign(window, { thriftDev: thrift });
/** How finely the storm is walked through: it is most of a picture's cost. */
export function setStormDetail([march, deck]: readonly [number, number]) {
    marchSteps.value = march;
    deckSteps.value = deck;
}

const historyNode = texture(new Texture());

/** A film's picture is the mean of many looks at one moment, each from a little beside the last within its dot. */
const filmNudge = uniform(new Vector2()).setGroup(renderGroup) as any;
const filmFine = uniform(1).setGroup(renderGroup) as any;

const grainyNode = texture(new Texture());
/** One dot of the picture, as a share of it. */
const dotSize = uniform(new Vector2());
/** The picture with its grain taken out: four looks between its dots, which even out a jitter
 *  that goes from dot to dot. Laid over the screen as it is, that jitter shows as a mesh. */
const soften = /*@__PURE__*/ Fn(() => {
    const at = (x: number, y: number) => grainyNode.sample(screenUV.add(dotSize.mul(vec2(x, y)))) as any;
    return at(-0.5, -0.5).add(at(0.5, -0.5)).add(at(-0.5, 0.5)).add(at(0.5, 0.5)).mul(0.25);
});

/** How much of the foot's dust stands at a height: one with a dust of its own is of it far up. */
const readDusty = (h: any, dust: any, spot: Spot) => {
    const low = dust.mul(0.8).add(exp(h.div(-7)).mul(0.95)) as any;
    return clamp(spot.dust ? low.add(smoothstep(cloudBase * 1.1, 30, h).mul(0.9).mul(spot.dust.w)) : low, 0, 1) as any;
};
/** The brown of the round's own dust, or a storm's own color by `much` of it. */
const readDust = (spot: Spot, brown: any, much: number) => (spot.dust ? mix(brown, spot.dust.xyz.mul(much), spot.dust.w) : brown);
/** What a storm's own dust gives back in its shade, and in the low sun. */
const dustBody = 0.075;
const dustGold = 0.95;

/** `hasPair` is for the seconds in which two go into one: what draws that is in no other program, and costs nothing else a thing. */
const drawSky = (isBare: boolean, isMany: boolean, hasPair: boolean) => Fn(() => {
    const [readCeiling, readOpenSky] = [makeDecks(isBare, isMany), makeOpenSky(isBare)];
    //  The game works out half of the dots a frame, a film all of them. So does the plainest level: its few and large dots would
    //  show their grain along the clouds.
    const place = isFilm || isBare ? undefined : (readPlace(screenCoordinate).toVar() as any);
    const spotAt = (place ? place.div(laceSize).toVar() : isFilm ? screenUV.add(filmNudge) : screenUV) as any;
    const ndc = vec2(spotAt.x, spotAt.y.oneMinus()).mul(2).sub(1);
    const far = u.unproject.mul(vec4(ndc.x, ndc.y, 0.5, 1));
    const rd = normalize(far.xyz.div(far.w).sub(u.eye)).toVar();
    const ro = u.eye;
    //  A grain, turned each frame, hides the steps: the half picture's own, or interleaved gradient noise.
    const grainAt = (spot: any) => float(52.9829189).mul(fract(dot(spot, vec2(0.06711056, 0.00583715)))) as any;
    const jitter = fract(place ? readGrain(place, u.frame) : isFilm ? grainAt(screenCoordinate.xy).add(u.frame) : grainAt(screenCoordinate.xy.add(u.frame.mul(5.588238)))).toVar();
    const color = vec3(0).toVar();
    const clear = float(1).toVar();
    const funnelClear = float(1).toVar();
    //  Where along the ray the funnel's face stands, weighed by what is seen.
    const face = float(0).toVar();
    const faceWeight = float(0).toVar();
    const sun = u.sun;
    const toSun = clamp(dot(rd, sun), 0, 1);
    //  With the sun at the driver's back the face it shines on is what is seen.
    const fromSun = smoothstep(0.35, -0.75, dot(rd, sun)).toVar();

    /** The funnel at `spot`, walked through along this ray. A lean one takes a third of the steps, and
     *  a sixth of the looks at the noise. */
    const walk = (spot: Spot, note?: (weight: any, isOther: any) => void, twin?: { is: any; spot: Spot; at: any; from: any }) => {
    const detail = isBare ? 0 : spot.detail;
    const steps = spot.detail ? (mix(max((marchSteps as any).div(3), 9), marchSteps, spot.detail).toVar() as any) : marchSteps;
    const readAxis = makeAxis(spot);
    const readRadius = makeRadius(spot);
    const readFunnel = makeFunnel(isBare, spot, twin ? "pair" : "all");
    /** Whichever of the two a place is deeper in: the light on its wall is that one's. */
    const by: Spot = twin ? readSpot(twin.from) : spot;
    const [readOther, readShade, readDepth] = [twin && makeFunnel(isBare, twin.spot, "pair"), makeFunnel(isBare, by, "shade"), makeFunnel(isBare, by, "depth")];
    /** Bare, one look for the two: at each place that of the one it is deeper in. */
    const readEither = twin && isBare ? makeFunnel(isBare, by, "pair") : undefined;
    const isOther = float(0).toVar() as any;
    /** How much of what is seen at a place is the other's. */
    const share = float(0).toVar() as any;
    const readOtherAxis = twin && makeAxis(twin.spot);
    const flatLength = max(length(vec2(rd.x, rd.z)), 0.02);
    /** Where along this ray a storm can be met. */
    const readReach = (spot: Spot) => {
        const [readAxis, readRadius] = [makeAxis(spot), makeRadius(spot)];
        const toFoot = vec2(spot.foot.x, spot.foot.y).add(spot.lean.mul(0.4)).sub(vec2(ro.x, ro.z));
        const nearest = dot(toFoot, vec2(rd.x, rd.z)).div(flatLength.mul(flatLength));
        const heightThere = clamp(ro.y.add(rd.y.mul(max(nearest, 0))), 0, cloudBase + 60);
        const axisThere = readAxis(heightThere);
        const toAxis = axisThere.sub(vec2(ro.x, ro.z));
        const mid = dot(toAxis, vec2(rd.x, rd.z)).div(flatLength.mul(flatLength));
        const boundAt = (h: any) => readRadius(h)
            .add(26)
            .add(smoothstep(74, 44, h).mul(34))
            .add(smoothstep(50, cloudBase, h).mul(70))
            .add(spot.late ? spot.late.z.mul(26).add(smoothstep(30, 0, h).mul(smoothstep(0, 0.1, spot.late.x)).mul(spot.late.x.lessThan(1).select(float(34), float(0)))) : 0) as any;
        //  Nearly straight up a ray leans past the foot and is still under the funnel's wide top.
        const bound = mix(boundAt(heightThere), boundAt(float(cloudBase)), smoothstep(0.86, 0.97, rd.y)).toVar();
        //  One that has grown opens so fast that a rising ray can miss it here and meet it further up:
        //  looked at from there too, or its lit side ends in a cut line.
        const past = float(1).toVar();
        if (spot.growth) If(spot.growth.greaterThan(0), () => {
            const over = boundAt(min(heightThere.add(max(rd.y, 0).mul(bound)), cloudBase + 60));
            bound.assign(mix(bound, max(bound, over), min(spot.growth, 1)));
            past.addAssign(spot.growth.mul(0.25));
        });
        //  Nearly straight up it goes along the funnel and not through it, and meets it from the eye on.
        const half = min(bound.div(flatLength), abs(mid).add(230));
        const miss = abs(rd.x.mul(toAxis.y).sub(rd.z.mul(toAxis.x))).div(flatLength);
        const enter = max(mid.sub(half), 0.5).toVar();
        const leave = mid.add(half.mul(past)).toVar();
        //  Stop at the ground and at the cloud's belly. The storm can stand lower than my truck, and its
        //  foot under the horizon would be cut off at the height of my own land.
        If(rd.y.lessThan(-0.0001), () => {
            const under = min(u.ground, readHeightNode(vec2(spot.foot.x, spot.foot.y))) as any;
            leave.assign(min(leave, max(ro.y.sub(under), 0.1).div(rd.y.negate())));
        });
        If(rd.y.greaterThan(0.0001), () => {
            leave.assign(min(leave, float(cloudBase + 50).sub(ro.y).div(rd.y)));
        });
        return { mid, miss, enter, leave, isMet: (miss as any).lessThan(bound).and(leave.greaterThan(enter)) };
    };
    const { mid, miss, enter, leave, isMet: meets } = readReach(spot);
    const isMet = float(0).toVar() as any;
    If(meets, () => { isMet.assign(1); });
    //  Two that go into one are one cloud: at each place what is there of either, so neither lies over the other.
    const isTwo = float(0).toVar() as any;
    if (twin) If(twin.is, () => {
        const other = readReach(twin.spot);
        If(other.isMet, () => {
            enter.assign(select(isMet.greaterThan(0.5), min(enter, other.enter), other.enter));
            leave.assign(select(isMet.greaterThan(0.5), max(leave, other.leave), other.leave));
            isMet.assign(1);
            isTwo.assign(1);
            if (!isBare) (steps as any).mulAssign(1.15);
        });
    });
    If(isMet.greaterThan(0.5), () => {
        const stepLength = leave.sub(enter).div(steps);
        //  Long strides through clear air, short ones at the wall, so the ray
        //  finds its face and its lumps stay hard beside the car.
        const stride = stepLength.toVar();
        //  Of the two looks beside it, a step in vapor makes one, and keeps the other from the step before.
        const [sunny, faced, turn, weighed] = [float(-1).toVar(), float(0.5).toVar(), float(0).toVar(), float(0).toVar()] as any[];
        const at = enter.add(stepLength.mul(jitter)).toVar();
        Loop({ start: 0, end: (spot.detail ? int(steps.ceil()) : steps) as any, type: "int", condition: "<", ...(isMany ? { name: "step" } : {}) } as any, () => {
            const p = ro.add(rd.mul(at)).toVar();
            const d = (twin ? vec4(0, 0, 0, 0.5) : readFunnel(p)).toVar() as any;
            const o = vec4(0, 0, 0, 0.5).toVar() as any;
            /** Metres that a place is deeper in one of two than in the other. */
            const apart = (readEither ? float(0).toVar() : undefined) as any;
            //  Of two, one is looked at only where some of it can be: the noise is what a step costs.
            const isNear = (its: Spot, axis: any, said: any) => {
                const wide = makeRadius(its)(p.y).toVar() as any;
                const away = length(vec2(p.x, p.z).sub(axis(p.y))).sub(wide).toVar() as any;
                const up = pow(clamp(p.y.div(cloudBase), 0, 1), 1.7).toVar() as any;
                //  One that has drawn back inside the other has no more wall out here, and in the end no dust.
                const gone = its.wrap!.w as any;
                const back = gone.mul(mix(float(4.2), float(38), up).add(wide).add(24)).toVar() as any;
                said.z.assign(away.add(back).negate());
                const ends = up.mul(46).add(12) as any;
                return away.add(back).lessThan(ends).or(p.y.lessThan(46).and(gone.lessThan(0.98)).and(away.lessThan(ends.add(smoothstep(46, 38, p.y).mul(46)))));
            };
            if (readEither) {
                //  How deep it is in each by their rounds alone. Where they cross, grain by grain it is one or the other,
                //  and as they become alike the one that stays.
                const [ours, theirs] = [vec2(0).toVar(), vec2(0, 1000).toVar()] as any[];
                const readHull = (its: Spot, axis: any, said: any) => {
                    const wide = makeRadius(its)(p.y).toVar() as any;
                    const collar = exp(max(p.y, 0).div(-6.8)).mul(its.foot.z).mul(8.5) as any;
                    const rough = mix(float(4.2), float(38), pow(clamp(p.y.div(cloudBase), 0, 1), 1.7)) as any;
                    said.y.assign(length(vec2(p.x, p.z).sub(axis(p.y))).sub(wide).add(its.wrap!.w.mul(rough.add(wide).add(24))));
                    said.x.assign(said.y.negate().add(collar));
                };
                readHull(spot, readAxis, ours);
                If(isTwo.greaterThan(0.5), () => { readHull(twin!.spot, readOtherAxis, theirs); });
                const soft = mix(float(2.2), float(9), clamp(p.y.div(cloudBase), 0, 1)) as any;
                const over = theirs.x.sub(ours.x).add(fract(jitter.add(at.mul(0.37))).sub(0.5).sub(twin!.spot.wrap!.z.mul(0.55)).mul(soft)) as any;
                const goes = select(isTwo.greaterThan(0.5).and(over.greaterThan(0)), float(1), float(0)).toVar() as any;
                If(goes.notEqual(isOther), () => {
                    isOther.assign(goes);
                    const now = readSpot(select(goes.greaterThan(0.5), twin!.at, twin!.from)) as any;
                    for (const name of ["foot", "own", "lean", "growth", "bend", "wrap", "late", "dust"] as const) (by as any)[name].assign(now[name]);
                });
                share.assign(goes);
                apart.assign(abs(theirs.y.sub(ours.y)));
                const away = min(ours.y, theirs.y).toVar() as any;
                d.z.assign(away.negate());
                const ends = pow(clamp(p.y.div(cloudBase), 0, 1), 1.7).mul(46).add(12) as any;
                If(isTwo.lessThan(0.5).or(away.lessThan(ends.add(smoothstep(46, 38, p.y).mul(46)))), () => { d.assign(readEither(p)); });
            } else if (twin) If(isTwo.lessThan(0.5).or(isNear(spot, readAxis, d)), () => { d.assign(readFunnel(p)); });
            if (twin && !readEither) If(isTwo.greaterThan(0.5), () => {
                If(isNear(twin.spot, readOtherAxis, o), () => { o.assign(readOther!(p)); });
                const over = o.z.sub(d.z).toVar() as any;
                const goes = select(over.greaterThan(0), float(1), float(0)).toVar() as any;
                If(goes.notEqual(isOther), () => {
                    isOther.assign(goes);
                    const now = readSpot(select(goes.greaterThan(0.5), twin.at, twin.from)) as any;
                    for (const name of ["foot", "own", "lean", "growth", "bend", "wrap", "late"] as const) (by as any)[name].assign(now[name]);
                });
                //  Where the two walls cross, the streaks of one go over into the other's, as sharp as either's.
                const soft = mix(float(2.2), float(9), clamp(p.y.div(cloudBase), 0, 1)) as any;
                share.assign(smoothstep(soft.negate(), soft, over));
                const streaks = mix(d.w, o.w, share).sub(0.5).div(share.mul(share).add(share.oneMinus().mul(share.oneMinus())).sqrt()).add(0.5) as any;
                const [has, its] = [d.x.mul(1.1).add(d.y.mul(0.17)), o.x.mul(1.1).add(o.y.mul(0.17))] as any[];
                (by.dust as any).assign(mix(spot.dust, twin.spot.dust, its.div(max(has.add(its), 1e-4))));
                //  Apart they lie one over the other, as two do. As they become alike it is no more than the thicker of them.
                const both = min(d.xy, o.xy).mul(twin.spot.wrap!.z.oneMinus()) as any;
                d.assign(vec4(max(d.xy, o.xy).add(both), max(d.z, o.z), streaks));
            });
            //  Of two that stand in one place the lighter streak shows. Bare, one is looked at for both: out in the dust and the shreds
            //  its streak gets the light that the lighter of two has, until nothing would be left of the one that went.
            if (isBare && spot.late) {
                const run = spot.late.x as any;
                const isPast = select(run.greaterThan(readRun(isOneAt) - 0.01), float(1), float(0)) as any;
                const near = apart && smoothstep(mix(float(14), float(60), clamp(p.y.div(cloudBase), 0, 1)), 0, apart);
                const stand = twin ? select(isTwo.greaterThan(0.5), max(near as any, twin.spot.wrap!.z), isPast) : isPast;
                d.w.assign(mix(d.w, d.w.sqrt(), (stand as any).mul(smoothstep(readRun(isGoneAt), readRun(isOneAt), run)).mul(smoothstep(1, -5, d.z))));
            }
            const density = d.x.mul(1.1).add(spot.burns ? d.y.mul(0.17).mul(thinDust(spot.burns, miss, readRadius(p.y))) : d.y.mul(0.17)).toVar();
            //  With few steps each must be longer, or a ray ends before the wall is shut.
            const [few, many] = [max(float(1.2), at.mul(0.022)), max(float(0.5), at.mul(0.011))];
            const plainFine = isBare ? few : detail ? mix(few, many, detail) : many;
            const fine = isFilm ? plainFine.mul(filmFine) : plainFine;
            //  High up its lumps are wide, and so may the steps be.
            const least = fine.mul(smoothstep(30, 95, p.y).mul(thrift).mul(1.1).add(1));
            stride.assign(select(d.z.greaterThan(-0.5), least, clamp(d.z.negate().mul(0.5), least, stepLength)));
            const [ember, deep] = [vec3(0).toVar(), float(0).toVar()] as any[];
            if (spot.burns)
                If(isGlowing(spot.burns).and(d.z.greaterThan(-6)), () => {
                    const arm = vec2(p.x, p.z).sub(readAxis(p.y)).toVar() as any;
                    const glow = readGlow({ p, arm, h: p.y.sub(u.ground).max(0), radius: readRadius(p.y), wider: spot.growth ? readWider(spot, p.y) : float(1), inside: d.z, seconds: secondsOf(spot), heat: fire.heat, climb: fire.climb, pulse: fire.pulse });
                    //  Behind its wall it is hollow but for a little smoke, and there the steps are long.
                    density.mulAssign(glow.open.mul(smoothstep(1.5, 9, d.z).mul(-0.17).sub(0.8)).add(1).mul(mix(float(1), glow.smoke.mul(0.32).add(0.012), glow.deep)));
                    stride.assign(mix(stride, max(least, forFilm(0.6, 1.7)), glow.deep));
                    ember.assign(glow.ember);
                    deep.assign(glow.deep);
                    //  Light that comes through smoke comes through red.
                    color.addAssign(glow.light.mul(vec3(1, mix(0.52, 1, clear), mix(0.28, 1, clear))).mul(stride).mul(clear).mul(around.x));
                });
            If(density.greaterThan(0.0015), () => {
                //  Which side of the whole column this is: the sun's is warm and
                //  open, the other falls into shade. That is its roundness.
                const arm = vec2(p.x, p.z).sub(readAxis(p.y)).toVar() as any;
                if (twin) If(isTwo.greaterThan(0.5), () => {
                    arm.assign(mix(arm, vec2(p.x, p.z).sub(readOtherAxis!(p.y)), share));
                });
                const round = dot(normalize(arm.add(1e-4)), normalize(vec2(sun.x, sun.z))).mul(0.5).add(0.5) as any;
                //  How much of the low sun gets here, from one look toward it.
                //  Bare, its round alone says so.
                const shade = finer(detail, smoothstep(0.4, 0.95, round), () => {
                    If(sunny.lessThan(0).or(turn.lessThan(0.5)).or(p.y.lessThan(30)).or(thrift.lessThan(0.5)), () => {
                        const s1 = readShade(p.add(sun.mul(11))).toVar() as any;
                        sunny.assign(exp(s1.x.mul(-3.4).sub(s1.y.mul(0.9))));
                    });
                    return sunny;
                });
                //  Which way the lump under this point faces: its sun side is
                //  lit, the crease behind it is not. Bare, its streaks stand for its lumps.
                const facing = finer(detail, d.w.mul(0.7).add(0.1), () => {
                    If(turn.greaterThan(0.5).or(weighed.lessThan(0.5)).or(p.y.lessThan(30)).or(thrift.lessThan(0.5)), () => {
                        faced.assign(clamp(d.z.sub((readDepth(p.add(vec3(sun.x, 0.55, sun.z).mul(1.9))) as any).z).mul(0.2).add(0.42), 0, 1));
                    });
                    weighed.assign(1);
                    return faced;
                });
                turn.assign(turn.oneMinus());
                const up = clamp(p.y.div(cloudBase), 0, 1);
                const dusty = readDusty(p.y, d.y, by);
                const body = mix(vec3(0.0135, 0.0195, 0.0235), readDust(by, vec3(0.034, 0.0215, 0.013), dustBody), dusty);
                //  The foot is heavy wet earth: the sun does not get far in.
                const heavy = exp(max(p.y.sub(u.ground), 0).div(-7)).mul(0.62).oneMinus();
                //  Deep between the streaks is dark, their backs catch sky.
                const relief = smoothstep(-3, 16, d.z);
                const soft = body
                    .mul(mix(float(1.5), float(0.34), relief))
                    .mul(mix(float(0.42), float(1.45), d.w))
                    .mul(mix(float(0.22), float(2.1), facing))
                    .mul(mix(float(1.25), float(0.7), up));
                const gold = u.sunColor
                    .mul(shade)
                    .mul(float(0.04).add(pow(toSun, 5).mul(0.42)).add(fromSun.mul(0.036)))
                    .mul(mix(float(0.3), float(1.3), d.w))
                    .mul(mix(float(0.12), float(1.9), facing))
                    .mul(mix(float(1), float(0.5), up))
                    .mul(mix(float(0.25), mix(float(2.1), float(0.95), fromSun), pow(round, 3)))
                    .mul(heavy);
                //  Never quite black: the sky gets into every crease.
                const lit = soft.mul(mix(float(1), float(0.42), fromSun)).add(vec3(0.0075, 0.0098, 0.0115)).add(gold.mul(mix(mix(vec3(0.72, 0.9, 1.35), vec3(0.5, 0.66, 0.92), fromSun), readDust(by, vec3(0.62, 0.42, 0.26), dustGold), dusty))).toVar();
                const fromFlash = vec2(p.x, p.z).sub(u.flash.xy);
                lit.addAssign(flashColor.mul(u.flash.z).mul(exp(dot(fromFlash, fromFlash).div(-42000))).mul(d.w.mul(0.34).add(0.03)).mul(up));
                if (spot.burns)
                    If(isGlowing(spot.burns), () => {
                        //  Its face stays the storm's own. What shows of the fire comes through from behind, most in its creases.
                        lit.mulAssign(mix(float(1), float(0.72), fire.heat).mul(deep.mul(-0.8).add(1)));
                        lit.addAssign(ember.mul(around.x).mul(d.w.oneMinus().mul(0.9).add(0.25)));
                        lit.addAssign(lightDust(d.y, p.y.sub(u.ground).max(0), d.z).mul(smoothstep(0.05, 0.4, d.x).oneMinus()).mul(smoothstep(0.5, 0.82, d.w).oneMinus()));
                    });
                const take = float(1).sub(exp(density.mul(stride).negate()));
                color.addAssign(lit.mul(take).mul(clear));
                const weight = take.mul(clear);
                face.addAssign(at.mul(weight));
                faceWeight.addAssign(weight);
                note?.(weight, isOther);
                clear.mulAssign(float(1).sub(take));
                funnelClear.mulAssign(float(1).sub(take));
            });
            at.addAssign(stride);
            If(clear.lessThan(0.015).or(at.greaterThan(leave)), () => {
                Break();
            });
        });
    });
    return mid;
    };
    /** The storm this ray sees most of, for its past. */
    let seenSpot: Spot & { moved: any } = { ...mainSpot, moved: u.moved };
    let stoodSpot: Spot | undefined;
    let mid: any;
    if (!isMany) mid = walk(mainSpot);
    else {
        const most = float(0).toVar();
        const which = int(0).toVar();
        mid = float(5).toVar();
        Loop({ start: int(0), end: stormCount as any, type: "int", condition: "<", name: "storm" } as any, ({ storm }: any) => {
            const held = (hasPair ? (fineNodes.element(storm) as any).w : float(0)).toVar() as any;
            If(hasPair ? clear.greaterThan(0.015).and(held.greaterThan(-0.5)) : clear.greaterThan(0.015), () => {
                const [mine, its] = [float(0).toVar(), float(0).toVar()] as any[];
                const twinAt = hasPair ? (int(max(held.sub(0.5), 0)).toVar() as any) : undefined;
                const at = hasPair
                    ? walk(
                          readSpot(storm),
                          (weight, isOther) => {
                              mine.addAssign(weight.mul(isOther.oneMinus()));
                              its.addAssign(weight.mul(isOther));
                          },
                          { is: held.greaterThan(0.5), spot: readSpot(twinAt), at: twinAt, from: storm },
                      )
                    : walk(readSpot(storm), (weight) => mine.addAssign(weight));
                If((hasPair ? max(mine, its) : mine).greaterThan(most), () => {
                    most.assign(hasPair ? max(mine, its) : mine);
                    which.assign(hasPair ? select(its.greaterThan(mine), twinAt, storm) : storm);
                    mid.assign(at);
                });
            });
        });
        seenSpot = readSpot(which);
        if (hasPair) stoodSpot = readStood(which, seenSpot);
    }

    //  The wall is solid: what little a ray that ran out of steps lets by is
    //  shut, or the field shows through the dark of it.
    const shut = clamp(funnelClear.sub(0.16).div(0.84), 0, 1).toVar();
    color.mulAssign(float(1).sub(shut).div(max(float(1).sub(funnelClear), 0.001)));
    clear.assign(shut);
    funnelClear.assign(shut);

    //  The ceiling.
    If(rd.y.greaterThan(0.012).and(clear.greaterThan(0.02)), () => {
        const low = float(cloudBase - 78);
        const t0 = max(low.sub(ro.y).div(rd.y), 0);
        const t1 = float(cloudBase + 150).sub(ro.y).div(rd.y);
        const stretch = min(t1.sub(t0), 900);
        const stepLength = stretch.div(deckSteps);
        const at = t0.add(stepLength.mul(jitter)).toVar();
        const deckClear = float(1).toVar();
        const deck = vec3(0).toVar();
        const [opened, isOdd] = [float(-1).toVar(), float(0).toVar()] as any[];
        Loop({ start: 0, end: deckSteps as any, type: "int", condition: "<" }, () => {
            const p = ro.add(rd.mul(at)).toVar();
            const d = readCeiling(p).toVar();
            If(d.greaterThan(0.01), () => {
                const toward = vec3(sun.x, -0.25, sun.z).mul(46);
                if (!isBare) {
                    If(opened.lessThan(0).or(isOdd.lessThan(0.5)).or(thrift.lessThan(0.5)), () => {
                        opened.assign(clamp(d.sub(readCeiling(p.add(toward))).add(0.06), 0, 1));
                    });
                    isOdd.assign(isOdd.oneMinus());
                }
                const open = isBare ? d.oneMinus().mul(0.22) : opened;
                const above = clamp(p.y.sub(cloudBase - 40).div(150), 0, 1);
                const cool = mix(vec3(0.075, 0.1, 0.11), vec3(0.006, 0.0105, 0.0135), smoothstep(0.05, 0.75, d));
                const flat = normalize(vec2(rd.x, rd.z));
                const side = pow(dot(flat, normalize(vec2(sun.x, sun.z))).mul(0.5).add(0.5), 3);
                const warm = u.sunColor
                    .mul(open)
                    .mul(mix(float(0.004), float(0.13), side))
                    .mul(float(1).sub(above.mul(0.6)));
                const away = vec2(p.x, p.z).sub(u.flash.xy);
                const bolt = u.flash.z.mul(exp(dot(away, away).div(-42000))).mul(d);
                //  The strip under the deck lights the bellies that hang lowest.
                const hang = exp(p.y.sub(cloudBase - 70).div(-34));
                const belly = mix(vec3(0.014, 0.03, 0.038), vec3(0.72, 0.29, 0.17), side.mul(side))
                    .mul(hang)
                    .mul(float(1).sub(smoothstep(0.2, 0.95, d).mul(0.75)));
                //  Round the funnel it is as dark as the funnel.
                const near = smoothstep(520, 110, isMany ? nearestAxis(p) : length(vec2(p.x, p.z).sub(u.foot.xy).sub(u.lean))) as any;
                const lit = mix(cool.add(warm).add(belly), vec3(0.017, 0.024, 0.029).mul(d.oneMinus().mul(1.6).add(0.45)).add(warm.mul(0.3)), near.mul(0.88)).mul(u.dusk).add(flashColor.mul(bolt)).toVar() as any;
                if (isMany)
                    If(fire.heat.greaterThan(0.001), () => {
                        const over = vec2(p.x, p.z).sub(burning.xy).sub(burning.zw) as any;
                        lit.addAssign(vec3(1.15, 0.27, 0.022).mul(around.z).mul(fire.heat).mul(clamp(fire.climb.div(90), 0, 1)).mul(exp(dot(over, over).div(-19000))).mul(exp(p.y.sub(50).max(0).div(-46))).mul(d.oneMinus().mul(0.8).add(0.2)));
                    });
                const take = float(1).sub(exp(d.mul(stepLength).mul(-0.05)));
                deck.addAssign(lit.mul(take).mul(deckClear));
                deckClear.mulAssign(float(1).sub(take));
            });
            If(deckClear.lessThan(0.02), () => {
                Break();
            });
            at.addAssign(stepLength);
        });
        //  Far cloud melts into the strip.
        //  From high up it would begin on a line at the eye's own height.
        const fade = exp(t0.div(-2600)).mul(smoothstep(0.012, 0.085, rd.y));
        const behind = readOpenSky(rd);
        const through = mix(behind, deck.add(behind.mul(deckClear)), fade);
        color.addAssign(through.mul(clear));
        clear.assign(0);
    });
    If(clear.greaterThan(0.01), () => {
        color.addAssign(readOpenSky(rd).mul(clear));
    });
    if (isMany)
        If(fire.heat.greaterThan(0.001), () => {
            //  The smoke round the fire is lit by it: by how near the eye's line passes it, and how high.
            const off = burning.xy.add(burning.zw.mul(0.3)).sub(ro.xz) as any;
            const flat = length(rd.xz).max(0.001) as any;
            const past = dot(off, rd.xz).div(flat.mul(flat)) as any;
            const near = abs(off.x.mul(rd.z).sub(off.y.mul(rd.x))).div(flat) as any;
            const over = ro.y.add(rd.y.mul(past)).sub(u.ground).max(0) as any;
            color.addAssign(vec3(0.055, 0.014, 0.002).mul(around.x).mul(fire.heat).mul(exp(near.div(-16).sub(over.div(38)))).mul(smoothstep(0, 20, past)));
        });
    const drawn = vec4(color, float(1).sub(funnelClear));
    //  One bad number would live in the history for good.
    const now = select(color.r.add(color.g).add(color.b).greaterThanEqual(0), drawn, vec4(0)).toVar();
    //  The history, found where this direction stood last frame: the funnel
    //  at its own distance, the sky far off.
    if (isFilm) return mix(now, historyNode.sample(screenUV) as any, u.keep);
    const isFunnel = smoothstep(0.05, 0.4, now.w) as any;
    const faceAt = select(faceWeight.greaterThan(0.02), face.div(max(faceWeight, 0.02)), max(mid, 5));
    const away = mix(float(2500), faceAt, isFunnel);
    const stands = ro.add(rd.mul(away)).toVar();
    //  The face turned and went on since the last frame, so its past is
    //  looked for where it was, and its streaks stay sharp.
    const hub = makeAxis(seenSpot)(clamp(stands.y, 0, cloudBase));
    const arm = vec2(stands.x, stands.z).sub(hub);
    const c0 = cos(u.turned);
    const s0 = sin(u.turned);
    const wasArm = vec2(arm.x.mul(c0).add(arm.y.mul(s0)), arm.y.mul(c0).sub(arm.x.mul(s0)));
    //  Of two that go into one all of the trunk is followed, as it bends and as it widens, and not its foot alone.
    const high = clamp(stands.y, 0, cloudBase) as any;
    const wasFlat = stoodSpot ? (makeAxis(stoodSpot)(high) as any).add(wasArm.mul(readWider(stoodSpot, high).div(readWider(seenSpot, high)))) : hub.add(wasArm).sub(seenSpot.moved);
    const stood = mix(stands, vec3(wasFlat.x, stands.y, wasFlat.y), isFunnel);
    const was = u.before.mul(vec4(stood, 1));
    const wasAt = vec2(was.x.div(was.w), was.y.div(was.w).negate()).mul(0.5).add(0.5).toVar();
    const isIn = wasAt.x.greaterThan(0.001).and(wasAt.x.lessThan(0.999)).and(wasAt.y.greaterThan(0.001)).and(wasAt.y.lessThan(0.999)).and(was.w.greaterThan(0));
    if (!place) {
        const old = (historyNode.sample(wasAt) as any).toVar();
        const isSound = old.r.greaterThanEqual(0).and(old.r.lessThan(1000));
        //  In a fast swing the past of a pixel by the funnel's edge can be the
        //  funnel where now there is sky: such a past is let go, or the edge
        //  leaves steps behind it.
        const swept = length(wasAt.sub(screenUV).mul(vec2(960, 540)));
        const isStale = smoothstep(0.12, 0.45, abs(old.w.sub(now.w))).mul(smoothstep(3, 12, swept));
        return mix(now, select(isSound, old, now), select(isIn, mix(u.keep, u.keepNear, isFunnel).mul(isStale.oneMinus()), float(0)));
    }
    //  Where there is none the way is 0: one turned by 90 degrees leads out of all numbers.
    laceWay.assign(vec4(select(isIn, wasAt.sub(spotAt), vec2(0)), select(isIn, mix(u.keep, u.keepNear, isFunnel), float(0)), select(isIn.and(u.keep.greaterThan(0.01)), float(1), float(0))));
    return now;
});

export interface Atmosphere {
    /** The picture, sampled at `screenUV`. */
    picture: ReturnType<typeof texture>;
    /** Draws the volume for `camera` before the scene. */
    draw(renderer: WebGPURenderer, camera: PerspectiveCamera): void;
    setSize(width: number, height: number): void;
    /** Draws it with a sixth of the looks at the noise, from the next picture on. */
    setBare(isBare: boolean): void;
    /** Builds the programs that draw more than one storm, beside the pictures. For a phone it draws each once, unseen. */
    buildMany(renderer: WebGPURenderer): Promise<void>;
    dispose(): void;
}

const inverse = new Matrix4();

export function createAtmosphere(): Atmosphere {
    const makeTarget = () =>
        new RenderTarget(960, 540, {
            type: HalfFloatType,
            depthBuffer: false,
            magFilter: LinearFilter,
            minFilter: LinearFilter,
        });
    let front = makeTarget();
    let back = makeTarget();
    /** The half of the picture that a frame works out, before it is made whole. */
    const lace = makeLaceTarget();
    const isHalved = () => !isFilm && !isMadeBare;
    let whole: NodeMaterial | undefined;
    /** Bare, what the screen is laid with. The history keeps the picture as it was drawn. */
    const smooth = makeTarget();
    let softener: NodeMaterial | undefined;
    const picture = texture(front.texture);
    let hasHistory = false;
    /** Whether the last picture looked again: while a window is dragged every picture has no past, and only the first pays for it. */
    let hasLookedAgain = false;
    let lastBolt = 0;
    let lastMoment = "";
    const lastEye = new Vector3();
    const makeFlat = (name: string, paint: any) => {
        const material = new NodeMaterial();
        material.name = name;
        material.fragmentNode = paint();
        material.depthTest = false;
        material.depthWrite = false;
        return material;
    };
    let isMadeBare = false;
    /** The plain one and the other, for one storm and for more, each kept once made: a switch shows at once. */
    const materials = new Map<string, NodeMaterial>();
    const readMaterial = (isMany: boolean, hasPair = false) => {
        const name = `atmosphere${isMany ? " of many" : ""}${hasPair ? " and a pair" : ""}${isMadeBare ? " bare" : ""}`;
        const material = materials.get(name) ?? makeFlat(name, isHalved() ? () => (outputStruct as any)((drawSky(isMadeBare, isMany, hasPair) as any)(), laceWay) : drawSky(isMadeBare, isMany, hasPair));
        materials.set(name, material);
        return material;
    };
    const quad = new QuadMesh(undefined as never);
    /** What draws more than one storm. A QuadMesh lends its corners to the material only while it draws, so one built
     *  ahead has them of its own. It stands in a scene, because three keeps a lone mesh that it built ahead under other
     *  lights than it draws one with, and would build it again as it is first drawn. */
    const scenesOfMany = new Map<NodeMaterial, Scene>();
    const readSceneOfMany = (hasPair: boolean) => {
        const material = readMaterial(true, hasPair);
        const wanted = scenesOfMany.get(material) ?? new Scene().add(new QuadMesh(material));
        material.vertexNode ??= vec4((positionGeometry as any).xy, 0, 1);
        scenesOfMany.set(material, wanted);
        return wanted;
    };
    return {
        picture,
        setSize(width, height) {
            //  An even width, so that it has two halves.
            const w = Math.max(8, isHalved() ? Math.round(width / 2) * 2 : Math.round(width));
            const h = Math.max(8, Math.round(height));
            laceSize.value.set(w, h);
            if (front.width === w && front.height === h) return;
            front.setSize(w, h);
            back.setSize(w, h);
            smooth.setSize(w, h);
            lace.setSize(Math.ceil(w / 2), h);
            hasHistory = false;
        },
        setBare(isBare) {
            isMadeBare = isBare;
        },
        async buildMany(renderer) {
            const wanted = [readSceneOfMany(false), readSceneOfMany(true)];
            const [before, hasDepth] = [renderer.getRenderTarget(), renderer.depth];
            renderer.setRenderTarget(isHalved() ? lace : back);
            //  A build goes by the screen's depth and not by its target's, which has none: with it, it stands for no draw.
            renderer.depth = false;
            const built = wanted.map((each) => renderer.compileAsync(each, quad.camera));
            renderer.depth = hasDepth;
            renderer.setRenderTarget(before);
            await Promise.all(built);
            if (!isMadeBare) return;
            //  A phone's card may finish a program only as it first draws it: each is drawn here once, a few dots that nobody
            //  sees, and not in the second that two storms join.
            const speck = makeTarget();
            speck.setSize(8, 8);
            const at = renderer.getRenderTarget();
            try {
                renderer.setRenderTarget(speck);
                for (const each of wanted) renderer.render(each, quad.camera);
            } catch (error) {
                //  They are built all the same, and are drawn first when they are needed.
                console.warn("The storms' programs were not drawn ahead.", error);
            } finally {
                renderer.setRenderTarget(at);
                speck.dispose();
            }
        },
        draw(renderer, camera) {
            if (isFilm && filmStorm.isResting) return;
            const isMany = areMany();
            camera.updateMatrixWorld();
            u.eye.value.setFromMatrixPosition(camera.matrixWorld);
            const away = isMany ? setStorms(u.eye.value) : Math.hypot(u.foot.value.x - u.eye.value.x, u.foot.value.y - u.eye.value.z);
            inverse.copy(camera.projectionMatrixInverse);
            u.unproject.value.multiplyMatrices(camera.matrixWorld, inverse);
            u.frame.value = (u.frame.value + 1) % 64;
            const before = renderer.getRenderTarget();
            if (lastEye.distanceToSquared(u.eye.value) > 400) hasHistory = false;
            lastEye.copy(u.eye.value);
            //  Beside it the streaks outrun the history, so less of it is kept.
            u.keep.value = hasHistory ? 0.82 : 0;
            u.keepNear.value = hasHistory ? 0.62 + 0.2 * Math.min(1, Math.max(0, (away - 40) / 70)) : 0;
            //  A flash is new light everywhere at once: the past is dropped, or
            //  it shows in blocks where the view has just come round.
            const bolt = u.flash.value.z;
            const change = Math.min(1, Math.abs(bolt - lastBolt) / (Math.max(bolt, lastBolt) * 0.35 + 0.05));
            lastBolt = bolt;
            u.keep.value *= 1 - change * 0.9;
            u.keepNear.value *= 1 - change * 0.9;
            laceFresh.value = change;
            const drawOnce = () => {
                historyNode.value = front.texture;
                laceTurn.value = u.frame.value % 2;
                renderer.setRenderTarget(isHalved() ? lace : back);
                if (isMany) {
                    renderer.render(readSceneOfMany(hasPairNow), quad.camera);
                } else {
                    quad.material = readMaterial(false);
                    quad.render(renderer);
                }
                if (isHalved()) {
                    whole ??= makeFlat("atmosphere whole", makeWhole(historyNode));
                    setLaceTarget(lace);
                    quad.material = whole;
                    renderer.setRenderTarget(back);
                    quad.render(renderer);
                }
                [front, back] = [back, front];
                picture.value = front.texture;
            };
            if (isFilm) {
                //  A held page goes on drawing while its picture is taken: the same moment is not worked out again.
                const moment = [u.seconds.value, isMany, front.width, front.height, ...Object.values(filmStorm), ...camera.matrixWorld.elements, ...camera.projectionMatrix.elements].join();
                if (moment === lastMoment) {
                    renderer.setRenderTarget(before);
                    return;
                }
                lastMoment = moment;
                const { fine } = filmStorm;
                const looks = isMany && hasPairNow ? filmStorm.pairLooks : filmStorm.looks;
                filmFine.value = fine;
                for (let look = 0; look < looks; look++) {
                    u.frame.value = look / looks;
                    filmNudge.value.set((((look + 0.5) * 0.7548777) % 1 - 0.5) / front.width, (((look + 0.5) * 0.5698403) % 1 - 0.5) / front.height);
                    u.keep.value = look / (look + 1);
                    drawOnce();
                }
                renderer.setRenderTarget(before);
                return;
            }
            drawOnce();
            //  With no past, as after a cut, one look is all grain: it looks again at once, and shows the mean.
            const looksAgain = !hasHistory && !hasLookedAgain;
            hasLookedAgain = !hasHistory;
            if (looksAgain) {
                u.before.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
                u.moved.value.set(0, 0);
                for (const lean of leanList) lean.z = lean.w = 0;
                for (let rank = 0; rank < mostStorms; rank++) {
                    const [bend, wrap, , bendWas, wrapWas, stood] = jointList.slice(rank * perJoint) as [Vector4, Vector4, Vector4, Vector4, Vector4, Vector4];
                    bendWas.copy(bend);
                    wrapWas.copy(wrap).setW(fineList[rank]!.z);
                    stood.set(leanList[rank]!.x, leanList[rank]!.y, spotList[rank]!.x, spotList[rank]!.y);
                }
                u.turned.value = 0;
                //  They are all in one light.
                laceFresh.value = 0;
                for (let looks = 1; looks < (isMadeBare ? 2 : 4); looks++) {
                    u.frame.value = (u.frame.value + 1) % 64;
                    u.keep.value = u.keepNear.value = looks / (looks + 1);
                    drawOnce();
                }
            }
            if (isMadeBare) {
                //  Once at the picture's own size, so each dot of the screen looks once.
                softener ??= makeFlat("atmosphere soften", soften);
                quad.material = softener;
                grainyNode.value = front.texture;
                dotSize.value.set(1 / front.width, 1 / front.height);
                renderer.setRenderTarget(smooth);
                quad.render(renderer);
                picture.value = smooth.texture;
            }
            renderer.setRenderTarget(before);
            u.before.value.multiplyMatrices(
                camera.projectionMatrix,
                camera.matrixWorldInverse,
            );
            hasHistory = true;
        },
        dispose() {
            front.dispose();
            back.dispose();
            smooth.dispose();
            lace.dispose();
            softener?.dispose();
            whole?.dispose();
            for (const material of materials.values()) material.dispose();
        },
    };
}

export { texture, sqrt };
