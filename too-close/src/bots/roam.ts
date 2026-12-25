import { CarMode, slam, type Controls } from "../car/drive";
import { props, visitProps } from "../world/props";
import type { Mind, SeenCar } from "./think";

//  How a computer driver passes the time while a match fills: it drives from place to place round the crossroads, spins
//  on the spot, and goes for a car beside it. Pure, as its driving in a match is (think.ts).

const turnOf = (angle: number) => angle - Math.PI * 2 * Math.round(angle / (Math.PI * 2));
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** 0 to 1, always the same for the same numbers. */
function draw(seat: number, at: number, which: number) {
    let mixed = Math.imul(seat + 1, 0x9e3779b1) ^ Math.imul(Math.round(at * 60) + 1, 0x85ebca6b) ^ Math.imul(which + 1, 0xc2b2ae35);
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
}

/** Metres from the crossroads that a driver goes at the most: everybody is in everybody's picture. */
const within = 95;
const nearest = 14;
/** Seconds after a shove in which nobody else goes for the same car. */
const spares = 7;
/** Metres a driver keeps off a thing in its way, and off another car. */
const offThings = 5;
const offCars = 7;

function isClear(x: number, z: number) {
    let isOpen = true;
    visitProps(x, z, (index) => {
        const prop = props[index]!;
        if (Math.hypot(prop.x - x, prop.z - z) < prop.reach + 2.5) isOpen = false;
    });
    return isOpen;
}

/** The place a driver goes to from that second on. */
function pickSpot(seat: number, at: number) {
    for (let look = 0; look < 12; look++) {
        const angle = draw(seat, at, 10 + look) * Math.PI * 2;
        const far = nearest + draw(seat, at, 30 + look) * (within - nearest);
        const [x, z] = [Math.cos(angle) * far, Math.sin(angle) * far];
        if (isClear(x, z)) return { x, z };
    }
    return { x: 0, z: 0 };
}

/** Whether a car is by the crossroads, and still will be in a second. */
const isNear = (car: SeenCar) => Math.hypot(car.x + car.vx, car.z + car.vz) < within;

export const roaming = { within, pickSpot };

export interface Roaming extends Controls {
    /** A tap of the horn now. */
    horn: boolean;
}
const wanted: Roaming = { throttle: 0, steer: 0, drift: false, boost: false, slamLeft: false, slamRight: false, horn: false };

/** What `mind.visits` says while a match fills. */
const spins = 1;

export function roam(mind: Mind, car: { readonly position: { readonly x: number; readonly z: number }; readonly velocity: { readonly x: number; readonly z: number }; readonly yaw: number; readonly yawRate: number; readonly mode: number; readonly boost: number }, seat: number, seen: readonly SeenCar[], now: number): Roaming {
    const { x, z } = car.position;
    const speed = Math.hypot(car.velocity.x, car.velocity.z);
    wanted.horn = false;
    //  A mind that comes out of a match, or into its first wait, thinks at once.
    if (now >= mind.thinkAt || mind.thinkAt > now + 8) {
        const luck = draw(seat, now, 1);
        mind.thinkAt = now + 3.2 + draw(seat, now, 2) * 3.6;
        //  The same second gives the same place: only that second is kept.
        mind.visitsUntil = now;
        mind.visits = luck > 0.86 && Math.hypot(x, z) < 70 ? spins : 0;
        mind.rival = -1;
        if (luck < 0.3) {
            const near = seen.filter((each) => each.seat !== seat && each.mode === CarMode.Ground && Math.hypot(each.x, each.z) < within && now - each.shovedAt > spares).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
            mind.rival = near[Math.floor(draw(seat, now, 3) * 3)]?.seat ?? -1;
            mind.side = draw(seat, now, 4) < 0.5 ? 1 : -1;
            mind.nextSlamAt = Math.min(mind.nextSlamAt, now + 1);
        }
        mind.boostUntil = draw(seat, now, 5) < 0.35 ? now + 1.4 : 0;
        wanted.horn = draw(seat, now, 6) < 0.06;
    }
    //  Two who go for each other keep each other's pace: whoever leaves the crossroads is let go, or both drive off.
    const rival = seen.find((each) => each.seat === mind.rival && each.mode === CarMode.Ground && now - each.shovedAt > spares && isNear(each));
    const spot = pickSpot(seat, mind.visitsUntil);
    let [goX, goZ] = [spot.x - x, spot.z - z];
    let [wantX, wantZ] = [0, 0];
    if (rival) {
        //  Up beside it, at its own pace.
        const sideX = Math.cos(rival.yaw) * 3.5 * mind.side;
        const sideZ = -Math.sin(rival.yaw) * 3.5 * mind.side;
        goX = rival.x + sideX + (rival.vx - car.velocity.x) * 0.25 - x;
        goZ = rival.z + sideZ + (rival.vz - car.velocity.z) * 0.25 - z;
        const press = Math.min(1.5, Math.sqrt(36 / Math.max(1, Math.hypot(goX, goZ))));
        wantX = rival.vx + goX * press;
        wantZ = rival.vz + goZ * press;
    } else {
        const far = Math.hypot(goX, goZ) || 1;
        //  There before its time is up: it is off to the next.
        if (far < 9) mind.thinkAt = Math.min(mind.thinkAt, now + 0.1);
        const pace = 16 + (mind.lane % 5) * 2.6;
        wantX = (goX / far) * pace;
        wantZ = (goZ / far) * pace;
    }
    const isSpinning = !rival && mind.visits === spins;
    //  Round what stands ahead of it, and off the others.
    const look = Math.max(6, speed * 0.7);
    const [fx, fz] = [-Math.sin(car.yaw), -Math.cos(car.yaw)];
    //  Whoever has to turn round does: kept off the trees on both sides of a lane, it would follow the lane to its end.
    const isBehind = Math.abs(turnOf(Math.atan2(-wantX, -wantZ) - car.yaw)) > 1.6;
    if (!isBehind) visitProps(x + fx * look, z + fz * look, (index) => {
        const prop = props[index]!;
        const [ox, oz] = [prop.x - x, prop.z - z];
        const along = ox * fx + oz * fz;
        const across = ox * -fz + oz * fx;
        const room = prop.reach + offThings;
        if (along < 0 || along > look * 1.6 || Math.abs(across) > room) return;
        const push = (room - Math.abs(across)) * (across > 0 ? -1 : 1) * 2.4;
        wantX += -fz * push;
        wantZ += fx * push;
    });
    for (const other of seen) {
        if (other.seat === seat || other === rival) continue;
        const [ox, oz] = [x + car.velocity.x * 0.4 - other.x - other.vx * 0.4, z + car.velocity.z * 0.4 - other.z - other.vz * 0.4];
        const apart = Math.hypot(ox, oz) || 1;
        if (apart > offCars) continue;
        wantX += (ox / apart) * (offCars - apart) * 2.2;
        wantZ += (oz / apart) * (offCars - apart) * 2.2;
    }
    //  A car beside it: over it goes.
    if (rival && now >= mind.nextSlamAt && car.mode === CarMode.Ground) {
        const [ox, oz] = [rival.x - x, rival.z - z];
        const along = ox * fx + oz * fz;
        const across = ox * -fz + oz * fx;
        if (Math.abs(along) < 3 && Math.abs(across) > 2 && Math.abs(across) < 4.8 && Math.hypot(rival.vx - car.velocity.x, rival.vz - car.velocity.z) < slam.pass * 0.6) {
            mind.nextSlamAt = now + 8 + draw(seat, now, 7) * 8;
            mind.slamHeldUntil = now + 0.12;
            mind.slamSide = Math.sign(across);
        }
    }
    const wantSpeed = Math.hypot(wantX, wantZ);
    const off = wantSpeed < 3 ? 0 : turnOf(Math.atan2(-wantX, -wantZ) - car.yaw);
    const over = speed - wantSpeed;
    const isSlamming = now < mind.slamHeldUntil;
    wanted.throttle = isSpinning ? 1 : Math.abs(off) > 2.2 ? 0.6 : over > 7 ? -0.6 : over > 1 ? 0 : clamp(0.5 - over * 0.4, 0, 1);
    wanted.steer = isSpinning ? mind.side || 1 : clamp(-off * 2.4 + car.yawRate * 0.25, -1, 1);
    wanted.drift = isSpinning ? speed > 9 : Math.abs(off) > 1 && speed > 15;
    wanted.boost = !isSpinning && now < mind.boostUntil && Math.abs(off) < 0.5 && car.boost > 0.05;
    wanted.slamLeft = isSlamming && mind.slamSide < 0;
    wanted.slamRight = isSlamming && mind.slamSide > 0;
    return wanted;
}
