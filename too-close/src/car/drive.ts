import { Vector3 } from "three";
import { fire, readBurn, type Trail } from "../royale/fire";
import { findNearest, joined, makeStormMoment, readStorm, readStorms, type StormMoment, type StormPlan } from "../storm/path";
import { clearOfHeavies } from "../world/solids";
import { isOnRoad, landEdge, readHeight } from "../world/land";

//  One tick of a car. Pure: the room and the driver's own page run it on the
//  same input, and agree.

export enum CarMode {
    Ground = 0,
    Air = 1,
    /** Carried round by the funnel. */
    Lifted = 2,
}

export const car = {
    topSpeed: 28,
    roadTopSpeed: 31,
    boostTopSpeed: 38,
    reverseSpeed: 8,
    /** Metres a second each second off the line: half its speed in a second,
     *  so a turn or a hit costs no long climb back. */
    push: 17,
    boostPush: 7.5,
    brake: 19,
    coast: 4.5,
    grip: 5.6,
    driftGrip: 2.1,
    /** Radians a second the nose comes round with the handbrake on, and what
     *  it costs, in metres a second each second. */
    driftTurn: 3.1,
    driftDrag: 9,
    /** How much faster boost refills while the tail is out. */
    driftFills: 3.2,
    /** Metres a second each second the tires give sideways: what sets how
     *  tight it turns at speed. */
    cornering: 35,
    looseGrip: 1.1,
    gravity: 21,
    rideHeight: 0,
    boostSeconds: 2.6,
    boostRefillSeconds: 7,
    /** The least of a tank that a press fires on. */
    boostLeast: 0.1,
} as const;

/** Metres from the funnel's middle where it takes a car. */
export const liftRadius = 22;
/** Metres where the wind begins to pull. */
export const windRadius = 92;

export const slam = {
    /** Seconds a slam is held back, leaning away, before it goes. */
    windUp: 0.95,
    /** Seconds of the lunge, in which it can land. */
    lunge: 0.3,
    /** Seconds into the lunge before it can land: the last answer's room. */
    closing: 0.14,
    speed: 15,
    /** Seconds from one press to the next that counts, for people and computer drivers alike. */
    cooldown: 3.6,
    /** Metres a lunge reaches: along the car, and out from its side. */
    along: 3.4,
    across: 3.7,
    /** Metres a second one car may pass the other and still be hit: a shove
     *  lands on a car that was beside it all through the lean, never on one
     *  it meets head on. */
    pass: 8,
    /** A lunge met by a later lean throws the one that lunged: how fast it
     *  goes and how high, once right over. The one that answered stays. */
    counterShove: 13,
    counterHop: 10.4,
    /** Seconds a miss leaves the car loose. */
    missLoose: 0.9,
    shove: 21,
    /** Metres a second up, and round: a hit throws it off its wheels. */
    hop: 4.6,
    spin: 1.6,
    shoveLoose: 0.95,
    /** Seconds a shove this near the funnel, in metres, keeps it sliding. */
    slides: 1.5,
    slidesNear: 31,
} as const;

export interface Controls {
    throttle: number;
    steer: number;
    drift: boolean;
    boost: boolean;
    slamLeft: boolean;
    slamRight: boolean;
}

export const restControls: Controls = {
    throttle: 0,
    steer: 0,
    drift: false,
    boost: false,
    slamLeft: false,
    slamRight: false,
};

export interface CarState {
    position: Vector3;
    velocity: Vector3;
    /** Radians about +y; the nose is -z turned by it. */
    yaw: number;
    yawRate: number;
    steer: number;
    mode: number;
    /** The game second this mode began. */
    modeAt: number;
    boost: number;
    isBoosting: boolean;
    /** The key is still down since the tank ran dry, or since a press on too little: it fires again on a new press. */
    isBoostSpent: boolean;
    isDrifting: boolean;
    /** Seconds of looseness left. */
    loose: number;
    /** The game second the slam was pressed, or -1. */
    slamAt: number;
    /** -1 left, 1 right. */
    slamSide: number;
    slamLanded: boolean;
    /** The last shove taken: when, and by which seat. */
    shovedAt: number;
    shovedBy: number;
    /** The funnel's hold: which storm's, and its angle and radius as it took the car. */
    liftStorm: number;
    liftAngle: number;
    liftRadius: number;
    /** Radians the body tumbles by in all after the fling, and its seconds. */
    tumbleTurns: number;
    flightSeconds: number;
    /** Thrown by a counter, it rolls once right over: 1 to its left, -1 right. */
    rolls: number;
    /** Seconds it has leaned on another car. */
    leans: number;
    /** Seconds a wall has held it with the gas on. */
    held: number;
    /** The game second of this state, so a page can draw it on. */
    at: number;
}

export function makeCarState(x: number, z: number, yaw: number): CarState {
    return {
        position: new Vector3(x, readHeight(x, z), z),
        velocity: new Vector3(),
        yaw,
        yawRate: 0,
        steer: 0,
        mode: CarMode.Ground,
        modeAt: -10,
        boost: 1,
        isBoosting: false,
        isBoostSpent: false,
        isDrifting: false,
        loose: 0,
        slamAt: -1,
        slamSide: 0,
        slamLanded: false,
        shovedAt: -10,
        shovedBy: -1,
        liftStorm: 0,
        liftAngle: 0,
        liftRadius: 0,
        tumbleTurns: 0,
        flightSeconds: 1,
        rolls: 0,
        leans: 0,
        held: 0,
        at: 0,
    };
}

export interface DriveWorld {
    /** The game's second. */
    now: number;
    plan: StormPlan;
    /** The storm's clock, or -1 where none blows. */
    stormSeconds: number;
    /** Whether cars are held still. */
    isHeld: boolean;
    /** The ground that burns behind the last storm of a royale. */
    trail?: Trail;
}

const storm = makeStormMoment();
const storms: StormMoment[] = [];
let stormsOf: DriveWorld | undefined;
const forward = new Vector3();
const right = new Vector3();

const clamp = (value: number, low: number, high: number) =>
    Math.min(high, Math.max(low, value));
const approach = (value: number, target: number, step: number) =>
    value < target
        ? Math.min(target, value + step)
        : Math.max(target, value - step);

/** Seconds the funnel carries a car before it flings it. */
export const liftSeconds = 1.9;
/** Seconds held before a driver may let go. */
export const letGoSeconds = 0.7;

/** Metres from every storm's middle that a thrown car comes down, at the least:
 *  time to turn round before the wind has it again. */
const landsAt = 50;

/** Where a lifted car hangs `held` seconds after it was taken. */
export function placeLifted(
    state: Pick<CarState, "liftStorm" | "liftAngle" | "liftRadius">,
    held: number,
    plan: StormPlan,
    stormSeconds: number,
    into: Vector3,
) {
    readStorm(plan, state.liftStorm, stormSeconds, storm);
    const share = clamp(held / liftSeconds, 0, 1);
    //  A third of the way round in all: more, and the land spins behind it.
    const angle = state.liftAngle + 1.05 * held + 0.06 * held * held;
    const radius =
        state.liftRadius +
        (19 - state.liftRadius) * Math.min(1, held * 1.6) +
        share * share * 13;
    const height = 3 * held + 36 * share * share * (3 - 2 * share);
    const lean = Math.min(1, height / 165);
    into.set(
        storm.x + storm.leanX * lean + Math.cos(angle) * radius,
        height,
        storm.z + storm.leanZ * lean + Math.sin(angle) * radius,
    );
    into.y += readHeight(into.x, into.z);
    return into;
}

/** Metres past the land's end where nothing leads farther out. */
const endDepth = 24;
/** Radians a second a car comes round there. */
const endTurn = 1.9;

/** Which way along one axis leads back to the land, or 0 on it. */
const readWayIn = (at: number) => (Math.abs(at) > landEdge ? -Math.sign(at) : 0);

/** A car's speed along one axis, with what leads off the land held back. */
function holdIn(at: number, speed: number) {
    const past = Math.abs(at) - landEdge;
    if (past <= 0) return speed;
    const most = car.boostTopSpeed * Math.max(0, 1 - past / endDepth);
    return Math.sign(at) * Math.min(Math.sign(at) * speed, most);
}

const before = new Vector3();

export function stepCar(
    state: CarState,
    input: Controls,
    world: DriveWorld,
    seconds: number,
) {
    const { now } = world;
    state.at = now;
    const isStormy = world.stormSeconds >= 0;
    //  All trucks of a step drive in one world, whose storms are read once.
    if (isStormy && stormsOf !== world) {
        stormsOf = world;
        readStorms(world.plan, world.stormSeconds, storms);
    }
    if (state.mode === CarMode.Lifted) {
        stepLifted(state, input, world, seconds);
        return;
    }
    const { position, velocity } = state;
    const isGrounded = state.mode === CarMode.Ground;
    //  Shoved by the line, it finds no grip again until the storm has it or
    //  the slide is over.
    const isSliding = isStormy && now - state.shovedAt < slam.slides && storms.some(({ isUp, x, z }) => isUp && Math.hypot(position.x - x, position.z - z) < slam.slidesNear);
    if (!isSliding) state.loose = Math.max(0, state.loose - seconds);
    forward.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
    right.set(-forward.z, 0, forward.x);

    //  The slam: pressed, leaned back, then thrown sideways.
    const sinceSlam = state.slamAt < 0 ? 99 : now - state.slamAt;
    if (
        (input.slamLeft || input.slamRight) &&
        sinceSlam > slam.cooldown &&
        isGrounded &&
        !world.isHeld
    ) {
        state.slamAt = now;
        state.slamSide = input.slamRight ? 1 : -1;
        state.slamLanded = false;
    } else if (state.slamAt >= 0 && isGrounded) {
        const age = sinceSlam;
        const was = age - seconds;
        if (was < slam.windUp && age >= slam.windUp)
            velocity.addScaledVector(right, state.slamSide * slam.speed);
        const end = slam.windUp + slam.lunge;
        if (was < end && age >= end && !state.slamLanded)
            state.loose = Math.max(state.loose, slam.missLoose);
    }
    const isLunging =
        sinceSlam >= slam.windUp && sinceSlam < slam.windUp + slam.lunge;

    let speed = velocity.x * forward.x + velocity.z * forward.z;
    let side = velocity.x * right.x + velocity.z * right.z;
    const isPaved = isOnRoad(position.x, position.z);
    const throttle = world.isHeld ? 0 : input.throttle;
    state.isBoostSpent = input.boost && (state.isBoostSpent || state.boost <= (state.isBoosting ? 0.01 : car.boostLeast));
    const canBoost = !world.isHeld && input.boost && !state.isBoostSpent;
    state.isBoosting = canBoost;
    state.boost = clamp(
        state.boost +
            (canBoost
                ? -seconds / car.boostSeconds
                : (seconds / car.boostRefillSeconds) *
                  (state.isDrifting && Math.abs(side) > 4 ? car.driftFills : 1)),
        0,
        1,
    );
    state.isDrifting = input.drift && isGrounded && Math.abs(speed) > 6;
    //  A key is all or nothing: it leans in, and lets go at once.
    state.steer = approach(state.steer, input.steer, seconds * (state.steer * (input.steer - state.steer) < 0 ? 10 : 4.5));

    if (isGrounded) {
        const isBurning = !!world.trail && readBurn(world.trail, position.x, position.z) >= 0;
        const top = isBurning
            ? fire.topSpeed
            : canBoost
              ? car.boostTopSpeed
              : isPaved
                ? car.roadTopSpeed
                : car.topSpeed;
        const wanted = canBoost ? 1 : throttle;
        if (wanted > 0) {
            //  Past a stop in one go: held at nought, the wind pulls it back for good.
            if (speed < 0) speed += car.brake * seconds;
            else if (speed < top) {
                const taper = 1 - Math.pow(speed / top, 2.2);
                speed = Math.min(
                    top,
                    speed +
                        (car.push * wanted * taper +
                            (canBoost ? car.boostPush : 0)) *
                            seconds,
                );
            } else speed = approach(speed, top, (isBurning ? fire.slows : 7) * seconds);
        } else if (wanted < 0) {
            if (speed > 0.5) speed = Math.max(0, speed - car.brake * seconds);
            else
                speed = Math.max(-car.reverseSpeed, speed - car.push * seconds);
            //  Off the gas it burns as well, or letting go would be the way through.
        } else speed = approach(speed, 0, (isBurning && speed > top ? fire.slows : car.coast) * seconds);

        //  The handbrake: the tail lets go at once, the nose comes round, and
        //  the tires burn off speed for as long as it is held.
        if (state.isDrifting) speed = approach(speed, 0, car.driftDrag * seconds);
        const pace = Math.abs(speed);
        const grip = isLunging
            ? 0.4
            : state.loose > 0
              ? car.looseGrip
              : state.isDrifting
                ? car.driftGrip
                : car.grip;
        //  The tail that swings out gives its speed back to the nose as the tires
        //  catch, never more than the slide held.
        const kept = side * Math.max(0, 1 - grip * seconds);
        if (!isLunging) speed = Math.sign(speed) * Math.min(Math.sqrt(speed * speed + side * side - kept * kept), Math.abs(speed) + Math.abs(side - kept) * (state.isDrifting ? 0.3 : 0.75));
        side = kept;
        //  Tight when slow, long and steady when fast.
        const rate =
            (state.isDrifting
                ? Math.min(car.driftTurn, pace * 0.3)
                : Math.min(pace * 0.18, 1.8, Math.max(1.12, car.cornering / Math.max(pace, 1)))) *
            (state.loose > 0 ? 0.6 : 1);
        const wantedYaw = -state.steer * rate * (speed < -0.5 ? -1 : 1);
        state.yawRate = approach(
            state.yawRate,
            wantedYaw,
            (state.loose > 0 ? 4 : state.isDrifting ? 13 : 7.5) * seconds,
        );
    } else {
        //  In the air the wheels do nothing; the driver leans it round.
        state.yawRate = approach(state.yawRate, -input.steer * 1.4, 6 * seconds);
        //  Thrown, it comes down where it was aimed: keys pushed it back in.
        if (state.tumbleTurns === 0) {
            side += input.steer * 13 * seconds;
            //  Up to what the ground gives, or hop after hop it only gets faster.
            const push = (canBoost ? 15 : 4 * throttle) * seconds;
            if (push < 0 || speed < car.boostTopSpeed) speed = Math.min(speed + push, Math.max(speed, car.boostTopSpeed));
        }
    }
    //  Past the land's end the nose comes round by itself: a phone's car drives
    //  on with nobody at the wheel, and one that stands still cannot steer.
    const inX = readWayIn(position.x);
    const inZ = readWayIn(position.z);
    if (isGrounded && (inX !== 0 || inZ !== 0) && forward.x * inX + forward.z * inZ < 0.35) {
        const across = forward.z * inX - forward.x * inZ;
        const way = Math.abs(across) > 0.05 ? Math.sign(across) : state.steer > 0 ? -1 : 1;
        state.yawRate = approach(state.yawRate, way * endTurn, 9 * seconds);
    }
    state.yaw += state.yawRate * seconds;
    const vy = velocity.y;
    velocity.set(
        forward.x * speed + right.x * side,
        vy,
        forward.z * speed + right.z * side,
    );

    //  The wind: in and round, harder with every metre, of every storm that is up.
    for (const [index, storm] of storms.entries()) {
        if (!isStormy || world.isHeld) break;
        if (!storm.isUp) continue;
        const dx = storm.x - position.x;
        const dz = storm.z - position.z;
        const distance = Math.sqrt(dx * dx + dz * dz) || 1;
        const near = clamp(
            (windRadius - distance) / (windRadius - liftRadius),
            0,
            1,
        );
        //  A car knocked loose has no tires to hold it back.
        const hold = state.loose > 0 && now - state.shovedAt < slam.slides ? (distance < slam.slidesNear ? 3.2 : 2) : 1;
        const pull = near * near * (isGrounded ? 7 * hold : 5) * (storm.isJoined ? joined.pull : 1) * seconds;
        const nx = dx / distance;
        const nz = dz / distance;
        velocity.x += (nx * 0.8 - nz * -0.75) * pull;
        velocity.z += (nz * 0.8 + nx * -0.75) * pull;
        if (distance < liftRadius && position.y - readHeight(position.x, position.z) < 12) {
            state.mode = CarMode.Lifted;
            state.modeAt = now;
            state.liftStorm = index;
            state.liftAngle = Math.atan2(-dz, -dx);
            state.liftRadius = distance;
            state.slamAt = -1;
            state.rolls = 0;
            state.loose = 0;
            return;
        }
    }

    //  The land's end only ever takes speed away: less and less of it leads out.
    velocity.x = holdIn(position.x, velocity.x);
    velocity.z = holdIn(position.z, velocity.z);

    position.x += velocity.x * seconds;
    position.z += velocity.z * seconds;
    const floor = readHeight(position.x, position.z);
    if (isGrounded) {
        const rise = (floor - position.y) / seconds;
        //  It leaves the ground where the ground falls away faster than the
        //  springs can follow.
        if (rise < velocity.y - car.gravity * seconds - 2.6 && velocity.y > 0.6) {
            state.mode = CarMode.Air;
            state.modeAt = now;
            state.tumbleTurns = 0;
            position.y += velocity.y * seconds;
        } else {
            position.y = floor;
            velocity.y = clamp(rise, -14, 14);
        }
    } else {
        velocity.y -= car.gravity * seconds;
        position.y += velocity.y * seconds;
        if (position.y <= floor) {
            position.y = floor;
            velocity.y = 0;
            state.mode = CarMode.Ground;
            state.modeAt = now;
            if (state.rolls !== 0) {
                state.rolls = 0;
                state.loose = slam.shoveLoose;
            }
            if (state.tumbleTurns !== 0) {
                //  Down on the wheels, and round to face the nearest storm.
                const storm = storms[findNearest(storms, position.x, position.z)];
                if (isStormy && storm) {
                    const awayX = storm.x + storm.vx * 1.5 - position.x;
                    const awayZ = storm.z + storm.vz * 1.5 - position.z;
                    const far = Math.sqrt(awayX * awayX + awayZ * awayZ) || 1;
                    velocity.x = storm.vx * 0.9 + (awayX / far) * 7;
                    velocity.z = storm.vz * 0.9 + (awayZ / far) * 7;
                }
                state.yaw = Math.atan2(-velocity.x, -velocity.z);
                state.yawRate = 0;
                state.loose = 0;
                state.boost = 1;
                state.tumbleTurns = 0;
            }
        }
    }
}

/** Flings a car out along its own way, and down clear of where the storms will be. */
function aimThrow(state: CarState, world: DriveWorld) {
    readStorm(world.plan, state.liftStorm, Math.max(0, world.stormSeconds), storm);
    const ownX = state.velocity.x - storm.vx;
    const ownZ = state.velocity.z - storm.vz;
    const flat = Math.sqrt(ownX * ownX + ownZ * ownZ) || 1;
    const downX = state.position.x + (storm.vx * 0.9 + (ownX / flat) * 15) * state.flightSeconds;
    const downZ = state.position.z + (storm.vz * 0.9 + (ownZ / flat) * 15) * state.flightSeconds;
    readStorms(world.plan, Math.max(0, world.stormSeconds) + state.flightSeconds, storms);
    stormsOf = undefined;
    readStorm(world.plan, state.liftStorm, Math.max(0, world.stormSeconds) + state.flightSeconds, storm);
    let offX = downX - storm.x;
    let offZ = downZ - storm.z;
    //  Not in its way either: beside it, on the side it was thrown to.
    const pace = Math.sqrt(storm.vx * storm.vx + storm.vz * storm.vz) || 1;
    const front = (offX * storm.vx + offZ * storm.vz) / pace;
    if (front > 0) {
        offX -= (storm.vx / pace) * front * 0.85;
        offZ -= (storm.vz / pace) * front * 0.85;
    }
    const off = Math.sqrt(offX * offX + offZ * offZ) || 1;
    const far = Math.max(landsAt, off);
    let landX = storm.x + (offX / off) * far;
    let landZ = storm.z + (offZ / off) * far;
    //  With another storm there, round the side of its own until it is clear of both.
    for (let turn = 1; turn < 12 && storms.some((other, index) => index !== state.liftStorm && other.isUp && Math.hypot(landX - other.x, landZ - other.z) < landsAt - 1); turn++) {
        const angle = Math.atan2(offZ, offX) + (turn % 2 ? 1 : -1) * Math.ceil(turn / 2) * (Math.PI / 6);
        landX = storm.x + Math.cos(angle) * far;
        landZ = storm.z + Math.sin(angle) * far;
    }
    const land = clearOfHeavies({ x: landX, z: landZ }, 4);
    state.velocity.x = (land.x - state.position.x) / state.flightSeconds;
    state.velocity.z = (land.z - state.position.z) / state.flightSeconds;
}

function stepLifted(
    state: CarState,
    input: Controls,
    world: DriveWorld,
    seconds: number,
) {
    const held = world.now - state.modeAt;
    //  Its storm can leave the list: then it flies on from where it is.
    const isLost = !world.plan.storms[state.liftStorm];
    if (isLost) state.liftStorm = 0;
    else {
        before.copy(state.position);
        placeLifted(
            state,
            held,
            world.plan,
            Math.max(0, world.stormSeconds),
            state.position,
        );
        state.velocity.subVectors(state.position, before).divideScalar(seconds);
    }
    state.yaw = Math.atan2(-state.velocity.x, -state.velocity.z);
    state.boost = 1;
    state.isBoostSpent &&= input.boost;
    const isLetGo =
        isLost ||
        (held > letGoSeconds &&
            (input.boost || input.drift || input.slamLeft || input.slamRight));
    if (held < liftSeconds && !isLetGo && world.stormSeconds >= 0) return;
    state.velocity.y = 9;
    const height = Math.max(
        1,
        state.position.y - readHeight(state.position.x, state.position.z),
    );
    state.flightSeconds =
        (9 + Math.sqrt(81 + 2 * car.gravity * height)) / car.gravity;
    if (!isLost) aimThrow(state, world);
    state.tumbleTurns = 1;
    state.mode = CarMode.Air;
    state.modeAt = world.now;
    state.yawRate = 0;
}
