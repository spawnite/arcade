import { type Builder, lies, Skin, stays, type Tint } from "./pieces";

//  Walls and roofs that tear. A wall is its boards, one by one: they leave in
//  ragged handfuls that a batten still holds, and each breaks at a height of
//  its own, along its grain. Tin leaves by the sheet, and the shader bends it.

export type Spot = readonly [number, number, number];
type Corner = readonly [number, number, number, number, number];
/** Where a strip ends, at its one side, its middle and its other side. */
type End = readonly [number, number, number];
/** How a board breaks about a place on it: mostly across at a slant, now and
 *  then in a long sliver down one side, or nearly square. */
function snap(made: Builder, about: number): End {
    const kind = made.random();
    const lean = made.any(0.17);
    if (kind < 0.42) return [about - lean, about + lean * 0.3 + made.any(0.05), about + lean];
    if (kind < 0.68) return [about + made.any(0.05), about + made.any(0.07), about + made.any(0.05)];
    const long = (made.random() < 0.5 ? -1 : 1) * (0.2 + made.random() * 0.36);
    return kind < 0.84 ? [about + long, about + long * 0.14, about + made.any(0.05)] : kind < 0.94 ? [about + made.any(0.05), about - long * 0.1, about + long] : [about, about + long, about + made.any(0.06)];
}

/** What stays in the ground of a board: low, or a run of them stands on the land like a skyline. */
const asStub = ([a, b, c]: End): End => {
    const low = (end: number) => 0.08 + Math.max(0, Math.min(1.2, end)) * 0.32;
    return [low(a), low(b), low(c)];
};

const timber: Tint = [0.12, 0.094, 0.07];
const inside: Tint = [0.095, 0.074, 0.054];
/** A board of the plank scan, where its first seam lies, and a lap of the siding's. */
const boardWide = 0.2222;
const boardSeam = 0.118;
const lapWide = 0.0952;

/** One board from its low end to its high one. A torn end shows raw wood.
 *  `at` gives the place across and along the grain. `share` is where its middle
 *  lies across it, the same for the two sides of a break, or light shows through. */
function strip(made: Builder, at: (across: number, along: number) => Corner, a: number, b: number, low: End, high: End, isLowTorn: boolean, isHighTorn: boolean, tint: Tint, skin: Skin, isFlipped: boolean, share: number) {
    const torn = (skin === Skin.Siding ? Skin.TornSiding : Skin.TornBoards) as Skin;
    const across = [a, a + (b - a) * share, b] as const;
    const bite = (end: End, isTorn: boolean, way: number): End => (isTorn ? [end[0] + way * (0.012 + made.random() ** 2 * 0.15), end[1] + way * (0.012 + made.random() ** 2 * 0.24), end[2] + way * (0.012 + made.random() ** 2 * 0.15)] : end);
    const from = bite(low, isLowTorn, 1);
    const to = bite(high, isHighTorn, -1);
    const put = (one: End, other: End, kind: Skin, hue: Tint, isBack = false) => {
        for (const part of [0, 1] as const) {
            const next = (part + 1) as 1 | 2;
            const spots = [at(across[part], one[part]), at(across[next], one[next]), at(across[next], other[next]), at(across[part], other[part])];
            made.face(isBack === isFlipped ? spots : spots.reverse(), hue, kind);
        }
    };
    put(from, to, skin, tint);
    if (isLowTorn) put(low, from, torn, tint);
    if (isHighTorn) put(to, high, torn, tint);
    //  Nobody paints the back.
    put(low, high, Skin.Timber, inside, true);
}

/** A sheet of tin, in a grid fine enough to bend. */
function sheet(made: Builder, at: (s: number, t: number) => Corner, across: number, along: number, tint: Tint, skin: Skin) {
    for (let i = 0; i < across; i++)
        for (let j = 0; j < along; j++)
            made.face([at(i / across, j / along), at((i + 1) / across, j / along), at((i + 1) / across, (j + 1) / along), at(i / across, (j + 1) / along)], tint, (skin + 0.3) as Skin, true);
}

/** A wall from one corner to another, its outside to the right of that way,
 *  its top following `top`. Boards stand and siding lies; both part about
 *  every `wide` metres. */
export function wall(made: Builder, from: Spot, to: Spot, wide: number, top: (share: number) => number, tint: Tint, skin: Skin, first: number, last: number) {
    const dx = to[0] - from[0];
    const dz = to[2] - from[2];
    const long = Math.hypot(dx, dz);
    const isLap = skin === Skin.Siding;
    const count = Math.max(1, Math.round(long / wide));
    const spot = (along: number, y: number): Corner => [from[0] + (dx * along) / long, from[1] + y, from[2] + (dz * along) / long, isLap ? y : along + boardSeam, isLap ? along : y];
    const tall = Math.max(top(0), top(0.5), top(1));
    const orderOf = (y: number) => first + (last - first) * (made.random() * 0.6 + (1 - Math.min(1, y / tall)) * 0.4);
    const isTin = skin === Skin.Tin || skin === Skin.Rust;
    if (made.isFar || isTin) {
        for (let index = 0; index < count; index++) {
            const [a, b] = [index / count, (index + 1) / count];
            const [ta, tb] = [top(a), top(b)];
            const middle = spot(((a + b) / 2) * long, (ta + tb) / 4);
            made.piece(middle[0], middle[1], middle[2], orderOf((ta + tb) / 4));
            const at = (s: number, t: number) => spot((a + (b - a) * s) * long, (ta + (tb - ta) * s) * t);
            if (made.isFar) made.face([at(0, 0), at(1, 0), at(1, 1), at(0, 1)], tint, skin, true);
            else sheet(made, at, 2, 4, tint, skin);
        }
        return;
    }
    /** A batten on the back of a handful of boards, which holds them together. */
    const batten = (along: number, y: number, wideOf: number, highOf: number) => {
        const [x, py, z] = spot(along, y);
        made.box(wideOf, highOf, 0.045, x + (dz / long) * 0.045, py, z - (dx / long) * 0.045, timber, Skin.Timber, [0, Math.atan2(-dz, dx), 0]);
    };
    const handful = () => (made.random() < 0.3 ? 1 : 2 + Math.floor(made.random() * 4));
    if (!isLap) {
        const strips = Math.ceil(long / boardWide - 0.05);
        const mids = Array.from({ length: count }, () => 0.44 + made.random() * 0.2);
        const feet = Array.from({ length: count }, () => (made.random() < 0.24 ? 0.35 + made.random() * 0.7 : 0));
        const cuts = Array.from({ length: strips }, (_, index) => {
            const panel = Math.min(count - 1, Math.floor((index / strips) * count));
            const high = Math.min(top(index / strips), top((index + 1) / strips));
            const foot = feet[panel] ?? 0;
            return { share: 0.2 + made.random() * 0.6, foot: foot && asStub(snap(made, foot * (0.35 + made.random() * 0.95))), mid: snap(made, Math.max(foot + 0.75, high * (mids[panel] ?? 0.5) + made.any(0.42))) };
        });
        const across = (index: number) => Math.min(long, index * boardWide);
        const board = (index: number, layer: 0 | 1 | 2) => {
            const cut = cuts[index];
            if (!cut) return;
            const [a, b] = [across(index), across(index + 1)];
            const eave: End = [top(a / long), top((a + b) / 2 / long), top(b / long)];
            const ground: End = [0, 0, 0];
            const low = layer === 2 ? cut.mid : layer === 1 && cut.foot ? cut.foot : ground;
            const high = layer === 2 ? eave : layer === 1 ? cut.mid : cut.foot || ground;
            strip(made, spot, a, b, low, high, low !== ground, high !== eave, tint, skin, false, cut.share);
        };
        for (let index = 0; index < strips; index++)
            if (cuts[index]?.foot) {
                made.piece(from[0], from[1], from[2], stays);
                board(index, 0);
            }
        for (const layer of [1, 2] as const)
            for (let index = 0; index < strips; ) {
                const many = Math.min(strips - index, handful());
                const [a, b] = [across(index), across(index + many)];
                const mid = cuts[index]?.mid[1] ?? 1;
                const high = top((a + b) / 2 / long);
                const y = layer === 1 ? mid * 0.55 : (mid + high) / 2;
                const middle = spot((a + b) / 2, y);
                made.piece(middle[0], middle[1], middle[2], orderOf(y));
                for (let each = 0; each < many; each++) board(index + each, layer);
                if (many > 1) batten((a + b) / 2, y + made.any(0.3), b - a - 0.03, 0.1);
                index += many;
            }
        return;
    }
    //  Siding: rows of a few laps, each broken near a stud.
    const deep = lapWide * (tall > 12 ? 6 : 2);
    const rows = Math.ceil(tall / deep);
    /** Where along the wall it is at least `y` high, for a top that is level or a gable. */
    const reach = (y: number): readonly [number, number] => {
        if (top(0) >= y) return [0, long];
        let [low, high] = [0, 0.5];
        for (let step = 0; step < 12; step++) {
            const mid = (low + high) / 2;
            if (top(mid) >= y) high = mid;
            else low = mid;
        }
        return [high * long, (1 - high) * long];
    };
    //  Each row is whole from end to end, however short the gable makes it.
    const laps = Array.from({ length: rows }, (_, index) => {
        const [y0, y1] = [index * deep, Math.min(tall, (index + 1) * deep)];
        const share = 0.2 + made.random() * 0.6;
        const [r0, rm, r1] = [reach(y0), reach(y0 + (y1 - y0) * share), reach(y1 - 0.002)];
        const lowest: End = [r0[0], rm[0], r1[0]];
        const highest: End = [r0[1], rm[1], r1[1]];
        const parts = new Map<number, { low: End; high: End }>();
        let low = lowest;
        let column = -1;
        for (let joint = 1; joint < count; joint++) {
            const at = snap(made, (joint / count) * long + made.any(0.3));
            if (Math.min(...at) < Math.max(...lowest) + 0.1 || Math.max(...at) > Math.min(...highest) - 0.1) continue;
            parts.set(column < 0 ? joint - 1 : column, { low, high: at });
            [low, column] = [at, joint];
        }
        parts.set(column < 0 ? Math.floor(count / 2) : column, { low, high: highest });
        return { y0, y1, share, lowest, highest, parts };
    });
    const row = (index: number, column: number) => {
        const lap = laps[index];
        const part = lap?.parts.get(column);
        if (lap && part) strip(made, (across, along) => spot(along, across), lap.y0, lap.y1, part.low, part.high, part.low !== lap.lowest, part.high !== lap.highest, tint, skin, true, lap.share);
    };
    for (let column = 0; column < count; column++) {
        const about = ((column + 0.5) / count) * long;
        const foot = made.random() < 0.28 ? Math.round((0.3 + made.random() * 0.9) / deep) : 0;
        made.piece(from[0], from[1], from[2], stays);
        for (let index = 0; index < foot; index++) row(index, column);
        for (let index = foot; index < rows; ) {
            const many = Math.min(rows - index, handful() + 1);
            const y = (index + many / 2) * deep;
            const [low, high] = reach(Math.min(y, tall - 0.05));
            const middle = spot(Math.max(low, Math.min(high, about)), y);
            made.piece(middle[0], middle[1], middle[2], orderOf(y));
            for (let each = 0; each < many; each++) row(index + each, column);
            if (many > 2 && about > low && about < high) batten(about + made.any(0.3), y, 0.09, many * deep - 0.04);
            index += many;
        }
    }
}

/** A roof slope, rows from the eave to the ridge: sheets of tin, or shingles
 *  that tear off in ragged mats with the boards under them. */
export function slope(made: Builder, eaveA: Spot, eaveB: Spot, ridgeA: Spot, ridgeB: Spot, rows: number, wide: number, tint: Tint, skin: Skin, first: number, last: number) {
    const long = Math.hypot(eaveB[0] - eaveA[0], eaveB[2] - eaveA[2]);
    const deep = Math.hypot(ridgeA[0] - eaveA[0], ridgeA[1] - eaveA[1], ridgeA[2] - eaveA[2]);
    const count = Math.max(1, Math.round(long / wide));
    const at = (s: number, t: number, lift: number): Corner => {
        const part = (each: 0 | 1 | 2) => {
            const e = eaveA[each] + (eaveB[each] - eaveA[each]) * s;
            const r = ridgeA[each] + (ridgeB[each] - ridgeA[each]) * s;
            return e + (r - e) * t;
        };
        return [part(0), part(1) + lift, part(2), s * long, t * deep];
    };
    const courses = Math.max(2, Math.round(deep / rows / 0.3));
    //  Where one mat ends and the next begins, course by course.
    const seams = Array.from({ length: count + 1 }, (_, index) => Array.from({ length: rows * courses }, () => (index === 0 || index === count ? 0 : made.any(0.2 / long)) + index / count));
    for (let index = 0; index < count; index++)
        for (let row = 0; row < rows; row++) {
            const lift = 0.02 + made.random() * 0.05;
            const a = index / count;
            const b = (index + 1) / count + 0.006;
            const c = row / rows - (row ? 0.02 : 0);
            const d = (row + 1) / rows;
            const middle = at((a + b) / 2, (c + d) / 2, 0);
            made.piece(middle[0], middle[1], middle[2], first + (last - first) * (a * 0.62 + (1 - d) * 0.18 + made.random() * 0.2));
            if (made.isFar) made.face([at(a, c, lift + 0.03), at(b, c, lift + 0.03), at(b, d, lift), at(a, d, lift)], tint, skin, true);
            else if (skin !== Skin.Shingles) sheet(made, (s, t) => at(a + (b - a) * s, c + (d - c) * t, lift + 0.03 * (1 - t)), 2, deep / rows > 1.6 ? 6 : 4, tint, skin);
            else {
                for (let course = 0; course < courses; course++) {
                    const [l, r] = [seams[index]?.[row * courses + course] ?? a, seams[index + 1]?.[row * courses + course] ?? b];
                    const [t0, t1] = [(row + course / courses) / rows - 0.012, (row + (course + 1) / courses) / rows];
                    made.face([at(l, t0, lift + 0.035), at(r, t0, lift + 0.035), at(r, t1, lift + 0.012), at(l, t1, lift + 0.012)], tint, skin, true);
                }
                //  The boards it was nailed to, torn off at their own lengths.
                for (let under = 0; under < 3; under++) {
                    const t = (row + (under + 0.5) / 3) / rows;
                    const half = 0.1 / deep;
                    const [l, r] = [Math.max(0.004, a + made.any(0.3) / long), Math.min(0.996, (index + 1) / count + made.any(0.3) / long)];
                    made.face([at(l, t - half, -0.02), at(r, t - half, -0.02), at(r + made.any(0.1) / long, t + half, -0.02), at(l + made.any(0.1) / long, t + half, -0.02)], timber, Skin.Timber, true);
                }
            }
        }
}

/** A loose board about a place, both ends torn, turned by `yaw` and tipped by `tip`. */
export function plank(made: Builder, x: number, y: number, z: number, long: number, yaw: number, tip: number, tint: Tint, skin: Skin) {
    const [c, s, rise] = [Math.cos(yaw), Math.sin(yaw), Math.sin(tip)];
    const level = Math.cos(tip);
    const roll = made.any(0.25);
    const at = (across: number, along: number): Corner => [x + c * across + s * along * level, y + along * rise + across * roll, z - s * across + c * along * level, across + boardSeam, along];
    strip(made, at, 0, boardWide, snap(made, -long / 2), snap(made, long / 2), true, true, tint, skin, true, 0.2 + made.random() * 0.6);
}

/** A big door about a place on a wall that faces `out` along z: boards, stiles,
 *  rails and a brace. It breaks across its middle. */
export function door(made: Builder, x: number, y: number, z: number, wide: number, tall: number, out: number, tint: Tint, trim: Tint, order: number) {
    const boards = Math.round(wide / boardWide);
    const each = wide / boards;
    const breaks = Array.from({ length: boards }, (_, board) => snap(made, (board / boards - 0.5) * 0.7 + made.any(0.16)));
    const at = (across: number, along: number): Corner => [x + out * across, y + along, z, across + boardSeam, along];
    for (const half of [-1, 1] as const) {
        made.piece(x, y + (half * tall) / 4, z, order + (half < 0 ? 0.1 : 0));
        for (let board = 0; board < boards; board++) {
            const a = (board - boards / 2) * each;
            const cut = breaks[board] ?? [0, 0, 0];
            const edge: End = [(half * tall) / 2, (half * tall) / 2, (half * tall) / 2];
            strip(made, at, a, a + each, half < 0 ? edge : cut, half < 0 ? cut : edge, half > 0, half < 0, tint, Skin.Boards, false, 0.5);
        }
        const face = z + out * 0.05;
        for (const side of [-1, 1]) {
            //  Each stile snaps at a height of its own.
            const end = side * 0.3 + made.any(0.1);
            const long = tall / 2 - half * end;
            made.box(0.18, long, 0.06, x + side * (wide / 2 - 0.09), y + (half * tall) / 2 - (half * long) / 2, face, trim);
            const reach = Math.hypot(wide, tall) / 2 - 0.12;
            made.box(0.16, reach, 0.05, x + (side * half * wide) / 4, y + (half * tall) / 4, face + out * 0.012, trim, Skin.Plain, [0, 0, -side * Math.atan2(wide, tall)]);
        }
        made.box(wide, 0.18, 0.06, x, y + half * (tall / 2 - 0.09), face, trim);
    }
}

/** What is left lying where a building stood: seen only once it is down. */
export function rubble(made: Builder, hw: number, hl: number, boards: number, sheets: number, tint: Tint, tin: Tint) {
    if (made.isFar) return;
    const heaps = Array.from({ length: 4 }, () => [made.any(hw * 0.75), made.any(hl * 0.75), 0.7 + made.random() * 0.9] as const);
    made.piece(0, 0.1, 0, lies);
    for (let each = 0; each < boards; each++) {
        const heap = heaps[each % heaps.length] ?? [0, 0, 0.4];
        const isLoose = each % 3 === 0;
        const off = made.random() ** 0.7 * 2.6;
        const way = made.random() * 6.283;
        const x = isLoose ? made.any(hw + 2.2) : heap[0] + Math.cos(way) * off;
        const z = isLoose ? made.any(hl + 2.2) : heap[1] + Math.sin(way) * off;
        const y = isLoose ? 0.14 : 0.16 + heap[2] * Math.max(0, 1 - off / 2.7) * (0.4 + made.random() * 0.8);
        const kind = made.random();
        const long = 0.8 + made.random() * 2.2;
        plank(made, x, y, z, long, made.random() * 6.283, isLoose ? made.any(0.03) : made.any(0.62), kind < 0.6 ? tint : timber, kind < 0.6 ? Skin.Boards : Skin.Timber);
    }
    for (let each = 0; each < sheets; each++) {
        const x = made.any(hw + 1.6);
        const z = made.any(hl + 1.6);
        const yaw = made.random() * 6.283;
        const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
        const curl = 0.12 + made.random() * 0.34;
        const at = (i: number, j: number): Corner => {
            const [u, v] = [(i - 0.5) * 1.1, (j - 0.5) * 2.5];
            return [x + c * u + s * v, 0.2 + curl * v * v * (0.35 + 0.3 * i) + Math.sin(v * 3 + each) * 0.05, z - s * u + c * v, i + each, j * 2.5];
        };
        for (let i = 0; i < 2; i++) for (let j = 0; j < 5; j++) made.face([at(i / 2, j / 5), at((i + 1) / 2, j / 5), at((i + 1) / 2, (j + 1) / 5), at(i / 2, (j + 1) / 5)], tin, Skin.Tin, true);
    }
}
