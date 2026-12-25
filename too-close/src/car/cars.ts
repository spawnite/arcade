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
    type JoinStep,
    type PlayerEntity,
    type PredictedEntity,
    type PredictedStep,
    type World,
} from "@spawnite/engine/core";
import {
    canDriveIn,
    findRound,
    Line,
    isMatchOn,
    isRoyale,
    readFreeSeat,
    readSlot,
    readStormEnd,
    RoundPhase,
    StandingTrait,
    readRound,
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
import { CarMode, type CarState, type Controls, restControls, stepCar } from "./drive";
import { readLandRound, readStanding } from "./gone";
import { driving } from "./inputs";
import { bodyItems, paintItems as paints } from "./items";
import { meetLand } from "./walls";
import { isQueueRoom } from "../room";
import { makeTrail, readTrail } from "../royale/fire";
import { findNearest, readStorms, type StormMoment, type StormPlan } from "../storm/path";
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

/** What a computer driver does with a person's truck while that person's page loads (royale/loading.ts). The room alone
 *  writes it, since what a page sends for its own truck is that page's. */
export const AutoTrait = defineTrait("autoControls", { ...restControls }, { reach: Reach.Owner });

/** What a computer driver holds in the step of the game second `at`, and what it wants in the one after: as a key does, it
 *  takes a step to get to the truck. */
export interface Wheel {
    at: number;
    holds: Controls;
    wants: Controls;
}
/** The wheels of the computer drivers' trucks, on the room alone: as keys, a full field's would be written, kept and read
 *  back every step. */
const wheelsIn = new WeakMap<World, Map<Entity, Wheel>>();
export function readWheels(world: World) {
    const wheels = wheelsIn.get(world) ?? new Map<Entity, Wheel>();
    wheelsIn.set(world, wheels);
    return wheels;
}

/** Whether a computer driver was at that wheel a moment ago. */
export const isAtWheel = (wheel: Wheel | undefined, now: number) => !!wheel && now - wheel.at < 0.1;

function readControls(entity: PredictedEntity, wheel: Wheel | undefined) {
    if (wheel) {
        Object.assign(controls, wheel.holds);
        return;
    }
    const auto = entity.get(AutoTrait);
    if (auto) {
        Object.assign(controls, auto);
        return;
    }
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
    if (!round || round.phase === RoundPhase.Ready || round.phase === RoundPhase.Warm) return -1;
    return Math.max(0, now - round.startedAt);
}

const noStorms: StormPlan = { seed: 1, storms: [] };

const trail = makeTrail();

function driveCars(step: PredictedStep) {
    const now = readGameSeconds(step);
    const round = readRound(findRound(step.world));
    const plain = {
        now,
        plan: round ?? noStorms,
        stormSeconds: readStormClock(round, now),
        isHeld: !canDriveIn(round?.phase),
    };
    const wheels = readWheels(step.world);
    const burning = isMatchOn(round) && readTrail(round!, plain.stormSeconds, trail).count > 0 ? { ...plain, trail } : undefined;
    step.updateEachPredicted(drivenCars, ([car], entity) => {
        const wheel = wheels.get(entity);
        readControls(entity, wheel?.at === now ? wheel : undefined);
        stepCar(car as CarState, controls, burning ?? plain, step.deltaSeconds);
    });
    //  Every car as it stands after its step. Another car reaches a page a
    //  moment late, so it is carried on along its way to this tick. On the
    //  room that moment is nothing.
    let count = 0;
    readEach(step.world, allCars, ([car, { isOut }], entity) => {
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
        body.isThrown = car.tumbleTurns !== 0;
        body.isGhost = isOut;
    });
    partBodies(bodies, count, step.deltaSeconds);
    const land = readLandRound(round, now);
    const standing = round && land ? readStanding(step, land, round, readStormEnd(round)) : undefined;
    step.updateEachPredicted(drivenCars, ([car, transform], entity) => {
        const body = bodies[owners.indexOf(entity)];
        if (body && standing) {
            const wheel = wheels.get(entity);
            const isOnGas = car.isBoosting || (wheel?.at === now ? wheel.holds.throttle : readInput(entity, driving.inputs.throttle)) !== 0;
            const met = meetLand(body, standing, step.deltaSeconds, car.held, car.steer, isOnGas);
            if (met.held !== car.held) car.held = met.held;
            if (met.isMoved) {
                car.velocity.x = body.vx;
                car.velocity.z = body.vz;
                car.yaw = body.yaw;
            }
        }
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

/** How far off its storm a car stands that comes in, metres: near enough to
 *  see what it does, and clear of its wind. */
const arrivesFrom = 82;
const arrivesTo = 126;
/** How far ahead a place is chosen by the storm's own path, seconds: for the
 *  half of it a page that loads finds the storm there, and then drives. */
const arrivesFor = 9;
const everySeconds = 0.5;
/** A car that waits is moved once its place is good for less than this. */
const movesBefore = 3;

const passing: StormMoment[] = [];

/** Seconds from `clock` on that the storm nearest to a place stays in reach of it. */
function readStay(plan: StormPlan, clock: number, x: number, z: number) {
    for (let ahead = 0; ahead <= arrivesFor; ahead += everySeconds) {
        const storm = readStorms(plan, clock + ahead, passing)[findNearest(passing, x, z)]!;
        const far = Math.hypot(storm.x - x, storm.z - z);
        if (far < arrivesFrom || far > arrivesTo) return ahead;
    }
    return arrivesFor;
}

/** The yaw that points a car at the storm nearest to it. */
function readYawTo(plan: StormPlan, clock: number, x: number, z: number) {
    const storm = readStorms(plan, clock, passing)[findNearest(passing, x, z)]!;
    return Math.atan2(x - storm.x, z - storm.z);
}

/** The storm that is up with the fewest cars on it, but for the car that asks. */
function findEmptiest(world: World, seat: number, storms: readonly StormMoment[]) {
    const on = storms.map(({ isUp }) => (isUp ? 0 : Infinity));
    readEach(world, allCars, ([, standing]) => {
        if (standing.seat !== seat && standing.storm < on.length) on[standing.storm]!++;
    });
    return on.indexOf(Math.min(...on));
}

/** Where a car comes in: its slot on the road before the storm, or in the
 *  chase once it is up, beside the way of the storm with the fewest cars, or of its own, and with its nose to it. */
export function readArrival(world: World, seat: number, now: number, own?: number) {
    const round = readRound(findRound(world));
    const clock = readStormClock(round, now);
    if (!round || clock < 3) return readSlot(seat);
    readStorms(round, clock, passing);
    const { x: stormX, z: stormZ } = passing[own ?? findEmptiest(world, seat, passing)]!;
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
                (isClear(world, seat, x, z) ? 100 : 0) + readStay(round, clock, x, z) + (isOpenAhead(x, z, yaw) ? 4 : 0);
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
    const round = readRound(findRound(step.world));
    const isStorm = round?.phase === RoundPhase.Storm;
    //  A page can still load while a match fills, or while the count runs already.
    const isComing = round?.phase === RoundPhase.Warm || (round?.phase === RoundPhase.Ready && (round.line === Line.Off || isQueueRoom(step.world)));
    for (const command of readCommands(step, cars.commands.pageShows)) {
        const [car] = readControlled(step.world, command.player, CarTrait);
        if (car?.has(LateTrait)) setTrait(step, car, LateTrait, { isShowing: true });
        command.accept();
    }
    const waiting: { entity: Entity; seat: number; storm: number | undefined; cameAt: number; seenAt: number; isShowing: boolean }[] = [];
    readEach(step.world, lateCars, ([late, , { seat, storm }], entity) => {
        waiting.push({ entity, seat, storm: isRoyale(round) ? storm : undefined, cameAt: late.cameAt, seenAt: late.seenAt, isShowing: late.isShowing });
    });
    for (const { entity, seat, storm, cameAt, seenAt, isShowing } of waiting) {
        const player = readPlayers(step.world).find((each) => readControlled(step.world, each, CarTrait)[0] === entity);
        const isLoaded = !!player && isPageLoaded(step, player);
        //  In a match the page's word that its picture comes stands until it is loaded, or a computer driver would take the
        //  wheel again from whoever holds a key by then.
        if ((!isStorm && !isComing) || (isDriven(entity) && (isLoaded || !isMatchOn(round)))) {
            removeTrait(step, entity, LateTrait);
            continue;
        }
        if (isLoaded && seenAt === 0) setTrait(step, entity, LateTrait, { seenAt: now, ...(isMatchOn(round) ? { isShowing: false } : {}) });
        //  In a match a computer driver has the wheel until then.
        if (!isStorm || isMatchOn(round) || isLoaded || isShowing || now - cameAt > loadsFor) continue;
        const clock = now - round.startedAt;
        //  Whoever drives off with the storm was here for its count.
        if (clock <= 3) continue;
        const { position, yaw } = entity.get(CarTrait)!;
        if (readStay(round, clock, position.x, position.z) >= Math.min(movesBefore, readStormEnd(round) - clock)) {
            const faces = readYawTo(round, clock, position.x, position.z);
            if (Math.abs(Math.sin((faces - yaw) / 2)) > 0.1) setCarFromRoom(step, entity, { yaw: faces });
            continue;
        }
        resetCar(step, entity, readArrival(step.world, seat, now, storm));
    }
}

/** As a match's count or its storm starts: whoever's page still loads comes into it as a latecomer does. */
export function markLoading(step: AuthoritativeStep) {
    for (const player of readPlayers(step.world)) {
        if (isPageLoaded(step, player)) continue;
        const [car] = readControlled(step.world, player, CarTrait);
        if (car && !car.has(LateTrait)) addTrait(step, car, LateTrait, { cameAt: readGameSeconds(step) });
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

function giveCar(step: AuthoritativeStep | JoinStep, player: PlayerEntity) {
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
    const isBegun = readRound(findRound(step.world))?.line === Line.Off;
    if (!isDriver && (isBegun || isQueueRoom(step.world)))
        addTrait(step, car, LateTrait, { cameAt: readGameSeconds(step) });
}

/** Gives a car to a person without one: who came in the step a match ended was left to its trucks. */
function seatLeftOver(step: AuthoritativeStep) {
    if (isMatchOn(readRound(findRound(step.world)))) return;
    for (const player of readPlayers(step.world))
        if (readTrait(player, PlayerTrait)?.role !== Role.Bot && !readControlled(step.world, player, CarTrait)[0]) giveCar(step, player);
}

/** One car for each player, driven by the player's page. */
export const cars = definePlugin(() => ({
    name: "cars",
    commands: {
        /** The page's first picture comes now, from where its car stands. */
        pageShows: defineCommand({}, { refusals: [] }),
    },
    onPlayerJoin: ({ step, player }) => {
        //  A match has its own trucks, and says who drives them (royale/seats.ts).
        if (!isMatchOn(readRound(findRound(step.world)))) giveCar(step, player);
    },
    onPlayerLeave: ({ step, player }) => {
        if (isMatchOn(readRound(findRound(step.world)))) return;
        for (const car of readControlled(step.world, player, CarTrait))
            destroy(step, car);
    },
    systems: [
        defineSystem({ name: "seatLeftOver", phase: Phase.Rules, run: seatLeftOver }),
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
