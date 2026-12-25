import { landHalf } from "../storm/path";

//  The round map of a match: me as an arrow, each storm as its funnel, trucks as dots. Where everything stands on it
//  is worked out here with no page, in shares of its radius, and drawn below.

export interface Place {
    x: number;
    z: number;
}
export interface MapStorm extends Place {
    /** The one that pays me: whole, large and in my paint, with a line to it. The others are hollow. */
    isMine: boolean;
    /** The one it joins at this cut, by its place in the list, or -1. */
    into: number;
}
interface Spot {
    /** Right and down from the middle, 1 at the rim. */
    x: number;
    y: number;
}

/** How much of the land's half the map reaches: the corners of a square stand outside a circle. */
const reach = landHalf * 1.25;
/** How far out the middle of a storm or a truck may stand. */
const rim = { storm: 0.8, truck: 0.93 };
/** How wide the signs are drawn. My own is large while I am far off, and as small as the rest beside it, where the trucks need the room. */
const signs = { mine: 0.36, other: 0.22 };
/** How far off I am as my own begins to shrink, and where it is done. */
const shrinks = { from: 0.3, to: 0.15 };
/** The farthest a sign goes from its middle, by its width: the corner of the funnel's top, with its edge. And the room beside it, for a dot and for my arrow. */
const corner = 0.7;
const room = { truck: 0.045, me: 0.105 };
/** Round a sign everything stands by its true metres from the sign's edge, not from its middle, or it would lie under it. Out to `near` in
 *  full, and from there it is let go of over `fades`, so nothing jumps. */
const near = 0.15;
const fades = 0.45;
/** How near to my arrow a dot stands, a friend's being larger. */
const beside = { mine: 0.13, friend: 0.175 };
/** How large a dot is with its edge: at a storm two of them stand side by side, however close the trucks drive. */
const wide = { truck: 0.04, friend: 0.065 };
/** How often they are looked over for it. */
const looks = 24;
/** How soon a dot is where it gives way to: one that slips past my arrow goes there, and does not hop. */
const settles = 9;

/** How far each truck's dot stands from its own spot on the land, by its seat, kept from one picture to the next. */
export interface Shifts {
    seconds: number;
    bySeat: Map<number, Place>;
}

const within = (spot: Spot, most: number): Spot => {
    const out = Math.hypot(spot.x, spot.y);
    return out > most ? { x: (spot.x / out) * most, y: (spot.y / out) * most } : spot;
};

/** `turn` is the way that is up, as a yaw: 0 is north. `middle` stands in the middle. `friend` is the paint of somebody I came with. */
export function layMap(middle: Place, turn: number, me: (Place & { yaw: number }) | undefined, storms: readonly (MapStorm | undefined)[], trucks: readonly (Place & { seat?: number; isRival?: boolean; friend?: string | undefined })[], shifts?: Shifts) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const spotOf = ({ x, z }: Place): Spot => {
        const [right, down] = [(x - middle.x) / reach, (z - middle.z) / reach];
        return { x: right * c - down * s, y: right * s + down * c };
    };
    const raw = storms.map((storm) => storm && spotOf(storm));
    const own = raw.find((_, index) => storms[index]?.isMine);
    const seenFrom = me ? spotOf(me) : { x: 0, y: 0 };
    const isFar = own ? Math.max(0, Math.min(1, (Math.hypot(seenFrom.x - own.x, seenFrom.y - own.y) - shrinks.to) / (shrinks.from - shrinks.to))) : 1;
    const at = raw.map((spot, index) => spot && { ...within(spot, rim.storm), size: storms[index]!.isMine ? signs.other + (signs.mine - signs.other) * isFar : signs.other });
    /** Where the round of `radius` about `middle` is `least` from `from`, on the side `spot` is on. */
    const slide = (spot: Spot, middle: Spot, radius: number, from: Spot, least: number): Spot => {
        const [x, y] = [from.x - middle.x, from.y - middle.y];
        const off = Math.hypot(x, y);
        const round = Math.acos(Math.max(-1, Math.min(1, (radius ** 2 + off ** 2 - least ** 2) / (2 * radius * off))));
        const way = Math.atan2(y, x) + (x * (spot.y - middle.y) - y * (spot.x - middle.x) < 0 ? -round : round);
        return { x: middle.x + Math.cos(way) * radius, y: middle.y + Math.sin(way) * radius };
    };
    /** Where somebody is drawn, and the sign they stand at. */
    const stand = (place: Place, beside: number) => {
        const spot = spotOf(place);
        const inside = within(spot, rim.truck);
        const moved = { ...inside };
        const shares = raw.map((storm) => (storm ? Math.max(0, Math.min(1, 1 - (Math.hypot(spot.x - storm.x, spot.y - storm.y) - near) / fades)) : 0));
        const most = Math.max(...shares);
        //  Right beside one storm the others do not pull, and between two it goes over from one to the other.
        const weights = shares.map((share) => share / (1.0001 - share));
        const weight = weights.reduce((all, each) => all + each, 0);
        let holds: (Spot & { size: number }) | undefined;
        raw.forEach((storm, index) => {
            const [sign, share] = [at[index], shares[index]!];
            if (!storm || !sign || share <= 0) return;
            if (share === most) holds = sign;
            const pull = (most * weights[index]!) / weight;
            const [x, y] = [spot.x - storm.x, spot.y - storm.y];
            const far = Math.hypot(x, y);
            const least = sign.size * corner + beside;
            //  A sign held in at the rim takes those at it along.
            moved.x += pull * ((far > 0 ? x / far : 0) * least + sign.x - storm.x + spot.x - inside.x);
            moved.y += pull * ((far > 0 ? y / far : 1) * least + sign.y - storm.y + spot.y - inside.y);
        });
        for (const sign of at) {
            const least = sign ? sign.size * corner + beside : 0;
            const far = sign ? Math.hypot(moved.x - sign.x, moved.y - sign.y) : 1;
            if (sign && far < least) Object.assign(moved, far > 0 ? { x: sign.x + ((moved.x - sign.x) / far) * least, y: sign.y + ((moved.y - sign.y) / far) * least } : { x: sign.x, y: sign.y + least });
        }
        if (Math.hypot(moved.x, moved.y) <= rim.truck) return { spot: moved, holds, share: most };
        return { spot: holds ? slide(moved, holds, Math.hypot(moved.x - holds.x, moved.y - holds.y), { x: 0, y: 0 }, rim.truck) : within(moved, rim.truck), holds, share: most };
    };
    const mine = me && stand(me, room.me).spot;
    /** Out from under my arrow: straight away from it, or at a storm round its sign, on the side it is on. */
    const besideMe = ({ spot, holds }: Pick<ReturnType<typeof stand>, "spot" | "holds">, least: number): Spot => {
        const far = mine ? Math.hypot(spot.x - mine.x, spot.y - mine.y) : Infinity;
        if (!mine || far >= least) return spot;
        if (holds) return slide(spot, holds, Math.hypot(spot.x - holds.x, spot.y - holds.y), mine, least);
        return far > 0 ? { x: mine.x + ((spot.x - mine.x) / far) * least, y: mine.y + ((spot.y - mine.y) / far) * least } : { x: mine.x, y: mine.y + least };
    };
    const stood = trucks.map((truck) => stand(truck, room.truck));
    const places = stood.map(({ spot }) => spot);
    const dots = trucks.map((truck, index) => {
        const stands = stood[index]!;
        const [least, size] = truck.friend ? [beside.friend, wide.friend] : [beside.mine, wide.truck];
        return { ...stands, spot: besideMe(stands, least), least, size };
    });
    //  A crowd at a storm makes room: each gives way a little to those on it, until every one is seen.
    for (let look = 0, isCrowded = true; isCrowded && look < looks; look++) {
        isCrowded = false;
        for (const [index, one] of dots.entries())
            for (const other of dots.slice(index + 1)) {
                const apart = (one.size + other.size) * Math.min(one.share, other.share);
                const [x, y] = [other.spot.x - one.spot.x, other.spot.y - one.spot.y];
                const far = Math.hypot(x, y);
                if (far >= apart - 0.001) continue;
                isCrowded = true;
                const by = (apart - far) / 2;
                const [toX, toY] = far > 0 ? [(x / far) * by, (y / far) * by] : [by, 0];
                one.spot = { x: one.spot.x - toX, y: one.spot.y - toY };
                other.spot = { x: other.spot.x + toX, y: other.spot.y + toY };
            }
        if (!isCrowded) break;
        for (const one of dots) {
            if (!one.holds) continue;
            const least = one.holds.size * corner + room.truck;
            const [x, y] = [one.spot.x - one.holds.x, one.spot.y - one.holds.y];
            const far = Math.hypot(x, y);
            if (far < least && far > 0) one.spot = { x: one.holds.x + (x / far) * least, y: one.holds.y + (y / far) * least };
            one.spot = within(besideMe(one, one.least), rim.truck);
        }
    }
    //  Only the giving way is eased, and on the land: the map itself turns and goes with me at once.
    if (shifts)
        for (const [index, { seat }] of trucks.entries()) {
            const [one, spot] = [dots[index]!, places[index]!];
            if (seat === undefined) continue;
            const [x, y] = [one.spot.x - spot.x, one.spot.y - spot.y];
            const now = { x: x * c + y * s, z: y * c - x * s };
            const was = shifts.bySeat.get(seat) ?? now;
            const share = 1 - Math.exp(-shifts.seconds * settles);
            const shift = { x: was.x + (now.x - was.x) * share, z: was.z + (now.z - was.z) * share };
            shifts.bySeat.set(seat, shift);
            one.spot = { x: spot.x + shift.x * c - shift.z * s, y: spot.y + shift.x * s + shift.z * c };
        }
    return {
        storms: at.map((spot, index) => spot && { ...spot, isMine: storms[index]!.isMine }),
        /** From one storm to the one it joins. */
        joins: storms.flatMap((storm, index) => (storm && storm.into >= 0 && at[storm.into] ? [[at[index]!, at[storm.into]!] as const] : [])),
        trucks: trucks.map((truck, index) => ({ ...dots[index]!.spot, isRival: truck.isRival === true, friend: truck.friend })),
        me: me && mine && { ...mine, turn: turn - me.yaw },
    };
}

/** The funnel of the interface (chaseHud.css, --funnel) in a square of 64. */
const funnel = "M2 9 Q2 3 32 3 Q62 3 62 9 Q60 21 51 30 Q43 38 39 46 Q36 53 26 62 Q24 63 24 60 Q27 53 24 45 Q21 35 12 26 Q3 17 2 9Z";
const bands = "M9 17 Q30 27 60 15 M16 30 Q32 38 53 27 M23 42 Q32 47 44 39";
/** The same funnel for the page, in the paint of whatever it stands in, with a light edge that shows a dark one. */
export const funnelMark = `<svg viewBox="-4 -4 72 72"><path d="${funnel}" fill="var(--mark, var(--paint))" stroke="var(--rim, #f3ead9)" stroke-width="4" stroke-linejoin="round" paint-order="stroke"/><path d="${bands}" fill="none" stroke="var(--bands, #0c0e0e)" stroke-width="3.4" stroke-linecap="round"/></svg>`;
const colors = { land: "rgb(10 12 12 / 72%)", mark: "#f3ead9", rival: "rgb(243 234 217 / 88%)", truck: "rgb(243 234 217 / 34%)", other: "rgb(243 234 217 / 62%)", ink: "#0c0e0e", join: "#ffc46b" };

export function makeRoundMap(canvas: HTMLCanvasElement) {
    //  A page with no drawing, a test's, has the rest of the interface.
    const pen = typeof Path2D === "undefined" ? null : canvas.getContext("2d");
    const shape = pen && { funnel: new Path2D(funnel), bands: new Path2D(bands) };
    return (laid: ReturnType<typeof layMap>, wide: number, clock: number, paint: string) => {
        if (!pen || !shape || wide <= 0) return;
        const sharp = Math.min(2, window.devicePixelRatio || 1);
        const pixels = Math.round(wide * sharp);
        if (canvas.width !== pixels) canvas.width = canvas.height = pixels;
        const half = pixels / 2;
        pen.setTransform(1, 0, 0, 1, 0, 0);
        pen.clearRect(0, 0, pixels, pixels);
        pen.fillStyle = colors.land;
        pen.beginPath();
        pen.arc(half, half, half, 0, Math.PI * 2);
        pen.fill();
        const to = ({ x, y }: Spot) => [half + x * half, half + y * half] as const;
        for (const [from, into] of laid.joins) {
            pen.strokeStyle = colors.join;
            pen.lineWidth = half * 0.035;
            pen.setLineDash([half * 0.07, half * 0.06]);
            //  It runs from the one that goes to the one that stays.
            pen.lineDashOffset = -clock * half * 0.13;
            pen.beginPath();
            pen.moveTo(...to(from));
            pen.lineTo(...to(into));
            pen.stroke();
            pen.setLineDash([]);
        }
        const own = laid.storms.find((storm) => storm?.isMine);
        if (own && laid.me) {
            pen.strokeStyle = colors.mark;
            pen.lineWidth = half * 0.03;
            pen.beginPath();
            pen.moveTo(...to(laid.me));
            pen.lineTo(...to(own));
            pen.stroke();
        }
        for (const storm of [...laid.storms].sort((a, b) => Number(a?.isMine) - Number(b?.isMine))) {
            if (!storm) continue;
            const [x, y] = to(storm);
            const size = (half * storm.size) / 64;
            pen.setTransform(size, 0, 0, size, x - 32 * size, y - 32 * size);
            pen.lineJoin = "round";
            pen.strokeStyle = storm.isMine ? colors.mark : colors.other;
            pen.lineWidth = storm.isMine ? 13 : 9;
            pen.stroke(shape.funnel);
            pen.fillStyle = storm.isMine ? paint : colors.ink;
            pen.fill(shape.funnel);
            pen.strokeStyle = colors.ink;
            pen.lineWidth = 4;
            if (storm.isMine) pen.stroke(shape.bands);
            pen.setTransform(1, 0, 0, 1, 0, 0);
        }
        //  Over the signs, each with a dark edge, so that two side by side are two.
        for (const truck of laid.trucks) {
            if (truck.friend) continue;
            pen.fillStyle = colors.ink;
            pen.beginPath();
            pen.arc(...to(truck), half * 0.046, 0, Math.PI * 2);
            pen.fill();
            pen.fillStyle = truck.isRival ? colors.rival : colors.truck;
            pen.beginPath();
            pen.arc(...to(truck), half * 0.034, 0, Math.PI * 2);
            pen.fill();
        }
        //  Over them: there are few of them, and each is looked for.
        for (const { friend, ...spot } of laid.trucks) {
            if (!friend) continue;
            pen.beginPath();
            pen.arc(...to(spot), half * 0.055, 0, Math.PI * 2);
            pen.strokeStyle = colors.mark;
            pen.lineWidth = half * 0.04;
            pen.stroke();
            pen.fillStyle = friend;
            pen.fill();
        }
        if (!laid.me) return;
        const size = half * 0.09;
        pen.translate(...to(laid.me));
        pen.rotate(laid.me.turn);
        pen.beginPath();
        pen.moveTo(0, -size);
        pen.lineTo(size * 0.72, size * 0.8);
        pen.lineTo(0, size * 0.42);
        pen.lineTo(-size * 0.72, size * 0.8);
        pen.closePath();
        pen.lineJoin = "round";
        pen.strokeStyle = colors.mark;
        pen.lineWidth = half * 0.045;
        pen.stroke();
        pen.fillStyle = paint;
        pen.fill();
        pen.setTransform(1, 0, 0, 1, 0, 0);
    };
}
