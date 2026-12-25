import { BufferAttribute, InstancedBufferGeometry, MeshLambertNodeMaterial, Vector3, type Texture } from "three/webgpu";
import {
    abs, atan, attribute, cameraPosition, clamp, cos, dot, float, floor, Fn, If, int, length, max, min, mix, normalGeometry, normalize, positionGeometry,
    positionWorld, pow, reflect, select, sign, sin, smoothstep, sqrt, step, texture, transformNormalToView, uniform, varying, varyingProperty, vec2, vec3, vec4,
} from "three/tsl";
import { cornerGoes, lampGoes, readName, readNumber, readRow, Row, sideGoes, turnBy } from "./carData";
import { axleFront, axleRear, comesOut, instrument, litCode, litGlow, tireRadius } from "./carShape";
import { ink, is, type joinTruck } from "./bareJoin";
import { mudColor } from "./carSkin";
import { round } from "./mirror";
import type { Hinge } from "./trucks/kind";

//  A whole truck in one draw, for the plainest level: its skin, what is bolted
//  on, its panes and its wheels are one shape under one short shader. What does
//  not change is worked out here, once, and lies in the shape's corners. What the
//  driving changes is worked out at the corners, and little is left for a pixel.

type Any = any;
const vec4of = (...of: Any[]) => vec4(...(of as [Any])) as Any;

/** One shape of a truck's joined corners (bareJoin.ts). */
export function shapeBare({ order, ...lists }: ReturnType<typeof joinTruck>[number]) {
    const shape = new InstancedBufferGeometry();
    for (const [name, list] of Object.entries(lists)) shape.setAttribute(name, new BufferAttribute(list, name === "position" || name === "normal" ? 3 : 4, list instanceof Uint8Array));
    shape.setIndex(new BufferAttribute(order, 1));
    shape.instanceCount = 0;
    return shape;
}

const turnTo = (v: Any, angle: Any) => vec3(v.x.mul(cos(angle)).add(v.z.mul(sin(angle))), v.y, v.z.mul(cos(angle)).sub(v.x.mul(sin(angle)))) as Any;
const rollTo = (v: Any, angle: Any) => vec3(v.x.mul(cos(angle)).add(v.y.mul(sin(angle))), v.y.mul(cos(angle)).sub(v.x.mul(sin(angle))), v.z) as Any;

/** `words` holds the numbers in its first 768 rows and the names under them, of 2048 (carsView.ts). */
export function makeBareCar(sheets: { lines: Texture; grime: Texture; words: Texture }, neckless: readonly [number, number, number], own: { hinge?: Hinge | undefined; foldsSwings?: boolean | undefined } = {}) {
    const material = new MeshLambertNodeMaterial();
    const foot = uniform(new Vector3(...neckless)) as Any;
    const vWay = varyingProperty("vec4", "vBareWay") as Any;
    const vColor = varyingProperty("vec4", "vBareColor") as Any;
    const vGlow = varyingProperty("vec4", "vBareGlow") as Any;
    const vInk = varyingProperty("vec4", "vBareInk") as Any;
    const vKind = varyingProperty("vec4", "vBareKind") as Any;

    material.positionNode = Fn(() => {
        const make = attribute("make", "vec4") as Any;
        const tone = attribute("tone", "vec4") as Any;
        const held = attribute("ink", "vec4") as Any;
        const kind = floor(held.w.add(0.5).div(8)).toVar() as Any;
        const part = held.w.sub(kind.mul(8)).toVar() as Any;
        const code = make.x.mul(255).toVar() as Any;
        const rig = make.z.mul(255).toVar() as Any;
        const at = (positionGeometry as Any).toVar() as Any;
        const p = at.toVar() as Any;
        const n = (normalGeometry as Any).toVar() as Any;
        const isLeft = at.x.lessThan(0) as Any;
        const hurt = readRow(Row.Hurt).toVar();
        const loose = readRow(Row.Loose).toVar();
        const worn = readRow(Row.Worn).toVar();
        const broken = readRow(Row.Broken).toVar();
        const corner = readRow(Row.Corner).toVar();
        const mast = readRow(Row.Mast).toVar();
        const tint = readRow(Row.Tint).toVar();
        const lamps = readRow(Row.Lamps).toVar();
        const side = select(isLeft, hurt.z, hurt.w).toVar() as Any;
        const taken = select(at.z.lessThan(0), select(isLeft, corner.x, corner.y), select(isLeft, corner.z, corner.w)).toVar() as Any;
        const bend = float(0).toVar() as Any;
        const about = (which: number) => rig.sub(which).abs().lessThan(0.5) as Any;

        If(part.lessThan(2.5), () => {
            If(part.greaterThan(0.5), () => {
                //  Luggage slides at a blow, and is folded away once a fall threw it off.
                If(about(10), () => {
                    p.assign(select(broken.z.greaterThan(0.5), vec3(0, 0.75, 0.2), vec3(at.x.add(loose.z).add(at.z.mul(loose.z.mul(-0.55))), at.y.add(loose.z.abs().mul(0.12)).sub(at.x.mul(loose.z).mul(0.55)), at.z.sub(at.x.mul(loose.z.mul(-0.55))))));
                });
                //  The tire on the rack makes room for what a driver straps on: all of it but the rack's own post, 1.865 up beside it.
                If(broken.z.greaterThan(1.5).and(rig.lessThan(0.5)).and(at.y.greaterThan(select(at.x.greaterThan(-0.595), float(1.79), float(1.803)))).and(vec2(at.x.add(0.16), at.z.sub(0.42)).length().lessThan(0.49)).and(at.x.greaterThan(-0.585).or(at.y.sub(1.865).abs().greaterThan(0.007))), () => {
                    p.assign(vec3(0, 0.75, 0.2));
                });
                If(about(12).and(side.greaterThan(sideGoes.trim)), () => {
                    p.assign(vec3(0, 0.75, 0.2));
                });
                //  The storm instrument (carData.ts): lids, mast, cups and head.
                If(about(8), () => {
                    const way = select(at.x.greaterThan(0), float(1), float(-1)) as Any;
                    const lid = smoothstep(0, 0.4, mast.x).mul(1.95).mul(way) as Any;
                    const hinge = vec3(way.mul(instrument.half), instrument.floor, 0) as Any;
                    p.assign(rollTo(held.xyz.sub(hinge), lid).add(hinge).add(foot));
                    n.assign(rollTo(n, lid));
                });
                If(rig.greaterThan(3.5).and(rig.lessThan(7.5)), () => {
                    const q = held.xyz.toVar() as Any;
                    const rise = smoothstep(0.2, 1, mast.x) as Any;
                    const isFoot = q.y.lessThan(0.05) as Any;
                    const lift = select(about(4), select(isFoot, float(0), float(instrument.lift[0])), select(about(5), select(isFoot, float(instrument.lift[0]), float(instrument.lift[1])), select(about(7), float(instrument.lift[1]), float(instrument.lift[2])))).mul(rise) as Any;
                    const tip = (v: Any) => turnTo(vec3(v.x, v.y.mul(cos(mast.w)).sub(v.z.mul(sin(mast.w))), v.y.mul(sin(mast.w)).add(v.z.mul(cos(mast.w)))), mast.z);
                    If(about(7), () => {
                        const yoke = vec3(0, instrument.pivot, 0);
                        q.assign(tip(q.sub(yoke)).add(yoke));
                        n.assign(tip(n));
                    });
                    If(about(6), () => {
                        q.assign(turnTo(q, mast.y));
                        n.assign(turnTo(n, mast.y));
                    });
                    p.assign(q.mul(mix(0.52, 1, smoothstep(0.05, 0.4, mast.x))).add(vec3(0, lift, 0)).add(foot));
                });
                //  What a driver straps on stands alone: the folded instrument is out of sight until it opens.
                const isCase = rig.greaterThan(3.5).and(rig.lessThan(8.5)).or(about(16)) as Any;
                If(broken.z.abs().greaterThan(1.5).and(isCase), () => {
                    p.assign(mix(foot, p, select(broken.z.lessThan(0), smoothstep(...comesOut, mast.x), smoothstep(0, 0.12, mast.x))));
                });
                //  A bumper off one bracket swings about the other.
                If(rig.greaterThan(0.5).and(rig.lessThan(2.5)), () => {
                    const hang = select(about(1), loose.x, loose.y).toVar() as Any;
                    const hinge = vec3(select(hang.greaterThan(0), float(-0.55), float(0.55)), 0.6, 0) as Any;
                    p.assign(rollTo(p.sub(hinge), hang).add(hinge));
                    n.assign(rollTo(n, hang));
                });
            });
            //  Dents: the nose and the tail pushed in, the flanks folded, a corner
            //  driven in on itself, a roof pulled down over a side that gave.
            const luck = sin(readNumber(readRow(Row.Worn).w).mul(12.9).add(4.1)).mul(437.5).fract().abs().toVar() as Any;
            const under = smoothstep(1.55, 1.0, p.y) as Any;
            const nose = smoothstep(-1.15, -2.2, p.z).mul(hurt.x).mul(under).toVar() as Any;
            const tail = smoothstep(1.1, 2.2, p.z).mul(hurt.y).mul(under).toVar() as Any;
            const flank = smoothstep(0.5, 0.72, p.x.abs()).mul(sqrt(side)).mul(smoothstep(2.1, 1.5, p.z.abs())).mul(smoothstep(1.24, 0.99, p.y)).toVar() as Any;
            const along = p.z.sub(luck.sub(0.5).mul(1.1)).toVar() as Any;
            const buckle = along.mul(2.1).add(p.y.mul(1.3)).add(luck.mul(3)).fract().sub(0.5).abs().mul(2).toVar() as Any;
            const deep = max(float(1).sub(along.div(1.05).abs().max(p.y.sub(0.84).div(0.33).abs())), 0).mul(1.2).mul(buckle.mul(-0.35).add(1)).min(1.1).toVar() as Any;
            const ends = smoothstep(-0.7, 0.95, p.x.mul(select(luck.greaterThan(0.5), float(1), float(-1)))).mul(0.5).add(buckle.mul(0.3)).toVar() as Any;
            const out = select(p.x.lessThan(0), float(-1), float(1)).toVar() as Any;
            const on = select(p.z.lessThan(0), float(-1), float(1)).toVar() as Any;
            const wave = p.y.mul(1.9).add(p.z.abs().mul(1.5)).sub(p.x.abs().mul(1.7)).add(luck.mul(5)).fract().sub(0.5).abs().mul(2).toVar() as Any;
            const crush = taken.mul(smoothstep(0.12, 0.74, p.x.abs())).mul(smoothstep(1.0, 1.95, p.z.abs())).mul(smoothstep(1.17, 0.99, p.y)).mul(wave.mul(0.5).add(0.68)).toVar() as Any;
            const gave = smoothstep(0.5, 0.76, side).mul(p.x.abs().div(0.7).min(1)).mul(p.z.add(1.1).div(0.8).clamp(0, 1)).mul(p.y.sub(0.98).div(0.5).clamp(0, 1.15)).toVar() as Any;
            p.addAssign(vec3(
                out.mul(flank.mul(deep).mul(0.25).add(crush.mul(0.36)).add(gave.mul(0.17))).negate(),
                nose.add(tail).mul(ends).mul(-0.035).add(crush.mul(wave.sub(0.6)).mul(0.13)).sub(gave.mul(0.15)),
                nose.mul(0.3).sub(tail.mul(0.22)).mul(ends).sub(on.mul(crush).mul(0.34)),
            ));
            bend.assign(nose.add(tail).mul(ends.min(1)).add(flank.mul(deep)).add(crush).add(gave.mul(0.15)));
            n.assign(normalize(n.add(vec3(wave.sub(0.5), buckle.sub(0.5), buckle.sub(wave)).mul(bend.min(1)).mul(0.7))));
            //  A door off its latch swings about its front edge.
            If(about(9).or(about(12)).and(broken.x.mul(at.x).greaterThan(0)), () => {
                const pin = vec3(select(isLeft, float(-0.85), float(0.85)), 0, -0.64) as Any;
                const v = p.sub(pin).toVar() as Any;
                p.assign(turnTo(vec3(v.x, v.y.sub(v.z.mul(broken.x.abs()).mul(0.07)), v.z), broken.x).add(pin));
                n.assign(turnTo(n, broken.x));
            });
            //  What a sold truck alone has: a part that turns about its own upright hinge.
            if (own.hinge) {
                const { pivot, angle } = own.hinge(at, rig, readRow(Row.Wind));
                If(rig.greaterThan(13.5).and(rig.lessThan(15.5)), () => {
                    p.assign(turnTo(p.sub(pivot), angle).add(pivot));
                    n.assign(turnTo(n, angle));
                    if (own.foldsSwings) If(broken.z.greaterThan(0.5), () => { p.assign(vec3(0, 0.75, 0.2)); });
                });
            }
        });

        //  Where it stands, by the rows of its body or of its own wheel.
        const which = part.sub(is.wheel).toVar() as Any;
        const isWheel = which.greaterThan(-0.5).toVar() as Any;
        const row = select(isWheel, which.add(0.5).toInt().mul(3).add(Row.Wheels), int(Row.Body)).toVar() as Any;
        const placed = turnBy(readRow, row, p, 1).toVar() as Any;
        const way = turnBy(readRow, row, n, 0).toVar() as Any;

        //  What it wears.
        const as = (each: number) => code.sub(each).abs().lessThan(0.5) as Any;
        const color = tone.rgb.mul(tone.rgb).toVar() as Any;
        const glow = vec3(0).toVar() as Any;
        const gloss = make.w.toVar() as Any;
        const mark = readNumber(worn.w);
        const nameOf = readName(worn.w);
        const isPale = select(tint.w.greaterThan(9.5), float(1), float(0)) as Any;
        const isLit = step(taken, lampGoes) as Any;
        const tone4 = float(0).toVar() as Any;
        If(part.lessThan(0.5), () => {
            //  One panel came off another car.
            const isOdd = tint.w.mod(10).sub(code).abs().lessThan(0.5).and(code.greaterThan(0.5)).toVar() as Any;
            //  A panel the maker gave a color of its own keeps it: white takes the driver's paint.
            const own = select(min(min(tone.r, tone.g), tone.b).greaterThan(0.98), tint.rgb, color).toVar() as Any;
            color.assign(select(isOdd, mix(vec3(0.15, 0.145, 0.14), vec3(0.34, 0.335, 0.31), isPale), own));
            //  Dark ink on a pale door, pale ink on a dark one.
            tone4.assign(select(select(isOdd, isPale, dot(own, vec3(0.3, 0.6, 0.1))).greaterThan(0.42), float(0.03), float(0.69)));
        }).ElseIf(part.lessThan(1.5), () => {
            const own = pow(tint.rgb.div(max(max(tint.r, tint.g), max(tint.b, 0.05))), vec3(1.6)) as Any;
            tone4.assign(0.05);
            If(as(7), () => { color.assign(mix(tint.rgb.mul(0.32), vec3(0.085, 0.078, 0.068), 0.6)); });
            If(as(2), () => {
                color.assign(vec3(0.05));
                gloss.assign(0.4);
                glow.assign(vec3(1.5, 1.18, 0.74).mul(isLit).mul(max(lamps.y.sub(1), 0).mul(1.6).add(0.45)));
            });
            If(as(3), () => { glow.assign(vec3(9.5, 7.4, 4.8).mul(isLit).mul(max(lamps.y.sub(1), 0).mul(1.5).add(1))); });
            If(as(4), () => {
                color.assign(vec3(0.14, 0.004, 0.003));
                glow.assign(vec3(1, 0.03, 0.006).mul(isLit).mul(lamps.x.mul(3.4).add(0.09)));
            });
            If(as(5), () => {
                color.assign(vec3(0.3, 0.085, 0.006));
                glow.assign(vec3(1.7, 0.5, 0.02).mul(select(isLeft, lamps.z, lamps.w)).add(vec3(0.05, 0.017, 0.001)));
            });
            If(as(6), () => { glow.assign(vec3(0.05, 0.56, 0.26)); });
            If(as(8), () => { glow.assign(vec3(3.4, 2.3, 1.05).mul(lamps.y.mul(0.8).add(0.2)).mul(0.5)); });
            If(as(litCode), () => { glow.assign(color.mul(litGlow * 0.8)); });
            If(as(10), () => { color.assign(vec3(0.6, 0.58, 0.5)); });
            If(as(11).or(as(12)), () => { glow.assign(own.mul(loose.w).mul(select(as(12), float(5), float(1.9))).add(0.05)); });
        }).ElseIf(part.lessThan(2.5), () => {
            color.assign(vec3(0.012, 0.013, 0.014));
            tone4.assign(0.62);
            //  A pane that fell out leaves a dark hole.
            const isOut = as(2).and(broken.y.greaterThan(0.5)).or(as(1).and(broken.x.mul(at.x).greaterThan(0.02).and(at.z.lessThan(0.6)).or(side.greaterThan(select(at.z.lessThan(0.45), float(sideGoes.pane), float(sideGoes.next)))))) as Any;
            If(isOut, () => {
                gloss.assign(0);
                color.assign(vec3(0.004));
            });
            //  The back window over a crushed corner is crazed white.
            If(as(2).and(max(corner.z, corner.w).greaterThan(cornerGoes)), () => {
                color.assign(mix(color, vec3(0.42, 0.41, 0.37), smoothstep(0.1, 0.7, select(isLeft, corner.z, corner.w))));
            });
        }).Else(() => {
            //  Turning fast, the dish and the lugs run together.
            const far = length(at.yz) as Any;
            color.assign(mix(color, select(far.lessThan(0.235), vec3(0.075, 0.07, 0.063), vec3(0.022, 0.021, 0.02)), broken.w.mul(0.85)));
            //  Where it bears on the ground the tire is flat.
            const bears = readRow(Row.Tires);
            const flat = select(which.lessThan(1.5), select(which.lessThan(0.5), bears.x, bears.y), select(which.lessThan(2.5), bears.z, bears.w)) as Any;
            placed.y.addAssign(max(flat.sub(tireRadius).sub(placed.y.sub(readRow(int(row).add(1)).w)), 0));
        });

        vWay.assign(vec4of(way, bend.min(1)));
        vColor.assign(vec4of(color, tone.a));
        vGlow.assign(vec4of(glow, make.y.mul(worn.x)));
        //  Its cell on the sheet of numbers and names, whose first row is at the top.
        const cell = select(kind.equal(ink.name), vec2(nameOf.mod(2).div(2), floor(nameOf.div(2)).add(4).mul(128).add(768).div(2048)), vec2(mark.mod(4).div(4), floor(mark.div(4)).mul(256).div(2048))) as Any;
        const size = select(kind.equal(ink.name), vec2(1 / 2, 128 / 2048), vec2(1 / 4, 256 / 2048)) as Any;
        const spot = vec2(held.x, held.y.oneMinus()) as Any;
        vInk.assign(vec4of(held.x, held.y, cell.add(spot.mul(size))));
        //  A name goes with its pane.
        const isWritten = kind.greaterThan(0.5).and(kind.equal(ink.name).and(broken.y.greaterThan(0.5)).not()) as Any;
        vKind.assign(vec4of(select(part.lessThan(0.5), float(1), float(0)), gloss, tone4, select(isWritten, float(0.9), float(0))));
        return placed;
    })();

    const spots = varying(attribute("uv", "vec4")) as Any;
    const lines = (texture(sheets.lines) as Any).sample(spots.xy).toVar() as Any;
    const grime = (texture(sheets.grime) as Any).sample(spots.zw).toVar() as Any;
    const world = normalize(vWay.xyz).toVar() as Any;
    material.normalNode = transformNormalToView(world);

    const surface = Fn(() => {
        const isSkin = vKind.x;
        const into = vWay.w;
        const color = vColor.rgb.mul(mix(0.62, 0.98, grime.g)).toVar() as Any;
        const on = step(abs(vInk.x.sub(0.5)), 0.5).mul(step(abs(vInk.y.sub(0.5)), 0.5)).mul(vKind.w) as Any;
        color.assign(mix(color, vec3(vKind.z), (texture(sheets.words) as Any).sample(vInk.zw).r.mul(on)));
        //  Where it was hit it is bare metal and black rubber.
        color.assign(mix(color, mix(vec3(0.03, 0.028, 0.026), vec3(0.2, 0.195, 0.19), smoothstep(0.4, 0.7, grime.r)), into.mul(isSkin).mul(0.75)));
        //  Black trim, and the gaps between its panels.
        color.assign(mix(color, vec3(0.018), lines.g.mul(isSkin)));
        color.mulAssign(smoothstep(0.42, 0.04, lines.r).mul(0.93).mul(isSkin).oneMinus());
        const much = vGlow.w;
        const film = smoothstep(0.18, 0.95, much.add(grime.g.sub(0.5).mul(0.5))).mul(0.62) as Any;
        const mud = smoothstep(much.oneMinus().sub(0.05), much.oneMinus().add(0.07), grime.r.mul(0.93).add(0.02)).mul(smoothstep(0.02, 0.12, much)).toVar() as Any;
        color.assign(mix(mix(color, vec3(0.149, 0.11, 0.069), film), mudColor.mul(mix(1, 1.9, smoothstep(0.45, 0.95, grime.g))), mud.mul(0.93)));
        return vec4of(color.mul(vColor.a), max(film, mud).oneMinus().mul(into.mul(isSkin).oneMinus()).mul(lines.g.mul(isSkin).mul(0.6).oneMinus()));
    })().toVar() as Any;
    material.colorNode = surface.rgb;
    const eye = normalize(positionWorld.sub(cameraPosition)).toVar() as Any;
    const facing = clamp(dot(eye.negate(), world), 0, 1) as Any;
    const ray = reflect(eye, world).toVar() as Any;
    //  The land and the sky mirrored, one look at a small picture (mirror.ts).
    const seen = round.sample(vec2(atan(ray.z, ray.x).div(Math.PI * 2).add(0.5), sign(ray.y).mul(sqrt(abs(ray.y).add(1e-6))).mul(0.5).add(0.5))).level(1.5).rgb as Any;
    const rim = pow(facing.oneMinus(), 2.2) as Any;
    material.emissiveNode = seen.mul(rim.mul(0.8).add(0.13)).mul(vKind.y).mul(surface.a).mul(min(vColor.a.mul(1.2), 1))
        //  Its paint is what tells it from the rest: it keeps some of it in shade.
        .add(surface.rgb.mul(mix(vec3(0.16, 0.17, 0.19), vec3(0.3, 0.32, 0.36).add(vColor.rgb.mul(surface.a).mul(0.2)), vKind.x)))
        .add(surface.rgb.mul(0.75).add(0.02).mul(vec3(1.25, 0.95, 0.7)).mul(rim).mul(smoothstep(6, 15, positionWorld.y)))
        .add(vGlow.rgb);
    return material;
}
