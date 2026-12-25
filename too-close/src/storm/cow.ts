//  The cow. Now and then a storm carries one round and throws her clear. When, and where she is at each moment, follows
//  from the round's record and the storm's clock, like the storm itself: every page has the same cow at the same second,
//  and nothing is sent.
//  ponytail: she meets nobody. A rule for being hit by her would ask `placeCow` in the room's step, as the page does.

import { readHeight } from "../world/land";
import { makeStormMoment, readJoin, readStorm, type StormPlan } from "./path";

/** Seconds a storm holds her. */
export const rideSeconds = 16.4;
/** Seconds between two on one storm, start to start, and how many either way that is off. */
const every = 36;
const looseBy = 4;
/** Seconds after a storm touches down before its first. */
const firstAfter = 6;
/** Seconds round a join that a storm holds none, and when the one that follows every join sets out: the storm that is
 *  left has settled by then. */
const beforeJoin = 3.5;
const afterJoin = 4.6;
const gravity = 9.81;

export interface CowFlight {
    storm: number;
    /** The storm's clock as she sets out, unseen in its middle, and as it lets her go. */
    from: number;
    thrownAt: number;
    /** Her own number, 0 to 1. */
    own: number;
    /** How many storms had joined hers by then: it is wider for each. */
    grown: number;
}

export interface CowPlace {
    /** Whether there is a cow at all at that clock. */
    isUp: boolean;
    x: number;
    y: number;
    z: number;
    /** The way she faces over the land, radians: nose along the wind at 0 turns. */
    yaw: number;
    /** Radians she has gone head over heels, and over about her own length. */
    pitch: number;
    roll: number;
    /** The storm's middle at her height and its radius there, metres: what hides her. */
    middleX: number;
    middleZ: number;
    radius: number;
    /** Whether the storm let go of her. */
    isThrown: boolean;
}
export const makeCowPlace = (): CowPlace => ({ isUp: false, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, middleX: 0, middleZ: 0, radius: 0, isThrown: false });

/** A number from 0 to 1 of a round, a storm and a count. */
function draw(seed: number, storm: number, count: number) {
    let mixed = Math.imul(seed + 1, 2654435761) ^ Math.imul(storm + 7, 1597334677) ^ Math.imul(count + 3, 3812015801);
    mixed = Math.imul(mixed ^ (mixed >>> 15), 2246822519);
    mixed = Math.imul(mixed ^ (mixed >>> 13), 3266489917);
    return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967296;
}

const smooth = (value: number) => {
    const share = Math.min(1, Math.max(0, value));
    return share * share * (3 - 2 * share);
};
/** What `smooth` sums up to from 0. */
const smoothSum = (value: number) => (value <= 0 ? 0 : value >= 1 ? value - 0.5 : value ** 3 - value ** 4 / 2);

/** Every flight of a round until its storms' clock says `ends`, the soonest first. A storm that is added later changes
 *  none that has begun: each follows from the one before it on the same storm, or from a join. */
export function readCowFlights(plan: StormPlan, ends: number): CowFlight[] {
    const joins = plan.storms.map((_, storm) => readJoin(plan, storm));
    const flights: CowFlight[] = [];
    //  ponytail: a join in the plain chase makes no storm wider, and there is none today. With one, `grown` asks for the mode.
    for (const [storm, { from }] of plan.storms.entries()) {
        const taken = joins.filter((_, other) => plan.storms[other]!.into === storm).sort((a, b) => a - b);
        const last = Math.min(ends, joins[storm]! - beforeJoin) - rideSeconds;
        //  Storms of one round do not all have theirs at once.
        let at = from + firstAfter + ((draw(plan.seed, 0, 0) + storm * 0.38) % 1) * (every - firstAfter);
        for (let grown = 0, count = 1; ; count++) {
            const joined = taken[grown];
            if (joined !== undefined && at + rideSeconds > joined - beforeJoin) {
                at = joined + afterJoin;
                grown++;
                continue;
            }
            if (at > last) break;
            flights.push({ storm, from: at, thrownAt: at + rideSeconds, own: draw(plan.seed, storm, count), grown });
            at += every + (draw(plan.seed, storm, count + 100) - 0.5) * 2 * looseBy;
        }
    }
    return flights.sort((a, b) => a.from - b.from);
}

/** The funnel's radius at `high` metres as it is drawn (views/storm/atmosphere.ts, makeRadius). */
const cloudBase = 118;
function readRadius(high: number, grown: number) {
    const share = Math.min(1.3, Math.max(0, high / cloudBase));
    return (8.6 + share * 11 + share ** 2.4 * 54) * (1 + ((smooth((high - 11) / 29) * grown * 1.3) / (grown * 0.3 + 1)) * 0.7);
}

/** Metres from the funnel's face to her way round it: outside the dust that hangs there. */
const offFace = 9;
/** Seconds in which she comes from its middle out through its side, and before the end in which it throws her. */
const comesOut = 3.4;
const heaves = 1.7;

/** Radians she has gone round by `age`. She weighs 600 kg: she sets off slowly, and one time round takes some 6 seconds, more
 *  on a storm that is wider. */
const readRound = (age: number, grown: number) => (0.4 * age + 0.58 * 3.5 * smoothSum(age / 3.5) + 0.12 * heaves * smoothSum((age - rideSeconds + heaves) / heaves)) / (1 + grown * 0.1);
/** How far she leans over about her own length by `age`, radians. She lies along the wind, for upright, with her nose to the
 *  sky, a cow is a joke. Her legs hang and right her like a keel, so she sways from her feet to her side and back, and never
 *  goes round while the wind holds her: on her back she would be one more bundle in the air. */
const readLean = (age: number, own: number) => -0.5 + 0.78 * Math.sin(age * 0.45 + own * 6);
/** Radians a second that she goes head over heels once nothing holds her. */
const tumbles = 1.1;

/** Where she is from the storm's foot `age` seconds into her ride, x and z before the storm's lean, and how high. */
function readRide({ own, grown }: CowFlight, age: number, ending: number) {
    const heave = Math.max(0, age - rideSeconds + heaves);
    const high = 2.5 + 4.2 * smooth(age / comesOut) + (6 * age) / rideSeconds + 4.8 * heave * heave + 0.6 * Math.sin(age * 0.8 + own * 6);
    const radius = readRadius(high, grown);
    const reach = (radius + offFace + 1.3 * heave * heave) * (0.12 + 0.88 * smooth(age / comesOut));
    const angle = ending - readRound(rideSeconds, grown) + readRound(age, grown);
    return { high, radius, angle, x: Math.cos(angle) * reach, z: Math.sin(angle) * reach };
}

/** Once on her way a gust jerks her round, nose to tail, and the rest of the way she goes backward: when, and in how many
 *  seconds. What is heavy hangs still and is then torn at. */
const jerkedAt = (own: number) => 7 + own * 3;
const jerkSeconds = 1.5;

const [at, later] = [makeStormMoment(), makeStormMoment()];

/** Writes where she is at `clock` into `into`. */
export function placeCow(plan: StormPlan, flight: CowFlight, clock: number, into: CowPlace): CowPlace {
    const age = clock - flight.from;
    into.isUp = age >= 0;
    if (!into.isUp) return into;
    //  She is thrown about the way her storm goes, so she is gone over land the trucks have not come to yet.
    readStorm(plan, flight.storm, flight.thrownAt - 0.5, at);
    readStorm(plan, flight.storm, flight.thrownAt + 0.5, later);
    const [vx, vz] = [later.x - at.x, later.z - at.z];
    const ending = (vx || vz ? Math.atan2(vz, vx) : flight.own * 6) - Math.PI / 2 + (flight.own - 0.5) * 1.6;
    const ridden = Math.min(age, rideSeconds);
    const flown = age - ridden;
    readStorm(plan, flight.storm, Math.min(clock, flight.thrownAt), at);
    const { high, radius, angle, x, z } = readRide(flight, ridden, ending);
    const leans = Math.min(1.4, high / cloudBase) ** 1.35;
    into.middleX = at.x + at.leanX * leans;
    into.middleZ = at.z + at.leanZ * leans;
    into.radius = radius;
    into.x = into.middleX + x;
    into.z = into.middleZ + z;
    into.y = readHeight(at.x, at.z) + high;
    //  Her nose goes with the wind, and on round a little as it lets go.
    into.yaw = -angle - Math.PI + Math.PI * smooth((ridden - jerkedAt(flight.own)) / jerkSeconds) + 0.35 * Math.sin(age * 0.5 + flight.own * 6) - 1.3 * 0.8 * (1 - Math.exp(-flown / 0.8));
    into.pitch = 0.12 + 0.3 * Math.sin(ridden * 0.55 + flight.own * 5) + tumbles * (flown - 0.7 * (1 - Math.exp(-flown / 0.7)));
    into.roll = readLean(ridden, flight.own) + (readLean(rideSeconds, flight.own) - readLean(rideSeconds - 0.01, flight.own)) * 100 * flown;
    into.isThrown = flown > 0;
    if (flown > 0) {
        const step = 0.02;
        const before = readRide(flight, rideSeconds - step, ending);
        const push = (high - before.high) / step;
        into.x += (vx + (x - before.x) / step) * flown;
        into.z += (vz + (z - before.z) / step) * flown;
        into.y += push * flown - (gravity / 2) * flown * flown;
        into.isUp = into.y > readHeight(into.x, into.z) - 1;
        //  Her storm goes on, and hides her where it is by now.
        readStorm(plan, flight.storm, clock, at);
        into.middleX = at.x + at.leanX * leans;
        into.middleZ = at.z + at.leanZ * leans;
    }
    return into;
}
