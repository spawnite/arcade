import { readPiece } from "./car/pieces";
import {
    readEach,
    readGameSeconds,
    readLocalPlayer,
    readControlled,
    type Entity,
    type World,
} from "@spawnite/engine/core";
import { Quaternion, Vector3 } from "three";
import { CarTrait, drawnCars } from "../car/car";
import { readStormClock } from "../car/cars";
import { type Body, halfWide, makeBody, out, partBodies, readDepth } from "../car/bodies";
import { stepBrakes, type Brakes } from "./car/brakes";
import { opens } from "./car/carShape";
import { car as carRules, CarMode, liftRadius, placeLifted, slam } from "../car/drive";
import { score } from "../round/leader";
import { findRound, isFilling, isRoyale, Line, readPace, readPaid, RoundPhase, StandingTrait, readRound, readStormEnd, stormSeconds } from "../round/roundRecord";
import { readWhole } from "../royale/rules";
import { makeNews, readNews } from "../storm/news";
import { loneStorm, makeStormMoment, readStorms, type StormMoment, type StormPlan } from "../storm/path";
import { readGone, readLandRound } from "../car/gone";
import { readHeight } from "../world/land";
import { stepContacts } from "./contacts";
import { readCheer, type Stand, winnerStage } from "./camera/winner";
import { arrange, readPlace, readPlaceAt, readShape } from "./lineUp";

//  What this frame draws: one clock, the storm at that clock, and every car
//  carried on from the last word of it to that clock.

export interface ShownCar {
    entity: Entity;
    seat: number;
    /** The storm it is on, by its place in the round's list. */
    storm: number;
    name: string;
    paint: number;
    body: number;
    /** What its driver straps to the roof (car/gear.ts), or nothing. */
    gear?: string | undefined;
    /** The sold truck it is drawn as (car/trucks), or nothing: `body` stays the free one. */
    shell?: string | undefined;
    /** The game second its horn last sounded, and seconds since. */
    honkedAt: number;
    honkAge: number;
    /** Its driver holds it still. */
    isHornHeld: boolean;
    isMine: boolean;
    /** Its driver's page still loads. */
    isLoading: boolean;
    /** Out of the match: its truck is burned, its lamps are dead. */
    isOut: boolean;
    position: Vector3;
    velocity: Vector3;
    rotation: Quaternion;
    yaw: number;
    yawRate: number;
    steer: number;
    speed: number;
    /** Sideways speed, metres a second, right positive. */
    slide: number;
    mode: number;
    modeAge: number;
    /** Whether the funnel threw it and it has not landed. */
    isTumbling: boolean;
    /** Whether a counter threw it and it is rolling right over. */
    isRolling: boolean;
    isBoosting: boolean;
    isDrifting: boolean;
    loose: number;
    boost: number;
    slamAge: number;
    slamSide: number;
    shovedAge: number;
    shovedBy: number;
    /** Which way the last hit tips it: 1 left, -1 right. */
    shovedSide: number;
    /** Seconds since this page first saw it struck: the word of a blow comes a
     *  fifth of a second late, and what is shown must begin at its beginning. */
    blowAge: number;
    /** Seconds since it struck another, and on which side: 1 its right. */
    struckAge: number;
    struckSide: number;
    /** Seconds since its body last met another's in ordinary driving, whose,
     *  how fast the two closed, and where: 1 its right, -1 its left, 0 an end. */
    contactAge: number;
    contactSeat: number;
    contactSpeed: number;
    contactSide: number;
    /** Seconds since it last ran into something on the land, the speed that cost it, metres a second, the way it went in,
     *  and whether that stood: a house or a silo, not a fence or a barn that went. */
    wallAge: number;
    wallSpeed: number;
    wallX: number;
    wallZ: number;
    isWall: boolean;
    /** Whether it is against one now, and its speed a few pictures ago. */
    isAtWall: boolean;
    wasX: number;
    wasZ: number;
    /** How far off its true place it is drawn, so that a blow meets. */
    joinedX: number;
    joinedZ: number;
    /** The same, before it is laid on, and where it is headed. */
    leadX: number;
    leadZ: number;
    aimX: number;
    aimZ: number;
    /** Points by the room's last word. */
    told: number;
    /** The part of its pace the room pays it now: 1 for the closest car. */
    share: number;
    /** Points as drawn: they run between the room's words. */
    points: number;
    wasPaid: boolean;
    /** Points won since it last began to be paid. */
    run: number;
    throws: number;
    /** 0 to 1: how far its roof instrument has opened: whole on the closest car,
     *  the one that gets the reading, and part of the way on the two behind it. */
    reading: number;
    /** Metres to the funnel's middle now. */
    distance: number;
    /** Springs of the body on its wheels. */
    pitch: number;
    roll: number;
    pitchRate: number;
    rollRate: number;
    lastSpeed: number;
    brakes: Brakes;
    wheelTurn: number;
    offset: Vector3;
    yawOffset: number;
    /** How it stood when its mode last changed, against how the new mode
     *  would have it: carried over, so no change shows as a snap. */
    carried: Quaternion;
    carriedAge: number;
    carriedFor: number;
    /** Seconds since the funnel's throw put it down. */
    landedAge: number;
    /** Metres it still hangs over the ground, and how fast it comes down: the
     *  room's word of a landing comes before the car as drawn is there. */
    above: number;
    falling: number;
    /** Metres a second it still rises by as the wind lets go of it. */
    rising: number;
    climb: number;
    /** Whether the throw that ends now was the funnel's. */
    isComingDown: boolean;
    wasAt: Vector3;
    seenFrame: number;
    isFresh: boolean;
}

export const shown = {
    frame: 0,
    clock: 0,
    delta: 1 / 60,
    /** Milliseconds a frame, eased. */
    frameMs: 16,
    stormClock: -1,
    seed: 1,
    phase: RoundPhase.Ready as string,
    phaseAge: 0,
    /** Whether the cars wait on the start line, between rounds. */
    isLined: false,
    /** Whether my page shows the lobby over a match that goes on: its menu has the left of the picture. */
    isBesideMenu: false,
    /** The seat that each storm pays the most, in the storms' order, and the one of my own storm. */
    leaders: [] as number[],
    leader: -1,
    winner: -1,
    /** The rows every storm of the round is worked out from. */
    plan: { seed: 1, storms: [loneStorm] } as StormPlan,
    /** The storm's clock as this round is over. */
    ends: stormSeconds,
    /** Which round's land this is, or -1 while it stands whole, that round's own clock, and what trucks broke in it. */
    landKey: -1,
    landClock: 0,
    gone: undefined as ReturnType<typeof readGone>,
    /** Whether the room plays the battle royale, from its lobby on. */
    isMatch: false,
    /** Whether the room is a public match's own, which nobody leaves for another before it is played. */
    isPublic: false,
    /** How often in this match the trucks have been given back what they lost. */
    whole: 0,
    storms: [] as StormMoment[],
    /** The storm the car the picture goes with is on, the first before there is one. */
    storm: makeStormMoment(),
    /** Its place in the list. */
    on: 0,
    /** What there is to tell of the storms now. */
    news: makeNews(),
    cars: [] as ShownCar[],
    /** The truck the picture goes with: my own, or the one I watch. */
    mine: undefined as ShownCar | undefined,
    /** My own, or nothing before I have one and once the match took it away. */
    own: undefined as ShownCar | undefined,
    /** The sold truck my own wears and is not drawn as yet, for its files and shaders are on their way. */
    coming: undefined as string | undefined,
    /** The seat I watch, or -1 while I drive (camera/watch.ts). */
    watched: -1,
    /** The closest car to each storm, in the storms' order, and to my own. */
    closests: [] as (ShownCar | undefined)[],
    closest: undefined as ShownCar | undefined,
};

/** How far a car's roof instrument stands open: whole on the closest, part of
 *  the way on the two paid behind it, so a place is seen on the car itself. */
const readOpen = (car: ShownCar, isStorm: boolean) =>
    !isStorm || car.mode === CarMode.Lifted || car.isTumbling ? 0 : shown.closests.includes(car) ? opens[0] : car.share >= 0.5 ? opens[1] : car.share > 0 ? opens[2] : 0;

/** Who the room says is closest, and the points that run for those it pays. */
export function stepPoints(seconds: number) {
    shown.closests.length = shown.leaders.length;
    for (const [storm, leader] of shown.leaders.entries()) shown.closests[storm] = shown.cars.find((car) => car.seat === leader && car.mode !== CarMode.Lifted && !car.isTumbling);
    shown.closest = shown.closests[shown.on];
    const isStorm = shown.phase === RoundPhase.Storm;
    for (const car of shown.cars) {
        car.reading += (readOpen(car, isStorm) - car.reading) * Math.min(1, seconds * 7);
        const { told } = car;
        const before = car.points;
        //  Counted up between two words of the room, and never past the last one: so it never falls either.
        const pace = readPace(car.distance) * car.share;
        const isRunning = isStorm && car.share > 0 && car.mode !== CarMode.Lifted && !car.isTumbling;
        car.points = isRunning ? Math.min(told, Math.max(before + seconds * pace, told - pace * 0.12)) : told;
        //  It counts on while the car is paid, and up through the places.
        const isPaid = isStorm && car.share > 0;
        if (isPaid && !car.wasPaid) car.run = 0;
        else if (isPaid) car.run += Math.max(0, car.points - before);
        car.wasPaid = isPaid;
    }
}

/** From the count to the storm's end: neither the lobby nor the final board. */
export const readIsDriving = () => !shown.isLined && shown.phase !== RoundPhase.Over;

/** How hard the storm is on a car, 0 to 1: next to nothing past 40 m, and
 *  whole at the ring, where a car is for seconds. */
export const readDread = (car: ShownCar) => {
    const near = 1 - Math.max(0, Math.min(1, (car.distance - liftRadius) / 24));
    return car.mode === CarMode.Ground ? near * near : 0;
};

/** The sky's one storm while a match fills, and how far off it stands, metres. */
const gathering: StormPlan = { seed: 1, storms: [loneStorm] };
const farOff = 6000;

const table = new Map<Entity, ShownCar>();
let tableOf: World | undefined;
/** Seconds this page has stood in the lobby: who is there before it is seen there does not drop in. */
let linedFor = 0;
/** Metres over its place that a friend's truck comes in. */
const dropsFrom = 2.6;

function makeShown(entity: Entity): ShownCar {
    return {
        entity,
        seat: 0,
        storm: 0,
        name: "",
        paint: 0,
        body: 0,
        honkedAt: -10,
        honkAge: 99,
        isHornHeld: false,
        isMine: false,
        isLoading: false,
        isOut: false,
        position: new Vector3(),
        velocity: new Vector3(),
        rotation: new Quaternion(),
        yaw: 0,
        yawRate: 0,
        steer: 0,
        speed: 0,
        slide: 0,
        mode: 0,
        modeAge: 0,
        isTumbling: false,
        isRolling: false,
        isBoosting: false,
        isDrifting: false,
        loose: 0,
        boost: 1,
        slamAge: 99,
        slamSide: 0,
        shovedAge: 99,
        shovedBy: -1,
        shovedSide: 1,
        blowAge: 99,
        struckAge: 9,
        struckSide: 1,
        contactAge: 99,
        wallAge: 99,
        wallSpeed: 0,
        wallX: 0,
        wallZ: 0,
        isWall: false,
        isAtWall: false,
        wasX: 0,
        wasZ: 0,
        contactSeat: -1,
        contactSpeed: 0,
        contactSide: 0,
        joinedX: 0,
        joinedZ: 0,
        leadX: 0,
        leadZ: 0,
        aimX: 0,
        aimZ: 0,
        told: 0,
        share: 0,
        points: 0,
        run: 0,
        wasPaid: false,
        throws: 0,
        reading: 0,
        distance: 999,
        pitch: 0,
        roll: 0,
        pitchRate: 0,
        rollRate: 0,
        lastSpeed: 0,
        brakes: { slowing: 0, isBraking: false, held: 0 },
        wheelTurn: 0,
        offset: new Vector3(),
        yawOffset: 0,
        carried: new Quaternion(),
        carriedAge: 9,
        carriedFor: 1,
        landedAge: 99,
        above: 0,
        falling: 0,
        rising: 0,
        climb: 0,
        isComingDown: false,
        wasAt: new Vector3(),
        seenFrame: 0,
        isFresh: true,
    };
}

const wanted = new Vector3();
const lastPose = new Quaternion();
const level = new Quaternion();
const mid = new Quaternion();
const forward = new Vector3();
const right = new Vector3();
const up = new Vector3(0, 1, 0);
const xAxis = new Vector3(1, 0, 0);
const zAxis = new Vector3(0, 0, 1);
const turnA = new Quaternion();
const turnB = new Quaternion();
const turnRound = (angle: number) =>
    angle - Math.PI * 2 * Math.round(angle / (Math.PI * 2));
const smooth = (value: number) => {
    const share = Math.min(1, Math.max(0, value));
    return share * share * (3 - 2 * share);
};

export function stepShown(world: World, delta: number) {
    const seconds = Math.min(delta, 0.1);
    shown.frame++;
    shown.delta = seconds;
    shown.frameMs += (delta * 1000 - shown.frameMs) * 0.05;
    const target = readGameSeconds(world);
    shown.clock += seconds;
    const behind = target - shown.clock;
    if (Math.abs(behind) > 0.25) shown.clock = target;
    else shown.clock += behind * Math.min(1, seconds * 4);
    const now = shown.clock;
    const round = readRound(findRound(world));
    //  On the last picture the storm stays where the match ended, for every page alike: it turns and burns there.
    shown.stormClock = Math.min(readStormClock(round, now), winnerStage.isUp ? winnerStage.until : Infinity);
    if (round) {
        shown.seed = round.seed;
        shown.phase = round.phase;
        shown.isLined = round.line !== Line.Off;
        shown.phaseAge = now - round.phaseAt;
        shown.winner = round.winner;
    }
    linedFor = shown.isLined ? linedFor + seconds : 0;
    const clock = Math.max(0, shown.stormClock);
    shown.isMatch = isRoyale(round);
    shown.isPublic = !!round?.isQuick;
    shown.whole = shown.isMatch ? readWhole(shown.stormClock) : 0;
    if (round) {
        shown.plan = round;
        shown.ends = readStormEnd(round);
        const land = readLandRound(round, now);
        shown.landKey = land?.key ?? -1;
        shown.landClock = land?.clock ?? 0;
        shown.gone = land && readGone(world, land.key);
    }
    //  While a match fills the sky gathers and no storm is there: the one the picture needs stands past every horizon.
    if (isFilling(round)) shown.plan = gathering;
    readStorms(shown.plan, clock, shown.storms);
    if (isFilling(round)) Object.assign(shown.storms[0]!, { isUp: false, x: farOff, z: farOff, vx: 0, vz: 0, leanX: 0, leanZ: 0 });
    const player = readLocalPlayer(world);
    const [mine] = player ? readControlled(world, player, CarTrait) : [];
    const rides = shown.watched < 0 ? mine : world.query(drawnCars).find((entity) => entity.get(StandingTrait)!.seat === shown.watched);
    const on = rides?.get(StandingTrait)?.storm ?? 0;
    shown.on = on < shown.storms.length ? on : 0;
    shown.storm = shown.storms[shown.on]!;
    readNews(shown.plan, shown.storms, clock, shown.news);
    shown.leaders.length = shown.storms.length;
    if (round) for (let storm = 0; storm < shown.storms.length; storm++) shown.leaders[storm] = readPaid(round, storm)[0] ?? -1;
    shown.leader = shown.leaders[shown.on] ?? -1;
    shown.cars.length = 0;
    shown.mine = shown.own = undefined;
    //  Another room's cars go by the same names.
    if (world !== tableOf) {
        table.clear();
        arrange([], undefined);
    }
    tableOf = world;
    const shape = readShape();
    if (shown.isLined) arrange([...world.query(drawnCars)].sort((a, b) => a.get(StandingTrait)!.seat - b.get(StandingTrait)!.seat), mine);
    readEach(world, drawnCars, ([car, standing, horn], entity) => {
        let view = table.get(entity);
        if (!view) {
            view = makeShown(entity);
            table.set(entity, view);
        }
        view.seenFrame = shown.frame;
        view.struckAge += seconds;
        view.position.x -= view.joinedX;
        view.position.z -= view.joinedZ;
        view.joinedX = view.joinedZ = 0;
        view.seat = standing.seat;
        view.storm = standing.storm;
        view.name = standing.name;
        view.paint = standing.paint;
        view.body = standing.body;
        view.gear = readPiece(standing.look);
        view.shell = standing.shell || undefined;
        view.honkedAt = horn.honkedAt;
        view.honkAge = now - horn.honkedAt;
        view.isHornHeld = horn.hornOffAt < horn.honkedAt;
        view.told = standing.points;
        view.share = (round && score.shares[readPaid(round, standing.storm).indexOf(standing.seat)]) ?? 0;
        view.throws = standing.throws;
        view.isMine = entity === mine;
        const isRidden = entity === rides;
        view.isLoading = standing.isLoading && !view.isMine;
        view.isOut = standing.isOut;
        const age = Math.min(0.45, Math.max(-0.05, now - car.at));
        const wasMode = view.mode;
        const wasTumbling = view.isTumbling;
        const wasYaw = view.yaw;
        const isNew = view.isFresh;
        view.mode = car.mode;
        view.modeAge = now - car.modeAt;
        view.isTumbling = car.tumbleTurns !== 0;
        view.isRolling = car.rolls !== 0;
        view.velocity.copy(car.velocity);
        view.steer = car.steer;
        view.isBoosting = car.isBoosting;
        view.isDrifting = car.isDrifting;
        view.loose = Math.max(0, car.loose - age);
        view.boost = car.boost;
        view.slamAge = car.slamAt < 0 ? 99 : now - car.slamAt;
        view.slamSide = car.slamSide;
        view.blowAge += seconds;
        if (now - car.shovedAt < Math.min(0.6, view.shovedAge - 0.05)) view.blowAge = 0;
        view.shovedAge = now - car.shovedAt;
        view.shovedBy = car.shovedBy;
        if (view.shovedAge < 0.2 && car.yawRate !== 0) view.shovedSide = Math.sign(car.yawRate);
        view.yawRate = car.yawRate;
        let yaw = car.yaw + car.yawRate * age;
        if (car.mode === CarMode.Lifted) {
            placeLifted(car, view.modeAge, shown.plan, clock, wanted);
        } else {
            const mid = car.yawRate * age * 0.5;
            const c = Math.cos(mid);
            const s = Math.sin(mid);
            const { x, z } = car.velocity;
            wanted.copy(car.position);
            if (shown.isLined) {
                const { x, z } = readPlaceAt(readPlace(entity), shape);
                wanted.set(x, wanted.y - readHeight(wanted.x, wanted.z) + readHeight(x, z), z);
            }
            wanted.x += (x * c + z * s) * age;
            wanted.z += (z * c - x * s) * age;
            //  A lunge the last word came too early to hold.
            const before = car.at - car.slamAt;
            if (
                car.slamAt >= 0 &&
                before < slam.windUp &&
                view.slamAge > slam.windUp &&
                car.mode === CarMode.Ground
            ) {
                const push = (view.slamAge - slam.windUp) * slam.speed * car.slamSide;
                wanted.x += Math.cos(yaw) * push;
                wanted.z += -Math.sin(yaw) * push;
            }
            if (car.mode === CarMode.Air) {
                wanted.y +=
                    car.velocity.y * age - 0.5 * carRules.gravity * age * age;
                wanted.y = Math.max(wanted.y, readHeight(wanted.x, wanted.z));
            } else wanted.y = readHeight(wanted.x, wanted.z);
        }
        view.landedAge += seconds;
        const wasHigh = view.position.y;
        if (wasMode === CarMode.Lifted && car.mode === CarMode.Air && !isNew) view.rising = Math.max(0, Math.min(34, view.climb - car.velocity.y));
        else view.rising = car.mode === CarMode.Air ? view.rising * Math.exp(-seconds * 7) : 0;
        const hasLanded = wasMode === CarMode.Air && car.mode === CarMode.Ground && !isNew;
        if (hasLanded) {
            view.above = Math.max(0, wasHigh - wanted.y);
            view.isComingDown = wasTumbling;
        } else if (car.mode !== CarMode.Ground) {
            view.above = 0;
            view.isComingDown = false;
        }
        if (view.above > 0) {
            view.falling += carRules.gravity * seconds;
            view.above = Math.max(0, view.above - view.falling * seconds);
        }
        //  What a new word changes eases in, so no car snaps.
        if (view.isFresh || view.wasAt.distanceToSquared(wanted) > 900) {
            view.offset.set(0, 0, 0);
            view.yawOffset = 0;
            view.isFresh = false;
            //  A friend who comes into my lobby drops into the empty place.
            if (shown.isLined && linedFor > 1 && !view.isMine) {
                view.offset.y = view.above = dropsFrom;
                view.falling = 0;
            }
        } else {
            forward.copy(view.velocity).multiplyScalar(seconds);
            const jumpX = view.position.x + forward.x - wanted.x;
            const jumpZ = view.position.z + forward.z - wanted.z;
            const jumpY = view.position.y - wanted.y;
            //  A blow is heard of late: its two cars are not hurried to where
            //  they are by now, or the blow would be a jump.
            const isInBlow = Math.min(view.blowAge, view.struckAge) < 0.6;
            const ease = Math.exp(-seconds * (isInBlow ? (isRidden ? 7 : 2.4) : isRidden ? 16 : 7));
            const gap = Math.hypot(jumpX, jumpZ);
            const keep = gap > strays * 4 ? 0 : gap > strays ? ease : Math.max(ease, 1 - (rights * seconds) / Math.max(gap, 0.001));
            view.offset.set(jumpX * keep, 0, jumpZ * keep);
            view.offset.y = car.mode === CarMode.Ground ? view.above : (jumpY + view.rising * seconds) * Math.exp(-seconds * (view.rising > 1 ? 5 : 9));
            view.yawOffset =
                turnRound(view.yaw + car.yawRate * seconds - yaw) *
                //  Down from the wind it slews round to its new way, slowly
                //  enough to be seen sliding.
                Math.exp(-seconds * (view.isComingDown || view.landedAge < 1.3 ? 3.4 : isRidden ? 20 : 9));
        }
        view.wasAt.copy(wanted);
        view.position.copy(wanted).add(view.offset);
        view.climb = (view.position.y - wasHigh) / Math.max(seconds, 0.004);
        if (car.mode === CarMode.Air) view.falling = Math.min(26, Math.max(4, (wasHigh - view.position.y) / Math.max(seconds, 0.004)));
        yaw += view.yawOffset;
        view.yaw = yaw;
        lastPose.setFromAxisAngle(up, wasYaw).invert().multiply(view.rotation);
        poseBody(view, car, seconds);
        const rests = carryPose(view, !isNew && wasMode !== view.mode, seconds);
        if (view.isComingDown && view.above <= rests) {
            view.isComingDown = false;
            view.landedAge = 0;
        }
        const near = shown.storms[standing.storm] ?? shown.storm;
        const dx = view.position.x - near.x;
        const dz = view.position.z - near.z;
        view.distance = Math.sqrt(dx * dx + dz * dz);
        shown.cars.push(view);
        if (isRidden) shown.mine = view;
        if (view.isMine) shown.own = view;
    });
    for (const [entity, view] of table)
        if (view.seenFrame !== shown.frame) table.delete(entity);
    stepContacts(shown.cars, seconds);
    joinBlows(seconds);
    partCars(shown.cars, seconds);
    for (const view of shown.cars) {
        const stand = winnerStage.stands.get(view.seat);
        if (stand) putOnStage(view, stand, seconds, readCheer([...winnerStage.stands.keys()].indexOf(view.seat) + 1, winnerStage.age));
    }
    stepPoints(seconds);
    if (import.meta.env?.DEV) stageDev();
}

const parked = { tumbleTurns: 0, flightSeconds: 0, liftAngle: 0, rolls: 0 };
/** A truck of the last picture, on this page alone: it stands in its place on its wheels, wherever its own went. */
export function putOnStage(view: ShownCar, { x, z, yaw }: Stand, seconds: number, { up: rises, nose, isLit }: ReturnType<typeof readCheer>) {
    view.position.set(x, readHeight(x, z), z);
    view.velocity.set(0, 0, 0);
    view.offset.set(0, 0, 0);
    view.mode = CarMode.Ground;
    Object.assign(view, { yaw, yawRate: 0, yawOffset: 0, steer: 0, speed: 0, lastSpeed: 0, slide: 0, pitchRate: 0, rollRate: 0, above: 0, falling: 0, rising: 0, climb: 0, loose: 0, joinedX: 0, joinedZ: 0 });
    Object.assign(view, { isTumbling: false, isRolling: false, isBoosting: false, isDrifting: false, isComingDown: false, isAtWall: false });
    Object.assign(view, { slamAge: 99, shovedAge: 99, blowAge: 99, struckAge: 99, contactAge: 99, wallAge: 99, modeAge: 99, landedAge: 99, carriedAge: 99, distance: Math.hypot(x - shown.storm.x, z - shown.storm.z) });
    const [ahead, side] = [-Math.sin(yaw), -Math.cos(yaw)];
    const readRise = (alongX: number, alongZ: number, half: number) => Math.atan2(readHeight(x + alongX * half, z + alongZ * half) - readHeight(x - alongX * half, z - alongZ * half), half * 2);
    view.pitch = readRise(ahead, side, 1.5) + nose;
    view.roll = readRise(-side, ahead, 0.9);
    poseBody(view, parked, seconds);
    view.position.y += rises;
    view.isHornHeld = false;
    view.honkAge = isLit ? 0 : 99;
}

/** The fastest a car is moved, m/s, beside its own way: to where late news puts
 *  it, and toward the one it slams. Any faster, one picture shows it jump. */
const rights = 10;
const joins = 14;
/** Late news puts a car off by less than this, metres. Farther off is a page
 *  that was left alone or a break in the line: it hurries, and from four times
 *  that it is put there at once, or it would slide across the field. */
const strays = 3;

/** Seconds a struck car stays on the other's flank before it goes, and how
 *  long the one that struck takes to rock back to its own place. */
const clings = 0.1;
const letsGo = 0.42;
/** Metres one car may stand ahead of the other with their doors still met. */
const abreast = 1.7;
/** Seconds before a lunge that it begins to be drawn toward its mark. */
const closesFor = 0.3;

/** How far `by` must move for its flank to lie on `hit`'s, xz into `way`,
 *  and on which side that is: 1 its right. */
const way = { x: 0, z: 0, side: 1, across: 0, along: 0 };
function readWayTo(by: ShownCar, hit: ShownCar, shy: number) {
    const dx = hit.position.x + hit.aimX - by.position.x;
    const dz = hit.position.z + hit.aimZ - by.position.z;
    const c = Math.cos(by.yaw);
    const s = Math.sin(by.yaw);
    way.across = dx * c - dz * s;
    way.along = -dx * s - dz * c;
    way.side = Math.sign(way.across) || 1;
    const over = Math.min(2.2, Math.max(0, Math.abs(way.across) - girth - shy)) * way.side;
    const on = Math.min(2.4, Math.max(0, Math.abs(way.along) - abreast)) * Math.sign(way.along);
    way.x = c * over - s * on;
    way.z = -s * over - c * on;
}

/** A blow counts a stride before the two cars touch, so nobody late is
 *  cheated of one. What is seen is two bodies that meet: the one that lunges
 *  is drawn on to the other's flank, and the other leaves from there. */
function joinBlows(seconds: number) {
    for (const car of shown.cars) car.aimX = car.aimZ = 0;
    for (const hit of shown.cars) {
        const age = hit.blowAge;
        if (age > letsGo) continue;
        const by = shown.cars.find((car) => car !== hit && car.seat === hit.shovedBy);
        if (!by || by.mode !== CarMode.Ground) continue;
        //  Held where it was struck, then let go, all caught up by the end.
        const held = (age < clings ? age : clings * (1 - smooth((age - clings) / (letsGo - clings)))) * 0.95;
        hit.aimX -= hit.velocity.x * held;
        hit.aimZ -= hit.velocity.z * held;
        readWayTo(by, hit, 0);
        if (age < 0.12) {
            by.struckAge = age;
            by.struckSide = way.side;
        }
        if (Math.hypot(way.across, way.along) > 9) continue;
        const joined = age < clings ? 1 : 1 - smooth((age - clings) / 0.26);
        by.aimX += way.x * joined;
        by.aimZ += way.z * joined;
    }
    for (const by of shown.cars) {
        const age = by.slamAge - slam.windUp;
        if (by.mode !== CarMode.Ground || by.struckAge < 0.6 || age < -closesFor || age > slam.lunge) continue;
        let near: ShownCar | undefined;
        let nearest = 5.2;
        for (const car of shown.cars) {
            if (car === by || car.mode !== CarMode.Ground || car.isOut !== by.isOut) continue;
            readWayTo(by, car, 0);
            const far = Math.hypot(way.across, way.along);
            if (way.side !== by.slamSide || Math.abs(way.along) > 4 || far > nearest) continue;
            near = car;
            nearest = far;
        }
        if (!near) continue;
        //  A hand short of it: only a blow that counts is seen to touch.
        readWayTo(by, near, 0.35);
        const share = smooth((age + closesFor) / (closesFor + 0.1));
        by.aimX += way.x * share;
        by.aimZ += way.z * share;
    }
    for (const car of shown.cars) {
        const isAtOnce = Math.min(car.blowAge, car.struckAge) < 0.14;
        const share = 1 - Math.exp(-seconds * (isAtOnce ? 48 : 16));
        const far = Math.hypot(car.aimX - car.leadX, car.aimZ - car.leadZ);
        const go = Math.min(share, (joins * seconds) / Math.max(far, 0.001));
        car.leadX += (car.aimX - car.leadX) * go;
        car.leadZ += (car.aimZ - car.leadZ) * go;
        car.joinedX = car.leadX;
        car.joinedZ = car.leadZ;
        car.position.x += car.joinedX;
        car.position.z += car.joinedZ;
    }
    for (const hit of shown.cars) {
        if (hit.blowAge >= clings) continue;
        const by = shown.cars.find((car) => car !== hit && car.seat === hit.shovedBy);
        if (by && by.mode === CarMode.Ground) meet(by, hit);
    }
}

/** The most a blow draws its two cars together in one picture, metres. */
const meets = 1.2;
const asBody = ({ position, yaw }: ShownCar) => ({ x: position.x, z: position.z, yaw });
/** Sparks fly from where two bodies touch, so for as long as a blow clings
 *  they do: what is left between them is closed, by half from either side. */
function meet(by: ShownCar, hit: ShownCar) {
    let left = meets;
    //  The camera rides on one of them, so that one gives less.
    const share = by === shown.mine ? 0.25 : hit === shown.mine ? 0.75 : 0.5;
    for (let each = 0; each < 3 && left > 0; each++) {
        const gap = Math.min(left, -readDepth(asBody(by), asBody(hit)));
        if (gap <= 0) return;
        left -= gap;
        pull(by, -out.x * gap * share, -out.z * gap * share);
        pull(hit, out.x * gap * (1 - share), out.z * gap * (1 - share));
    }
}
function pull(car: ShownCar, x: number, z: number) {
    car.leadX += x;
    car.leadZ += z;
    car.joinedX = car.leadX;
    car.joinedZ = car.leadZ;
    car.position.x += x;
    car.position.z += z;
}

const girth = halfWide * 2;
const bodies: Body[] = [];

/** Rivals are drawn a moment late, so two can be drawn in one place that the
 *  room keeps apart. They are drawn side by side, as the driving parts them,
 *  and the car the picture goes with stays where it is. */
export function partCars(cars: readonly ShownCar[], seconds: number) {
    for (const [index, car] of cars.entries()) {
        const body = (bodies[index] ??= makeBody());
        body.x = car.position.x;
        body.y = car.position.y;
        body.z = car.position.z;
        body.vx = car.velocity.x;
        body.vy = car.velocity.y;
        body.vz = car.velocity.z;
        body.yaw = car.yaw;
        body.mode = car.mode;
        body.gives = car === (shown.mine ?? shown.own) ? 0 : 1;
        body.isGhost = car.isOut;
    }
    partBodies(bodies, cars.length, seconds, 9);
    for (const [index, car] of cars.entries()) {
        const body = bodies[index]!;
        car.position.x = body.x;
        car.position.z = body.z;
    }
}

/** How far a struck car leans, its age in seconds: thrown up on two wheels at
 *  once, held there by its own weight, dropped, and rocked on its springs. */
function readBlow(age: number) {
    if (age < 0 || age > 1.5) return 0;
    if (age < 0.09) return 0.86 * smooth(age / 0.09);
    if (age < 0.6) return 0.86 * (1 - ((age - 0.09) / 0.51) ** 1.6);
    return -0.17 * Math.sin((age - 0.6) * 12) * Math.exp((0.6 - age) * 4.5);
}

/** What the blow does to it at once, over all it does after: it is spun and
 *  shaken, however soon the wind has it. */
function kickBody(view: ShownCar) {
    const age = view.blowAge;
    if (age > 1.1) return;
    const spin = age < 0.16 ? smooth(age / 0.16) : 1 - smooth((age - 0.16) / 0.94);
    const shake = Math.sin(age * 95) * Math.exp(-age * 11);
    turnA.setFromAxisAngle(up, view.shovedSide * spin * 0.42);
    turnB.setFromAxisAngle(xAxis, -0.2 * spin + shake * 0.05);
    view.rotation.multiply(turnA).multiply(turnB);
    turnB.setFromAxisAngle(zAxis, shake * 0.11);
    view.rotation.multiply(turnB);
}

/** The one that struck stops dead against the other: its body goes on over its
 *  springs toward the blow, then back. */
function readRecoil(view: ShownCar) {
    if (view.struckAge > 0.9) return 0;
    return view.struckSide * -0.24 * Math.sin(view.struckAge * 10.5) * Math.exp(-view.struckAge * 3.6);
}

function poseBody(
    view: ShownCar,
    car: { tumbleTurns: number; flightSeconds: number; liftAngle: number; rolls: number },
    seconds: number,
) {
    forward.set(-Math.sin(view.yaw), 0, -Math.cos(view.yaw));
    right.set(-forward.z, 0, forward.x);
    view.speed = view.velocity.x * forward.x + view.velocity.z * forward.z;
    view.slide = view.velocity.x * right.x + view.velocity.z * right.z;
    const pull = (view.speed - view.lastSpeed) / Math.max(seconds, 0.004);
    stepBrakes(view.brakes, view.lastSpeed, view.speed, view.mode === CarMode.Ground && Math.min(view.blowAge, view.struckAge) > 0.6, seconds);
    view.lastSpeed = view.speed;
    view.wheelTurn += (view.speed * seconds) / 0.4;
    let pitch = 0;
    let roll = 0;
    if (view.mode === CarMode.Ground) {
        const { x, z } = view.position;
        const ahead = readHeight(x + forward.x * 1.5, z + forward.z * 1.5);
        const behind = readHeight(x - forward.x * 1.5, z - forward.z * 1.5);
        const onRight = readHeight(x + right.x * 0.9, z + right.z * 0.9);
        const onLeft = readHeight(x - right.x * 0.9, z - right.z * 0.9);
        pitch = Math.atan2(ahead - behind, 3);
        roll = Math.atan2(onRight - onLeft, 1.8);
        pitch += Math.max(-0.085, Math.min(0.1, pull * 0.0056));
        //  It rolls away from the turn, and wide when it slides.
        const cornering = -view.yawRate * view.speed;
        roll += Math.max(-0.16, Math.min(0.16, cornering * 0.007));
        roll += Math.max(-0.1, Math.min(0.1, -view.slide * 0.014));
        if (view.slamAge < slam.windUp) {
            //  The tell: it heaves up on the far wheels before it goes.
            const share = smooth(view.slamAge / 0.42);
            roll += view.slamSide * share * 0.42;
        } else if (view.slamAge < slam.windUp + slam.lunge)
            roll -= view.slamSide * 0.3;
        roll += view.shovedSide * readBlow(view.blowAge) + readRecoil(view);
        //  Close in, gusts get under it: it shudders and rides up on the
        //  side the wind comes from.
        const dread = readDread(view);
        if (dread > 0.01) {
            const t = shown.clock + view.seat * 3.7;
            const gust = Math.sin(t * 7.3) * Math.sin(t * 2.9 + 1) + Math.sin(t * 17.1) * 0.45;
            roll += gust * dread * 0.075;
            pitch += Math.sin(t * 11.7 + 2) * Math.sin(t * 3.7) * dread * 0.03;
        }
    } else if (view.mode === CarMode.Air && car.tumbleTurns === 0) {
        pitch = Math.max(-0.5, Math.min(0.35, view.velocity.y * 0.02));
        //  Hit, it goes up on two wheels, away from the blow.
        if (view.blowAge < 0.8 && car.rolls === 0) roll = view.shovedSide * readBlow(view.blowAge);
    } else if (view.mode === CarMode.Lifted) roll = view.shovedSide * readBlow(view.blowAge);
    view.pitchRate += ((pitch - view.pitch) * 120 - view.pitchRate * 12) * seconds;
    //  A blow goes through two tons of car at once: its body follows harder.
    const isStruck = view.blowAge < 0.7;
    view.rollRate += ((roll - view.roll) * (isStruck ? 700 : 105) - view.rollRate * (isStruck ? 34 : 11)) * Math.min(seconds, 0.03);
    view.pitch += view.pitchRate * seconds;
    view.roll += view.rollRate * seconds;
    view.rotation.setFromAxisAngle(up, view.yaw);
    turnA.setFromAxisAngle(xAxis, view.pitch);
    turnB.setFromAxisAngle(zAxis, view.roll);
    view.rotation.multiply(turnA).multiply(turnB);
    if (view.mode === CarMode.Lifted) {
        const share = smooth(view.modeAge * 1.4);
        turnA.setFromAxisAngle(zAxis, share * (0.5 + view.modeAge * 1.5));
        turnB.setFromAxisAngle(xAxis, share * Math.sin(view.modeAge * 1.2) * 0.6);
        view.rotation.multiply(turnA).multiply(turnB);
    } else if (view.mode === CarMode.Air && car.rolls !== 0) {
        const share = Math.min(1, view.modeAge / car.flightSeconds);
        turnA.setFromAxisAngle(zAxis, car.rolls * Math.PI * 2 * (1 - (1 - share) ** 1.35));
        turnB.setFromAxisAngle(up, car.rolls * Math.sin(share * Math.PI) * 0.5);
        view.rotation.multiply(turnB).multiply(turnA);
    } else if (view.mode === CarMode.Air && car.tumbleTurns !== 0) {
        const share = Math.min(1, view.modeAge / car.flightSeconds);
        const eased = 1 - (1 - share) ** 1.7;
        turnA.setFromAxisAngle(xAxis, -eased * car.tumbleTurns * Math.PI * 2);
        //  It comes down crooked, on two wheels, and never level.
        turnB.setFromAxisAngle(zAxis, Math.sin(share * Math.PI) * 0.7 + share * share * (car.liftAngle > 0 ? 0.62 : -0.62));
        view.rotation.multiply(turnA).multiply(turnB);
        turnA.setFromAxisAngle(xAxis, share * share * 0.24);
        view.rotation.multiply(turnA);
    }
    if (car.rolls === 0) kickBody(view);
}

/** Lays what is left of the last mode's pose over the new one's. Says how high
 *  the tipped car stands on the wheels of one side. */
function carryPose(view: ShownCar, isChanged: boolean, seconds: number) {
    if (isChanged) {
        mid.setFromAxisAngle(up, view.yaw).invert().multiply(view.rotation).invert();
        view.carried.copy(mid).multiply(lastPose);
        view.carriedAge = 0;
        view.carriedFor = view.mode === CarMode.Air ? 0.8 : view.isComingDown ? 0.55 : 0.35;
    } else view.carriedAge += seconds;
    const share = 1 - smooth(view.carriedAge / view.carriedFor);
    if (share <= 0) return 0;
    view.rotation.multiply(level.identity().slerp(view.carried, share));
    //  Tipped on the ground it stands on the wheels of one side.
    if (view.mode === CarMode.Ground) {
        const { x, z } = view.rotation;
        const tipped = Math.min(1, 2 * Math.sqrt((x * x + z * z) * Math.max(0, 1 - x * x - z * z)));
        const rests = tipped * 0.8 * share;
        view.position.y += Math.max(0, rests - view.above);
        return rests;
    }
    return 0;
}

if (import.meta.env?.DEV && typeof window !== "undefined")
    (window as unknown as { shownDev: unknown }).shownDev = shown;

/** In development, tools/art.mjs stands the trucks where a still wants them:
 *  metres across and along, and the way each points. */
function stageDev() {
    const places = typeof window === "undefined" ? undefined : (window as unknown as { stageDev?: number[][] }).stageDev;
    places?.forEach(([x = 0, z = 0, yaw = 0, roll = 0, body, paint, high, leads], index) => {
        const car = shown.cars[index];
        if (!car) return;
        car.position.set(x, readHeight(x, z), z);
        car.rotation.setFromAxisAngle(up, yaw).multiply(turnB.setFromAxisAngle(zAxis, roll));
        //  The lens and the gauge go by these.
        car.yaw = yaw;
        car.distance = Math.hypot(x - shown.storm.x, z - shown.storm.z);
        car.above = high ?? 0;
        if (body !== undefined) car.body = body;
        if (paint !== undefined) car.paint = paint;
        //  As the closest one shows it: its instrument up.
        if (leads) car.reading = 1;
        //  Thrown, for as long as it is held `high`: let go, it falls and breaks.
        if (high) {
            car.position.y += high;
            car.isTumbling = true;
            car.mode = CarMode.Air;
        }
    });
}
