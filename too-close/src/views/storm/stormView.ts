import {
    BackSide,
    BufferGeometry,
    DoubleSide,
    Float32BufferAttribute,
    Group,
    Mesh,
    MeshBasicNodeMaterial,
    SphereGeometry,
    Vector2,
    type PerspectiveCamera,
} from "three/webgpu";
import {
    abs,
    atan,
    attribute,
    Break,
    cameraFar,
    cameraNear,
    cameraProjectionMatrix,
    cameraViewMatrix,
    clamp,
    dot,
    exp,
    float,
    Fn,
    fwidth,
    If,
    length,
    Loop,
    max,
    min,
    mix,
    normalize,
    positionGeometry,
    screenSize,
    screenUV,
    select,
    smoothstep,
    sqrt,
    texture3D,
    uniform,
    varying,
    varyingProperty,
    vec2,
    vec3,
    vec4,
    perspectiveDepthToViewZ,
    viewportDepthTexture,
    viewZToPerspectiveDepth,
} from "three/tsl";
import { readHeight } from "../../world/land";
import { readHeightNode } from "../land/heightNodes";
import { atmosphere } from "../sky";
import { isFilm } from "../film";
import { shown } from "../scene";
import { isWarming } from "../warm";
import { createFlames } from "./flames";
import { createScan, readScanOn, scanSpot, scanUniforms } from "./scan";
import { cloudBase, mainSpot, makeAxis, makeRadius, pickSpot, pickStorm, readAxis as mainAxis, readPicked, readRadius as mainRadius, skyBehind, skyBroad, stormUniforms } from "./atmosphere";
import { readStormNoise } from "./noise";
import { readFirst } from "./nearest";
import { stepOthers } from "./others";
import { areMany } from "./storms";
import { lookWhere, workedOut } from "../where";

const u = stormUniforms;

/** The way this pixel looks. */
const readWay = () => {
    const ndc = vec2(screenUV.x, screenUV.y.oneMinus()).mul(2).sub(1);
    const far = u.unproject.mul(vec4(ndc.x, ndc.y, 0.5, 1)) as any;
    return normalize(far.xyz.div(far.w).sub(u.eye)) as any;
};

/** How deep each ray's share of the funnel lies: at the funnel's middle,
 *  or a hand over the ground where the ray lands first, so a rise in the
 *  land never cuts the dust off in a hard line. */
const makeFunnelDepth = (strides: number, halves: number, isMany: boolean) => Fn(([rd, shown]: [any, any]) => {
    const flat = vec2(rd.x, rd.z);
    const spot = isMany ? pickSpot(rd) : mainSpot;
    const foot = vec2(spot.foot.x, spot.foot.y).add(spot.lean.mul(0.25)).sub(vec2(u.eye.x, u.eye.z));
    const middle = max(dot(foot, flat).div(max(dot(flat, flat), 0.02)), 2);
    //  Where the ray first meets the land before the funnel's middle: walked
    //  over the true rise and fall, or a swell of the field cuts the foot.
    const land = float(1e5).toVar();
    If(rd.y.lessThan(0.05).and(middle.lessThan(260)).and(shown.greaterThan(0.004)), () => {
        Loop({ start: 1, end: (strides + 1) as any, type: "int", condition: "<" }, ({ i }: any) => {
            const t = middle.mul(float(i).div(strides)) as any;
            const p = u.eye.add(rd.mul(t)) as any;
            If(p.y.lessThan(readHeightNode(vec2(p.x, p.z)).add(0.4)), () => {
                //  To the very spot, so the dust lies on the land and behind
                //  whatever stands there.
                const low = t.sub(middle.div(strides)).toVar() as any;
                const high = float(t).toVar() as any;
                Loop({ start: 0, end: halves as any, type: "int", condition: "<", name: "k" } as any, () => {
                    const half = low.add(high).mul(0.5).toVar() as any;
                    const q = u.eye.add(rd.mul(half)) as any;
                    const isUnder = q.y.lessThan(readHeightNode(vec2(q.x, q.z)).add(0.22)) as any;
                    high.assign(select(isUnder, half, high));
                    low.assign(select(isUnder, low, half));
                });
                land.assign(max(low, 1));
                Break();
            });
        });
    });
    const away = min(middle, land);
    return cameraViewMatrix.mul(vec4(u.eye.add(rd.mul(away)), 1)) as any;
});
/** Bare, the veil is a net over the screen, and each of its corners is laid at the funnel's
 *  depth there. A depth written by the dot would keep a phone's card from sorting it out early. */
const net = { across: 48, down: 27 };
const readWayAt = (x: any, y: any) => {
    const far = u.unproject.mul(vec4(x, y, 0.5, 1)) as any;
    return normalize(far.xyz.div(far.w).sub(u.eye)) as any;
};
const readCornerWay = () => readWayAt(positionGeometry.x, positionGeometry.y);
/** Every cell of the net has corners of its own, and its middle in `cell`. */
function makeNet() {
    const { across, down } = net;
    const [corners, cells, index]: [number[], number[], number[]] = [[], [], []];
    for (let y = 0; y < down; y++)
        for (let x = 0; x < across; x++) {
            const first = corners.length / 3;
            for (const [right, up] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
                corners.push(((x + right) / across) * 2 - 1, ((y + up) / down) * 2 - 1, 0);
                cells.push((x + 0.5) / across, 1 - (y + 0.5) / down);
            }
            index.push(first, first + 1, first + 2, first, first + 2, first + 3);
        }
    const made = new BufferGeometry();
    made.setAttribute("position", new Float32BufferAttribute(corners, 3));
    made.setAttribute("cell", new Float32BufferAttribute(cells, 2));
    made.setIndex(index);
    return made;
}
/** How far from a cell's middle its corners are looked at, in cells: a little past them, for the
 *  picture is read softly. */
const lookPast = 0.62;
/** Which storm all of a cell belongs to, by its middle and its corners, or -1 where they say two: only there each dot asks for itself. */
const cellStorm = /*@__PURE__*/ varyingProperty("float", "cellStorm") as any;
const readCellStorm = (cell: any) => {
    const said = float(-1).toVar() as any;
    Loop({ start: 0, end: 5 as any, type: "int", condition: "<", name: "look" } as any, ({ look }: any) => {
        const x = select(look.equal(0), float(0), select(look.equal(1).or(look.equal(3)), float(-0.5), float(0.5))) as any;
        const y = select(look.equal(0), float(0), select(look.lessThan(3), float(-0.5), float(0.5))) as any;
        const at = cell.add(vec2(x.div(net.across), y.div(net.down))) as any;
        const { which, clear } = pickStorm(readWayAt(at.x.mul(2).sub(1), at.y.mul(-2).add(1)));
        said.assign(select(clear.greaterThan(0.999).and(look.equal(0).or(said.equal(float(which)))), float(which), float(-1)));
        If(said.lessThan(0), () => {
            Break();
        });
    });
    return said;
};
const layNet = (isMany: boolean) => Fn(() => {
    //  Most of the screen has no storm on it: such a cell is folded away, and costs no dot.
    const cell = attribute("cell", "vec2") as any;
    const lookAt = (x: number, y: number) => (atmosphere.picture.sample(cell.add(vec2((x * lookPast) / net.across, (y * lookPast) / net.down))) as any).level(0).a;
    const most = max(max(max(lookAt(-1, -1), lookAt(1, -1)), max(lookAt(-1, 1), lookAt(1, 1))), lookAt(0, 0)) as any;
    const said = vec4(0, 0, 2, 1).toVar() as any;
    If(most.greaterThan(0.003), () => {
        const laid = cameraProjectionMatrix.mul(makeFunnelDepth(6, 4, isMany)(readCornerWay(), float(1))) as any;
        said.assign(vec4(positionGeometry.x, positionGeometry.y, laid.z.div(laid.w), 1));
        if (isMany) cellStorm.assign(readCellStorm(cell));
    });
    return said;
});

/** Metres of storm a solid thing may stand behind and still show through. */
const softness = 16;
/** 1 where the storm covers all, less where a thing that stands on the land is
 *  only just inside it: with one depth for the whole of the storm, a barn half
 *  in it would be cut in a hard line. */
const readCover = /*@__PURE__*/ Fn(([funnelDepth]: [any]) => {
    const rd = readWay().toVar();
    const slant = min(cameraViewMatrix.mul(vec4(rd, 0)).z, -0.05) as any;
    const thing = perspectiveDepthToViewZ(viewportDepthTexture().r, cameraNear, cameraFar).div(slant).toVar() as any;
    const storm = perspectiveDepthToViewZ(funnelDepth, cameraNear, cameraFar).div(slant) as any;
    const at = u.eye.add(rd.mul(min(thing, 400))) as any;
    //  The dust that lies on the land itself stays whole.
    const isStanding = smoothstep(0.35, 1.6, at.y.sub(readHeightNode(vec2(at.x, at.z)))).mul(smoothstep(400, 300, thing)) as any;
    return mix(float(1), smoothstep(0, softness, thing.sub(storm)), isStanding);
});

/** The looks round a pixel, in dots of the screen, and the share of the one at the pixel itself. */
const looks = { across: uniform(new Vector2(1.7, 0.68)), along: uniform(new Vector2(-0.68, 1.7)), middle: uniform(0.32) };
/** Dots of the small picture from a pixel to each look at it, for a picture under a third of the
 *  screen: with few steps each of its dots differs from the next, and a narrower look shows that
 *  as a mesh on the cloud's edge. This one is a tent over nine of them, which evens it out. */
const spread = 0.7;
/** Lays the picture over the screen: `share` is its side to the screen's, `isCoarse` for one of few steps. */
export function setSoftness(share: number, isCoarse: boolean) {
    const far = spread / Math.max(share, 0.05);
    looks.across.value.set(isCoarse ? far : 1.7, isCoarse ? far : 0.68);
    looks.along.value.set(isCoarse ? -far : -0.68, isCoarse ? far : 1.7);
    looks.middle.value = isFilm ? 1 : isCoarse ? 0 : 0.32;
}
/** The picture at this pixel, its neighbors with it: the picture is half the
 *  screen's size, and its grain would show at the funnel's edge. */
const readSoftly = (isBare: boolean) => {
    //  Bare, the picture is softened at its own size (atmosphere.ts), so one look does.
    if (isBare) return atmosphere.picture.sample(screenUV) as any;
    const step = screenSize.reciprocal();
    const at = (off: any) => atmosphere.picture.sample(screenUV.add(step.mul(off))) as any;
    const { across, along, middle } = looks as any;
    return at(vec2(0)).mul(middle).add(at(across).add(at(along)).add(at(across.negate())).add(at(along.negate())).mul(float(1).sub(middle).div(4)));
};

/** The fine grain of the funnel's face, at the screen's own size: the picture
 *  is half of it and keeps a history, so up close it holds shape and light and
 *  no detail. The streaks lie on the funnel's own round and turn with it.
 *  x is how much light a streak catches, 1 for none; y its height, 0 to 1;
 *  z and w how bright and how white the reading's sheet of light lies on it. */
const makeGrain = (isBare: boolean, isMany: boolean) => Fn(([shown]: [any]) => {
    const said = vec4(1, 0.5, 0, 0).toVar();
    /** The reading lies on one storm alone. */
    const readLight = (at: any, relief: any, facing: any, own: any) => {
        const light = readScanOn(at, relief, facing) as any;
        return own ? light.mul(select(abs(own.sub(scanSpot.own)).lessThan(0.5), float(1), float(0))) : light;
    };
    //  Most of the screen has no funnel on it, and pays nothing. Bare, so thin a storm takes no streak either.
    If(shown.greaterThan(isBare ? 0.1 : 0.004), () => {
    const noise = readStormNoise();
    const rd = readWay().toVar();
    const flat = vec2(rd.x, rd.z);
    const flatLength = max(dot(flat, flat), 0.0004);
    const picked = isMany ? (isBare ? readPicked(cellStorm, rd) : pickSpot(rd)) : undefined;
    const [which, clear] = [picked ?? mainSpot, picked?.clear ?? float(1)] as const;
    const [readAxis, readRadius] = isMany ? [makeAxis(which), makeRadius(which)] : [mainAxis, mainRadius];
    const foot = vec2(which.foot.x, which.foot.y).sub(vec2(u.eye.x, u.eye.z));
    const away = max(dot(foot, flat).div(flatLength), 0).toVar();
    /** How squarely the ray meets the face, 0 at the outline. */
    const square = float(0).toVar();
    /** How far the last look for the face still moved it, over its distance.
     *  Where it has not settled, up under the flare, no streak is drawn. */
    const loose = float(0).toVar();
    //  Where the ray meets the round, which leans and widens with height.
    Loop({ start: 0, end: 3 as any, type: "int", condition: "<" }, () => {
        const h = clamp(u.eye.y.add(rd.y.mul(away)), 0, cloudBase + 20) as any;
        const hub = readAxis(h).sub(vec2(u.eye.x, u.eye.z)) as any;
        const mid = dot(hub, flat).div(flatLength) as any;
        const off = hub.sub(flat.mul(mid)) as any;
        const wide = readRadius(h).add(exp(h.div(-7)).mul(10)) as any;
        square.assign(sqrt(max(float(1).sub(dot(off, off).div(wide.mul(wide))), 0)));
        const half = sqrt(max(wide.mul(wide).sub(dot(off, off)), 0).div(flatLength)) as any;
        const next = max(select(mid.sub(half).greaterThan(3), mid.sub(half), mid.add(half)), 1).toVar() as any;
        loose.assign(abs(next.sub(away)).div(next));
        away.assign(next);
    });
    const p = u.eye.add(rd.mul(away)) as any;
    //  The land dips under zero in places, and so does the face.
    const h = clamp(p.y, -24, cloudBase + 20) as any;
    const arm = vec2(p.x, p.z).sub(readAxis(h)) as any;
    const round = atan(arm.y, arm.x).div(Math.PI * 2) as any;
    const t = u.seconds;
    //  Wide along the turn and thin across it, so a streak moves along itself.
    const spot = round.add(h.mul(0.013)).sub(t.mul(0.258)).toVar();
    const layer = (around: number, tall: number, rise: number, lit: number) => {
        const at = vec3(spot.mul(around), h.div(tall).sub(t.mul(rise)), t.mul(0.05).add(around * 0.137));
        const here = texture3D(noise, at, 0) as any;
        //  Its upper, sunward side is lit and the crease under it is not.
        const above = texture3D(noise, at.add(vec3(lit, 0.045, 0)), 0) as any;
        return vec2(here.r, here.r.sub(above.r));
    };
    //  A thread: long down the helix the wall is wound in, thin across it.
    //  It winds a whole number of times, so it meets itself.
    const spun = round.sub(t.mul(0.258)).toVar() as any;
    //  Its strands bunch and part: none runs straight for long.
    const readWaver = () => (texture3D(noise, vec3(spun.mul(3), h.div(26).sub(t.mul(0.16)), float(0.62)), 0).r as any).sub(0.5).mul(3.4);
    const wind = (waver: any, around: number, tall: number, rise: number, lit: number) => {
        const at = vec3(spun.mul(around), h.add(waver).div(tall).add(spun.mul(Math.round(62 / tall))).sub(t.mul(rise)), t.mul(0.05).add(around * 0.137));
        const here = texture3D(noise, at, 0) as any;
        const above = texture3D(noise, at.add(vec3(lit, 0.06, 0)), 0) as any;
        return vec2(here.r, here.r.sub(above.r));
    };
    const way = vec2(u.sun.x, u.sun.z) as any;
    const across = arm.x.mul(way.y).sub(arm.y.mul(way.x));
    //  Over a few degrees where it faces the sun, or its light would turn on a line there.
    const lean = clamp(across.div(max(length(arm).mul(length(way)), 0.001)).mul(4), -1, 1).mul(0.03) as any;
    const isRead = scanUniforms.strength.add(scanUniforms.mineStrength).greaterThan(0) as any;
    if (isBare) {
        const settled = smoothstep(-0.1, 0.6, square).mul(smoothstep(5, 16, away)).mul(smoothstep(420, 160, away)).mul(smoothstep(-1, 2.5, p.y.sub(u.ground))).mul(smoothstep(cloudBase * 0.72, 38, h)).mul(smoothstep(0.3, 0.06, loose)).mul(clear).toVar() as any;
        //  Where it has no share and no reading lies on it, no lump is looked for.
        If(settled.greaterThan(0).or(isRead), () => {
            //  One layer of lumps, and the reading's ring over them.
            const big = layer(9, 9, 0.3, lean).toVar() as any;
            const lit = clamp(float(1).add(big.x.sub(0.5).mul(0.7)).add(big.y.mul(1.6)), 0.4, 1.8);
            said.assign(vec4(mix(float(1), lit, settled) as any, float(0.5), readLight(p, big.x, square, which.own) as any));
        });
        return;
    }
    const near = smoothstep(120, 45, away).toVar() as any;
    const beside = smoothstep(62, 26, away).toVar() as any;
    /** Metres of the face from a dot to the next. */
    const coarse = workedOut(length(fwidth(p)), float(0));
    //  Gone right at the lens, far off, and up in the cloud.
    const settled = smoothstep(mix(float(0.12), float(-0.1), beside), 0.6, square).mul(smoothstep(5, 16, away)).mul(smoothstep(420, 160, away)).mul(smoothstep(-1, mix(float(2.5), float(17), smoothstep(-0.12, -0.45, rd.y)), p.y.sub(u.ground))).mul(smoothstep(cloudBase * 0.72, 38, h)).mul(smoothstep(1.1, 0.35, coarse)).mul(smoothstep(0.3, 0.06, loose)).mul(u.crisp).mul(clear).toVar() as any;
    //  Where none of it shows and no reading lies on it, nothing is looked for. Beside it the soft edge tears along it too.
    If(settled.greaterThan(0).or(beside.greaterThan(0)).or(isRead), () => {
        const big = layer(5, 15, 0.3, lean) as any;
        const waver = lookWhere(near.greaterThan(0), float(0), readWaver);
        const fine = lookWhere(near.greaterThan(0), vec2(0.5, 0), () => wind(waver, 9, 5.2, 0.5, lean), waver);
        //  Beside it, threads a hand wide and black creases between them: they
        //  are what a driver sees spin.
        const thread = lookWhere(beside.greaterThan(0), vec2(0.5, 0), () => wind(waver, 16, 1.9, 1.1, lean));
        //  Billows a car's size, that the strands only tear at: cloud and dirt,
        //  and nowhere combed.
        const lump = layer(9, 9, 0.35, lean) as any;
        const torn = smoothstep(0.4, 0.62, texture3D(noise, vec3(spot.mul(6), h.div(21).add(0.3), float(0.85)), 0).r as any).mul(0.8).add(0.2).toVar() as any;
        const height = mix(mix(big.x.mul(0.6).add(lump.x.mul(0.4)), big.x.mul(0.4).add(lump.x.mul(0.35)).add(fine.x.mul(0.25)), near), big.x.mul(0.25).add(lump.x.mul(0.35)).add(fine.x.mul(0.25)).add(thread.x.mul(0.15)), beside).toVar();
        const relief = big.y.mul(mix(float(0.9), float(1.7), beside)).add(fine.y.mul(mix(torn.mul(0.8), torn.mul(1.5), beside)).mul(near)).add(lump.y.mul(mix(float(1.5), float(2.1), beside))).add(thread.y.mul(0.9).mul(beside).mul(torn));
        const crease = smoothstep(0.48, 0.34, height).mul(beside).mul(0.16);
        const light = float(1).add(height.sub(0.5).mul(mix(float(0.6), float(0.7), beside))).add(relief.mul(mix(float(1), float(0.5), beside))).mul(crease.oneMinus());
        //  Some ridges catch the light and most do not.
        const some = smoothstep(0.3, 0.7, texture3D(noise, vec3(spot.mul(2), h.div(70), float(0.4)), 0).r as any).mul(0.75).add(0.25) as any;
        const share = settled.mul(mix(some, float(1), beside.mul(0.45)));
        said.assign(vec4(mix(float(1), clamp(light, 0.4, 1.8), share) as any, mix(mix(float(0.5), height, share), height.sub(0.5).mul(1.8).add(0.5), beside) as any, readLight(p, height, square, which.own) as any));
    });
    });
    return said;
});

/** The sky's dome and the funnel before it, both windows onto the one
 *  picture. */
export function createStorm(isBare: boolean) {
    const group = new Group();
    const sky = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false });
    //  Past the land's end, under the horizon, the sky alone: the funnel is
    //  laid over it as over the land.
    const skyward = readWay();
    //  Just over the horizon the funnel is still laid on top, so there the dome
    //  holds the plain sky behind it, or its vapor would count twice.
    const readPicture = () => readSoftly(isBare);
    const domed = readPicture().toVar();
    const isWhole = max(smoothstep(0, 0.14, skyward.y), smoothstep(0.04, 0, domed.a));
    sky.colorNode = Fn(() => {
        //  Before the horizon is asked for, or a side of that would look at the picture once more.
        const seen = domed.rgb.toVar() as any;
        //  Only a band over the horizon shows the plain sky at all.
        const share = select(skyward.y.lessThan(0), float(0), isWhole).toVar() as any;
        If(share.lessThan(1), () => {
            seen.assign(mix(skyBehind(skyward), seen, share));
        });
        return seen;
    })();
    sky.fog = false;
    const dome = new Mesh(new SphereGeometry(5000, 24, 12), sky);
    //  Last of all that is solid: only what nothing stands before is worked out.
    dome.renderOrder = 60;
    dome.frustumCulled = false;
    /** The funnel before the sky, for one storm or for more. */
    const makeVeil = (isMany: boolean) => {
        const front = new MeshBasicNodeMaterial({ side: BackSide, transparent: true, depthWrite: false });
        const seen = readPicture().toVar();
        //  Below the horizon the picture holds the open sky behind the funnel too,
        //  where the land stands: what is laid over the land is the funnel alone.
        const way = readWay();
        //  Taken out by brightness, so a thin edge keeps its hue.
        const weigh = vec3(0.3, 0.59, 0.11);
        const bright = max(dot(seen.rgb, weigh), 0.0001);
        const share = bright.sub((isBare ? (varying(dot(skyBroad(readCornerWay()), weigh)) as any) : dot(skyBehind(way), weigh)).mul(seen.a.oneMinus())).div(bright.mul(max(seen.a, 0.04)));
        const alone = seen.rgb.mul(clamp(share, 0.12, 1.4));
        const grain = makeGrain(isBare, isMany)(seen.a).toVar() as any;
        const color = mix(alone, seen.rgb, smoothstep(0, 0.14, way.y)).mul(mix(float(1), grain.x, smoothstep(0.1, 0.6, seen.a))).add(mix(scanUniforms.color as any, vec3(1), grain.w).mul(grain.z.max(0)).add((scanUniforms.mineColor as any).mul(grain.z.negate().max(0))).mul(smoothstep(0.2, 0.8, seen.a)));
        //  A soft edge tears along the same streaks.
        const thin = seen.a.mul(seen.a.oneMinus()).mul(4) as any;
        /** Most of the screen has no storm on it, and is done with after the first look. */
        const isLaid = seen.a.greaterThan(isBare ? 0.004 : 0.001) as any;
        const deep = isBare
            ? undefined
            : (Fn(() => {
                  const said = float(1).toVar() as any;
                  If(isLaid, () => {
                      said.assign(clamp(viewZToPerspectiveDepth(makeFunnelDepth(8, 6, isMany)(way, seen.a).z, cameraNear, cameraFar), 0, 1));
                  });
                  return said;
              })().toVar() as any);
        const laid = clamp(seen.a.add(grain.y.sub(0.5).mul(thin).mul(0.5)), 0, 1);
        //  A phone's card draws in tiles, and to read the depth in the middle of a
        //  picture it must put them all away and take them up again.
        const much = deep ? laid.mul(readCover(deep)) : laid;
        const painted = Fn(() => {
            const said = vec4(0).toVar();
            If(isLaid, () => {
                said.assign(vec4(color, much));
            });
            return said;
        })().toVar() as any;
        [front.colorNode, front.opacityNode] = [painted.rgb, painted.a];
        if (deep) front.depthNode = deep;
        else Object.assign(front, { vertexNode: layNet(isMany)() as any, side: DoubleSide });
        front.fog = false;
        const veil = new Mesh(isBare ? makeNet() : new SphereGeometry(60, 16, 8), front);
        veil.renderOrder = 20;
        veil.frustumCulled = false;
        veil.name = front.name = "storm front";
        return veil;
    };
    const veil = makeVeil(false);
    let veils: Mesh | undefined;
    let flames: ReturnType<typeof createFlames> | undefined;
    const scan = isBare ? undefined : createScan();
    //  The names a profile lists and hides them by.
    if (scan) scan.name = "storm scan";
    dome.name = sky.name = "storm sky";
    group.add(dome, veil, ...(scan ? [scan] : []));
    let wasX = 0;
    let wasZ = 0;
    return {
        object: group,
        /** The veil for more than one storm and the flames of the last, made once: what is built of them ahead stands for the ones drawn. */
        readVeils(): [Mesh, Group] {
            if (!veils) group.add((veils = makeVeil(true)));
            if (!flames) group.add((flames = createFlames(isBare)).object);
            veils.visible = false;
            return [veils, flames.object];
        },
        update(camera: PerspectiveCamera) {
            const storm = shown.storms[readFirst()]!;
            stepOthers();
            u.seconds.value = shown.clock % 4000;
            const movedX = storm.x - wasX;
            const movedZ = storm.z - wasZ;
            const isJump = Math.abs(movedX) + Math.abs(movedZ) > 12;
            u.moved.value.set(isJump ? 0 : movedX, isJump ? 0 : movedZ);
            u.turned.value = isJump ? 0 : shown.delta * 1.62;
            wasX = storm.x;
            wasZ = storm.z;
            u.foot.value.set(storm.x, storm.z, 1);
            u.lean.value.set(storm.leanX, storm.leanZ);
            const at = shown.mine?.position ?? camera.position;
            u.ground.value = readHeight(at.x, at.z);
            dome.position.copy(camera.position);
            veil.position.copy(camera.position);
            const isMany = areMany() && !!veils;
            veil.visible = !isMany;
            flames?.update();
            if (veils) {
                veils.visible = isMany;
                veils.position.copy(camera.position);
            }
            if (!scan) return;
            scan.position.copy(camera.position);
            //  It lies over the whole picture: with no reading it is not drawn.
            scan.visible = isWarming() || scanUniforms.strength.value > 0.002;
        },
    };
}
