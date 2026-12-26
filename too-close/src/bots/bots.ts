import {
    addBotPlayer,
    definePlugin,
    defineSystem,
    defineTrait,
    destroy,
    kick,
    Phase,
    Reach,
    readControlled,
    readEach,
    readGameSeconds,
    readPlayers,
    readTrait,
    PlayerTrait,
    Role,
    addTrait,
    removeTrait,
    setTrait,
    updateEach,
    With,
    createQuery,
    type AuthoritativeStep,
    type Entity,
    type PlayerEntity,
    type World,
} from "@spawnite/engine/core";
import { allCars, CarTrait, resetCar, tapHorn } from "../car/car";
import { AutoTrait, isAtWheel, readWheels } from "../car/cars";
import { CarMode, type CarState, type Controls, restControls, windRadius } from "../car/drive";
import { readHeavies, readLandRound } from "../car/gone";
import { mostPlayers } from "../room";
import { paintItems as paints } from "../car/items";
import {
    findRound,
    isFilling,
    isMatchOn,
    isRoyale,
    Line,
    readPaid,
    readSlot,
    readStormEnd,
    RoundPhase,
    StandingTrait,
    readRound,
} from "../round/roundRecord";
import { roam } from "./roam";
import { names, pickChase, readTemper, restMind, setLuck, think, type Mind, type SeenCar } from "./think";
import { steerClear } from "./steerClear";
import { royale } from "../royale/numbers";
import { TruckTrait } from "../royale/seats";
import { makeTrail, readClearOf, readTrail } from "../royale/fire";
import { findNearest, readStorms, type StormMoment } from "../storm/path";

/** Cars in a round: computer drivers fill the empty seats, and the start
 *  line holds people alone until somebody presses Start. */
export const carsInAll = 8;

/** What a computer driver keeps between ticks, on the room alone. */
export const DriverTrait = defineTrait(
    "computerDriver",
    { ...restMind },
    { reach: Reach.Authority },
);
const drivers = createQuery(DriverTrait);

const storms: StormMoment[] = [];

/** When a person came, on the room alone. */
const CameTrait = defineTrait("cameIn", { at: 0 }, { reach: Reach.Authority });

/** A computer driver as the rule for giving way sees it. */
export interface Yielder {
    seat: number;
    points: number;
    /** Holds a storm's reading, or leads the board. */
    isFirst: boolean;
    /** Metres to the nearest person who has it in the picture, Infinity where nobody has. */
    far: number;
}

/** Metres within which a person would see a car go. */
export const seenWithin = 60;
/** Right behind a car this far off, metres, is behind its camera too. */
const behindFrom = 14;
/** Straight back is within 35 degrees, and straight on within 28. */
const [isBack, isOn] = [0.82, 0.88];

interface SeeingCar extends Readonly<Pick<CarState, "yaw" | "mode">> {
    position: Readonly<Record<"x" | "z", number>>;
    velocity: Readonly<Record<"x" | "z", number>>;
}

/** Whether a place is out of a driver's picture: far off, or right behind the camera of a car that drives straight
 *  on. In a slide or up in the wind the camera swings. A look back by the mouse is not known here. */
export function isUnseen({ position, velocity, yaw, mode }: SeeingCar, x: number, z: number) {
    const [dx, dz] = [x - position.x, z - position.z];
    const away = Math.hypot(dx, dz);
    if (away > seenWithin) return true;
    const [backX, backZ] = [Math.sin(yaw), Math.cos(yaw)];
    const pace = Math.hypot(velocity.x, velocity.z);
    const isSteady = mode === CarMode.Ground && (pace < 5 || -(velocity.x * backX + velocity.z * backZ) > pace * isOn);
    return isSteady && away > behindFrom && dx * backX + dz * backZ > away * isBack;
}

/** Seconds a storm keeps the driver whose place a newcomer takes, while a person sees every one of them. */
export const staysFor = 15;

/** The driver that gives its place to a person: one that nobody sees,
 *  and of those the one with the least to lose, whose row is the lowest. With
 *  all of them in somebody's picture nobody goes, until one `must`: then the farthest. The
 *  closest car of a storm and the board's first go only where there is no other. */
export function pickYielder<T extends Yielder>(drivers: readonly T[], must: boolean) {
    const unseen = drivers.filter(({ far, isFirst }) => far > seenWithin && (must || !isFirst || drivers.length === 1));
    if (unseen.length > 0) return unseen.sort((a, b) => Number(a.isFirst) - Number(b.isFirst) || a.points - b.points)[0];
    return must ? [...drivers].sort((a, b) => Number(a.isFirst) - Number(b.isFirst) || b.far - a.far)[0] : undefined;
}

/** A driver told to go is here until the step ends, and counts no more. */
const isStaying = (player: PlayerEntity) => readTrait(player, PlayerTrait)?.role !== Role.Bot || !!readTrait(player, DriverTrait);

/** The seats that count. */
const countHere = (step: AuthoritativeStep) => readPlayers(step.world).filter(isStaying).length;

type Driver = Yielder & { bot: Entity; name: string; paint: number };

/** The computer drivers here, as the rule for giving way sees them. */
function readDrivers(step: AuthoritativeStep, isStorm: boolean, leaders: readonly number[]) {
    let most = 0;
    readEach(step.world, allCars, ([, { points }]) => {
        most = Math.max(most, points);
    });
    const all: Driver[] = [];
    readEach(step.world, drivers, (_, bot) => {
        const standing = readControlled(step.world, bot, CarTrait)[0]?.get(StandingTrait);
        if (!standing) return;
        const { seat, points, name, paint } = standing;
        all.push({ bot, name, paint, seat, points, isFirst: isStorm && (leaders.includes(seat) || (points > 0 && points === most)), far: readFar(step, bot) });
    });
    return all;
}

/** Tells a driver to go: its car is off the land as the step ends. On the line it is off at once, before it can push
 *  whoever takes its slot. */
function sendOff(step: AuthoritativeStep, driver: Driver | undefined, isLined: boolean) {
    if (!driver) return;
    if (isLined) for (const car of readControlled(step.world, driver.bot, CarTrait)) destroy(step, car);
    removeTrait(step, driver.bot, DriverTrait);
    kick(step, driver.bot, { message: "A driver took the seat." });
}

/** Makes room for everybody who joined over the most cars, in the step they joined in. The final board
 *  gives up its lowest driver and never its winner, who stays at worst as a thirteenth. */
function makeRoom(step: AuthoritativeStep, phase: string, leaders: readonly number[], winner: number, isLined: boolean) {
    for (let over = countHere(step) - mostPlayers; over > 0; over--) {
        const all = readDrivers(step, phase === RoundPhase.Storm, leaders);
        sendOff(step, phase === RoundPhase.Over ? all.filter(({ seat }) => seat !== winner).sort((a, b) => a.points - b.points)[0] : pickYielder(all, true), isLined);
    }
    partPaints(step);
    if (isLined) partSlots(step);
}

/** The road has twelve slots before the storm. Whoever came in this step while the cars that go still held them all
 *  stands beyond, and takes the free one nearest the middle. */
function partSlots(step: AuthoritativeStep) {
    const now = readGameSeconds(step);
    const standingOf = (player: PlayerEntity) => readControlled(step.world, player, StandingTrait)[0];
    const staying = readPlayers(step.world).filter(isStaying);
    const held = new Set(staying.map((player) => standingOf(player)?.get(StandingTrait)?.seat));
    for (const player of staying) {
        const car = standingOf(player);
        if (readTrait(player, CameTrait)?.at !== now || !car || car.get(StandingTrait)!.seat < mostPlayers) continue;
        let seat = 0;
        while (held.has(seat)) seat++;
        if (seat >= mostPlayers) return;
        held.add(seat);
        resetCar(step, car, readSlot(seat));
        setTrait(step, car, StandingTrait, { seat });
    }
}

/** A newcomer to a full field came in the paint of a driver. Where another car went, that one's paint is
 *  the newcomer's. */
function partPaints(step: AuthoritativeStep) {
    let worn = 0;
    let isShared = false;
    readEach(step.world, allCars, ([, { paint }]) => {
        isShared ||= (worn & (1 << paint)) !== 0;
        worn |= 1 << paint;
    });
    if (!isShared) return;
    const kept = new Set(readDrivers(step, false, []).map(({ paint }) => paint));
    const people: { car: Entity; paint: number }[] = [];
    readEach(step.world, allCars, ([, { isPerson, paint }], car) => {
        if (isPerson) people.push({ car, paint });
    });
    const taken = new Set([...kept, ...people.map(({ paint }) => paint)]);
    for (const { car, paint } of people) {
        if (!kept.has(paint)) continue;
        const free = paints.findIndex((_, each) => !taken.has(each));
        if (free < 0) return;
        taken.add(free);
        setTrait(step, car, StandingTrait, { paint: free });
    }
}

function fillSeats(step: AuthoritativeStep) {
    //  A match has its own trucks, and says who drives them (royale/seats.ts).
    if (isMatchOn(readRound(findRound(step.world)))) return;
    const { line, hasDrivers, phase, phaseAt, paid, winner } = readRound(findRound(step.world)) ?? { line: Line.Waiting, hasDrivers: false, phase: RoundPhase.Ready, phaseAt: 0, paid: [], winner: -1 };
    const leaders = paid.map(({ seats: [first = -1] }) => first);
    //  The cars still stand on the line in the storm's first step too: whoever came in it came before the storm.
    const isLined = phase === RoundPhase.Ready || (phase === RoundPhase.Storm && phaseAt === readGameSeconds(step));
    makeRoom(step, phase, leaders, winner, isLined);
    //  The final board keeps whom it lists.
    if (phase === RoundPhase.Over) return;
    const wanted = line === Line.Waiting || !hasDrivers ? 0 : carsInAll;
    const here = countHere(step);
    if (here === wanted) return;
    const all = readDrivers(step, phase === RoundPhase.Storm, leaders);
    if (here < wanted) {
        const taken = new Set(all.map(({ name }) => name));
        const name = names.find((each) => !taken.has(each)) ?? "Wren";
        const bot = addBotPlayer(step, { name });
        if (!bot) return;
        const order = names.indexOf(name);
        addTrait(step, bot, DriverTrait, {
            ...readTemper(order),
            lane: order,
        });
    } else if (all.length > 0) {
        //  Only a storm has somebody to see a car go.
        const isKept = phase === RoundPhase.Storm && wanted > 0;
        sendOff(step, pickYielder(all, !isKept || here - wanted > countNew(step)), isLined);
    }
}

/** People who came a moment ago: for each of them one driver may still stay. */
function countNew(step: AuthoritativeStep) {
    const now = readGameSeconds(step);
    return readPlayers(step.world).filter((player) => now - (readTrait(player, CameTrait)?.at ?? -Infinity) < staysFor).length;
}

/** Metres from a driver's car to the nearest person who has it in the picture. */
function readFar(step: AuthoritativeStep, bot: Entity) {
    const at = readControlled(step.world, bot, CarTrait)[0]?.get(CarTrait)?.position;
    let far = Infinity;
    readEach(step.world, allCars, ([car, { isPerson }]) => {
        if (at && isPerson && !isUnseen(car, at.x, at.z)) far = Math.min(far, Math.hypot(car.position.x - at.x, car.position.z - at.z));
    });
    return far;
}

/** A truck as the step's rule reads it once for all drivers. */
interface Driven extends SeenCar {
    yawRate: number;
    modeAt: number;
    boost: number;
}
const seen: Driven[] = [];
const trail = makeTrail();

/** Over this many trucks a driver thinks in every second step only, one half in one and the other in the next, and in
 *  between it holds the wheel and the gas as they are. */
const thinksAlways = mostPlayers;
/** The truck of each driver of a full field that thinks in turn. */
const trucksIn = new WeakMap<World, Map<Entity, { truck: Entity; lane: number }>>();
/** The drivers with no record handed: a pass over their minds copies and compares all of them in every step. */
const everyDriver = createQuery(With(DriverTrait));
const mindKeys = Object.keys(restMind) as (keyof Mind)[];

/** Sends drivers from a storm with many cars after it to one with few, each as it makes up its mind. */
function shareOut(step: AuthoritativeStep, round: Parameters<typeof readPaid>[0], now: number) {
    const meOf = (bot: Entity) => {
        const seat = readControlled(step.world, bot, StandingTrait)[0]?.get(StandingTrait)?.seat;
        return seen.find((each) => each.seat === seat);
    };
    readEach(step.world, drivers, ([{ chases }], bot) => {
        const me = meOf(bot);
        if (me && me.storm !== -1) me.storm = chases;
    });
    const after = storms.map((_, storm) => seen.filter((each) => each.storm === storm).length);
    updateEach(step, drivers, ([mind], bot) => {
        const me = meOf(bot);
        if (!me || me.storm === -1 || (storms[mind.chases]?.isUp && (now < mind.thinkAt || me.mode !== CarMode.Ground))) return;
        const next = pickChase(mind.chases, readPaid(round, mind.chases).includes(me.seat), after, storms, findNearest(storms, me.x, me.z));
        after[mind.chases]!--;
        after[next]!++;
        mind.chases = me.storm = next;
    });
}

/** The cars a driver of this storm reckons with: those after it, and any that is in its wind. */
const pickCompany = (storm: number) =>
    seen.filter((each) => each.storm === storm || Math.hypot(each.x - storms[storm]!.x, each.z - storms[storm]!.z) < windRadius);

/** A computer driver turns the wheel in the steps a person's key is sent in. */
const asKey = (value: number) => Math.round(value * 127) / 127;

type DrivingRound = Pick<NonNullable<ReturnType<typeof readRound>>, "mode" | "phase" | "leg">;
/** Eight extra meters let a driver steering straight at the tornado qualify on 12 of 24 starts, up from none. */
const openingGap = 8;

/** A person can reclaim the truck and its points even after the room stops holding the seat. */
export const readOpeningGap = (round: DrivingRound, isPerson: boolean) =>
    !isPerson && isRoyale(round) && round.phase === RoundPhase.Storm && round.leg === 0 ? openingGap : 0;

function driveBots(step: AuthoritativeStep) {
    const now = readGameSeconds(step);
    const round = readRound(findRound(step.world));
    if (!round) return;
    const isStorm = round.phase === RoundPhase.Storm;
    readStorms(round, Math.max(0, now - round.startedAt), storms);
    setLuck(round.seed);
    seen.length = 0;
    let hunted = -1;
    readEach(step.world, allCars, ([car, standing]) => {
        //  For a test alone: every driver goes for the car of this name.
        if (import.meta.env?.DEV && standing.name === "Target") hunted = standing.seat;
        seen.push({
            x: car.position.x,
            z: car.position.z,
            vx: car.velocity.x,
            vz: car.velocity.z,
            yaw: car.yaw,
            mode: car.mode,
            seat: standing.seat,
            slamAt: car.slamAt,
            slamSide: car.slamSide,
            shovedAt: car.shovedAt,
            shovedBy: car.shovedBy,
            //  Out of a match, it takes nobody's place.
            storm: standing.isOut ? -1 : standing.storm,
            points: standing.points,
            isPerson: standing.isPerson,
            yawRate: car.yawRate,
            modeAt: car.modeAt,
            boost: car.boost,
        });
    });
    const isFull = seen.length > thinksAlways;
    const turn = Math.round(now * 60);
    const wheels = readWheels(step.world);
    const trucks = trucksIn.get(step.world) ?? new Map<Entity, { truck: Entity; lane: number }>();
    trucksIn.set(step.world, trucks);
    const isMatch = isRoyale(round);
    const land = readLandRound(round, now);
    const isStanding = readHeavies(round, land, readStormEnd(round));
    if (isMatch) readTrail(round, now - round.startedAt, trail);
    //  In a match by their own storms nobody goes to another's.
    const isBound = isMatch && royale.pays === "own";
    if (storms.length > 1 && !isBound) shareOut(step, round, now);
    const companies: (SeenCar[] | undefined)[] = [];
    const readCompany = (storm: number) => (companies[storm] ??= pickCompany(storm));
    const honking: Entity[] = [];
    readEach(step.world, everyDriver, (_, bot) => {
        const own = trucks.get(bot);
        const wheel = isFull && own && (turn + own.lane) % 2 !== 0 ? wheels.get(own.truck) : undefined;
        if (wheel) {
            wheel.holds = wheel.wants;
            wheel.at = now;
            return;
        }
        const [entity] = readControlled(step.world, bot, StandingTrait);
        const standing = entity?.get(StandingTrait);
        const seat = standing?.seat ?? -1;
        const me = seen.find((each) => each.seat === seat);
        if (!me) return;
        const car = { position: me, velocity: { x: me.vx, z: me.vz }, yaw: me.yaw, yawRate: me.yawRate, mode: me.mode, modeAt: me.modeAt, boost: me.boost };
        const kept = bot.get(DriverTrait);
        if (!kept) return;
        const mind = { ...kept };
        if (isBound && standing) mind.chases = standing.storm;
        //  The next round, or a list that got shorter, has no such storm.
        if (!storms[mind.chases]) mind.chases = 0;
        if (hunted >= 0 && mind.lane < 4) Object.assign(mind, { rival: hunted, side: mind.lane % 2 ? 1 : -1, nextSlamAt: Math.min(mind.nextSlamAt, now + 1.5) });
        const isPerson = readTrait(bot, PlayerTrait)?.role !== Role.Bot;
        const write = (wanted: Controls) => {
            if (mindKeys.some((key) => kept[key] !== mind[key])) setTrait(step, bot, DriverTrait, mind);
            const { throttle, steer, boost, drift, slamLeft, slamRight } = wanted;
            const next = { throttle: asKey(throttle), steer: asKey(steer), boost, drift, slamLeft, slamRight };
            if (!isPerson) {
                trucks.set(bot, { truck: entity!, lane: mind.lane });
                const last = wheels.get(entity!);
                wheels.set(entity!, { at: now, holds: last && isAtWheel(last, now) ? last.wants : restControls, wants: next });
            } else if (entity!.has(AutoTrait)) setTrait(step, entity!, AutoTrait, next);
            else addTrait(step, entity!, AutoTrait, next);
        };
        if (isFilling(round)) {
            const roaming = roam(mind, car, seat, seen, now);
            if (roaming.horn && !isPerson) honking.push(entity!);
            write(roaming);
            return;
        }
        const [leader = -1, ...alsoPaid] = readPaid(round, mind.chases);
        const company = storms.length > 1 ? readCompany(mind.chases) : seen;
        const clearOf = isMatch ? readClearOf(trail, mind.nerveNow) : 0;
        const steps = isFull && !isPerson ? 2 : 1;
        const gap = readOpeningGap(round, isPerson || !!entity?.get(TruckTrait)?.owner);
        const wanted = think(mind, car, seat, company, storms, leader, isStorm, now, alsoPaid, clearOf, steps, gap);
        write(steerClear(car, wanted, isStanding));
    });
    for (const entity of honking) tapHorn(step, entity);
}

export const bots = definePlugin(() => ({
    name: "bots",
    onPlayerJoin: ({ step, player }) => {
        if (readTrait(player, PlayerTrait)?.role !== Role.Bot) addTrait(step, player, CameTrait, { at: readGameSeconds(step) });
    },
    systems: [
        defineSystem({ name: "fillSeats", phase: Phase.Rules, run: fillSeats }),
        defineSystem({ name: "driveBots", phase: Phase.Input, run: driveBots }),
    ],
}));
