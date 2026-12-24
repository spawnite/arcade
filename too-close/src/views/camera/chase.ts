import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { CarMode } from "../../car/drive";
import { readHeight } from "../../world/land";
import { isAimedAt } from "../duel";
import { readDread, readIsDriving, shown } from "../scene";
import { applyLook, myLook, stepLook } from "./look";

//  The driver's camera: low behind the car, turned part of the way toward
//  the funnel, so the driver sees both how close it stands and who is
//  beside them. Taken up, it rides outside the car and looks down past it.

const state = {
    yaw: 0,
    yawRate: 0,
    boom: 8,
    height: 2.6,
    /** Metres more, to clear the roof of a truck beside the eye. */
    lift: 0,
    fov: 60,
    /** Seconds of this boost, how far the car got away, and how the view opened. */
    boosting: 0,
    gone: 0,
    wide: 0,
    shake: 0,
    /** How near the ring the car is, eased. */
    dread: 0,
    isPlaced: false,
    up: 0,
    /** The car swinging at the player, until just after its hit. */
    foe: -1,
    foeUntil: 0,
    /** The one the player swings at, until it has been seen to go. */
    prey: -1,
    preyUntil: 0,
    aside: 0,
    /** How far to the player's right the camera stands. */
    side: 0,
    foeSide: 1,
    /** 0 to 1: how far the camera stays by the one who put the player in. */
    left: 0,
    leftSide: 1,
    doer: -1,
    /** 0 to 1: a rival about to hit is right behind, so the eye goes over it. */
    trail: 0,
    /** 1 while the cars stand on the start line, and on its way to 0 after. */
    line: 0,
    /** The one the player put in, and 0 to 1 how far the view goes after it. */
    victim: -1,
    watch: 0,
    look: new Vector3(),
    eye: new Vector3(),
};

const wantedEye = new Vector3();
const wantedLook = new Vector3();
const ahead = new Vector3();
/** What the eye rides along with: the car, or the one who put it in. */
const carried = new Vector3();
const wasCar = new Vector3();
const toCar = new Vector3();
/** How soon it comes down again once a rival has left its back. Slow, or it
 *  bobs up and down each time one closes in, and the truck with it. */
const settles = 0.35;
/** Metres from the truck to the eye, at most: farther, it is one of many. */
const farthest = 11.5;
/** And while the player drives. */
const farthestDriven = 9.6;
/** How soon the view comes round after the truck, slower by the storm where it
 *  holds on to the funnel, and how fast at most in a small turn, in radians a
 *  second. */
const swings = 3.2;
const fastest = 1.3;
/** How much faster at most, once the truck has turned well away from it. */
const hurries = 2.6;
/** How far the view may look aside from the way the truck goes, in radians,
 *  how soon it comes back inside that, and how fast at most. */
const sidelong = 0.7;
const recovers = 8;
const hastens = 2.3;
/** The most the view ever turns, in radians a second. */
const whips = 2.6;
const faced = new Quaternion();
const turnRound = (angle: number) =>
    angle - Math.PI * 2 * Math.round(angle / (Math.PI * 2));
const smooth = (value: number) => {
    const share = Math.min(1, Math.max(0, value));
    return share * share * (3 - 2 * share);
};

export function stepChase(camera: PerspectiveCamera, seconds: number) {
    const car = shown.mine;
    if (!car) {
        camera.position.set(0, 7, 150);
        camera.lookAt(shown.storm.x, 34, shown.storm.z);
        state.isPlaced = false;
        return;
    }
    const { storm } = shown;
    const pace = Math.hypot(car.velocity.x, car.velocity.z);
    const isGrounded = car.mode === CarMode.Ground;
    //  It follows the way the car goes more than where its nose points, so a
    //  slide shows the car's side.
    let heading = car.yaw;
    //  Thrown clear, it looks back past the car at the funnel that did it.
    const isThrown = car.mode === CarMode.Air && car.isTumbling;
    if (isThrown)
        heading = Math.atan2(-(storm.x - car.position.x), -(storm.z - car.position.z));
    else if (pace > 5 && car.mode !== CarMode.Lifted) {
        const course = Math.atan2(-car.velocity.x, -car.velocity.z);
        const off = turnRound(course - car.yaw);
        if (Math.abs(off) < 1.9 || !isGrounded) heading += off * (isGrounded ? 0.6 : 1);
    }
    const toStorm = Math.atan2(
        -(storm.x - car.position.x),
        -(storm.z - car.position.z),
    );
    const off = turnRound(toStorm - heading);
    const nearShare = 1 - smooth((car.distance - 45) / 110);
    const wantedTurn =
        Math.max(-0.8, Math.min(0.8, off * 0.62)) *
        (Math.abs(off) > 2.5 ? Math.max(0, 1 - (Math.abs(off) - 2.5) / 0.6) : 1) *
        (0.3 + 0.7 * nearShare);
    //  One slow swing round, never the truck's own zigzag: the truck turns in
    //  the picture, and the land behind it stays readable. A real turn is
    //  followed at once, so the driver sees where it goes.
    //  Put down somewhere else, it is seen from there at once.
    if (car.position.distanceToSquared(wasCar) > 900) state.isPlaced = false;
    const isPlacedBefore = state.isPlaced && !shown.isLined;
    if (!state.isPlaced) {
        state.yaw = heading + wantedTurn;
        state.yawRate = 0;
    }
    const quick = isThrown ? 3.4 : swings - 0.6 * nearShare;
    state.yawRate += (turnRound(heading + wantedTurn - state.yaw) * quick * quick - state.yawRate * 2 * quick) * Math.min(seconds, 0.05);
    const behind = Math.abs(turnRound(heading + wantedTurn - state.yaw));
    const quickest = fastest + hurries * smooth((behind - 0.6) / 0.7);
    state.yawRate = Math.max(-quickest, Math.min(quickest, state.yawRate));
    let turns = state.yawRate * seconds;
    //  However it leans to the storm, the land the truck drives at stays in
    //  the picture.
    if (isGrounded && pace > 5) {
        const aside = turnRound(heading - state.yaw - turns);
        const over = Math.abs(aside) - sidelong;
        if (over > 0) turns += Math.sign(aside) * over * (1 - Math.exp(-seconds * recovers));
    }
    state.yaw += Math.max(-hastens * seconds, Math.min(hastens * seconds, turns));
    const { yaw } = state;
    ahead.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    const isUp = car.mode === CarMode.Lifted;
    //  The way it really went since the last picture: in the wind its speed
    //  says less than its place.
    carried.copy(car.position).sub(wasCar);
    if (!state.isPlaced || carried.lengthSq() > 16) carried.copy(car.velocity).multiplyScalar(seconds);
    wasCar.copy(car.position);
    const isFlying = car.mode === CarMode.Air && car.modeAge > 0.15 && !isGrounded;
    state.up += ((isUp ? 1 : 0) - state.up) * Math.min(1, seconds * (isUp ? (car.shovedAge >= 0 && car.shovedAge < 1.3 ? 1.5 : 3.2) : 4));
    //  With rivals about its back it rises, to keep the car in sight.
    let crowd = 0;
    for (const other of shown.cars) {
        if (other === car || other.mode === CarMode.Lifted) continue;
        const ox = other.position.x - car.position.x;
        const oz = other.position.z - car.position.z;
        const back = -(ox * ahead.x + oz * ahead.z);
        const across = Math.abs(ox * ahead.z - oz * ahead.x);
        crowd = Math.max(crowd, smooth((back + 1) / 3) * smooth((12 - back) / 3) * smooth((4.6 - across) / 2.2));
    }
    const heightWanted = 2.15 + Math.max(crowd * 1.3, shown.clock < state.foeUntil ? 0.8 + 1 * state.trail : 0) - (shown.clock < state.preyUntil ? 0.6 * (1 - crowd) : 0);
    state.height += (heightWanted - state.height) * Math.min(1, seconds * (heightWanted < state.height ? (isGrounded ? settles : 2) : crowd > 0.3 ? 4 : 2));
    //  Whoever swings at the player is in the picture before the hit lands:
    //  it eases back past that car and leans the view its way.
    for (const other of shown.cars)
        if (other !== car && isAimedAt(other, car)) {
            state.foe = other.seat;
            state.foeUntil = shown.clock + 0.7;
        }
    //  And after it: who did it stays in the picture while the wind takes hold.
    const isJustHit = car.shovedAge >= 0 && car.shovedAge < 1.3;
    if (isJustHit) {
        state.foe = car.shovedBy;
        state.foeUntil = shown.clock + 0.1;
    }
    //  The one the player swings at, from behind the gap between the two, and
    //  then the way it goes.
    for (const other of shown.cars) {
        if (other === car) continue;
        const isHit = other.shovedBy === car.seat && other.blowAge < 1.3;
        if (!isHit && !isAimedAt(car, other)) continue;
        state.prey = other.seat;
        state.preyUntil = shown.clock + (isHit ? 0.1 : 0.5);
    }
    //  My own blow is seen through before the next one coming at me.
    const isMyHit = !isJustHit && shown.cars.some((each) => each.seat === state.prey && each.shovedBy === car.seat && each.blowAge < 1.3);
    const isFoe = !isMyHit && shown.clock <= state.foeUntil;
    const foe = (isUp && !isJustHit) || (!isFoe && shown.clock > state.preyUntil) ? undefined : shown.cars.find((each) => each.seat === (isFoe ? state.foe : state.prey));
    let foeBack = 0;
    let foeAside = 0;
    if (foe) {
        const ox = foe.position.x - car.position.x;
        const oz = foe.position.z - car.position.z;
        foeBack = isFoe ? Math.min(5, Math.max(0, -(ox * ahead.x + oz * ahead.z))) : 0;
        foeAside = Math.max(-6, Math.min(6, oz * ahead.x - ox * ahead.z));
    }
    //  A rival coming up behind is seen past the player's far side, so the
    //  two never stand in one line; alongside, from behind the gap, where
    //  the doors meet.
    if (foe && Math.abs(foeAside) > 0.6) state.foeSide = Math.sign(foeAside);
    const trailing = smooth((foeBack - 0.8) / 3);
    state.trail += ((isFoe ? trailing : 0) - state.trail) * Math.min(1, seconds * 6);
    const sideWanted = foe ? foeAside * 0.32 * (1 - trailing) - state.foeSide * 2.8 * trailing : 0;
    //  An upright picture is a third as wide, so it leans less to either side.
    const leans = camera.aspect < 1 ? 0.4 : 1;
    state.side += (sideWanted * leans - state.side) * Math.min(1, seconds * (foe ? 3 : 2));
    state.aside += (foeAside * leans - state.aside) * Math.min(1, seconds * (foe ? 3 : 1.8));
    const boomWanted = (foe ? foeBack * 0.5 + (isFoe ? 0.7 : 0.3) : 0) + 5.9 + pace * 0.02 + (isFlying ? 2.5 : 0) + (isThrown ? 2 : 0);
    state.boom += (boomWanted - state.boom) * Math.min(1, seconds * (isGrounded ? 1.4 : 4));
    //  On the press the car gets away for a moment, and the view opens: speed
    //  is felt here far more than it is driven.
    state.boosting = car.isBoosting && !isUp ? state.boosting + seconds : 0;
    const gone = state.boosting > 0 ? (state.boosting < 0.12 ? (0.95 * state.boosting) / 0.12 : 0.5 + 0.45 * Math.exp((0.12 - state.boosting) * 3.2)) : 0;
    state.gone += (gone - state.gone) * Math.min(1, seconds * (gone > state.gone ? 30 : 5));
    wantedEye.copy(car.position).addScaledVector(ahead, -state.boom - state.gone - Math.max(0, state.height - 2.15) * 0.7);
    wantedEye.y += state.height;
    wantedLook.copy(car.position).addScaledVector(ahead, 7);
    //  It tips up as the funnel nears, so the sky fills.
    //  Risen over a crowd it looks down again, so the car stays clear of the
    //  interface.
    wantedLook.y += 1.7 + nearShare * 0.6 - Math.max(0, state.height - 2.15) * 1.1;
    wantedEye.x -= ahead.z * state.side;
    wantedEye.z += ahead.x * state.side;
    wantedLook.x -= ahead.z * state.aside * 0.3;
    wantedLook.z += ahead.x * state.aside * 0.3;
    if (isThrown) {
        //  Under the car, so the funnel stands over it.
        const high = car.position.y - readHeight(car.position.x, car.position.z);
        const share = Math.min(1, high / 12);
        wantedEye.y -= share * 2.2;
        wantedLook.y += share * 1.5;
    }
    //  Hit into the wind, the camera is left behind for a moment beside the
    //  one who did it, and both are seen: them near, the truck torn away.
    const doer = isJustHit && car.shovedAge < 0.8 ? shown.cars.find((each) => each.seat === car.shovedBy) : undefined;
    if (doer) state.doer = doer.seat;
    const by = doer ?? (state.left > 0.01 ? shown.cars.find((each) => each.seat === state.doer) : undefined);
    const gap = by ? Math.hypot(car.position.x - by.position.x, car.position.z - by.position.z) : 0;
    state.left += ((doer && isUp ? 1 : 0) - state.left) * Math.min(1, seconds * (doer ? 9 : 3.2));
    //  Whoever I put in is followed up into the wind, my truck still in the
    //  picture: the view turns to between the two.
    const taken = shown.cars.find((each) => each !== car && each.shovedBy === car.seat && each.mode === CarMode.Lifted && each.blowAge < 2.6 && each.modeAge < 2);
    if (taken) state.victim = taken.seat;
    const victim = state.watch > 0.01 || taken ? shown.cars.find((each) => each.seat === state.victim) : undefined;
    state.watch += ((taken && isGrounded && !isJustHit ? 1 : 0) - state.watch) * Math.min(1, seconds * (taken ? 3.5 : 1.6));
    if (victim && state.watch > 0.01) {
        const far = wantedLook.distanceTo(wantedEye);
        ahead.copy(victim.position).sub(wantedEye).setLength(far).add(wantedEye);
        wantedLook.lerp(ahead, 0.62 * leans * smooth(state.watch));
    }
    if (state.up > 0.001) {
        //  Outside the car on the funnel's far side, over it, looking down
        //  past it at the ground and the cars it left.
        const dx = car.position.x - storm.x;
        const dz = car.position.z - storm.z;
        const flat = Math.hypot(dx, dz) || 1;
        const share = smooth(state.up);
        //  It swings out and in and round as the wind has it, or the car
        //  would hang at one spot of the picture and only the land move.
        const swing = car.modeAge * 0.9;
        const far = 8.8 - Math.cos(swing) * 1;
        const round = 4.5;
        const eyeX = car.position.x + (dx / flat) * far + (dz / flat) * round;
        const eyeZ = car.position.z + (dz / flat) * far - (dx / flat) * round;
        wantedEye.lerp(ahead.set(eyeX, car.position.y + 3.4 , eyeZ), share);
        wantedLook.lerp(
            ahead.set(
                car.position.x - (dx / flat) * 1.6,
                car.position.y - 1.6,
                car.position.z - (dz / flat) * 1.6,
            ),
            share,
        );
    }
    if (by && state.left > 0.01) {
        const dx = (car.position.x - by.position.x) / (gap || 1);
        const dz = (car.position.z - by.position.z) / (gap || 1);
        if (state.left < 0.15) state.leftSide = Math.sign((shown.storm.x - by.position.x) * dz - (shown.storm.z - by.position.z) * dx) || 1;
        const share = smooth(state.left);
        const near = Math.min(7.4, farthest - 1 - gap);
        ahead.set(
            by.position.x - dx * near + dz * state.leftSide * 2.6,
            by.position.y + 3.3,
            by.position.z - dz * near - dx * state.leftSide * 2.6,
        );
        wantedEye.lerp(ahead, share);
        ahead.set(
            car.position.x * 0.6 + by.position.x * 0.4,
            car.position.y * 0.4 + by.position.y * 0.6 + 0.9,
            car.position.z * 0.6 + by.position.z * 0.4,
        );
        wantedLook.lerp(ahead, share);
    }
    //  Never in another truck, nor low behind its roof: it goes over it.
    let over = 0;
    for (const other of shown.cars) {
        if (other === car || other.mode === CarMode.Lifted) continue;
        const far = Math.hypot(other.position.x - wantedEye.x, other.position.z - wantedEye.z);
        if (far < 6.4 && other.position.y < wantedEye.y + 1) over = Math.max(over, other.position.y + 1.4 + 2.5 * smooth((6.4 - far) / 3.6) - wantedEye.y);
    }
    state.lift += (over - state.lift) * Math.min(1, seconds * (over < state.lift ? (isGrounded ? settles * 2 : 6) : 9));
    wantedEye.y += state.lift;
    if (!state.isPlaced) {
        state.eye.copy(wantedEye);
        state.look.copy(wantedLook);
        state.isPlaced = true;
    }
    const stiff = 1 - Math.exp(-seconds * (isUp ? 5 : 30 - state.left * 18));
    //  Carried with the car, then eased, so speed leaves no lag.
    state.eye.add(carried);
    state.look.add(carried);
    if (state.eye.distanceToSquared(wantedEye) > 1600) {
        state.eye.copy(wantedEye);
        state.look.copy(wantedLook);
    }
    state.eye.lerp(wantedEye, stiff);
    state.look.lerp(wantedLook, 1 - Math.exp(-seconds * (isUp ? 4 : 18)));
    toCar.copy(state.eye).sub(car.position);
    const most = farthestDriven + (farthest - farthestDriven) * Math.max(smooth(state.up), smooth(state.left), isGrounded ? 0 : 1);
    if (toCar.length() > most) state.eye.copy(car.position).add(toCar.setLength(most));
    const floor = readHeight(state.eye.x, state.eye.z) + 0.8;
    if (state.eye.y < floor) state.eye.y = floor;
    //  The wind shakes it, and a hit knocks it.
    state.dread += (readDread(car) - state.dread) * Math.min(1, seconds * 4);
    const { dread } = state;
    const wind = nearShare * nearShare * 0.022 + dread * 0.055 * (isUp ? 0.3 : 1) + (isUp ? 0.012 : 0);
    const knock = car.shovedAge >= 0 && car.shovedAge < 0.5 ? (0.5 - car.shovedAge) * 0.6 : 0;
    //  My own blow is felt as well, shorter.
    const landed = shown.cars.reduce((most, each) => (each !== car && each.shovedBy === car.seat && each.shovedAge >= 0 ? Math.max(most, 0.28 - each.shovedAge) : most), 0) * 0.9;
    //  Down from the wind, the ground hits back.
    const thud = Math.max(0, 0.34 - car.landedAge) * 1.2;
    const shake = wind + knock + landed + thud + (state.boosting > 0 ? 0.007 + 0.045 * Math.max(0, 1 - state.boosting / 0.16) : 0);
    const t = shown.clock;
    camera.position.copy(state.eye);
    camera.position.x += Math.sin(t * 31) * shake * 0.6;
    camera.position.y += Math.sin(t * 37 + 1) * shake;
    camera.lookAt(state.look);
    //  Whatever knocks the truck about, the view never whips round after it.
    if (isPlacedBefore) camera.quaternion.copy(faced.rotateTowards(camera.quaternion, whips * seconds));
    faced.copy(camera.quaternion);
    //  In the last metres gusts lean on it, slowly, and off the beat.
    const gust = Math.sin(t * 2.3) * 0.6 + Math.sin(t * 5.1 + 2) * 0.4;
    camera.position.x += gust * dread * 0.13;
    camera.rotateZ(
        gust * dread * (isUp ? 0.006 : 0.022) +
        Math.sin(t * 23) * shake * 0.12 -
            Math.max(-0.05, Math.min(0.05, car.yawRate * 0.02)) * (isGrounded ? 1 : 0),
    );
    const wantedFov = 60 + Math.min(1, pace / 34) * 8 + (isUp ? 6 : 0) + dread * (isUp ? 2 : 6);
    state.fov += (wantedFov - state.fov) * Math.min(1, seconds * (isGrounded ? 1.5 : 4));
    state.wide += ((state.boosting > 0 ? 9 : 0) - state.wide) * Math.min(1, seconds * (state.boosting > 0 ? 14 : 3.5));
    //  At the touch the view closes in, and lets go.
    const since = Math.min(car.struckAge, car.blowAge);
    camera.fov = state.fov + state.wide - 3.5 * smooth(since / 0.06) * Math.max(0, 1 - since / 0.5) ** 2;
    camera.near = 0.2;
    camera.far = 7000;
    //  For a look at a car close to, in development alone.
    const lens = import.meta.env?.DEV ? (window as unknown as { lensDev?: { order: number; turn: number; up: number; far: number; fov: number } }).lensDev : undefined;
    const looked = lens && shown.cars[lens.order];
    if (lens && looked) {
        const { x, y, z } = looked.position;
        const angle = looked.yaw + lens.turn;
        camera.position.set(x + Math.sin(angle) * lens.far, y + lens.up, z + Math.cos(angle) * lens.far);
        camera.lookAt(x, y + 0.85, z);
        camera.fov = lens.fov;
    }
    //  In the air there is no nose to go by, and it goes home as on the road.
    const forward = isGrounded ? -(car.velocity.x * Math.sin(car.yaw) + car.velocity.z * Math.cos(car.yaw)) : pace;
    stepLook(myLook, seconds, readIsDriving() && state.line === 0, forward);
    applyLook(camera, car.position, myLook);
    state.line = shown.isLined ? 1 : Math.max(0, state.line - seconds / 1.5);
    if (state.line > 0) placeOnLine(camera, smooth(state.line));
    //  A tall window sees as much to the sides as it can: a rival beside the
    //  truck stays in the picture, and the truck stands above the bar.
    if (camera.aspect < 1 && !shown.isLined) camera.rotateX(-0.085);
    if (camera.aspect < 1) camera.fov = (Math.atan(Math.tan((camera.fov * Math.PI) / 360) * 1.45) * 360) / Math.PI;
    if (!lens && !shown.isLined) keepInView(camera, car.position, Math.max(smooth(state.up / 0.5), smooth(state.watch / 0.4)));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
}

const inView = new Vector3();

/** Taken up, the truck climbs faster than the view does: the view turns after
 *  it, so it never leaves the picture. */
function keepInView(camera: PerspectiveCamera, truck: Vector3, share: number) {
    if (share <= 0) return;
    camera.updateMatrixWorld();
    camera.worldToLocal(inView.copy(truck));
    if (inView.z > -1) return;
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const over = (at: number, low: number, high: number) => {
        const angle = Math.atan2(at, -inView.z);
        return Math.max(0, angle - Math.atan(high)) + Math.min(0, angle - Math.atan(low));
    };
    camera.rotateY(-over(inView.x, -0.6 * half * camera.aspect, 0.6 * half * camera.aspect) * share);
    camera.rotateX(over(inView.y, -0.42 * half, 0.46 * half) * share);
}

const lineEye = new Vector3();
const lineLook = new Vector3();
const lineTurn = new Quaternion();
/** Metres of the line that are looked at, at most. */
const longest = 17;
const lineView = new Matrix4();
const up = new Vector3(0, 1, 0);

/** The start line's picture: low behind the trucks, all of them in it, and the
 *  storm they wait for standing over them. The left stays free for the words. */
function placeOnLine(camera: PerspectiveCamera, share: number) {
    let low = Infinity;
    let high = -Infinity;
    let z = 0;
    for (const { position } of shown.cars) {
        low = Math.min(low, position.x);
        high = Math.max(high, position.x);
        z = Math.max(z, position.z);
    }
    //  A long line is seen from where five of it fill the view, mine among
    //  them: farther back every truck is small and the trees stand before it.
    const mine = shown.mine?.position.x ?? (low + high) / 2;
    const most = Math.min(high - low, longest);
    high = Math.min(high, Math.max(low + most, mine + most / 2));
    low = high - most;
    //  The first truck stands right of the words, the last one inside the edge.
    const wide = high - low;
    const isTall = camera.aspect < 1;
    const back = Math.max(7.4, isTall ? (wide + 3.4) / (1.35 * camera.aspect) : 2 + (wide + 2.6) / 0.76);
    //  In a squarer window, a tablet's too, that inside is nearer the middle.
    const aside = Math.max(0, 1.65 - camera.aspect) * 0.5 * back;
    const drift = Math.sin(shown.clock * 0.17);
    lineEye.set((isTall ? (low + high) / 2 : high + 1.3 - (back - 2) * 0.69 + aside) + drift * 0.35, 0, z + back);
    lineEye.y = readHeight(lineEye.x, lineEye.z) + 1.25 + wide * 0.09;
    //  In a tall window the words stand over the trucks.
    lineLook.set(lineEye.x - (isTall ? 0 : 0.8), lineEye.y + (isTall ? 2.7 : 1.35 - wide * 0.012) + drift * 0.05, lineEye.z - 10);
    lineTurn.setFromRotationMatrix(lineView.lookAt(lineEye, lineLook, up));
    camera.position.lerp(lineEye, share);
    camera.quaternion.slerp(lineTurn, share);
    camera.fov += (50 - camera.fov) * share;
}
