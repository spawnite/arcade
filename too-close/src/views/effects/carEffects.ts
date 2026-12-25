import { Color, Vector3 } from "three";
import { halfLong, halfWide, out, readDepth } from "../../car/bodies";
import { CarMode, slam } from "../../car/drive";
import { isSamePress } from "../../car/trucks";
import { isOnRoad, readHeight } from "../../world/land";
import { knocks, lampsOut, losses, mended, readBentCorner, readBody, readBodyName, readHop, readTruck, shakeOff, sheds } from "../car/carsView";
import { isSold, mouthOf, readShell, soldTrucks } from "../car/trucks";
import { isDriven, sizes } from "../car/gear";
import { leaves, readRaise, shareRaise } from "../car/farCars";
import { readPaint } from "../car/paints";
import { drawing } from "../level";
import { winnerStage } from "../camera/winner";
import { shown, type ShownCar } from "../scene";
import { sight } from "../sight";
import { blowInSight, keptInSight, particleClock, puff, puffs, spark, sparks } from "./particles";
import { readBurnAt } from "../storm/fire";
import { emit, ChaseEvent } from "../events";
import { stepGouges, strikeGround } from "./gouge";
import { pipes, readBoost } from "./boost";
import { grains, lightSeam, stepGrind } from "./grind";
import { readSlide, stepSkids } from "./skid";
import { burstGround, chipOff, digIn, drawAlong, hideLoad, kickGround, knockLoose, loseLamp, loseLoad, loseSide, readUnder, rubTire, slideOff, smokeFrom, sootFrom, stepSoil, tearGround, tearOpen, throwLoose, throwSheet, trailWheel } from "./soil";

//  What the cars throw up, and the marks of one car acting on another.

const at = new Vector3();
const back = new Vector3();
const ahead = new Vector3();
const side = new Vector3();
const seen = new WeakMap<ShownCar, { isRolling: boolean; mode: number; shovedAge: number; slamAge: number; debt: number; torn: number; rush: number; slid: number; isTumbling: boolean; hitSeen: number; honkedAt: number; paint: number; body: number; shell: string | undefined }>();
const paint = new Color();
const even = [1, 1, 1] as const;
const any = (spread: number) => (Math.random() - 0.5) * 2 * spread;

const drag = { x: 0, y: 0, z: 0 };
/** The share of its dust that each truck raises on a phone: far ones little or none, and all of them no more than a few do (farCars.ts). */
const raises = new Map<ShownCar, number>();
const others: { car: ShownCar; reach: number; share: number }[] = [];
function shareDust() {
    raises.clear();
    const { camera } = sight;
    if (!leaves.out || !drawing.isBare || !camera) return;
    camera.getWorldDirection(ahead);
    others.length = 0;
    for (const car of shown.cars) {
        //  One that raises none takes nothing from the others.
        if (car === shown.mine || car.mode !== CarMode.Ground) continue;
        at.copy(car.position).sub(camera.position);
        const reach = at.length();
        others.push({ car, reach, share: readRaise(reach, at.dot(ahead)) });
    }
    shareRaise(others);
    for (const { car, share } of others) raises.set(car, share);
}
const readShare = (car: ShownCar) => raises.get(car) ?? 1;
/** What the others raise lies between them and the one who looks for them, so they raise less. */
const readRaised = (car: ShownCar) => (car === shown.mine ? 1 : 0.5 * readShare(car));

function wheelDust(car: ShownCar, debt: number) {
    const pace = Math.hypot(car.velocity.x, car.velocity.z);
    if (car.mode !== CarMode.Ground || pace < 5) return debt;
    const isPaved = isOnRoad(car.position.x, car.position.z);
    const slide = Math.min(1, Math.abs(car.slide) / 9);
    const boost = readBoost(car.entity).power;
    //  The air is full of it already near the storm, and the ground there is loose.
    const near = isPaved ? 0 : Math.min(1, Math.max(0, 1.5 - car.distance / 80));
    const rate = (isPaved ? 48 : 34 * (1 + near * 0.3)) * Math.min(1, pace / 30) * (1 + boost * 0.9) + slide * 40;
    debt += rate * readRaised(car) * shown.delta;
    back.set(Math.sin(car.yaw), 0, Math.cos(car.yaw));
    side.set(Math.cos(car.yaw), 0, -Math.sin(car.yaw));
    //  What it throws goes aside in a slide, off the tires' leading edge.
    drag.x = car.velocity.x + side.x * Math.sign(car.slide) * slide * 7;
    drag.z = car.velocity.z + side.z * Math.sign(car.slide) * slide * 7;
    if (debt < 1) return debt;
    const ground = readUnder(car.position.x, car.position.z);
    while (debt >= 1) {
        debt--;
        at.copy(car.position).addScaledVector(back, 1.5 + any(0.2)).addScaledVector(side, Math.random() < 0.5 ? -0.85 : 0.85);
        trailWheel(at.x, readHeight(at.x, at.z), at.z, drag, isPaved ? slide : Math.min(1, slide + boost * 0.7 + near * 0.2), ground);
    }
    return debt;
}

/** What the tires tear up as they are dragged across the ground: after a fall
 *  all four of them, in a slide the rear ones most. */
function wheelTear(car: ShownCar, debt: number) {
    const pace = Math.hypot(car.velocity.x, car.velocity.z);
    if (car.mode !== CarMode.Ground || pace < 6) return 0;
    if (shown.mine && car.position.distanceToSquared(shown.mine.position) > 90 * 90) return 0;
    const fell = Math.max(0, 1 - car.landedAge / 1.3);
    const slides = Math.max(Math.min(1, Math.max(0, (Math.abs(car.slide) - 2.5) / 9)), car.isDrifting ? 0.6 : 0);
    const push = readBoost(car.entity).power * 0.42;
    const much = Math.max(fell, slides * 0.75, push);
    debt += (much * 130 + fell * 130 + Math.max(0, pace - 14) * 0.35) * readShare(car) * shown.delta;
    if (debt < 1) return debt;
    const c = Math.cos(car.yaw);
    const s = Math.sin(car.yaw);
    const ground = readUnder(car.position.x, car.position.z);
    while (debt >= 1) {
        debt--;
        const along = Math.random() < 0.3 + fell * 0.2 ? -1.36 : 1.32;
        const across = Math.random() < 0.5 ? -0.9 : 0.9;
        //  Off the tire's leading side in a slide, off its back when it rolls.
        const push = Math.sign(car.slide) * slides * (2 + Math.random() * 4);
        drag.x = car.velocity.x * (0.4 + much * 0.6) + c * push;
        drag.z = car.velocity.z * (0.4 + much * 0.6) - s * push;
        //  A bumper that hangs drags on the road behind it.
        if (ground.isPaved && fell > 0.3 && Math.random() < 0.6) scrape(car.position.x + c * across * 0.6 + s * 2.1, car.position.y, car.position.z - s * across * 0.6 + c * 2.1, car, 1, 2.5);
        tearGround(car.position.x + c * across + s * along, car.position.y, car.position.z - s * across + c * along, drag, Math.max(0.2, much), ground);
    }
    return debt;
}

/** A truck on burning ground stirs it: embers fly up behind its wheels. */
function stirEmbers(car: ShownCar) {
    const { position, velocity, yaw } = car;
    const pace = Math.hypot(velocity.x, velocity.z);
    if (car.mode !== CarMode.Ground || pace < 2 || readBurnAt(position.x, position.z) < 0) return;
    for (let owes = shown.delta * (30 + pace * 9); owes > 0; owes--) {
        if (Math.random() > owes) break;
        const [across, along] = [Math.random() < 0.5 ? -0.9 : 0.9, Math.random() < 0.3 ? -1.3 : 1.4];
        const heat = Math.random();
        spark(
            position.x + Math.cos(yaw) * across + Math.sin(yaw) * along + any(0.5), position.y + 0.15, position.z - Math.sin(yaw) * across + Math.cos(yaw) * along + any(0.5),
            velocity.x * 0.35 + any(4), 1.5 + Math.random() * 4.5, velocity.z * 0.35 + any(4),
            0.4 + Math.random() * 0.7, 0.5 + Math.random() * 0.9, 3 + heat * 3, 0.6 + heat * 1.6, 0.05 + heat * 0.2,
        );
    }
}

/** Steel on tar: sparks that fan out low along the way it slides. */
function scrape(x: number, y: number, z: number, car: ShownCar, count: number, spread: number) {
    const ground = readHeight(x, z);
    for (let each = 0; each < count; each++) {
        const keep = 0.35 + Math.random() * 0.8;
        grains.add(x + any(0.4), y + 0.08, z + any(0.4), car.velocity.x * keep + any(spread), 0.8 + Math.random() * spread * 0.7, car.velocity.z * keep + any(spread), 0.2 + Math.random() * 0.5, 0.55 + Math.random() * 0.8, 0.009 + Math.random() ** 3 * 0.014, ground);
    }
}

/** A crushed corner: its bent fender rubs the tire to smoke for a while, and
 *  a bumper off its bracket runs along the road in sparks. */
function limp(car: ShownCar) {
    const { corner, much, age, isHung } = readBentCorner(car.entity);
    const pace = Math.hypot(car.velocity.x, car.velocity.z);
    if (age > 2.6 || much <= 0 || car.mode !== CarMode.Ground || pace < 8) return;
    const fresh = 1 - age / 2.6;
    const across = corner % 2 ? 0.92 : -0.92;
    const place = (along: number) => {
        at.set(car.position.x + Math.cos(car.yaw) * across + Math.sin(car.yaw) * along, car.position.y, car.position.z - Math.sin(car.yaw) * across + Math.cos(car.yaw) * along);
    };
    if (Math.random() < shown.delta * 46 * (0.35 + fresh)) {
        place((corner > 1 ? 1.32 : -1.36) + 0.35);
        rubTire(at.x, at.y + 0.75, at.z, car.velocity, fresh);
    }
    if (corner < 2 || !isHung || age > 1.6 || !isOnRoad(car.position.x, car.position.z) || Math.random() > shown.delta * 80) return;
    place(2.15);
    scrape(at.x, at.y, at.z, car, 2, 2);
}

const mount = new Vector3();
const intoWheel = { x: 0, y: 0, z: 0 };
/** What a boost does to the air and the ground: the rear tires dig in on the
 *  press, sparks and a little soot leave the pipes, and its rush draws dust
 *  along both flanks. Returns what is owed of that to the next picture. */
function boostRush(car: ShownCar, debt: number) {
    const burn = readBoost(car.entity);
    if (burn.power + burn.kick <= 0) return 0;
    const body = readBody(car.entity);
    if (!body) return 0;
    back.set(Math.sin(car.yaw), 0, Math.cos(car.yaw));
    side.set(Math.cos(car.yaw), 0, -Math.sin(car.yaw));
    const land = readHeight(car.position.x, car.position.z);
    const cough = (much: number) => {
        for (const [x, y, z] of pipes) {
            mount.set(x, y, z + 0.1).applyMatrix4(body);
            for (let each = 0; each < 11 * much; each++) {
                const kick = 3 + Math.random() ** 2 * 13;
                grains.add(mount.x, mount.y, mount.z, car.velocity.x * 0.85 + back.x * kick + any(1.5), any(1) + Math.random() * 2.4, car.velocity.z * 0.85 + back.z * kick + any(1.5), 0.16 + Math.random() ** 2 * 0.55, 0.6 + Math.random() * 0.8, 0.007 + Math.random() ** 3 * 0.012, land);
            }
            for (let each = 0; each < 3 * much; each++) sootFrom(mount.x, mount.y, mount.z, car.velocity, back, 0.5 + much * 0.35);
        }
    };
    if (burn.isPressed) cough(1);
    else if (burn.isCough) cough(0.45);
    const isDown = car.mode === CarMode.Ground;
    if (burn.isPressed && isDown) {
        const ground = readUnder(car.position.x, car.position.z);
        for (const across of [-0.88, 0.88]) {
            at.copy(car.position).addScaledVector(side, across).addScaledVector(back, 1.5);
            digIn(at.x, readHeight(at.x, at.z), at.z, car.velocity, back, { x: side.x * Math.sign(across), z: side.z * Math.sign(across) }, ground);
        }
    }
    //  A chimney the funnel took puffs no more.
    const truck = readBodyName(car) ? readTruck(car) : undefined;
    const smoke = truck && mouthOf(truck, car.isMine && isDriven(car));
    if (smoke && Math.random() < shown.delta * (burn.isPressed ? 400 : burn.power * 26)) {
        mount.set(...smoke).applyMatrix4(body);
        smokeFrom(mount.x, mount.y, mount.z, car.velocity, burn.isPressed ? 1 : 0.4);
    }
    debt += shown.delta * burn.power * 78;
    while (debt >= 1) {
        debt--;
        const pick = Math.random();
        const [x, y, z] = pipes[Math.random() < 0.5 ? 0 : 1];
        if (pick < 0.24) {
            mount.set(x, y, z + 0.3).applyMatrix4(body);
            const kick = 2 + Math.random() ** 2 * 11;
            grains.add(mount.x, mount.y, mount.z, car.velocity.x * 0.88 + back.x * kick + any(0.9), any(0.7) + Math.random() * 1.1, car.velocity.z * 0.88 + back.z * kick + any(0.9), 0.12 + Math.random() ** 2 * 0.5, 0.5 + Math.random() * 0.7, 0.006 + Math.random() ** 3 * 0.009, land);
        } else if (pick < 0.32) {
            mount.set(x, y, z + 0.9).applyMatrix4(body);
            sootFrom(mount.x, mount.y, mount.z, car.velocity, back, 0.45);
        } else if (isDown && Math.random() < readRaised(car)) {
            const which = Math.random() < 0.5 ? -1 : 1;
            at.copy(car.position).addScaledVector(side, which * 1.02).addScaledVector(back, 0.4 + any(1.6));
            intoWheel.x = car.velocity.x * 0.87 + side.x * which * (1.2 + Math.random() * 2);
            intoWheel.z = car.velocity.z * 0.87 + side.z * which * (1.2 + Math.random() * 2);
            drawAlong(at.x, land, at.z, intoWheel, readUnder(at.x, at.z));
        }
    }
    return debt;
}

/** Where two cars touch, square to it, and which way along it is backward. */
const seam = { x: 0, y: 0, z: 0, nx: 0, nz: 0, bx: 0, bz: 0, long: 0, ground: 0, gap: 0 };
const meets = { x: 0, z: 0 };
/** Moves `meets` to the nearest place on or in a car's own box. */
function pullOnto({ position, yaw }: ShownCar) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const dx = meets.x - position.x;
    const dz = meets.z - position.z;
    const across = Math.max(-halfWide, Math.min(halfWide, dx * c - dz * s));
    const along = Math.max(-halfLong, Math.min(halfLong, dx * s + dz * c));
    meets.x = position.x + across * c + along * s;
    meets.z = position.z - across * s + along * c;
}
const one = { x: 0, z: 0, yaw: 0 };
const two = { x: 0, z: 0, yaw: 0 };
function readSeam(car: ShownCar, from: ShownCar) {
    Object.assign(one, { x: car.position.x, z: car.position.z, yaw: car.yaw });
    Object.assign(two, { x: from.position.x, z: from.position.z, yaw: from.yaw });
    seam.gap = -readDepth(one, two);
    seam.nx = out.x;
    seam.nz = out.z;
    const far = Math.hypot(one.x - two.x, one.z - two.z);
    //  Where the two bodies meet, be it a door on a door or a nose in a flank.
    meets.x = (one.x + two.x) / 2;
    meets.z = (one.z + two.z) / 2;
    for (let each = 0; each < 3; each++) {
        pullOnto(from);
        seam.x = meets.x;
        seam.z = meets.z;
        pullOnto(car);
    }
    seam.x = (seam.x + meets.x) / 2;
    seam.z = (seam.z + meets.z) / 2;
    seam.y = Math.min(car.position.y, from.position.y);
    seam.ground = readHeight(seam.x, seam.z);
    const back = car.velocity.x * seam.nz - car.velocity.z * seam.nx > 0 ? 1 : -1;
    seam.bx = -seam.nz * back;
    seam.bz = seam.nx * back;
    //  Doors that meet flat rub along their whole length, a nose at one spot.
    const along = Math.abs(seam.bx * Math.sin(from.yaw) + seam.bz * Math.cos(from.yaw));
    seam.long = 0.35 + along * 1.15;
    return far;
}
/** Steel dragged along steel. Nothing gets out through a door: it leaves over
 *  the seam, under it, and most of it out of its back end. */
function grind(car: ShownCar, count: number) {
    for (let each = 0; each < count; each++) {
        const pick = Math.random();
        const isOver = pick < 0.28;
        const isUnder = pick > 0.72;
        const place = isOver || isUnder ? any(seam.long) : seam.long * (0.75 + Math.random() * 0.35);
        const slow = 2 + Math.random() ** 1.4 * 17;
        const off = any(0.22) * slow + any(1.6);
        grains.add(
            seam.x + seam.bx * place + seam.nx * any(0.08),
            seam.y + (isOver ? 1.02 : isUnder ? 0.42 : 0.5 + Math.random() * 0.5),
            seam.z + seam.bz * place + seam.nz * any(0.08),
            car.velocity.x * 0.9 + seam.bx * slow + seam.nx * off,
            isOver ? 1 + Math.random() ** 2 * 6 : isUnder ? -1 - Math.random() * 2 : any(1.4) + Math.random() ** 3 * 4,
            car.velocity.z * 0.9 + seam.bz * slow + seam.nz * off,
            //  Few long ones, many that are gone at once.
            0.08 + Math.random() ** 2.2 * 0.5,
            0.55 + Math.random() ** 2 * 0.9,
            0.008 + Math.random() ** 3 * 0.014,
            seam.ground,
        );
    }
}

/** The touch: steel goes off between the two, up over their roofs and out of
 *  both ends of the seam, in lines thick enough to be seen through dust. */
function flashSeam(car: ShownCar) {
    for (let each = 0; each < 150; each++) {
        const place = any(seam.long);
        //  A fan that stands over the seam, end to end.
        const angle = any(1.45);
        const kick = 4 + Math.random() ** 1.6 * 13;
        const run = Math.sin(angle) * kick;
        const off = any(2.6);
        grains.add(
            seam.x + seam.bx * place,
            seam.y + 0.75 + Math.random() * 0.45,
            seam.z + seam.bz * place,
            car.velocity.x * 0.95 + seam.bx * run + seam.nx * off,
            1 + Math.cos(angle) * kick * 0.75,
            car.velocity.z * 0.95 + seam.bz * run + seam.nz * off,
            0.12 + Math.random() ** 1.5 * 0.5,
            1.4 + Math.random() * 1.2,
            0.018 + Math.random() ** 2 * 0.03,
            seam.ground,
        );
    }
}

/** The hit itself: a short scrape of sparks that lights both flanks, the dirt
 *  both cars carried left standing in the air, and the ground torn from under
 *  the far wheels of the one that is thrown. */
function slamBurst(car: ShownCar) {
    const from = shown.cars.find((each) => each.seat === car.shovedBy);
    if (!from) return;
    readSeam(car, from);
    //  News so late that the other is long gone: no sparks out of thin air.
    if (seam.gap < 1) {
        grind(car, 70);
        flashSeam(car);
        lightSeam(seam.x, seam.y + 0.85, seam.z, seam.bx, seam.bz, seam.long, 14, true);
    }
    throwSheet(seam, car.velocity);
    paint.set(readPaint(from.paint));
    chipOff(seam.x, seam.y + 0.75, seam.z, car.velocity, seam, [paint.r, paint.g, paint.b]);
    paint.set(readPaint(car.paint));
    chipOff(seam.x, seam.y + 0.75, seam.z, car.velocity, seam, [paint.r, paint.g, paint.b]);
    tearOpen(readBodyName(car), car, seam, [paint.r, paint.g, paint.b]);
    const off = shakeOff(car);
    if (off) throwLoose(`${off}.bit`, sizes[off][0], car.position, car.velocity, 6.5, even);
    knockLoose(seam, seam.y, car.velocity, car);
    knockLoose(seam, seam.y, from.velocity, from);
    kickGround(car, seam, 1);
}

/** A counter: a second sheet of sparks goes out under the one it throws. */
function counterBurst(lost: ShownCar, won: ShownCar) {
    readSeam(lost, won);
    grind(lost, 50);
    kickGround(lost, seam, 0.6);
}

function landBurst(car: ShownCar, weight: number) {
    for (let each = 0; each < 6 * weight; each++) {
        const angle = Math.random() * Math.PI * 2;
        puff(
            car.position.x + Math.cos(angle),
            car.position.y + 0.2,
            car.position.z + Math.sin(angle),
            car.velocity.x * 0.35 + Math.cos(angle) * 6 * weight,
            1 + Math.random() * 2.5 * weight,
            car.velocity.z * 0.35 + Math.sin(angle) * 6 * weight,
            1 + Math.random(),
            1.4 + weight * 0.7,
            0.5,
            0,
            1.15,
        );
    }
}

/** Seconds since the player's own car last hit the ground hard. */
let fellAge = 99;
/** How far the air is open, that long after a blow. */
const readOpen = (age: number) => 0.85 * Math.min(1, 0.4 + age * 8) * Math.min(1, (1.1 - age) * 2.5);
/** Holds the air clear before the two cars of the blow nearest the lens, from
 *  its touch until they are apart, and before the player's own as it lands. */
function openBlow() {
    let near = 70 ** 2;
    const eye = sight.camera?.position;
    blowInSight.value.w = 0;
    fellAge += shown.delta;
    if (!eye) return;
    if (shown.mine && fellAge < 1.1) {
        const { x, y, z } = shown.mine.position;
        near = shown.mine.position.distanceToSquared(eye);
        blowInSight.value.set(x, y + 0.8, z, readOpen(fellAge));
    }
    for (const car of shown.cars) {
        const age = seen.get(car)?.hitSeen ?? 99;
        const by = age < 1.1 ? shown.cars.find((each) => each.seat === car.shovedBy) : undefined;
        if (!by) continue;
        const reach = car.position.distanceToSquared(eye);
        if (reach > near) continue;
        near = reach;
        at.lerpVectors(car.position, by.position, 0.5);
        blowInSight.value.set(at.x, at.y + 0.8, at.z, readOpen(age));
    }
}

export function stepCarEffects() {
    particleClock.value += shown.delta;
    if (shown.mine) keptInSight.value.copy(shown.mine.position).setY(shown.mine.position.y + 0.8);
    openBlow();
    shareDust();
    for (const car of shown.cars) {
        //  Not drawn in the winner's picture: no dust comes from nowhere.
        if (winnerStage.isUp && winnerStage.cleared.has(car.seat)) continue;
        let was = seen.get(car);
        if (!was) {
            was = { isTumbling: false, isRolling: false, mode: car.mode, shovedAge: 99, slamAge: 99, debt: 0, torn: 0, rush: 0, slid: 0, hitSeen: 99, honkedAt: car.honkedAt, paint: car.paint, body: car.body, shell: readShell(car) };
            seen.set(car, was);
        }
        was.debt = wheelDust(car, was.debt);
        was.torn = wheelTear(car, was.torn);
        was.slid += readSlide(car) * (isOnRoad(car.position.x, car.position.z) ? 1 : readRaised(car)) * shown.delta * 150;
        for (; was.slid >= 1; was.slid--) {
            const along = Math.random() * shown.delta;
            at.set(car.position.x - car.velocity.x * along, 0, car.position.z - car.velocity.z * along)
                .addScaledVector(side.set(Math.cos(car.yaw), 0, -Math.sin(car.yaw)), Math.random() < 0.5 ? -0.88 : 0.88)
                .addScaledVector(back.set(Math.sin(car.yaw), 0, Math.cos(car.yaw)), 1.4);
            slideOff(at.x, readHeight(at.x, at.z), at.z, drag, readSlide(car), readUnder(at.x, at.z));
        }
        was.rush = boostRush(car, was.rush);
        limp(car);
        stirEmbers(car);
        //  Word of a blow comes late: what is seen counts from its first picture.
        was.hitSeen += shown.delta;
        if (car.shovedAge >= 0 && car.shovedAge < 0.5 && was.shovedAge > car.shovedAge + 0.05) {
            was.hitSeen = 0;
            const by = shown.cars.find((each) => each.seat === car.shovedBy);
            slamBurst(car);
            if (car.isRolling && by) {
                counterBurst(car, by);
                emit({ kind: ChaseEvent.Clashed, seat: by.seat, by: car.seat });
            } else emit({ kind: ChaseEvent.Slammed, seat: car.seat, by: car.shovedBy });
        }
        //  For as long as the two still touch, they grind.
        if (was.hitSeen > 0 && was.hitSeen < 0.24) {
            const by = shown.cars.find((each) => each.seat === car.shovedBy);
            if (by && readSeam(car, by) < 3.4) {
                grind(car, Math.min(6, Math.round(shown.delta * 190)));
                lightSeam(seam.x, seam.y + 0.75, seam.z, seam.bx, seam.bz, seam.long, was.hitSeen < 0.1 ? 2.6 : 1.1, false);
            }
        }
        //  A plain bump strikes a few sparks where the two met.
        if (car.contactAge === 0 && car.contactSpeed > 5 && car.seat < car.contactSeat && Math.min(car.blowAge, car.struckAge) > 0.3) {
            const by = shown.cars.find((each) => each.seat === car.contactSeat);
            if (by) {
                readSeam(car, by);
                grind(car, Math.min(30, Math.round(car.contactSpeed * 2)));
                lightSeam(seam.x, seam.y + 0.75, seam.z, seam.bx, seam.bz, seam.long, Math.min(2.6, car.contactSpeed * 0.2), true);
            }
        }
        //  Against a wall that stands: sparks along it and a burst of its dust.
        if (car.wallAge === 0 && car.isWall && car.wallSpeed > 3) {
            const { x: px, y: py, z: pz } = car.position;
            const along = Math.abs(car.wallX * Math.sin(car.yaw) + car.wallZ * Math.cos(car.yaw));
            const reach = halfLong * along + halfWide * Math.sqrt(Math.max(0, 1 - along * along));
            Object.assign(seam, { x: px + car.wallX * reach, y: py, z: pz + car.wallZ * reach, nx: -car.wallX, nz: -car.wallZ, bx: -car.wallZ, bz: car.wallX, long: 0.9 });
            grind(car, Math.min(34, Math.round(car.wallSpeed * 1.8)));
            for (let each = 0; each < Math.min(12, car.wallSpeed * 0.6); each++) puff(seam.x + any(0.9), py + 0.3 + Math.random() * 1.6, seam.z + any(0.9), seam.nx * 3 + any(4), 1 + Math.random() * 3, seam.nz * 3 + any(4), 0.8 + Math.random() * 0.9, 2.4, 0.4, 0.3, 1.2);
        }
        if (car.honkedAt > was.honkedAt && !isSamePress(car.honkedAt, was.honkedAt)) {
            was.honkedAt = car.honkedAt;
            if (car.honkAge < 1) emit({ kind: ChaseEvent.Honked, seat: car.seat, by: car.seat });
        }
        const shell = readShell(car);
        if (car.paint !== was.paint || car.body !== was.body || shell !== was.shell) {
            was.paint = car.paint;
            was.body = car.body;
            was.shell = shell;
            emit({ kind: ChaseEvent.Changed, seat: car.seat, by: car.seat });
        }
        if (car.slamAge < slam.windUp && was.slamAge > car.slamAge + 0.05)
            emit({ kind: ChaseEvent.WindUp, seat: car.seat, by: car.seat });
        if (car.mode === CarMode.Lifted && was.mode !== CarMode.Lifted) {
            landBurst(car, 1.6);
            emit({
                kind: ChaseEvent.Lifted,
                seat: car.seat,
                by: car.shovedAge < 3 ? car.shovedBy : -1,
            });
        }
        if (car.mode === CarMode.Ground && was.mode !== CarMode.Ground) {
            if (was.isTumbling) emit({ kind: ChaseEvent.Landed, seat: car.seat, by: -1 });
        }
        //  Soil shakes off a car as it goes up, thick at first. High up there is
        //  none left: a brown trail on the dark wall reads as a smear.
        if (car.mode === CarMode.Lifted) {
            const fresh = Math.max(0, 1 - car.modeAge / 1.5);
            for (let each = 0; each < 3; each++) {
                if (Math.random() > fresh * Math.min(1, shown.delta * 75)) continue;
                const along = Math.random();
                puff(
                    car.position.x - car.velocity.x * shown.delta * along + any(1.2),
                    car.position.y + 0.3 + any(0.6),
                    car.position.z - car.velocity.z * shown.delta * along + any(1.6),
                    car.velocity.x * 0.35 + any(2.5),
                    car.velocity.y * 0.25 - 1.5,
                    car.velocity.z * 0.35 + any(2.5),
                    0.9 + Math.random() * 0.8,
                    1.3 + Math.random(),
                    0.22 + fresh * 0.3,
                    0.25,
                    0.5,
                );
            }
        }
        was.mode = car.mode;
        was.isTumbling = car.isTumbling;
        was.isRolling = car.isRolling;
        was.shovedAge = car.shovedAge;
        was.slamAge = car.slamAge;
    }
    //  The moment a car meets the ground, at the spot it does.
    for (const { car, x, y, z, hard, lost, gear, hasBit, shed } of knocks) {
        burstGround(x, y, z, car.velocity, hard);
        if (car.isMine && hard > 0.35) fellAge = 0;
        strikeGround(car, hard);
        if (hard > 0.35 && isOnRoad(x, z)) scrape(x, y, z, car, 110 * hard, 9);
        if (lost) loseLoad(lost, car.position.x, car.position.y, car.position.z, car.velocity);
        paint.set(readPaint(car.paint));
        if (isSold(lost)) {
            const { top, thrown, sheds: parts } = soldTrucks[lost];
            const own = [paint.r, paint.g, paint.b] as const;
            if (parts) for (const [kind] of parts.slice(shed)) throwLoose(`${lost}.${kind}`, 1, car.position, car.velocity, 6, own);
            else if (top) throwLoose(`${lost}.top`, 1, car.position, car.velocity, 7, own);
            for (const [kind, count] of Object.entries(thrown.counts)) for (let each = 0; each < count; each++) throwLoose(`${lost}.${kind}`, 1, car.position, car.velocity, 4 + Math.random() * 5, own);
        }
        if (!gear) continue;
        throwLoose(`${gear}.whole`, sizes[gear][0], car.position, car.velocity, 7, gear === "dancer" ? [paint.r, paint.g, paint.b] : even);
        if (hasBit) throwLoose(`${gear}.bit`, sizes[gear][0], car.position, car.velocity, 9, even);
    }
    knocks.length = 0;
    for (const car of mended) hideLoad(car);
    mended.length = 0;
    for (const { car, kind } of sheds) {
        paint.set(readPaint(car.paint));
        throwLoose(kind, 1, car.position, car.velocity, 3, [paint.r, paint.g, paint.b]);
    }
    sheds.length = 0;
    for (const { car, side, isPane } of losses) loseSide(car, side, isPane);
    losses.length = 0;
    for (const { car, corner } of lampsOut) loseLamp(car, corner);
    lampsOut.length = 0;
    stepGouges(shown.delta, readHop);
    stepSkids();
    stepSoil(shown.delta);
    stepGrind(shown.delta);
    puffs.flush();
    sparks.flush();
}
