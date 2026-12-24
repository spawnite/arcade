import { BufferAttribute, BufferGeometry, Euler, Float32BufferAttribute, Matrix4, Vector3 } from "three";

//  Builds a thing out of pieces that stay whole when it comes apart. Every
//  corner knows its piece's middle and when in the breaking the piece leaves.

export type Tint = readonly [number, number, number];

/** What a face is made of. */
export enum Skin {
    Plain = 0,
    /** Painted boards, bare where the paint has gone. */
    Boards = 1,
    Siding = 2,
    Tin = 3,
    Rust = 4,
    Shingles = 5,
    Brick = 6,
    Bark = 7,
    Glass = 8,
    /** A window with a lamp behind it. */
    Lit = 9,
    /** Cloth pinned along its top. */
    Cloth = 10,
    Straw = 11,
    /** A wind pump's sails, which turn. */
    Sail = 12,
    Leaf = 13,
    /** Bare, grey, sawn timber. */
    Timber = 14,
    /** The last hand of a board where it snaps: painted until then, raw after. */
    TornBoards = 15,
    TornSiding = 16,
}
/** A piece that stays when the rest goes, and one that lies there after. */
export const stays = 9;
export const lies = 8;

const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const n = new Vector3();
const turn = new Matrix4();
const euler = new Euler();

/** Shares the corners that are the same, so the card works each out once. */
export function weld(geometry: BufferGeometry) {
    const lists = Object.entries(geometry.attributes).map(([name, held]) => ({ name, size: held.itemSize, from: held.array }));
    const count = geometry.getAttribute("position").count;
    //  Each corner in whole numbers, found again by a hash of them: a text for
    //  each took a third of the land's making.
    const wide = lists.reduce((sum, { size }) => sum + size, 0);
    const whole = new Int32Array(count * wide);
    let column = 0;
    for (const { size, from } of lists)
        for (let part = 0; part < size; part++, column++) for (let corner = 0, put = column; corner < count; corner++, put += wide) whole[put] = Math.round(from[corner * size + part]! * 1e4);
    const slots = new Int32Array(2 ** Math.ceil(Math.log2(count * 2 + 2)));
    const mask = slots.length - 1;
    const firsts = new Int32Array(count);
    const index = new Uint32Array(count);
    let kept = 0;
    for (let corner = 0, start = 0; corner < count; corner++, start += wide) {
        let hash = 17;
        for (let part = 0; part < wide; part++) {
            hash = Math.imul(hash ^ whole[start + part]!, 0x01000193);
            hash ^= hash >>> 15;
        }
        //  A slot holds one more than the number of a corner kept.
        let slot = hash & mask;
        for (; slots[slot]; slot = (slot + 1) & mask) {
            const other = firsts[slots[slot]! - 1]! * wide;
            let part = 0;
            while (part < wide && whole[other + part] === whole[start + part]) part++;
            if (part === wide) break;
        }
        if (!slots[slot]) {
            firsts[kept++] = corner;
            slots[slot] = kept;
        }
        index[corner] = slots[slot]! - 1;
    }
    const welded = new BufferGeometry();
    for (const { name, size, from } of lists) {
        const to = new Float32Array(kept * size);
        for (let each = 0, put = 0; each < kept; each++) for (let part = 0; part < size; part++) to[put++] = from[firsts[each]! * size + part]!;
        welded.setAttribute(name, new BufferAttribute(to, size));
    }
    //  Short numbers where they reach, as three.js picks them.
    welded.setIndex(new BufferAttribute(kept <= 65535 ? new Uint16Array(index) : index, 1));
    return welded;
}

export class Builder {
    private at: number[] = [];
    private facing: number[] = [];
    private uv: number[] = [];
    private tint: number[] = [];
    private pivot: number[] = [];
    private middle: readonly [number, number, number, number] = [0, 0, 0, stays];
    private state: number;
    readonly isFar: boolean;

    /** `isFar` leaves out what nobody sees from across the fields. */
    constructor(seed = 7, isFar = false) {
        this.isFar = isFar;
        this.state = seed;
    }
    random() {
        this.state = (this.state * 16807) % 2147483647;
        return this.state / 2147483647;
    }
    any(spread: number) {
        return (this.random() - 0.5) * 2 * spread;
    }
    /** What follows is one piece about x, y, z that leaves at `order`, 0 first
     *  to 1 last. */
    piece(x: number, y: number, z: number, order: number) {
        this.middle = [x, y, z, order];
        return this;
    }
    corner(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, tint: Tint, skin: Skin) {
        this.at.push(x, y, z);
        this.facing.push(nx, ny, nz);
        this.uv.push(u, v);
        this.tint.push(tint[0], tint[1], tint[2], skin);
        const { middle } = this;
        this.pivot.push(middle[0], middle[1], middle[2], middle[3]);
    }
    /** A flat face, its corners in turn, each with its u and v. */
    face(corners: readonly (readonly [number, number, number, number, number])[], tint: Tint, skin: Skin, isBoth = false) {
        const [p, q, r] = corners;
        if (!p || !q || !r) return;
        a.set(p[0], p[1], p[2]);
        b.set(q[0], q[1], q[2]).sub(a);
        c.set(r[0], r[1], r[2]).sub(a);
        n.crossVectors(b, c).normalize();
        for (let index = 1; index < corners.length - 1; index++) {
            const s = corners[index];
            const t = corners[index + 1];
            if (!s || !t) continue;
            for (const e of [p, s, t]) this.corner(e[0], e[1], e[2], n.x, n.y, n.z, e[3], e[4], tint, skin);
            if (isBoth) for (const e of [p, t, s]) this.corner(e[0], e[1], e[2], -n.x, -n.y, -n.z, e[3], e[4], tint, skin);
        }
    }
    /** A box of w, h, l about x, y, z, turned by rx, ry, rz. Its grain runs
     *  along `run`: 0 x, 1 y, 2 z, or its longest side. */
    box(w: number, h: number, l: number, x: number, y: number, z: number, tint: Tint, skin: Skin = Skin.Plain, spin: readonly [number, number, number] = [0, 0, 0], run = w >= h && w >= l ? 0 : h >= l ? 1 : 2) {
        const du = this.random() * 4;
        const dv = this.random() * 4;
        turn.makeRotationFromEuler(euler.set(spin[0], spin[1], spin[2]));
        const size = [w / 2, h / 2, l / 2] as const;
        for (let axis = 0; axis < 3; axis++)
            for (const side of [-1, 1]) {
                const i = (axis + 1) % 3;
                const j = (axis + 2) % 3;
                const out = [0, 0, 0];
                out[axis] = side;
                n.set(out[0] ?? 0, out[1] ?? 0, out[2] ?? 0).applyMatrix4(turn);
                const corners = side > 0 ? [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] : [[-1, -1], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]];
                for (const [p = 0, q = 0] of corners) {
                    const spot = [0, 0, 0];
                    spot[axis] = side * size[axis as 0 | 1 | 2];
                    spot[i] = p * size[i as 0 | 1 | 2];
                    spot[j] = q * size[j as 0 | 1 | 2];
                    const isRunI = i === run;
                    const u = isRunI ? spot[j] : spot[i];
                    const v = isRunI ? spot[i] : spot[j];
                    a.set(spot[0] ?? 0, spot[1] ?? 0, spot[2] ?? 0).applyMatrix4(turn);
                    this.corner(a.x + x, a.y + y, a.z + z, n.x, n.y, n.z, (u ?? 0) + du, (v ?? 0) + dv, tint, skin);
                }
            }
        return this;
    }
    /** A round post from one point to another. */
    rod(from: readonly [number, number, number], to: readonly [number, number, number], wide: number, thin: number, sides: number, tint: Tint, skin: Skin = Skin.Plain, isCapped = false) {
        const way = new Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
        const long = way.length();
        way.normalize();
        const p = new Vector3(Math.abs(way.y) > 0.9 ? 1 : 0, Math.abs(way.y) > 0.9 ? 0 : 1, 0).cross(way).normalize();
        const q = new Vector3().crossVectors(way, p);
        const around = (index: number, radius: number, end: readonly [number, number, number]) => {
            const angle = (index / sides) * Math.PI * 2;
            const ox = p.x * Math.cos(angle) + q.x * Math.sin(angle);
            const oy = p.y * Math.cos(angle) + q.y * Math.sin(angle);
            const oz = p.z * Math.cos(angle) + q.z * Math.sin(angle);
            return { x: end[0] + ox * radius, y: end[1] + oy * radius, z: end[2] + oz * radius, ox, oy, oz };
        };
        for (let index = 0; index < sides; index++) {
            const u0 = (index / sides) * wide * 6.28;
            const u1 = ((index + 1) / sides) * wide * 6.28;
            const e = around(index, wide, from);
            const f = around(index + 1, wide, from);
            const g = around(index + 1, thin, to);
            const h = around(index, thin, to);
            for (const [k, u, v] of [[e, u0, 0], [f, u1, 0], [g, u1, long], [e, u0, 0], [g, u1, long], [h, u0, long]] as const)
                this.corner(k.x, k.y, k.z, k.ox, k.oy, k.oz, u, v, tint, skin);
            if (isCapped) {
                for (const k of [h, g]) void k;
                this.corner(to[0], to[1], to[2], way.x, way.y, way.z, 0, 0, tint, skin);
                this.corner(h.x, h.y, h.z, way.x, way.y, way.z, h.ox * thin, h.oz * thin, tint, skin);
                this.corner(g.x, g.y, g.z, way.x, way.y, way.z, g.ox * thin, g.oz * thin, tint, skin);
            }
        }
        return this;
    }
    /** A shape turned about an upright axis: [radius, height] from the bottom,
     *  only the slice from `a0` to `a1`. */
    lathe(profile: readonly (readonly [number, number])[], x: number, z: number, a0: number, a1: number, steps: number, tint: Tint, skin: Skin) {
        for (let index = 0; index < profile.length - 1; index++) {
            const [r0, y0] = profile[index] ?? [0, 0];
            const [r1, y1] = profile[index + 1] ?? [0, 0];
            const slope = Math.hypot(r1 - r0, y1 - y0) || 1;
            const ny = -(r1 - r0) / slope;
            const nr = (y1 - y0) / slope;
            for (let step = 0; step < steps; step++) {
                const s = a0 + ((a1 - a0) * step) / steps;
                const t = a0 + ((a1 - a0) * (step + 1)) / steps;
                const put = (r: number, y: number, angle: number) =>
                    this.corner(x + Math.cos(angle) * r, y, z + Math.sin(angle) * r, Math.cos(angle) * nr, ny, Math.sin(angle) * nr, angle * Math.max(r0, r1), y + (Math.max(r0, r1) - r) * 0.5, tint, skin);
                put(r0, y0, s);
                put(r1, y1, t);
                put(r0, y0, t);
                put(r0, y0, s);
                put(r1, y1, s);
                put(r1, y1, t);
            }
        }
        return this;
    }
    finish() {
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(this.at, 3));
        geometry.setAttribute("normal", new Float32BufferAttribute(this.facing, 3));
        geometry.setAttribute("uv", new Float32BufferAttribute(this.uv, 2));
        geometry.setAttribute("tint", new Float32BufferAttribute(this.tint, 4));
        geometry.setAttribute("pivot", new Float32BufferAttribute(this.pivot, 4));
        return weld(geometry);
    }
}
