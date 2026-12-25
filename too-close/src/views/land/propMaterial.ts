import { MeshLambertNodeMaterial, MeshStandardNodeMaterial, Vector3 } from "three/webgpu";
import { abs, attribute, cameraPosition, clamp, cos, dot, float, floor, Fn, fract, length, max, min, mix, normalGeometry, normalize, positionGeometry, positionWorld, pow, reflect, screenCoordinate, sin, smoothstep, step, texture3D, transformNormalToView, uniform, uv, varying, vec2, vec3, vec4 } from "three/tsl";
import { withAir } from "../air";
import { lookWhere } from "../where";
import { particleClock } from "../effects/particles";
import { readReflectedSky } from "../sky";
import { stormUniforms } from "../storm/atmosphere";
import { readPull } from "../storm/near";
import { readStormNoise } from "../storm/noise";
import { axisOf, bendSheet, bumpNormal, flyFrom, hidesFoot, turnBy } from "./flight";
import { lies, Skin } from "./pieces";
import { Build, Ground, readBuildDetail, readBuildScan, readBuildScanWhere, readGroundScanWhere } from "./scans";
import { readSprays } from "./sprays";

//  One material for everything that stands on the land. The vertex half holds
//  each thing up until it breaks, then carries its pieces off one after
//  another. The other half paints boards, tin, brick and leaves.

const isSkin = (skin: any, value: Skin): any => step(value - 0.5, skin).mul(step(skin, value + 0.5));
export const hashOf = /*@__PURE__*/ Fn(([value]: [any]) => fract(sin(value.mul(78.233).add(1.7)).mul(43758.5453)));

const scanBySkin: readonly Build[] = [
    Build.Planks, Build.Planks, Build.Siding, Build.Tin, Build.Rust, Build.Shingles, Build.Brick, Build.Bark,
    Build.Planks, Build.Planks, Build.Planks, Build.Planks, Build.Tin, Build.Bark, Build.Planks,
];

/** What a face is painted with: `tint` with its skin, the face's own metres,
 *  the thing's own metres, and `weather`: 0 red boards, 0.45 white, 0.9 bare. */
export function paintSkin(tint: any, at: any, local: any, own: any, weather: any) {
    const skin = tint.w.add(0.01).toVar() as any;
    const noise = readStormNoise();
    const layer = scanBySkin.slice(1).reduce((held: any, value, index) => skin.greaterThan(index + 0.5).select(float(value), held), float(scanBySkin[0] ?? 0)) as any;
    const isBark = isSkin(skin, Skin.Bark);
    const span = float(2).sub(isBark.mul(0.7)) as any;
    const scan = readBuildScan(at.div(span), layer) as any;
    const detail = readBuildDetail(at.div(span), layer) as any;
    const blotch = texture3D(noise, local.mul(vec3(0.21, 0.09, 0.21)).add(own)).r as any;
    const isBoards = isSkin(skin, Skin.Boards);
    const streak = lookWhere(isBoards.add(isSkin(skin, Skin.Tin)).greaterThan(0), float(0), () => texture3D(noise, vec3(at.x.mul(0.45), at.y.mul(0.035).add(own), 0.3), 0).r);
    const isScanned = step(0.5, skin).mul(step(skin, Skin.Bark + 0.5)).add(isSkin(skin, Skin.Timber)).add(isSkin(skin, Skin.Sail)) as any;
    //  Some barns were never painted, and some only once.
    const bareWood = vec3(0.135, 0.112, 0.09);
    const paint = weather.greaterThan(0.7).select(bareWood, weather.greaterThan(0.3).select(vec3(0.4, 0.38, 0.33), tint.xyz));
    let color: any = mix(tint.xyz, paint, isBoards).mul(mix(vec3(1), scan, isScanned));
    const bare = smoothstep(0.5, 0.68, streak.mul(0.6).add(blotch.mul(0.3)).add(scan.x.mul(0.06))).mul(isBoards);
    color = mix(color, bareWood.mul(scan), bare.mul(0.8));
    //  Rust runs down tin from its nails and laps.
    const rust = smoothstep(0.52, 0.66, streak.mul(0.6).add(blotch.mul(0.4))).mul(isSkin(skin, Skin.Tin));
    color = mix(color, vec3(0.16, 0.06, 0.025).mul(scan), rust.mul(0.8));
    color = mix(color, color.mul(vec3(1.05, 0.62, 0.42)), isSkin(skin, Skin.Rust));
    color = color.mul(mix(float(1), mix(float(0.7), float(1.12), blotch), isScanned));
    const isHay = isSkin(skin, Skin.Straw);
    //  Stalks laid along the face's own grain: the field's scan, drawn out
    //  twice over so no straw is met again. Sun and rain have grayed the skin.
    const isStraw = isHay.greaterThan(0);
    const straws = readGroundScanWhere(isStraw, vec2(at.x.mul(1.35), at.y.mul(0.42)), float(Ground.Straw)).mul(readGroundScanWhere(isStraw, vec2(at.x.mul(0.52).add(at.y.mul(0.07)).add(0.31), at.y.mul(0.2)), float(Ground.Straw)).mul(0.7).add(0.3)) as any;
    const weathered = mix(tint.xyz, (vec3 as any)(dot(tint.xyz, vec3(0.4, 0.45, 0.15))).mul(vec3(1.1, 0.96, 0.66)), smoothstep(0.35, 0.65, blotch).mul(0.42).add(0.06)) as any;
    color = mix(color, weathered.mul(mix(vec3(1), straws, 0.9)), isHay);
    const isTin = max(isSkin(skin, Skin.Tin), isSkin(skin, Skin.Sail)) as any;
    return { color, detail, rust, isTin, isScanned, skin };
}

/** The same for what has been torn loose already: its broken ends are raw. */
export function paintLoot(tint: any, at: any, local: any, own: any, weather: any) {
    const isEnd = step(Skin.TornBoards - 0.5, tint.w) as any;
    return mix(paintSkin(vec4(tint.xyz, mix(tint.w, float(Skin.Timber), isEnd)), at, local, own, weather).color, rawWood(at, isEnd), isEnd);
}
/** Looked at only where `much` of it shows. */
const rawWood = (at: any, much: any): any => vec3(0.38, 0.262, 0.15).mul(readBuildScanWhere(much.greaterThan(0), at.mul(vec2(2.2, 0.35)), float(Build.Planks)));

//  Where a truck went in, beside the thing's middle: metres along its own way and across it, in one number below 0, so a
//  thing takes no more of the card's inputs than it has.
const steps = 8;
const half = 16;
const across = 256;
/** `broke`'s last number for a truck's blow: its nose `along` its way and `aside` of it, from the thing's middle. */
export const packBlow = (along: number, aside: number) => {
    const part = (value: number) => Math.min(across - 1, Math.max(0, Math.round((value + half) * steps)));
    return -(part(along) * across + part(aside) + 1);
};
/** The part of a truck's speed its blow has in `broke`. */
export const rammedShare = 0.55;
/** How a truck takes a thing apart: what its nose meets goes as it meets it, and what is beside its way or over it
 *  falls behind it. Metres and seconds. */
export const opening = { ahead: 1.6, wide: 1.9, perAside: 0.055, high: 3, perHigh: 0.075, most: 1.1 };

/** The player's car as drawn: what stands over it is thinned. */
export const mineAt = uniform(new Vector3(0, -999, 0));

/** 0 for a loose thing at `place` that would fill the lens or come between it
 *  and the player's car, 1 once it is `room` metres clear of both. The way
 *  between them ends `past` metres behind the car, or before it below 0. */
export const clearOfSight = (place: any, room: any, past = 2): any => {
    const toCar = mineAt.sub(cameraPosition) as any;
    const far = max(length(toCar), 0.1) as any;
    const onward = toCar.div(far) as any;
    const off = place.sub(cameraPosition) as any;
    //  Another's car, or none, is not to be kept in sight.
    const along = clamp(dot(off, onward), 0, far.lessThan(40).select(max(far.add(past), 0), 0)) as any;
    return smoothstep(float(room).mul(0.45), room, length(off.sub(onward.mul(along))));
};

/** The same way kept free for what flies by: `place`, moved out of it and up. Nothing is drawn small for it, which would be
 *  a thing that vanishes in plain sight. */
export const pushAside = (place: any, room: any, past = 2): any => {
    const toCar = mineAt.sub(cameraPosition) as any;
    const far = max(length(toCar), 0.1) as any;
    const onward = toCar.div(far) as any;
    const off = place.sub(cameraPosition) as any;
    const along = clamp(dot(off, onward), 0, far.lessThan(40).select(max(far.add(past), 0), 0)) as any;
    const out = off.sub(onward.mul(along)).toVar() as any;
    const by = smoothstep(float(room).mul(1.5), 0, length(out)).mul(room).mul(0.6) as any;
    return place.add(normalize(vec3(out.x, abs(out.y).add(0.2), out.z)).mul(by));
};

/** 0 to 1, how much of what is at `place` is taken out of the picture, by dots, so the player's truck is seen: all of it
 *  within `inner` metres of the way from the lens to the truck, nothing past `outer`, and nothing that is as far off as the
 *  truck's own back, `before` its middle. What is ahead of the truck or beside it is whole until it is hit. */
export const clearing = { outer: 2.2, inner: 1.3, before: 2.2 };
const readBefore = (place: any): any => {
    const sightLine = mineAt.sub(cameraPosition) as any;
    const toCar = max(length(sightLine), 0.1) as any;
    return smoothstep(clearing.before, clearing.before + 0.6, toCar.sub(dot(place.sub(cameraPosition), sightLine.div(toCar))));
};
export const readClearing = (place: any): any => {
    const sightLine = mineAt.sub(cameraPosition) as any;
    const toCar = max(length(sightLine), 0.1) as any;
    const onward = sightLine.div(toCar) as any;
    const off = place.sub(cameraPosition) as any;
    const aside = length(off.sub(onward.mul(clamp(dot(off, onward), 0, toCar)))) as any;
    return smoothstep(clearing.inner, clearing.outer, aside).oneMinus().mul(readBefore(place)).mul(step(toCar, 40));
};
/** The same for a tree, whose trunk stands at `foot`: with that ahead of the truck or beside it, no low leaf of it thins. */
export const isTreeBefore = (foot: any): any => readBefore(foot.add(vec3(0, 1.5, 0)));
/** A number from 0 to 1 for each dot of the picture, no two near ones alike. */
const readDots = (): any => fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189));

export enum Stand {
    Plain,
    /** Trees: cards of leaves, cut out, that sway. */
    Leafy,
    /** Poles, which thicken far off so their wires are never left alone. */
    Thin,
}

/** The material of a standing thing. Each instance has `stand` (its place and
 *  its yaw), `broke` (when it broke, the blow's x and z, 1 for the funnel's or where a truck went in)
 *  and `own` (size, its own number, weather, seconds it takes to go). */
export function makePropMaterial(kind: Stand, isBare = false) {
    const isLeafy = kind === Stand.Leafy;
    //  Leaves have no gloss: seen from behind, the low sun would whiten them.
    const material = (isLeafy || isBare ? new MeshLambertNodeMaterial({ side: isLeafy ? 2 : 0 }) : new MeshStandardNodeMaterial({ roughness: 0.9 })) as MeshStandardNodeMaterial;
    const tint = attribute("tint", "vec4") as any;
    const pivot = attribute("pivot", "vec4") as any;
    const stand = attribute("stand", "vec4") as any;
    const broke = attribute("broke", "vec4") as any;
    const own = attribute("own", "vec4") as any;
    const c = cos(stand.w) as any;
    const s = sin(stand.w) as any;
    const yawed = (v: any): any => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
    const seed = hashOf(pivot.x.mul(3.1).add(pivot.y.mul(7.7)).add(pivot.z.mul(1.3)).add(own.y.mul(31))) as any;
    const seedB = hashOf(seed.mul(17).add(0.3)) as any;
    const skin = tint.w;
    const seconds = stormUniforms.seconds;
    const { inward, far } = readPull(stand.xz);
    const scale = own.x;
    //  By the funnel it goes in its own order. By a truck, from where the nose meets it.
    const isTaken = max(broke.w, 0) as any;
    const isRammed = step(broke.w, -0.5) as any;
    const blowSpeed = max(length(broke.yz), 0.5) as any;
    const blowWay = broke.yz.div(blowSpeed) as any;
    const spot = yawed(pivot.xyz.mul(scale)) as any;
    const packed = broke.w.negate().sub(1) as any;
    const wentAlong = floor(packed.div(across)) as any;
    const wentAside = packed.sub(wentAlong.mul(across)) as any;
    const fromNose = spot.x.mul(blowWay.x).add(spot.z.mul(blowWay.y)).sub(wentAlong.div(steps).sub(half)) as any;
    const fromTrack = abs(spot.z.mul(blowWay.x).sub(spot.x.mul(blowWay.y)).sub(wentAside.div(steps).sub(half))) as any;
    const isBeside = smoothstep(opening.wide, opening.wide + 3, fromTrack).max(smoothstep(opening.high, opening.high + 3, spot.y)).mul(isRammed) as any;
    const opens = isLeafy
        ? pivot.w.mul(own.w).mul(0.3)
        : max(fromNose.sub(opening.ahead), 0).mul(rammedShare).div(blowSpeed).add(max(fromTrack.sub(opening.wide), 0).mul(opening.perAside)).add(max(spot.y.sub(opening.high), 0).mul(opening.perHigh)).min(opening.most) as any;
    //  A post that would be left standing in the way it went goes too.
    const isInWay = isRammed.mul(step(0.5, pivot.y)).mul(step(fromTrack, 2.4)).mul(step(lies + 0.5, pivot.w)) as any;
    const isStaying = step(5, pivot.w).mul(isInWay.oneMinus()) as any;
    const waits = mix(pivot.w.mul(own.w), opens, isRammed) as any;
    const since = particleClock.sub(broke.x).sub(waits) as any;
    const age = max(since, 0).mul(isStaying.oneMinus()) as any;
    const pivotSeed = hashOf(seed.mul(5.7).add(0.9)) as any;

    //  No two trees are cut to one pattern: each is drawn taller or broader, is
    //  fuller on one side, and wants a few of the limbs another has.
    const own2 = hashOf(own.y.mul(13.7).add(0.21)) as any;
    const stretch = (isLeafy ? vec3(mix(float(1.16), float(0.86), own2), mix(float(0.84), float(1.22), own2), mix(float(1.16), float(0.86), own2).mul(mix(float(0.86), float(1.1), hashOf(own.y.mul(5.3))))) : vec3(1)) as any;
    const isLimb = step(0.27, pivot.w).mul(step(pivot.w, 0.79)) as any;
    const isWanting = isLimb.mul(step(hashOf(pivot.x.mul(2.3).add(pivot.z.mul(5.9)).add(pivot.y).add(own.y.mul(47))), 0.1)) as any;
    const middleOf = pivot.xyz.mul(stretch) as any;

    let raw: any = isLeafy ? mix(positionGeometry, vec3(0, pivot.y, 0), isWanting).mul(stretch) : positionGeometry;
    let facing: any = normalGeometry;
    if (kind === Stand.Thin) {
        const eye = length(cameraPosition.sub(stand.xyz)) as any;
        raw = (vec3 as any)(raw.x.mul(eye.div(150).add(1).min(3.2)), raw.y, raw.z.mul(eye.div(150).add(1).min(3.2)));
    } else if (!isLeafy) {
        //  A wind pump's sails turn, washing stands out from its line, and
        //  loose tin lifts and slaps before it goes.
        const sail = isSkin(skin, Skin.Sail);
        const hub = vec3(0, 10.6, 0);
        const round = seconds.mul(4.2).add(own.y.mul(9)).mul(sail) as any;
        raw = turnBy(raw.sub(hub), vec3(0, 0, 1), round).add(hub);
        facing = turnBy(facing, vec3(0, 0, 1), round);
        const cloth = isSkin(skin, Skin.Cloth);
        const hang = max(pivot.y.sub(raw.y), 0) as any;
        const billow = sin(seconds.mul(9).add(raw.x.mul(2.4)).add(raw.y.mul(3)).add(own.y.mul(20))).mul(0.2).add(0.8) as any;
        raw = raw.add(vec3(0, hang.mul(0.45), hang.mul(billow)).mul(cloth));
        const slap = max(sin(seconds.mul(21).add(seed.mul(60))), 0).mul(step(0.8, seedB)).mul(smoothstep(120, 45, far)).mul(isSkin(skin, Skin.Tin)).mul(0.14) as any;
        raw = raw.add((vec3 as any)(0, slap, 0));
        //  A sheet curls off its nails before it goes, and buckles as it flies.
        const own3 = pivotSeed as any;
        const curl = smoothstep(-0.4, 0.25, since).mul(own3.mul(0.62).add(0.3)) as any;
        const buckle = sin(seconds.mul(own3.mul(4).add(5)).add(own3.mul(40))).mul(0.26).mul(smoothstep(0, 0.3, since)).mul(smoothstep(9, 4, since)) as any;
        const bent = bendSheet(raw.sub(pivot.xyz), facing, own3, curl.add(buckle).mul(isStaying.oneMinus())) as any;
        const bends = step(0.2, fract(skin)) as any;
        raw = mix(raw, pivot.xyz.add(bent.off), bends);
        facing = mix(facing, bent.facing, bends);
        //  What will lie here waits under the floor.
        const down = smoothstep(0.75, 1.05, particleClock.sub(broke.x).div(own.w)) as any;
        raw = raw.sub((vec3 as any)(0, step(lies - 0.5, pivot.w).mul(step(pivot.w, lies + 0.5)).mul(down.oneMinus()).mul(2.5), 0));
    }

    const middle = yawed(middleOf.mul(scale)).add(stand.xyz) as any;
    //  Of what the funnel breaks, half goes up it. The rest is flung out along
    //  the wind and falls, so the pieces of one thing do not hang together.
    const windward = vec2(inward.y, inward.x.negate()).add(inward.mul(0.35)) as any;
    const isFlung = isTaken.mul(step(0.5, hashOf(seed.mul(41).add(0.7)))) as any;
    const taken = isTaken.sub(isFlung) as any;
    const outward = yawed(normalize(vec3(pivot.x, 0, pivot.z).add(1e-3))) as any;
    const wide = mix(float(2.6), float(6), isTaken) as any;
    //  What a nose hits goes as fast as the nose, some of it ahead.
    const along = seed.mul(mix(float(1.35), float(0.6), isTaken)).add(mix(float(0.75), float(0.45), isTaken)) as any;
    const push = vec3(
        broke.y.mul(along).add(outward.x.mul(wide)).add(seedB.sub(0.5).mul(5)),
        mix(float(2).add(seedB.mul(5)), float(4).add(seedB.mul(8)), isTaken),
        broke.z.mul(along).add(outward.z.mul(wide)).add(seed.sub(0.5).mul(5)),
    ).mul((vec3 as any)(isBeside.mul(0.7).oneMinus(), isBeside.mul(0.85).oneMinus(), isBeside.mul(0.7).oneMinus())).add((vec3 as any)(windward.x, 0, windward.y).mul(isFlung).mul(seedB.mul(13).add(6))) as any;
    //  A few pieces ride the funnel, or a barn would trail a swarm, and the rest go into it.
    //  Of a tree's bare limbs one in nine rides, or the storm is full of sticks.
    const rides = step(isLeafy ? 0.11 : 0.24, seedB).oneMinus() as any;
    const flight = flyFrom(vec4(middle, max(pivot.y.mul(scale).sub(0.25), 0)), push, age, seed, taken, float(6.5).add(seed.mul(6)), mix(float(0.6), float(isLeafy ? 0.2 : 0.03), isRammed), float(0.6).add(seedB.mul(0.4)), !isLeafy, rides);
    const axis = axisOf(seed);
    const gone = age.greaterThan(0).select(flight.kept, 1);
    const turn = flight.turned.mul(step(0.0001, age)) as any;
    //  One that comes at the lens goes by it, and only what the lens would be inside of is not there.
    //  What my own truck has hit flies about it: only the way from the lens to it stays free, by more than half a sheet.
    const flies = smoothstep(0, 0.4, age).mul(flight.rest.oneMinus()) as any;
    const passing = mix(flight.place, mix(pushAside(flight.place, float(isLeafy ? 13 : 11)), pushAside(flight.place, float(isLeafy ? 6 : 5.6), -1), isRammed), flies).toVar() as any;
    //  Before the funnel's foot most of a row of trees flies smaller: a dozen limbs at once would be a hedge in front of the storm.
    const hedge = isLeafy ? hidesFoot(flight.place).mul(smoothstep(0.3, 1.2, age)).mul(flight.rest.oneMinus()).mul(step(0.2, hashOf(seed.mul(23).add(own.y)))).mul(0.45) : float(0) as any;
    const clear = age.greaterThan(0.05).select(smoothstep(1, 2.4, length(passing.sub(cameraPosition))), 1).mul(hedge.oneMinus()) as any;
    //  Nothing long comes to rest on its end.
    //  A limb swings round until its twigs trail down the wind, then rolls so.
    const limbway = yawed(normalize(vec3(pivot.x, 0, pivot.z).add(1e-3))) as any;
    const trail = flight.way.negate() as any;
    const flatTrail = trail.xz.div(max(length(trail.xz), 0.01)) as any;
    const swing = (flatTrail.x.mul(limbway.z).sub(flatTrail.y.mul(limbway.x)) as any).atan(flatTrail.x.mul(limbway.x).add(flatTrail.y.mul(limbway.z))).mul(smoothstep(0, 0.9, age)) as any;
    const flown = (v: any): any => (isLeafy ? turnBy(turnBy(v, vec3(0, 1, 0), swing), trail, turn.mul(0.55)) : turnBy(v, axis, turn));
    const laid = flown(yawed(raw.sub(middleOf).mul(scale))) as any;
    const flat = mix(float(1), float(isLeafy ? 0.2 : 0.42), flight.rest.mul(step(0.0001, age)));
    let place: any = passing.add(laid.mul((vec3 as any)(1, flat, 1)).mul(gone).mul(clear));
    if (!isLeafy) {
        //  What stands between the eye and the player's car draws in, a piece at
        //  a time: a post, a tank, the wall the eye is behind.
        const toCar = mineAt.xz.sub(cameraPosition.xz) as any;
        const long = max(length(toCar), 0.1) as any;
        const off = middle.xz.sub(cameraPosition.xz) as any;
        const along = dot(off, toCar).div(long) as any;
        const aside = length(off.sub(toCar.div(long).mul(clamp(along, 0, long)))) as any;
        const isStanding = kind === Stand.Thin ? float(1) : step(age, 0.0001).mul(step(0.5, middleOf.y)) as any;
        const hides = smoothstep(clearing.outer, clearing.inner, aside).mul(step(along, long.sub(clearing.before))).mul(step(0, along.add(3))).mul(step(long, 40)).mul(isStanding) as any;
        place = mix(place, (vec3 as any)(middle.x, stand.y, middle.z), hides);
    }
    if (isLeafy) {
        //  Crowns lean and thrash in the wind round the funnel, and each spray
        //  shakes on its own. A torn limb keeps the lean it left with, and one
        //  that is breaking goes over as a whole first.
        const pull = clamp(float(64).div(far), 0.14, 1.35) as any;
        const isFoot = isStaying.mul(isSkin(skin, Skin.Leaf)) as any;
        const high = mix(smoothstep(0.8, 10, positionGeometry.y), max(positionGeometry.y, 0).mul(0.16), isFoot) as any;
        const gust = sin(seconds.mul(1.9).add(stand.x.mul(0.05)).add(stand.z.mul(0.04)).add(own.y.mul(6))).mul(0.24).add(sin(seconds.mul(5.3).add(own.y.mul(17))).mul(0.12)).add(1) as any;
        const going = max(particleClock.sub(broke.x), 0) as any;
        const over = smoothstep(0, 1, clamp(going, 0, waits).div(own.w.mul(mix(float(1), float(0.3), isRammed)))).mul(isStaying.oneMinus()) as any;
        const blow = mix(broke.yz.div(max(length(broke.yz), 0.01)), windward, isTaken) as any;
        const lean = windward.mul(pull.mul(high).mul(gust).mul(2.6)).add(blow.mul(over.mul(positionGeometry.y).mul(0.62))) as any;
        const shake = sin(seconds.mul(15).add(seed.mul(40)).add(positionGeometry.x.mul(3)).add(positionGeometry.y.mul(2))).mul(pull).mul(isSkin(skin, Skin.Leaf)).mul(0.1) as any;
        const held = smoothstep(1.6, 0, age) as any;
        place = place.add(vec3(lean.x.add(shake), dot(lean, lean).mul(-0.07).add(shake.mul(0.6)), lean.y.sub(shake)).mul(held).mul(clear));
    }
    material.positionNode = place;
    const normalWorld = varying(flown(yawed(facing))) as any;
    const normalView = normalize(transformNormalToView(normalize(normalWorld))) as any;

    const seenTint = varying(tint) as any;
    const local = varying(positionGeometry) as any;
    const number = varying(own.y) as any;
    const at = uv() as any;
    const eye = normalize(positionWorld.sub(cameraPosition)) as any;
    if (isLeafy) {
        const isLeaf = step(Skin.Leaf - 0.5, seenTint.w) as any;
        const spray = readSprays(at) as any;
        const bark = isBare ? vec3(0.8) : readBuildScanWhere(isLeaf.lessThan(0.5), at.div(1.3), float(Build.Bark)) as any;
        const away = length(positionWorld.sub(cameraPosition)) as any;
        const hue = mix(vec3(1.22, 0.95, 0.72), vec3(0.86, 1.02, 1.04), spray.g.mul(0.55).add(number.mul(0.45)));
        const leaf = seenTint.xyz.mul(spray.r.mul(2.6)).mul(hue);
        //  The gold sun on green leaves goes to lime: a little gray keeps them leaves.
        const calm = mix((vec3 as any)(dot(leaf, vec3(0.3, 0.5, 0.2))), leaf, 0.82) as any;
        //  A crown seen from its dark side shows leaves with the sun behind
        //  them: less of it comes through, and yellower.
        const crownward = normalize(normalWorld) as any;
        const behind = smoothstep(-0.15, 0.55, dot(crownward, eye)).mul(isLeaf) as any;
        const color = mix(seenTint.xyz.mul(bark), calm.mul(mix(vec3(1), vec3(0.72, 0.6, 0.36), behind)), isLeaf);
        material.colorNode = color;
        //  Each leaf is tilted its own way.
        const tilt = isBare ? vec3(0) : vec3(spray.b.sub(0.5), spray.g.sub(0.5).mul(0.7), spray.r.sub(0.4)).mul(isLeaf.mul(smoothstep(90, 15, away)).mul(0.9)) as any;
        material.normalNode = normalize(transformNormalToView(normalize(crownward.add(tilt))));
        //  A crown before the truck lets the picture through: leaf by leaf, and the wood by dots.
        //  What lies on the ground hides nothing.
        const upright = step(age, 0.0001).max(flight.rest.oneMinus()) as any;
        const thin = readClearing(positionWorld).mul(1.02).mul(varying(upright.mul(isTreeBefore(stand.xyz)))) as any;
        //  The storm has the leaves a handful at a time, each limb in its own
        //  turn: a limb leaves with most of them on and is bare seconds later.
        //  Each patch has its own luck, since far off the sheet's own is all one.
        const begun = particleClock.sub(broke.x).sub(seedB.mul(0.5)) as any;
        //  One the funnel is about to take has lost a third already, and more
        //  where its crown would hide the storm's foot.
        const bared = smoothstep(46, 26, far).mul(hidesFoot(stand.xyz).mul(0.34).add(0.3)) as any;
        const torn = smoothstep(0, 1.6, begun).mul(0.5).add(smoothstep(1.4, 3.6, begun).mul(isTaken.mul(0.3).add(0.2))) as any;
        const stripped = varying(max(torn, bared).mul(isStaying.oneMinus())) as any;
        const patch = floor(at.mul(vec2(104, 52))) as any;
        const luck = isBare ? float(0.5) : hashOf(patch.x.add(patch.y.mul(57)).add(floor((varying(seed) as any).mul(9)))).mul(0.98).add(0.01) as any;
        //  Leaves go by the clump, or a thinned crown is a cloud of dots.
        const clump = floor(at.mul(vec2(30, 15))) as any;
        const goes = hashOf(clump.x.add(clump.y.mul(31)).add(floor((varying(seed) as any).mul(9)).mul(3))).mul(0.62).add(luck.mul(0.38)) as any;
        //  Far off the sheet's smallest sizes have round, clean rims: broken up
        //  patch by patch, they stay the rims of leaves.
        const rim = spray.a.greaterThan(luck.sub(0.5).mul(smoothstep(14, 70, away)).mul(0.56).add(0.5)) as any;
        const dots = readDots();
        //  The low sun comes through the leaves when it stands behind them.
        const through = pow(max(dot(eye, stormUniforms.sun), 0), 4) as any;
        material.emissiveNode = calm.mul(vec3(1.9, 1.25, 0.42).mul(through).mul(isLeaf)).add(color.mul(0.07));
        material.maskNode = (isLeaf.lessThan(0.5).and(dots.greaterThanEqual(thin)) as any).or(isLeaf.greaterThan(0.5).and(rim).and(spray.g.greaterThanEqual(thin)).and(goes.greaterThanEqual(stripped)));
        material.maskShadowNode = isLeaf.lessThan(0.5).or(spray.a.greaterThan(0.5));
        return withAir(material, varying(smoothstep(0.3, 1.5, age).mul(flight.rest.oneMinus())));
    }
    if (isBare) {
        //  One look at its scan, its own paint and the dirt it stands in.
        const skin = seenTint.w.add(0.01) as any;
        const layer = scanBySkin.slice(1).reduce((held: any, value, index) => skin.greaterThan(index + 0.5).select(float(value), held), float(scanBySkin[0] ?? 0)) as any;
        const weather = varying(own.z) as any;
        const isBoards = isSkin(skin, Skin.Boards);
        const bareWood = vec3(0.135, 0.112, 0.09);
        const paint = weather.greaterThan(0.7).select(bareWood, weather.greaterThan(0.3).select(vec3(0.4, 0.38, 0.33), seenTint.xyz)) as any;
        const isScanned = step(0.5, skin).mul(step(skin, Skin.Bark + 0.5)).add(isSkin(skin, Skin.Timber)).add(isSkin(skin, Skin.Sail)) as any;
        const dirt = mix(vec3(0.5, 0.44, 0.38), vec3(1), varying(smoothstep(0, 1.4, positionGeometry.y))) as any;
        const color = mix(seenTint.xyz, paint, isBoards).mul(mix(vec3(1), readBuildScan(at.div(2), layer) as any, isScanned)).mul(mix(float(1), float(0.9), isScanned)).mul(dirt) as any;
        const isLit = isSkin(skin, Skin.Lit);
        material.colorNode = color.mul(isLit.oneMinus());
        material.normalNode = normalView;
        material.emissiveNode = color.mul(0.06).add(seenTint.xyz.mul(isLit).mul(1.7));
        return withAir(material);
    }
    //  A board's last hand is painted like the rest until it snaps.
    const isEnd = step(Skin.TornBoards - 0.5, seenTint.w) as any;
    const under = mix(seenTint.w, mix(float(Skin.Boards), float(Skin.Siding), step(Skin.TornSiding - 0.5, seenTint.w)), isEnd) as any;
    const painted = paintSkin(vec4(seenTint.xyz, under), at, local, number, varying(own.z));
    const snapped = varying(smoothstep(0, 0.12, particleClock.sub(broke.x).sub(min(waits, own.w.mul(0.5))))) as any;
    const raws = isEnd.mul(snapped) as any;
    painted.color = mix(painted.color, rawWood(at, raws), raws);
    //  Dirt splashed up from the ground.
    const grime = mix(vec3(0.5, 0.44, 0.38), vec3(1), smoothstep(0, 1.4, local.y.add(painted.detail.z.sub(0.5).mul(0.5))));
    const bumped = bumpNormal(normalView, at, painted.detail.xy.mul(painted.isScanned).mul(0.8)) as any;
    const isGlass = isSkin(painted.skin, Skin.Glass);
    const isLit = isSkin(painted.skin, Skin.Lit);
    material.colorNode = painted.color.mul(grime).mul(isLit.oneMinus());
    material.normalNode = bumped;
    material.roughnessNode = mix(float(0.93), float(0.5), painted.isTin.mul(painted.rust.oneMinus())).sub(isGlass.mul(0.6));
    //  Tin and glass hold the sky.
    const holds = isGlass.add(painted.isTin.mul(painted.rust.oneMinus()).mul(0.55)) as any;
    const mirrored = lookWhere(holds.greaterThan(0), vec3(0), () => {
        const sheen = pow(clamp(float(1).add(dot(eye, normalize(normalWorld))), 0, 1), 3).mul(0.5).add(0.05) as any;
        return (readReflectedSky(reflect(eye, normalize(normalWorld)), float(0.4)) as any).mul(sheen).mul(holds);
    });
    const flicker = sin(seconds.mul(11).add(number.mul(50))).mul(0.08).add(1);
    material.emissiveNode = mirrored
        .add(seenTint.xyz.mul(isLit).mul(1.7).mul(flicker))
        .add(painted.color.mul(isSkin(painted.skin, Skin.Cloth).mul(0.25).add(varying(smoothstep(0, 0.4, age)).mul(0.1))));
    return withAir(material, varying(smoothstep(0.3, 1.5, age).mul(flight.rest.oneMinus())));
}
