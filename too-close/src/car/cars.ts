import {
    addTrait,
    core,
    createQuery,
    defineCommand,
    definePlugin,
    defineSystem,
    defineTrait,
    destroy,
    isPageLoaded,
    isRoomKind,
    Phase,
    PlayerTrait,
    Reach,
    readCommands,
    readControlled,
    readEach,
    readGameSeconds,
    readInput,
    readPlayerName,
    readPlayers,
    readTrait,
    removeTrait,
    Role,
    setTrait,
    type AuthoritativeStep,
    type Entity,
    type PredictedEntity,
    type PredictedStep,
    type World,
} from "@spawnite/engine/core";
import {
    findRound,
    readFreeSeat,
    readSlot,
    RoundPhase,
    RoundTrait,
    StandingTrait,
    stormSeconds,
} from "../round/roundRecord";
import {
    allCars,
    CarTrait,
    drivenCars,
    resetCar,
    setCarFromRoom,
    spawnCar,
    takeWheel,
    yawToRotation,
} from "./car";
import { makeBody, partBodies, type Body } from "./bodies";
import { CarMode, stepCar, type CarState, type Controls } from "./drive";
import { driving } from "./inputs";
import { bodyItems, paintItems as paints } from "./items";
import { quick } from "../room";
import { makeStormMoment, readStorm } from "../storm/path";
import { props, visitProps } from "../world/props";
import { readHeight } from "../world/land";

const controls: Controls = {
    throttle: 0,
    steer: 0,
    drift: false,
    boost: false,
    slamLeft: false,
    slamRight: false,
};

function readControls(entity: PredictedEntity) {
    controls.throttle = readInput(entity, driving.inputs.throttle);
    controls.steer = readInput(entity, driving.inputs.steer);
    controls.drift = readInput(entity, driving.inputs.drift);
    controls.boost = readInput(entity, driving.inputs.boost);
    controls.slamLeft = readInput(entity, driving.inputs.slamLeft);
    controls.slamRight = readInput(entity, driving.inputs.slamRight);
}

/** One body a car, kept: these run for every tick a page replays. */
const bodies: Body[] = [];
const owners: unknown[] = [];

/** The round's clock for a step at `now`. */
export function readStormClock(
    round: { phase: string; startedAt: number } | undefined,
    now: number,
) {
    if (!round || round.phase === RoundPhase.Ready) return -1;
    return Math.max(0, now - round.startedAt);
}

function driveCars(step: PredictedStep) {
    const now = readGameSeconds(step);
    const round = findRound(step.world)?.get(RoundTrait);
    const drive = {
        now,
        seed: round?.seed ?? 1,
        stormSeconds: readStormClock(round, now),
        isHeld: round?.phase !== RoundPhase.Storm,
    };
    step.updateEachPredicted(drivenCars, ([car], entity) => {
        readControls(entity);
        stepCar(car as CarState, controls, drive, step.deltaSeconds);
    });
    //  Every car as it stands after its step. Another car reaches a page a
    //  moment late, so it is carried on along its way to this tick. On the
    //  room that moment is nothing.
    let count = 0;
    readEach(step.world, allCars, ([car], entity) => {
        const late = Math.min(0.5, Math.max(0, now - car.at));
        const { position, velocity } = car;
        const body = (bodies[count] ??= makeBody());
        owners[count++] = entity;
        body.vx = velocity.x;
        body.vy = velocity.y;
        body.vz = velocity.z;
        body.x = position.x + body.vx * late;
        body.y = position.y + (car.mode === CarMode.Air ? body.vy * late : 0);
        body.z = position.z + body.vz * late;
        body.yaw = car.yaw + car.yawRate * late;
        body.yawRate = car.yawRate;
        body.mode = car.mode;
        body.leans = car.leans;
    });
    partBodies(bodies, count, step.deltaSeconds);
    step.updateEachPredicted(drivenCars, ([car, transform], entity) => {
        const body = bodies[owners.indexOf(entity)];
        if (body && body.leans !== car.leans) car.leans = body.leans;
        if (body && (body.x !== car.position.x || body.z !== car.position.z)) {
            car.position.x = body.x;
            car.position.z = body.z;
            car.velocity.x = body.vx;
            car.velocity.z = body.vz;
            car.yawRate = body.yawRate;
            if (car.mode === CarMode.Ground) car.position.y = readHeight(body.x, body.z);
        }
        transform.position.copy(car.position);
        yawToRotation(car.yaw, transform.rotation);
    });
}

/** How far off the storm a car stands that comes in, metres: near enough to
 *  see what it does, and clear of its wind. */
const arrivesFrom = 82;
const arrivesTo = 126;
/** How far ahead a place is chosen by the storm's own path, seconds: for the
 *  half of it a page that loads finds the storm there, and then drives. */
const arrivesFor = 9;
const everySeconds = 0.5;
/** A car that waits is moved once its place is good for less than this. */
const movesBefore = 3;

const passing = makeStormMoment();

/** Seconds from `clock` on that the storm stays in reach of a place. */
function readStay(seed: number, clock: number, x: number, z: number) {
    for (let ahead = 0; ahead <= arrivesFor; ahead += everySeconds) {
        readStorm(seed, clock + ahead, passing);
        const far = Math.hypot(passing.x - x, passing.z - z);
        if (far < arrivesFrom || far > arrivesTo) return ahead;
    }
    return arrivesFor;
}

/** The yaw that points a car at the storm. */
function readYawTo(seed: number, clock: number, x: number, z: number) {
    readStorm(seed, clock, passing);
    return Math.atan2(x - passing.x, z - passing.z);
}

/** Where a car comes in: its slot on the road before the storm, or in the
 *  chase once it is up, beside the storm's way and with its nose to it. */
export function readArrival(world: World, seat: number, now: number) {
    const round = findRound(world)?.get(RoundTrait);
    const clock = readStormClock(round, now);
    if (!round || clock < 3) return readSlot(seat);
    readStorm(round.seed, clock, passing);
    const { x: stormX, z: stormZ } = passing;
    let best = readSlot(seat);
    let most = -Infinity;
    for (const far of [96, 108, 120])
        for (let turn = 0; turn < 24; turn++) {
            const angle = seat * 0.8 + (turn * Math.PI) / 12;
            const x = stormX + Math.cos(angle) * far;
            const z = stormZ + Math.sin(angle) * far;
            const yaw = Math.atan2(x - stormX, z - stormZ);
            //  Never in a house, whatever else is wrong with a place.
            const worth =
                (isClear(world, seat, x, z) ? 100 : 0) + readStay(round.seed, clock, x, z) + (isOpenAhead(x, z, yaw) ? 4 : 0);
            if (worth <= most) continue;
            most = worth;
            best = { x, z, yaw };
        }
    return best;
}

/** Whether nothing stands where the camera is behind a car, or in the first
 *  stretch it drives. */
function isOpenAhead(x: number, z: number, yaw: number) {
    let isOpen = true;
    for (let along = -8; along <= 40; along += 6) {
        const atX = x - Math.sin(yaw) * along;
        const atZ = z - Math.cos(yaw) * along;
        visitProps(atX, atZ, (index) => {
            const prop = props[index];
            if (prop && Math.hypot(prop.x - atX, prop.z - atZ) < prop.reach + 3) isOpen = false;
        });
    }
    return isOpen;
}

/** Whether a car can stand here: no prop and no other car close by. */
function isClear(world: World, seat: number, x: number, z: number) {
    let isFree = true;
    visitProps(x, z, (index) => {
        const prop = props[index];
        if (prop && Math.hypot(prop.x - x, prop.z - z) < prop.reach + 5) isFree = false;
    });
    readEach(world, allCars, ([car, standing]) => {
        if (standing.seat !== seat && Math.hypot(car.position.x - x, car.position.z - z) < 14) isFree = false;
    });
    return isFree;
}

/** A car that came mid-round and has not driven yet, for as long as the storm lasts: it is paid
 *  nothing. `seenAt` is when its page showed the storm, 0 while it loads. `isShowing` is the page's own
 *  word that its picture comes now: it only stops the room from moving the car. */
export const LateTrait = defineTrait("lateCar", { cameAt: 0, seenAt: 0, isShowing: false }, { reach: Reach.Authority });
const lateCars = createQuery(LateTrait, CarTrait, StandingTrait);
/** Seconds a page may load before its car is left where it stands. */
const loadsFor = 90;

/** Whether a car came into the storm that began at `startedAt` and nobody has
 *  driven it yet: it is paid nothing, and takes no paid place from anybody. */
export function isUnattended(entity: Entity, startedAt: number) {
    const late = entity.get(LateTrait);
    //  A page that showed the count stands on the line like everybody.
    return !!late && (late.seenAt === 0 || late.seenAt > startedAt);
}

const isDriven = (entity: Entity) => {
    const { throttle, steer, boost, drift, slamLeft, slamRight } = driving.inputs;
    return readInput(entity, throttle) !== 0 || readInput(entity, steer) !== 0 || [boost, drift, slamLeft, slamRight].some((each) => readInput(entity, each));
};

/** Keeps a car whose page still loads in the storm's chase, so its player's first picture has the
 *  storm ahead. From that picture on the room never moves it: its player drives. */
function placeLate(step: AuthoritativeStep) {
    const now = readGameSeconds(step);
    const round = findRound(step.world)?.get(RoundTrait);
    const isStorm = round?.phase === RoundPhase.Storm;
    //  A page that opens a quick match loads while its count runs already.
    const isComing = round?.phase === RoundPhase.Ready && isRoomKind(step.world, quick);
    for (const command of readCommands(step, cars.commands.pageShows)) {
        const [car] = readControlled(step.world, command.player, CarTrait);
        if (car?.has(LateTrait)) setTrait(step, car, LateTrait, { isShowing: true });
        command.accept();
    }
    const waiting: { entity: Entity; seat: number; cameAt: number; seenAt: number; isShowing: boolean }[] = [];
    readEach(step.world, lateCars, ([late, , { seat }], entity) => {
        waiting.push({ entity, seat, cameAt: late.cameAt, seenAt: late.seenAt, isShowing: late.isShowing });
    });
    for (const { entity, seat, cameAt, seenAt, isShowing } of waiting) {
        const player = readPlayers(step.world).find((each) => readControlled(step.world, each, CarTrait)[0] === entity);
        const isLoaded = !!player && isPageLoaded(step, player);
        if ((!isStorm && !isComing) || isDriven(entity)) {
            removeTrait(step, entity, LateTrait);
            continue;
        }
        if (isLoaded && seenAt === 0) setTrait(step, entity, LateTrait, { seenAt: now });
        if (!isStorm || isLoaded || isShowing || now - cameAt > loadsFor) continue;
        const clock = now - round.startedAt;
        //  Whoever drives off with the storm was here for its count.
        if (clock <= 3) continue;
        const { position, yaw } = entity.get(CarTrait)!;
        if (readStay(round.seed, clock, position.x, position.z) >= Math.min(movesBefore, stormSeconds - clock)) {
            const faces = readYawTo(round.seed, clock, position.x, position.z);
            if (Math.abs(Math.sin((faces - yaw) / 2)) > 0.1) setCarFromRoom(step, entity, { yaw: faces });
            continue;
        }
        resetCar(step, entity, readArrival(step.world, seat, now));
    }
}

/** The first paint no car on the land wears, or with none left the first that a computer driver has:
 *  one of them goes in this same step, and its paint is the newcomer's then (bots.ts, partPaints). */
function readFreePaint(world: World, first: number) {
    const worn = new Set<number>();
    const kept = new Set<number>();
    readEach(world, allCars, ([, { paint, isPerson }]) => {
        worn.add(paint);
        if (isPerson) kept.add(paint);
    });
    for (const taken of [worn, kept]) for (let paint = first; paint < paints.length; paint++) if (!taken.has(paint)) return paint;
    return 0;
}

/** One car for each player, driven by the player's page. */
export const cars = definePlugin(() => ({
    name: "cars",
    commands: {
        /** The page's first picture comes now, from where its car stands. */
        pageShows: defineCommand({}, { refusals: [] }),
    },
    onPlayerJoin: ({ step, player }) => {
        const seat = readFreeSeat(step.world);
        //  By what fills the seat, never by a name a person may have too.
        const isDriver = readTrait(player, PlayerTrait)?.role === Role.Bot;
        const car = spawnCar(step, readArrival(step.world, seat, readGameSeconds(step)), {
            seat,
            name: readPlayerName(player),
            //  The first two paints wait for people.
            paint: readFreePaint(step.world, isDriver ? 2 : 0),
            //  A mix along the line, until its driver says which.
            body: seat % bodyItems.length,
            isPerson: !isDriver,
        });
        takeWheel(step, player, car);
        const isStorm = findRound(step.world)?.get(RoundTrait)?.phase === RoundPhase.Storm;
        if (!isDriver && (isStorm || isRoomKind(step.world, quick)))
            addTrait(step, car, LateTrait, { cameAt: readGameSeconds(step) });
    },
    onPlayerLeave: ({ step, player }) => {
        for (const car of readControlled(step.world, player, CarTrait))
            destroy(step, car);
    },
    systems: [
        defineSystem({ name: "placeLate", phase: Phase.Rules, answers: ["pageShows"], run: placeLate }),
        defineSystem({
            name: "drive",
            phase: Phase.Physics,
            before: [core.systems.physics],
            predicted: true,
            run: driveCars,
        }),
    ],
}));
