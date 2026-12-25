import type { Hinge } from "./trucks/kind";
import { Vector4 } from "three/webgpu";
import { attribute, float, Fn, int, renderGroup, positionGeometry, normalGeometry, uniformArray, varying, varyingProperty, vec3, vec4, mix, select, sin, cos, smoothstep, normalize, vec2 } from "three/tsl";
import { isPhone } from "../phone";
import { comesOut, instrument } from "./carShape";

//  Every car's numbers for this picture in one list, which each part's
//  shader reads by the car it belongs to.

/** The trucks a picture holds. A phone's WebGL2 promises room for 37 of them, and there the nearest are drawn. */
export const most = isPhone ? 32 : 100;
/** The row nobody drives. */
export const emptyRow = most;
/** The numbers on the doors, and the names on the back windows at a time: the nearest trucks'. */
export const numbered = 12;
export const nameCells = { signs: 8, names: 24, rows: 16 } as const;
/** The name of a truck too far for one: past the sheet's last row, whose edge is empty. */
export const nameless = nameCells.names;
/** Where the front doors hang, x and z. */
const doorPin = [0.85, -0.64] as const;

/** How hard a side must have been hit, all in all, for what it loses. */
export const sideGoes = { trim: 0.35, pane: 0.6, next: 0.88 } as const;

export enum Row {
    /** The body's place and turn, three rows of a matrix. */
    Body = 0,
    /** The driver's color, and how the car was painted. */
    Tint = 3,
    /** Braking, boosting, and which side a slam leans to. */
    Lamps = 4,
    /** How hard the nose, tail, left and right were hit, 0 to 1. */
    Hurt = 5,
    /** Mud, dust, the way the driver looks, and the number and the name it wears (`readNumber`, `readName`). */
    Worn = 6,
    /** How far each bumper hangs; how far a blow slid the luggage; how bright the instrument's lamp burns (`readLit`). */
    Loose = 7,
    /** The instrument: open, the cups' turn, the head's turn and tilt. */
    Mast = 8,
    /** Four wheels, three rows each. */
    Wheels = 9,
    /** How flat each tire stands, in metres. */
    Tires = 21,
    /** What a fall broke: the front door that hangs, by how far and on which
     *  side; the panes; the luggage. And how blurred the wheels are. */
    Broken = 22,
    /** The driver: thrown to the right, thrown forward, how far the wheel is
     *  turned, and how far the head is tipped down. */
    Driver = 23,
    /** How far each corner is crushed: front left, front right, rear left,
     *  rear right. Its lamp is out past `lampGoes`. */
    Corner = 24,
    /** The paint another car left on it, and how much. */
    Rubbed = 25,
    /** The fire at its tail: how hard it burns, the bang of the press, and how
     *  far a slide leaves it to one side. Then how much of a ghost it is. */
    Boost = 26,
    /** What is strapped to the roof: where its foot stands, and how large
     *  it is. */
    Gear = 27,
    /** What moves it: the car's pace, a clock of its own, the load's slide, and whether its loose part is off.
     *  On a sold truck, what its own parts swing by (trucks/kind.ts). */
    Wind = 28,
}
const stride = 29;
export const lampGoes = 0.45;
/** Past this its glass is crazed too, and the bumper off its bracket. */
export const cornerGoes = 0.52;

//  One row more than there are trucks: what is worn from it is drawn as nothing (`emptyRow`).
const rows = Array.from({ length: (most + 1) * stride }, () => new Vector4());
//  One list for a whole picture: left to itself, each draw would send its own.
const list = (uniformArray(rows, "vec4") as any).setGroup(renderGroup);

export const carRow = (slot: number, row: number) => rows[slot * stride + row] as Vector4;

/** The number of the car this copy is. */
export const slotNode = attribute("slot", "float") as any;
const slotSeen = varying(slotNode) as any;
/** A row of this copy's car, in the vertex stage and in the pixel's. */
export const readRow = (row: number | any) => list.element(int(slotNode.add(0.5)).mul(stride).add(row)) as any;
export const readSeen = (row: number | any) => list.element(int(slotSeen.add(0.5)).mul(stride).add(row)) as any;

/** A truck's place on the sheet of numbers, and on the sheet of names, out of one number. */
export const packMarks = (number: number, name: number) => number + name * numbered;
export const readNumber = (marks: any) => marks.add(0.5).floor().mod(numbered) as any;
export const readName = (marks: any) => marks.add(0.5).div(numbered).floor() as any;

/** x, y, z of `v` turned (and moved, w 1) by three rows from `row` on. */
export const turnBy = (read: (row: any) => any, row: any, v: any, w: number) => {
    const all = vec4(v, w);
    return vec3(read(row).dot(all), read(float(row).toInt().add(1)).dot(all), read(float(row).toInt().add(2)).dot(all)) as any;
};

/** One dent: steel pushed in at a point and folded along straight creases out
 *  to its rim, with the panel round it left flat. */
const fold = (u: any, v: any, wide: number, tall: number, tilt: number) => {
    const c = Math.cos(tilt);
    const d = Math.sin(tilt);
    const a = u.mul(c).add(v.mul(d)).div(wide).abs() as any;
    const e = v.mul(c).sub(u.mul(d)).div(tall).abs() as any;
    const deep = float(1).sub(a.max(e).max(a.add(e).mul(0.72))).max(0) as any;
    //  It eases in from the flat panel: no edge is drawn round it.
    return deep.mul(deep).div(deep.add(0.14)).mul(1.14) as any;
};
/** The buckles along a long dent: 0 in each valley, 1 on each ridge. */
const readBuckle = (u: any, v: any, luck: any) => u.mul(2.1).add(v.mul(1.3)).add(sin(u.mul(3.7).add(luck.mul(9))).mul(0.42)).add(luck.mul(3)).fract().sub(0.5).abs().mul(2) as any;
/** How deep a flank is in at z, y: one long fold where the other car lay on
 *  it, buckled along its length, and a small dent beside it, placed by car. */
const readFlank = (z: any, y: any, luck: any) => {
    const u = z.sub(luck.sub(0.5).mul(1.1)) as any;
    const v = y.sub(0.84) as any;
    const long = fold(u, v, 1.05, 0.33, 0.1) as any;
    const buckle = readBuckle(u, v, luck);
    return long.mul(1.12).sub(buckle.mul(long.min(0.4)).mul(0.62)).add(fold(u.add(select(luck.greaterThan(0.5), float(0.95), float(-0.95))), v.sub(0.08), 0.34, 0.24, -0.5).mul(0.55)).clamp(0, 1.15) as any;
};
const readLuck = (slot: any) => sin(slot.mul(12.9).add(4.1)).mul(437.5).fract().abs() as any;
/** How a dented flank's steel faces, pixel by pixel: its folds are sharp. */
export const readFolds = (at: any) => {
    const luck = readLuck(float(int(slotSeen.add(0.5))));
    //  Wide enough that a fold is a bend in the steel, not a cut in paper.
    const step = 0.028;
    const deep = readFlank(at.z, at.y, luck) as any;
    return vec3(0, readFlank(at.z, at.y.add(step), luck).sub(deep), readFlank(at.z.add(step), at.y, luck).sub(deep)).mul(0.36 / step) as any;
};
/** 1 along each ridge and valley of a dented flank, where the paint cracks off. */
export const readCreases = (at: any) => {
    const luck = readLuck(float(int(slotSeen.add(0.5))));
    const u = at.z.sub(luck.sub(0.5).mul(1.1)) as any;
    return smoothstep(0.72, 0.98, readBuckle(u, at.y.sub(0.84), luck).sub(0.5).abs().mul(2)) as any;
};
/** The same for an end, at x, y: one corner takes the most of it. */
const readEnd = (x: any, y: any, luck: any) => {
    const u = x.mul(select(luck.greaterThan(0.5), float(1), float(-1))) as any;
    return smoothstep(-0.7, 0.95, u).mul(0.5).add(fold(u.sub(0.42), y.sub(0.8), 0.62, 0.62, 0.3).mul(0.6)) as any;
};

/** What one side lost and one corner of it, for a place on the car. */
const readTaken = (read: (row: number) => any, at: any) => {
    const isLeft = at.x.lessThan(0) as any;
    const corner = read(Row.Corner);
    const hurt = read(Row.Hurt);
    return { corner: select(at.z.lessThan(0), isLeft.select(corner.x, corner.y), isLeft.select(corner.z, corner.w)) as any, side: isLeft.select(hurt.z, hurt.w) as any };
};
/** How much a place is part of its corner: past the wheel, under the glass. */
const readEndness = (at: any) => smoothstep(0.12, 0.74, at.x.abs()).mul(smoothstep(1.0, 1.95, at.z.abs())).mul(smoothstep(1.17, 0.99, at.y)) as any;
/** How crushed the corner is at this place, for the pixel. */
export const readCrushed = (at: any) => readTaken(readSeen, at).corner.mul(readEndness(at)) as any;
/** A corner driven in on itself, and a roof pulled down and in over a side
 *  that gave: what a blow does to the car's outline, which is all that is
 *  seen of it from behind and above. */
const readCrush = (at: any, luck: any) => {
    const { corner, side } = readTaken(readRow, at);
    const x = select(at.x.lessThan(0), float(-1), float(1)) as any;
    const z = select(at.z.lessThan(0), float(-1), float(1)) as any;
    const wave = at.y.mul(1.9).add(at.z.abs().mul(1.5)).sub(at.x.abs().mul(1.7)).add(luck.mul(5)).fract().sub(0.5).abs().mul(2) as any;
    const deep = corner.mul(readEndness(at)).mul(wave.mul(0.5).add(0.68)) as any;
    //  Pillars lean, they do not bend: straight up the side, straight across.
    const gave = smoothstep(0.5, 0.76, side).mul(at.x.abs().div(0.7).min(1)).mul(at.z.add(1.1).div(0.8).clamp(0, 1)).mul(at.y.sub(0.98).div(0.5).clamp(0, 1.15)) as any;
    //  Behind a crushed front corner the wing has sprung off the door's edge.
    const wing = smoothstep(0.3, 0.6, corner).mul(at.z.add(0.86).div(0.42).abs().oneMinus().max(0)).mul(smoothstep(0.42, 0.62, at.y)).mul(smoothstep(1.1, 0.92, at.y)).mul(smoothstep(0.55, 0.75, at.x.abs())) as any;
    return {
        move: vec3(x.mul(wing.mul(-0.24).add(deep.mul(0.36)).add(gave.mul(0.17))).negate(), deep.mul(wave.sub(0.6)).mul(0.13).sub(gave.mul(0.15)), z.mul(deep).mul(-0.34)) as any,
        much: deep.add(wing.mul(0.6)).add(gave.mul(0.15)) as any,
    };
};

/** Where a corner of the body lies once the car is bent, and what its parts
 *  do: bumpers hang, the driver's head turns. The place is worked out first:
 *  it fills in the rest. */
export function readBent(neck: any, foot: any, isSkin = false, own: Own = {}) {
    const normal = varyingProperty("vec3", "bentWay") as any;
    const bend = varyingProperty("float", "bentBy") as any;
    const dent = varyingProperty("float", "bentDent") as any;
    const place = Fn(() => bendPlace(neck, foot, isSkin, { normal, bend, dent }, own))() as any;
    return { place, normal, bend, dent };
}
/** What a sold truck adds to it (trucks/kind.ts). */
interface Own {
    hinge?: Hinge | undefined;
    foldsSwings?: boolean | undefined;
}
/** A step kept in a variable. A `select` writes what it reads into each of its
 *  sides, so a chain of them doubles the shader's text at every step. */
export const kept = (step: any) => step.toVar() as any;

function bendPlace(neck: any, foot: any, isSkin: boolean, out: { normal: any; bend: any; dent: any }, own: Own) {
    const at = positionGeometry as any;
    const make = attribute("make", "vec4") as any;
    const rig = make.z.mul(255) as any;
    const hurt = readRow(Row.Hurt);
    const loose = readRow(Row.Loose);
    const worn = readRow(Row.Worn);
    const isRig = (which: number) => rig.sub(which).abs().lessThan(0.5) as any;
    const broken = readRow(Row.Broken);
    //  Luggage thrown off is folded away under the seats.
    //  What a blow slid lies crooked, over the edge it was thrown at.
    const round = loose.z.mul(-0.55) as any;
    const slid = vec3(at.x.add(loose.z).add(at.z.mul(round)), at.y.add(loose.z.abs().mul(0.12)).sub(at.x.mul(loose.z).mul(0.55)), at.z.sub(at.x.mul(round))) as any;
    let p: any = kept(select(isRig(10), select(broken.z.greaterThan(0.5), vec3(0, 0.75, 0.2), slid), at));
    //  Under what a driver straps on there is no room for the tire that lies on the wagon's rack: all of it but the rack's own post, 1.865 up beside it.
    p = kept(select(broken.z.greaterThan(1.5).and(at.y.greaterThan(select(at.x.greaterThan(-0.595), float(1.79), float(1.803)))).and(vec2(at.x.add(0.16), at.z.sub(0.42)).length().lessThan(0.49)).and(at.x.greaterThan(-0.585).or(at.y.sub(1.865).abs().greaterThan(0.007))).and(rig.lessThan(0.5)), vec3(0, 0.75, 0.2), p));
    let n: any = kept(normalGeometry);
    //  A mirror and a strip knocked off lie folded away inside the door.
    const isLoose = isRig(12);
    p = kept(select(isLoose.and(at.x.lessThan(0).select(hurt.z, hurt.w).greaterThan(sideGoes.trim)), vec3(0, 0.75, 0.2), p));
    //  The head, about the neck.
    const c = cos(worn.z);
    const s = sin(worn.z);
    const spun = (v: any) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
    const drive = readRow(Row.Driver);
    const nods = (v: any) => vec3(v.x, v.y.add(v.z.mul(drive.w)), v.z.sub(v.y.mul(drive.w)));
    const isHead = isRig(3);
    p = kept(select(isHead, spun(nods(p.sub(neck))).add(neck), p));
    n = kept(select(isHead, spun(nods(n)), n));
    //  The steering wheel turns about its column, and the hands with it.
    const column = vec3(0, 0.435, 0.9);
    const grip = neck.add(vec3(-0.01, -0.26, -0.49)) as any;
    const steered = (v: any, angle: any) => v.mul(cos(angle)).add(column.cross(v).mul(sin(angle))).add(column.mul(column.dot(v)).mul(float(1).sub(cos(angle)))) as any;
    const isDriver = isRig(11);
    const sat = p.sub(neck) as any;
    const isArm = smoothstep(-0.46, -0.36, sat.y) as any;
    const held = kept(select(isRig(13), float(1), select(isDriver, smoothstep(-0.22, -0.42, sat.z).mul(isArm), float(0))));
    p = kept(p.add(steered(p.sub(grip), drive.z.mul(held)).add(grip).sub(p).mul(select(held.greaterThan(0.001), float(1), float(0)))));
    n = kept(select(held.greaterThan(0.5), steered(n, drive.z), n));
    //  From the hips up the driver is thrown about, but for what holds on.
    const loosely = select(isHead, float(1), select(isDriver, smoothstep(-0.42, -0.04, sat.y).mul(smoothstep(-0.42, -0.1, sat.z)), float(0))) as any;
    const tall = sat.y.add(0.42) as any;
    p = kept(p.add(vec3(drive.x.mul(tall), drive.x.mul(drive.x).add(drive.y.mul(drive.y)).mul(tall).mul(-0.5), drive.y.mul(tall).negate()).mul(loosely)));
    //  The storm instrument: its lids fall open, the mast climbs, the cups'
    //  arms lift and spin, and the head turns to the funnel.
    const mast = readRow(Row.Mast);
    const lid = smoothstep(0, 0.4, mast.x).mul(1.95).mul(select(p.x.greaterThan(0), float(1), float(-1))) as any;
    const swung = (v: any) => vec3(v.x.mul(cos(lid)).add(v.y.mul(sin(lid))), v.y.mul(cos(lid)).sub(v.x.mul(sin(lid))), v.z);
    const isLid = isRig(8);
    const lidHinge = foot.add(vec3(select(p.x.greaterThan(0), float(instrument.half), float(-instrument.half)), instrument.floor, 0)) as any;
    p = kept(select(isLid, swung(p.sub(lidHinge)).add(lidHinge), p));
    n = kept(select(isLid, swung(n), n));
    const rise = smoothstep(0.2, 1, mast.x) as any;
    const isGear = rig.greaterThan(3.5).and(rig.lessThan(7.5)) as any;
    //  Each tube's foot stays in the one below, so the mast never parts.
    const isFoot = p.y.sub(foot.y).lessThan(0.05) as any;
    const lift = select(isRig(4), select(isFoot, float(0), float(instrument.lift[0])), select(isRig(5), select(isFoot, float(instrument.lift[0]), float(instrument.lift[1])), select(isRig(7), float(instrument.lift[1]), float(instrument.lift[2])))).mul(rise) as any;
    const about = (v: any, angle: any) => vec3(v.x.mul(cos(angle)).add(v.z.mul(sin(angle))), v.y, v.z.mul(cos(angle)).sub(v.x.mul(sin(angle))));
    //  The head tips about its yoke, then turns.
    const tipped = (v: any) => about(vec3(v.x, v.y.mul(cos(mast.w)).sub(v.z.mul(sin(mast.w))), v.y.mul(sin(mast.w)).add(v.z.mul(cos(mast.w)))), mast.z);
    //  The cups hang along the mast until they are up.
    const limp = float(1).sub(smoothstep(0.55, 1, mast.x)).mul(1.4) as any;
    const flung = (v: any, reach: number) => {
        const r = vec2(v.x, v.z).length().max(1e-4) as any;
        const far = r.sub(reach) as any;
        const isArm = r.greaterThan(instrument.lamp).or(reach === 0) as any;
        const out = far.mul(cos(limp)).add(v.y.mul(sin(limp))).add(reach) as any;
        return about(select(isArm, vec3(v.x.div(r).mul(out), v.y.mul(cos(limp)).sub(far.mul(sin(limp))), v.z.div(r).mul(out)), v), mast.y);
    };
    const q = p.sub(foot) as any;
    const yoke = vec3(0, instrument.pivot, 0);
    const top = vec3(0, instrument.cups, 0);
    const posed = select(isRig(7), tipped(q.sub(yoke)).add(yoke), select(isRig(6), flung(q.sub(top), 0.02).add(top), q)) as any;
    const small = mix(0.52, 1, smoothstep(0.05, 0.4, mast.x)) as any;
    p = kept(select(isGear, posed.mul(small).add(vec3(0, lift, 0)).add(foot), p));
    n = kept(select(isRig(7), tipped(n), select(isRig(6), about(n, mast.y), n)));
    //  What a driver straps on stands alone: the folded instrument is out of sight until it opens.
    //  Over a sold truck's own top it shows once it is on its way up, for each of the three that are paid (carShape.ts).
    const isCase = rig.greaterThan(3.5).and(rig.lessThan(8.5)).or(isRig(16)) as any;
    p = kept(select(broken.z.abs().greaterThan(1.5).and(isCase), mix(foot, p, select(broken.z.lessThan(0), smoothstep(...comesOut, mast.x), smoothstep(0, 0.12, mast.x))), p));
    //  A bumper torn off one bracket swings down about the other.
    const hang = select(isRig(1), loose.x, select(isRig(2), loose.y, float(0))) as any;
    const hinge = vec3(select(hang.greaterThan(0), float(-0.55), float(0.55)), 0.6, 0) as any;
    const drop = (v: any) => vec3(v.x.mul(cos(hang)).add(v.y.mul(sin(hang))), v.y.mul(cos(hang)).sub(v.x.mul(sin(hang))), v.z);
    p = kept(drop(p.sub(hinge)).add(hinge));
    n = kept(drop(n));
    //  Which corner and which door took it differs from car to car.
    const luck = readLuck(slotNode);
    const under = smoothstep(1.55, 1.0, p.y) as any;
    const nose = smoothstep(-1.15, -2.2, p.z).mul(hurt.x).mul(under) as any;
    const tail = smoothstep(1.1, 2.2, p.z).mul(hurt.y).mul(under) as any;
    const mid = smoothstep(2.1, 1.5, p.z.abs()).mul(smoothstep(1.24, 0.99, p.y)) as any;
    //  What lines a door goes in as deep as its skin, or it would show through.
    const left = smoothstep(-0.5, -0.72, p.x).mul(hurt.z.sqrt()).mul(mid) as any;
    const right = smoothstep(0.5, 0.72, p.x).mul(hurt.w.sqrt()).mul(mid) as any;
    const flank = readFlank(p.z, p.y, luck) as any;
    const end = readEnd(p.x, p.y, luck) as any;
    const moved = vec3(left.sub(right).mul(flank).mul(0.25), nose.add(tail).mul(end).mul(-0.035), nose.mul(0.3).sub(tail.mul(0.22)).mul(end));
    const lean = nose.add(tail).mul(end.min(1)).add(left.add(right).mul(flank.min(1))) as any;
    //  The steel faces the way its folds do.
    const step = 0.02;
    const slope = (at: any, from: any, deep: number) => at.sub(from).mul(deep / step);
    const side = left.add(right) as any;
    const face = nose.add(tail) as any;
    const rough = vec3(
        slope(readEnd(p.x.add(step), p.y, luck), end, 0.26).mul(face).mul(n.z.abs()),
        (isSkin ? float(0) : slope(readFlank(p.z, p.y.add(step), luck), flank, 0.34).mul(side).mul(n.x.abs())).add(slope(readEnd(p.x, p.y.add(step), luck), end, 0.26).mul(face).mul(n.z.abs())),
        isSkin ? float(0) : slope(readFlank(p.z.add(step), p.y, luck), flank, 0.34).mul(side).mul(n.x.abs()),
    ) as any;
    //  The crushed corner's steel faces the way it now runs.
    const crush = readCrush(p, luck);
    const reach = 0.035;
    const along = (x: number, y: number, z: number) => readCrush(p.add(vec3(x, y, z)), luck).move.sub(crush.move).dot(n).div(reach) as any;
    const folded = vec3(along(reach, 0, 0), along(0, reach, 0), along(0, 0, reach)) as any;
    //  A door off its latch swings about its front edge, and sags.
    const isAjar = isRig(9).or(isLoose).and(broken.x.mul(at.x).greaterThan(0));
    const open = select(isAjar, broken.x, float(0)) as any;
    const swing = (v: any) => vec3(v.x.mul(cos(open)).add(v.z.mul(sin(open))), v.y.sub(v.z.mul(open.abs()).mul(0.07)), v.z.mul(cos(open)).sub(v.x.mul(sin(open))));
    const pin = vec3(select(at.x.greaterThan(0), float(doorPin[0]), float(-doorPin[0])), 0, doorPin[1]);
    //  What a sold truck alone has: a part that turns about its own upright hinge.
    let turned = (v: any) => v;
    let place = (v: any) => v;
    if (own.hinge) {
        const { pivot, angle } = own.hinge(at, rig, readRow(Row.Wind));
        const by = kept(angle);
        const about = kept(pivot);
        turned = (v) => vec3(v.x.mul(cos(by)).add(v.z.mul(sin(by))), v.y, v.z.mul(cos(by)).sub(v.x.mul(sin(by))));
        const isGone = own.foldsSwings ? isRig(14).or(isRig(15)).and(broken.z.greaterThan(0.5)) : undefined;
        place = (v) => { const stands = turned(v.sub(about)).add(about); return isGone ? select(isGone, vec3(0, 0.75, 0.2), stands) : stands; };
    }
    out.normal.assign(normalize(turned(swing(n.add(rough).sub(folded)))));
    out.bend.assign(lean.add(crush.much));
    if (isSkin) out.dent.assign(side.mul(n.x.abs()));
    return place(swing(p.add(moved).add(crush.move).sub(pin)).add(pin));
}
