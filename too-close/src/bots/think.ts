import { CarMode, liftRadius, slam, type Controls } from "../car/drive";
import type { StormMoment } from "../storm/path";

//  How a computer driver drives: it runs with the storm at the distance it
//  dares, beside a car it means to beat, and shoves that car when it can.
//  Pure, so a whole round runs in a script.

/** What the computer drivers go by. */
export const names = [
    "Juno",
    "Marlow",
    "Tess",
    "Pike",
    "Rooster",
    "Wren",
    "Hollis",
    "Bram",
];

export const restMind = {
    /** Metres off the funnel this driver dares. */
    nerve: 36,
    /** 0 to 1: how readily it slams. */
    temper: 0.5,
    lane: 0,
    /** The storm it chases, by its place in the round's list. */
    chases: 0,
    thinkAt: 0,
    nerveNow: 36,
    boostUntil: 0,
    slamHeldUntil: 0,
    slamSide: 0,
    nextSlamAt: 8,
    /** The wind-up it last made up its mind about, and what it does. */
    metAt: -1,
    answer: 0,
    answerAt: 0,
    /** 0 to 1: how often it answers a lean with one of its own. */
    wits: 0.2,
    /** The seat it sits beside, or -1, and on which side: 1 outside. */
    rival: -1,
    side: 1,
    /** The car it keeps company, or -1, and until when. */
    visits: -1,
    visitsUntil: 0,
};
export type Mind = typeof restMind;

/** One driver's own nerve, by its place in the list. */
/** Metres outside the funnel each driver likes to be, the boldest first: some
 *  fight for the lead, and the rest can be beaten by anybody. */
const nerves = [7, 7.5, 8, 8.5, 9.5, 11, 14, 16];
export const readTemper = (order: number) => ({
    nerve: liftRadius + (nerves[(order * 5) % 8] ?? 8),
    temper: 0.35 + ((order * 3) % 8) / 12,
    nextSlamAt: 6 + order * 1.3,
});

export interface SeenCar {
    x: number;
    z: number;
    vx: number;
    vz: number;
    yaw: number;
    mode: number;
    seat: number;
    slamAt: number;
    slamSide: number;
    shovedAt: number;
    shovedBy: number;
    /** The storm it is after. */
    storm?: number;
    /** Its points this round, and whether a person drives it. */
    points?: number;
    isPerson?: boolean;
}

interface Spot {
    readonly x: number;
    readonly z: number;
}
interface DrivenCar {
    readonly position: Spot;
    readonly velocity: Spot;
    readonly yaw: number;
    readonly yawRate: number;
    readonly mode: number;
    readonly modeAt: number;
    readonly boost: number;
}

const turn = (angle: number) =>
    angle - Math.PI * 2 * Math.round(angle / (Math.PI * 2));
const clamp = (value: number, low: number, high: number) =>
    Math.min(high, Math.max(low, value));

/** Metres others keep off two cars going at each other, and for how long. */
const duelRoom = 9;
const duelLasts = 1.7;
const isLeaning = (car: SeenCar, now: number) => car.slamAt >= 0 && now - car.slamAt < duelLasts;
/** Whether that car is heaving over at the place given. */
const leansAt = (car: SeenCar, x: number, z: number, now: number) =>
    isLeaning(car, now) &&
    Math.hypot(x - car.x, z - car.z) < 6 &&
    ((x - car.x) * Math.cos(car.yaw) - (z - car.z) * Math.sin(car.yaw)) * car.slamSide > 0;

/** Metres a car keeps off the others it has no business with. */
const ownRoom = 6.4;

/** Seconds a thrown car goes after the one that threw it, and the metres
 *  the others leave the two of them to settle it. */
const grudgeLasts = 7.5;
/** Seconds it remembers who threw it, a ride in the funnel and all. */
const grudgeHeld = 24;
const grudgeRoom = 11;
const isSettling = (thrown: SeenCar, by: SeenCar | undefined, now: number) =>
    !!by &&
    thrown.shovedBy === by.seat &&
    now - thrown.shovedAt < grudgeHeld &&
    thrown.mode !== CarMode.Lifted &&
    by.mode !== CarMode.Lifted &&
    Math.hypot(thrown.x - by.x, thrown.z - by.z) < (now - thrown.shovedAt < grudgeLasts ? 32 : 14);

/** Seconds after a swing before a driver comes for the first car again. */
export const goRests = 9;
/** The car at the top of the board, if this driver is the one to go for it:
 *  the nearest that has not swung lately. Whoever holds the lead is come for,
 *  by one car after another and never by the pack. */
export function readHunted(seat: number, seen: readonly SeenCar[], now: number) {
    let first: SeenCar | undefined;
    for (const each of seen) if ((each.points ?? 0) > (first?.points ?? 0)) first = each;
    if (!first || first.seat === seat || first.mode !== CarMode.Ground) return undefined;
    const { x, z } = first;
    const canGo = (each: SeenCar) =>
        each.seat !== first.seat && !each.isPerson && each.mode === CarMode.Ground && (now - each.slamAt > goRests || now - each.slamAt < slam.windUp);
    const me = seen.find((each) => each.seat === seat);
    if (!me || !canGo(me)) return undefined;
    const far = Math.hypot(me.x - x, me.z - z);
    const isNearest = !seen.some((each) => each !== me && canGo(each) && Math.hypot(each.x - x, each.z - z) < far);
    return isNearest ? first : undefined;
}

/** Metres within which another car is company, and from the funnel within which
 *  a car is in the chase. */
const companyWithin = 20;
const chaseWithin = 60;
/** Seconds a driver stays with a car it went to. */
const visitLasts = 12;
/** Metres outside the funnel from which a driver hangs back, and goes visiting:
 *  it gives up little where it is. */
const roamsFrom = 10;
/** The nearest person in the chase with no car near. */
export function readLonely(x: number, z: number, seen: readonly SeenCar[], storm: { x: number; z: number }) {
    let best: SeenCar | undefined;
    let least = Infinity;
    for (const one of seen) {
        if (!one.isPerson || one.mode !== CarMode.Ground || Math.hypot(one.x - storm.x, one.z - storm.z) > chaseWithin) continue;
        const far = Math.hypot(one.x - x, one.z - z);
        if (far >= least || seen.some((each) => each !== one && each.mode !== CarMode.Lifted && Math.hypot(each.x - one.x, each.z - one.z) < companyWithin)) continue;
        best = one;
        least = far;
    }
    return best;
}

/** The storm a driver goes for: the one it chases, until another has at least two cars fewer
 *  `after` it. A place that pays is not left. */
export function pickChase(chases: number, isPaid: boolean, after: readonly number[], storms: readonly StormMoment[], nearest: number) {
    if (!storms[chases]?.isUp) return nearest;
    if (isPaid) return chases;
    let least = chases;
    for (const [index, { isUp }] of storms.entries()) if (isUp && after[index]! < after[least]!) least = index;
    return after[chases]! - after[least]! >= 2 ? least : chases;
}

//  Each driver's luck comes from the round, its seat and the moment alone, so
//  that a room given the same keys at the same steps plays the same round.
let roundOf = 0;
export const setLuck = (round: number) => (roundOf = round);
let luckOf = 0;
let rolls = 0;
function startLuck(seat: number, now: number) {
    luckOf = Math.imul(roundOf + 1, 0xc2b2ae35) ^ Math.imul(seat + 1, 0x9e3779b1) ^ Math.imul(Math.round(now * 60) + 1, 0x85ebca6b);
    rolls = 0;
}
function roll() {
    let mixed = (luckOf + Math.imul(++rolls, 0x6d2b79f5)) | 0;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
}

const wanted: Controls = {
    throttle: 0,
    steer: 0,
    drift: false,
    boost: false,
    slamLeft: false,
    slamRight: false,
};

export function think(
    mind: Mind,
    car: DrivenCar,
    seat: number,
    seen: readonly SeenCar[],
    storms: readonly StormMoment[],
    leader: number,
    isStorm: boolean,
    now: number,
    /** The seats paid behind the closest car, in order. */
    alsoPaid: readonly number[] = [],
    /** How far round from straight behind its storm the ground does not burn, radians. */
    clearOf = 0,
    /** The steps between two thoughts, for what it does by chance. */
    steps = 1,
    openingGap = 0,
): Controls {
    startLuck(seat, now);
    const storm = storms[mind.chases]!;
    const { x, z } = car.position;
    const paid = [leader, ...alsoPaid];
    const place = paid.indexOf(seat);
    if (now >= mind.thinkAt) {
        //  Every few seconds it finds more nerve or loses some.
        mind.thinkAt = now + 1.8 + roll() * 3;
        const isLeader = leader === seat;
        mind.nerveNow = mind.nerve + (roll() - 0.5) * 7 + (isLeader ? 1 : -0.5);
        //  Now and then, far too much of it.
        mind.nerveNow = roll() < 0.006 ? liftRadius - 3 : Math.max(liftRadius + 6, mind.nerveNow);
        //  A paid place behind the closest is kept as often as it is bettered,
        //  and a car in none goes for the last one paid before the first.
        const isKeeping = place > 0 && roll() < 0.45;
        if (isKeeping) mind.nerveNow += 1.5;
        const above = place > 0 ? paid[place - 1] : alsoPaid.length > 0 && roll() < 0.7 ? paid.filter((each) => each >= 0).at(-1) : leader;
        //  Mostly it goes for the closest car, or for one nearby.
        const others = seen
            .filter((each) => each.seat !== seat && each.mode === CarMode.Ground)
            .sort(
                (a, b) =>
                    Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z),
            );
        const pick = roll();
        mind.rival =
            pick < 0.6 && !isLeader && !isKeeping
                ? (above ?? leader)
                : pick < 0.9
                  ? (others[roll() < 0.6 ? 0 : 1]?.seat ?? -1)
                  : -1;
        mind.side = roll() < 0.7 ? 1 : -1;
    }
    const hunted = isStorm ? readHunted(seat, seen, now) : undefined;
    if (hunted) {
        mind.rival = hunted.seat;
        mind.side = 1;
        mind.nextSlamAt = Math.min(mind.nextSlamAt, now + 1.2);
    }
    //  No person in the chase drives alone for long.
    const isRoaming = isStorm && !hunted && mind.nerve > liftRadius + roamsFrom;
    const lonely = isRoaming && now >= mind.visitsUntil ? readLonely(x, z, seen, storm) : undefined;
    if (lonely) {
        mind.visits = lonely.seat;
        mind.visitsUntil = now + visitLasts;
    }
    const isVisiting = !hunted && place !== 0 && now < mind.visitsUntil;
    if (isVisiting) {
        mind.rival = mind.visits;
        mind.side = 1;
    }
    //  Thrown by somebody: that is the car it wants now.
    const me = seen.find((each) => each.seat === seat);
    const thrower = me && now - me.shovedAt < grudgeHeld ? seen.find((each) => each.seat === me.shovedBy) : undefined;
    let owed = -1;
    if (me && thrower && mind.temper > 0.4 && thrower.mode !== CarMode.Lifted) {
        owed = thrower.seat;
        mind.rival = thrower.seat;
        //  From the outside, so the payback goes toward the funnel.
        mind.side = 1;
        mind.nextSlamAt = Math.min(mind.nextSlamAt, me.shovedAt + 2);
    }
    const speed = Math.hypot(car.velocity.x, car.velocity.z);
    const dx = x - storm.x;
    const dz = z - storm.z;
    const distance = Math.hypot(dx, dz) || 1;
    const angle = Math.atan2(dz, dx);
    //  It runs with the storm: the storm's own speed, plus what closes on its
    //  place at the storm's back, beside the car it means to beat.
    const behind = Math.atan2(-storm.vz, -storm.vx);
    const bearing = turn(angle - behind);
    let goal = ((mind.lane % 8) - 3.5) * 0.17;
    const rival = seen.find((each) => each.seat === mind.rival && each.mode === CarMode.Ground);
    if (rival) {
        const beside = turn(Math.atan2(rival.z - storm.z, rival.x - storm.x) - behind);
        const out = beside >= 0 ? 1 : -1;
        goal = clamp(beside + (mind.side * out * 5.2) / mind.nerveNow, isVisiting ? -2.6 : -1, isVisiting ? 2.6 : 1);
    }
    if (Math.abs(goal) < clearOf) goal = (goal || bearing) < 0 ? -clearOf : clearOf;
    const around = clamp(turn(goal - bearing), -0.55, 0.55);
    const at = angle + around;
    //  In the storm's way it gives it room, and lets it come past.
    const radius =
        mind.nerveNow + openingGap + Math.abs(around) * 9 + Math.max(0, Math.abs(bearing) - 1.2) * (isVisiting ? 3 : 24);
    //  Where the storm goes next counts for more than where it stands.
    const gapX = storm.x + storm.vx * 0.25 + Math.cos(at) * radius - (x + car.velocity.x * 0.25);
    const gapZ = storm.z + storm.vz * 0.25 + Math.sin(at) * radius - (z + car.velocity.z * 0.25);
    let gap = Math.hypot(gapX, gapZ);
    //  No faster than it can stop from.
    const close = Math.min(1.35, Math.sqrt(20 / Math.max(1, gap)));
    let wantX = storm.vx + gapX * close;
    let wantZ = storm.vz + gapZ * close;
    //  Its go at the first car, or at one alone: up beside it on the outside,
    //  at its own pace.
    if (rival && (rival === hunted || (isVisiting && rival.seat === mind.visits)) && Math.hypot(rival.x - x, rival.z - z) < (hunted ? 45 : 32)) {
        const off = Math.hypot(rival.x - storm.x, rival.z - storm.z) || 1;
        const flankX = rival.x + ((rival.x - storm.x) / off) * 3.6 + (rival.vx - car.velocity.x) * 0.25 - x;
        const flankZ = rival.z + ((rival.z - storm.z) / off) * 3.6 + (rival.vz - car.velocity.z) * 0.25 - z;
        gap = Math.hypot(flankX, flankZ);
        const press = Math.min(1.6, Math.sqrt(40 / Math.max(1, gap)));
        wantX = rival.vx + flankX * press;
        wantZ = rival.vz + flankZ * press;
    }
    //  Soon too close: straight out and hard. Another storm on its way it dares nothing of.
    const soon = 0.95;
    let isScared = false;
    let nearest = liftRadius + 4.6;
    for (const each of storms) {
        if (!each.isUp || (each === storm && mind.nerveNow <= liftRadius)) continue;
        const offX = x - each.x;
        const offZ = z - each.z;
        const off = Math.hypot(offX, offZ) || 1;
        const near = Math.min(off, Math.hypot(offX + (car.velocity.x - each.vx) * soon, offZ + (car.velocity.z - each.vz) * soon));
        if (near >= nearest) continue;
        nearest = near;
        isScared = true;
        wantX = each.vx * 0.75 + (offX / off) * 24;
        wantZ = each.vz * 0.75 + (offZ / off) * 24;
    }
    //  Two cars going at each other get room, as anyone would give them.
    const isMineToo = now - (seen.find((each) => each.seat === seat)?.slamAt ?? -9) < duelLasts;
    if (!isMineToo && !isScared)
        for (const other of seen) {
            if (other.seat === seat || !(other.mode === CarMode.Air || isLeaning(other, now))) continue;
            const ox = x - other.x;
            const oz = z - other.z;
            const apart = Math.hypot(ox, oz) || 1;
            if (apart > duelRoom || leansAt(other, x, z, now)) continue;
            wantX += (ox / apart) * (duelRoom - apart) * 1.3;
            wantZ += (oz / apart) * (duelRoom - apart) * 1.3;
        }
    //  The place beside a car is one car's at a time, the nearest one's. A
    //  third hangs back a length, so a shove is seen to be somebody's.
    if (!isMineToo && !isScared)
        for (const other of seen) {
            //  The one whose go it is may crowd in.
            if (other.seat === seat || other.mode !== CarMode.Ground || other.seat === hunted?.seat) continue;
            const ox = x - other.x;
            const oz = z - other.z;
            const apart = Math.hypot(ox, oz) || 1;
            if (apart > ownRoom) continue;
            const isFirst = !seen.some((each) => each.seat !== seat && each.seat !== other.seat && each.mode === CarMode.Ground && Math.hypot(each.x - other.x, each.z - other.z) < apart);
            if (isFirst) continue;
            wantX += (ox / apart) * (ownRoom - apart) * 1.5;
            wantZ += (oz / apart) * (ownRoom - apart) * 1.5;
        }
    //  Two with a flip between them are left to settle it, by everyone else.
    const settling = seen.filter((each) => {
        if (each.seat === seat || each.shovedBy === seat) return false;
        return isSettling(each, seen.find((other) => other.seat === each.shovedBy), now);
    });
    const isTaken = (one: number) => settling.some((each) => each.seat === one || each.shovedBy === one);
    if (!isMineToo && !isScared && settling.length)
        for (const other of seen) {
            if (!isTaken(other.seat) || other.seat === seat) continue;
            const ox = x - other.x;
            const oz = z - other.z;
            const apart = Math.hypot(ox, oz) || 1;
            if (apart > grudgeRoom) continue;
            wantX += (ox / apart) * (grudgeRoom - apart) * 1.1;
            wantZ += (oz / apart) * (grudgeRoom - apart) * 1.1;
        }
    const wantSpeed = Math.hypot(wantX, wantZ);
    const off = wantSpeed < 4 ? 0 : turn(Math.atan2(-wantX, -wantZ) - car.yaw);
    const isAfter = owed >= 0 || !!hunted;
    if (gap > (isAfter ? 9 : 24) && car.boost > (isAfter ? 0.2 : 0.4)) mind.boostUntil = now + 0.9;
    if (isScared && wantSpeed > speed && car.boost > 0.1) mind.boostUntil = now + 0.25;
    if (car.boost < 0.04 || speed > wantSpeed - 1.5) mind.boostUntil = 0;
    //  A rival beside it: over it goes, best of all toward the funnel.
    //  One worth shoving is shoved up to four seconds early, and never before the truck can slam again.
    if (isStorm && now >= mind.nextSlamAt - Math.min(4, 6.9 - slam.cooldown) && car.mode === CarMode.Ground && distance < 60) {
        const fx = -Math.sin(car.yaw);
        const fz = -Math.cos(car.yaw);
        const inward = -dx * -fz - dz * fx;
        for (const other of seen) {
            if (other.seat === seat || other.mode !== CarMode.Ground) continue;
            //  A car paid more than it is the one worth shoving, and comes first.
            const theirs = paid.indexOf(other.seat);
            const isWorthIt = theirs >= 0 && (place < 0 || theirs < place);
            if (now < mind.nextSlamAt && !isWorthIt) continue;
            //  With a payback owed, nobody else is worth it.
            if (owed >= 0 && other.seat !== owed) continue;
            if (hunted && owed < 0 && other.seat !== hunted.seat) continue;
            if (isTaken(other.seat)) continue;
            //  One shove at a time: a car somebody is already at is left alone.
            if (seen.some((each) => each.seat !== seat && isLeaning(each, now) && Math.hypot(each.x - other.x, each.z - other.z) < duelRoom)) continue;
            //  Where it will be as the lunge lands.
            const ox = other.x - x + (other.vx - car.velocity.x) * 0.8;
            const oz = other.z - z + (other.vz - car.velocity.z) * 0.8;
            const along = ox * fx + oz * fz;
            const across = ox * -fz + oz * fx;
            if (Math.abs(along) > 2.6 || Math.abs(across) > 5) continue;
            //  And beside it now, in plain sight of whoever drives it.
            const flankX = other.x - x;
            const flankZ = other.z - z;
            if (Math.abs(flankX * fx + flankZ * fz) > 4 || Math.abs(flankX * -fz + flankZ * fx) < 2.3) continue;
            const side = Math.sign(across);
            //  Toward the funnel, and where that is truly to one side; the first
            //  car is worth it either way.
            if (!hunted && side !== Math.sign(inward)) continue;
            if (!hunted && Math.abs(inward) < distance * 0.3 && roll() > 0.02 * steps) continue;
            mind.nextSlamAt = now + (roll() < mind.temper ? 7 : 13);
            mind.slamHeldUntil = now + 0.12;
            mind.slamSide = side;
            break;
        }
    }
    //  One heaving over at it: lean back into it, pull away, or not notice.
    let dodge = 0;
    for (const other of seen) {
        const age = now - other.slamAt;
        if (other.seat === seat || other.slamAt < 0 || age > slam.windUp || car.mode !== CarMode.Ground) continue;
        const ox = other.x - x;
        const oz = other.z - z;
        if (Math.hypot(ox, oz) > 6) continue;
        const across = ox * Math.cos(car.yaw) - oz * Math.sin(car.yaw);
        const ofIt = -ox * Math.cos(other.yaw) + oz * Math.sin(other.yaw);
        if (ofIt * other.slamSide < 0) continue;
        if (Math.abs(mind.metAt - other.slamAt) > 0.5) {
            mind.metAt = other.slamAt;
            const luck = roll();
            mind.answer = luck < mind.wits ? 1 : luck < mind.wits + 0.18 ? 2 : 0;
            mind.answerAt = now + 0.35 + roll() * 0.3;
        }
        if (now < mind.answerAt) continue;
        if (mind.answer === 1) {
            mind.slamHeldUntil = now + 0.08;
            mind.slamSide = Math.sign(across);
            mind.answer = 0;
        } else if (mind.answer === 2) dodge = -Math.sign(across);
    }
    const isSlamming = now < mind.slamHeldUntil;
    const over = speed - wantSpeed;
    wanted.throttle =
        Math.abs(off) > 1.9 ? 0.5 : over > 6 ? -0.7 : over > 0.5 ? 0 : clamp(0.45 - over * 0.4, 0, 1);
    wanted.steer = clamp(-off * 2.6 + car.yawRate * 0.25, -1, 1);
    if (dodge) wanted.steer = dodge;
    wanted.boost =
        isStorm &&
        (now < mind.boostUntil || (car.mode === CarMode.Lifted && now - car.modeAt > 1.7));
    wanted.drift = Math.abs(off) > 0.9 && speed > 17;
    wanted.slamLeft = isSlamming && mind.slamSide < 0;
    wanted.slamRight = isSlamming && mind.slamSide > 0;
    return wanted;
}
