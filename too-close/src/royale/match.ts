import { addTrait, random, randomInt, readGameSeconds, readPlayerId, readPlayers, setTrait, type AuthoritativeStep, type Entity, type World } from "@spawnite/engine/core";
import { DriverTrait } from "../bots/bots";
import { restMind } from "../bots/think";
import { CarTrait, resetCar, setCarFromRoom, spawnCar } from "../car/car";
import { readArrival } from "../car/cars";
import { car as body, CarMode } from "../car/drive";
import { bodyItems, everyPaint } from "../car/items";
import { rehearsal } from "../round/maker";
import { paysNobody, RoundTrait, StandingTrait } from "../round/roundRecord";
import { makeStormMoment, opensAhead, readStorm, type StormPlan } from "../storm/path";
import { royale } from "./numbers";
import { compare, dealPaints, drawCrews, type Leg, LegKind, neverScored, pickLand, readCrewOf, readGoOnOf, readLegAt, readLegs, readRows, readStormOf, shuffle, type Runner } from "./rules";
import { readStart } from "./start";
import { clearTrucks, type MakeTruck, pickNames, readGroupOf, readPartyOf, readRealPeople, readTruck, setNerve, startMaking, TruckTrait } from "./seats";

//  How a match begins and goes on. The one system that moves every round calls these (round/rounds.ts).

const allPaints = everyPaint.map((_, paint) => paint);

/** Whether a truck of this match is a computer driver's, on the land and in. */
const isSpare = (truck: Entity) => truck.has(TruckTrait) && truck.has(CarTrait) && !truck.get(StandingTrait)!.isPerson && !truck.get(StandingTrait)!.isOut;

const nextLands = new WeakMap<World, StormPlan>();
/** Picks the storms of the next match while people still wait for it, and walks their paths once: the step that deals the
 *  match has enough to do, and a room that falls a tenth of a second behind slows its whole game down. */
export function pickNextLand(step: AuthoritativeStep) {
    if (nextLands.has(step.world)) return;
    const land = pickLand((below) => randomInt(step, 0, below - 1));
    nextLands.set(step.world, land);
    readStorm(land, 0, 0, makeStormMoment());
}
function takeLand(step: AuthoritativeStep) {
    pickNextLand(step);
    const land = nextLands.get(step.world)!;
    nextLands.delete(step.world);
    return land;
}

/** Deals the storms and every truck of a match, as its count begins or as it begins to fill. */
export function dealMatch(step: AuthoritativeStep, round: Entity) {
    const missing: MakeTruck[] = [];
    const isFirst = !step.world.query(TruckTrait).some(isSpare);
    //  Out of a wait the computer drivers' trucks are here already, and go on as who they are.
    clearTrucks(step, isSpare);
    const roll = () => random(step);
    const named = rehearsal["TAKE_SEED"];
    const { seed, storms: rows } = named ? { seed: Number(named), storms: readRows() } : takeLand(step);
    setTrait(step, round, RoundTrait, {
        leg: 0,
        storms: rows,
        onAStorm: royale.onAStorm,
        seed,
        paid: rows.map(() => paysNobody()),
    });

    const people = readRealPeople(step.world).flatMap((player) => {
        const truck = readTruck(step.world, player);
        return truck ? [{ player, truck, group: readGroupOf(step)(player) }] : [];
    });
    const groups = [...new Set(people.map(({ group }) => group))].map((group) => people.filter((each) => each.group === group));
    const crews = drawCrews(groups.map(({ length }) => length), roll);
    const dealt = groups.flatMap((group, index) => group.map((each, place) => ({ ...each, crew: crews[index]![place] ?? 0 })));

    const paints = dealPaints(
        [...rows.keys()].map((crew) => dealt.filter((each) => each.crew === crew).map(({ truck }) => truck.get(StandingTrait)!.paint)),
        royale.onAStorm,
        shuffle(allPaints, roll),
    );
    const driven = new Set(people.map(({ truck }) => truck));
    const spares = shuffle(step.world.query(TruckTrait).filter((truck) => isSpare(truck) && !driven.has(truck)), roll);
    const names = pickNames(royale.storms[0]! * royale.onAStorm, [...driven, ...spares].map((truck) => truck.get(StandingTrait)!.name), roll);
    const drivers = new Map(readPlayers(step.world).map((player) => [readTruck(step.world, player), player]));
    //  A computer driver thinks of nothing it wanted in the wait, at the wheel of a person whose page loads too.
    const renewMind = (driver: Entity | undefined, chases: number, order: number) => {
        if (!driver?.has(DriverTrait)) return;
        setTrait(step, driver, DriverTrait, { ...restMind, chases });
        setNerve(step, driver, order);
    };
    for (const crew of rows.keys()) {
        const orders = shuffle(Array.from({ length: royale.onAStorm }, (_, order) => order), roll);
        const here = dealt.filter((each) => each.crew === crew);
        //  How far it is from the start on, so the board has its order from the first picture.
        //  Where a storm opens is in its row: to walk its whole path here would make this step a long one.
        const foot = rows[crew]!;
        const far = ({ x, z }: { x: number; z: number }) => Math.round(Math.hypot(x - foot.x, z - foot.z - opensAhead) * 10) / 10;
        const worn = new Set(here.map(({ truck }) => truck.get(StandingTrait)!.paint));
        const pickFree = () => [...paints[crew]!, ...allPaints].find((paint) => !worn.has(paint)) ?? 0;
        for (const [place, order] of orders.entries()) {
            const seat = crew * royale.onAStorm + place;
            const fresh = { seat, storm: crew, own: crew, points: 0, throws: 0, distance: far(readStart(crew, place)), isOut: false, place: 0, overall: 0, party: -1, outAfter: -1, scoredAt: neverScored, isReady: false, isBack: false };
            const person = here[place];
            if (person) {
                resetCar(step, person.truck, readStart(crew, place));
                setTrait(step, person.truck, StandingTrait, { ...fresh, party: readPartyOf(step)(person.player) });
                const kept = { owner: readPlayerId(person.player), order };
                if (person.truck.has(TruckTrait)) setTrait(step, person.truck, TruckTrait, kept);
                else addTrait(step, person.truck, TruckTrait, kept);
                renewMind(person.player, crew, order);
            } else {
                const at = Math.max(0, spares.findIndex((truck) => !worn.has(truck.get(StandingTrait)!.paint)));
                const [spare] = spares.splice(at, 1);
                const own = spare?.get(StandingTrait)!.paint;
                const paint = own === undefined || worn.has(own) ? pickFree() : own;
                worn.add(paint);
                if (spare) {
                    resetCar(step, spare, readStart(crew, place));
                    setTrait(step, spare, StandingTrait, { ...fresh, paint });
                    setTrait(step, spare, TruckTrait, { owner: "", order });
                    renewMind(drivers.get(spare), crew, order);
                    continue;
                }
                const name = names.shift()!;
                missing.push((later) => {
                    const truck = spawnCar(later, readStart(crew, place), { ...fresh, name, paint, body: seat % bodyItems.length, isPerson: false }, royale.sendsPerSecond);
                    addTrait(later, truck, TruckTrait, { owner: "", order, isSentLess: true });
                });
            }
        }
    }
    //  Trucks that are here already change places all together, so the few that join them come in that step too.
    startMaking(step, missing, isFirst);
}

/** A truck as the match goes on with it: what it writes here, the pay of the same step reads. */
export interface Counted extends Runner {
    entity: Entity;
    storm: number;
    own: number;
    isOut: boolean;
    x: number;
    z: number;
}

/** Goes on to the leg of this clock, through every one before it: each is entered once, and so a cut is made once. */
export function goOn(step: AuthoritativeStep, round: Entity, cars: readonly Counted[], clock: number) {
    const { leg: was, seed, storms } = round.get(RoundTrait)!;
    const legs = readLegs();
    const now = Math.max(was, readLegAt(clock));
    if (now === was) return;
    for (let index = was + 1; index <= now; index++) {
        const leg = legs[index]!;
        if (leg.kind === LegKind.Cut) cut(step, { seed, storms }, cars, leg);
        else
            for (const car of cars) {
                if (car.isOut) continue;
                Object.assign(car, { points: 0, scoredAt: neverScored });
                setTrait(step, car.entity, StandingTrait, { points: 0, scoredAt: neverScored, place: 0 });
            }
    }
    setTrait(step, round, RoundTrait, { leg: now });
}

/** Says who goes on: the best of each storm, or of all. */
function cut(step: AuthoritativeStep, plan: StormPlan, cars: readonly Counted[], { round, from }: Leg) {
    const { storms } = plan;
    const roll = () => random(step);
    //  A check names one person who goes on whatever happens.
    const through = rehearsal["TAKE_THROUGH"];
    const isThrough = ({ entity }: Counted) => through !== undefined && entity.get(StandingTrait)!.name === through;
    const running = cars.filter(({ isOut }) => !isOut).sort((a, b) => Number(isThrough(b)) - Number(isThrough(a)) || compare(a, b));
    const placed = new Map<number, number>();
    for (const car of running) {
        const crew = readCrewOf(storms, car.own, round);
        const place = (placed.get(crew) ?? 0) + 1;
        placed.set(crew, place);
        car.isOut = place > readGoOnOf(round);
        setTrait(step, car.entity, StandingTrait, { isOut: car.isOut, place, outAfter: car.isOut ? round : -1 });
    }
    for (const [index, car] of [...running].sort((a, b) => Number(a.isOut) - Number(b.isOut)).entries()) {
        setTrait(step, car.entity, StandingTrait, { overall: index + 1 });
        if (car.isOut) throwIn(step, plan, car, from);
    }
    const left = shuffle(running.filter(({ isOut }) => !isOut), roll);
    //  Those of two storms that become one meet, and no two of its computer drivers want the same place.
    left.sort((a, b) => readStormOf(storms, a.storm, round + 1) - readStormOf(storms, b.storm, round + 1));
    const drivers = new Map(readPlayers(step.world).map((player) => [readTruck(step.world, player), player]));
    for (const [order, car] of left.entries()) {
        setTrait(step, car.entity, TruckTrait, { order });
        const driver = drivers.get(car.entity);
        if (driver?.has(DriverTrait)) setNerve(step, driver, order);
    }
}

/** Metres a second a truck that is out flies at the most. */
const thrownBy = 32;
/** The storm takes a truck that is out: it flies toward the funnel for as long as it is seen, over its nose once. */
function throwIn(step: AuthoritativeStep, plan: StormPlan, { entity, storm, x, z }: Counted, clock: number) {
    const flightSeconds = royale.goneAfter + 0.4;
    const to = readStorm(plan, storm, clock + royale.goneAfter, makeStormMoment());
    const [dx, dz] = [to.x - x, to.z - z];
    const pace = Math.min(thrownBy, Math.hypot(dx, dz) / royale.goneAfter) / (Math.hypot(dx, dz) || 1);
    const { velocity } = entity.get(CarTrait)!;
    setCarFromRoom(step, entity, { velocity: velocity.clone().set(dx * pace, (body.gravity * flightSeconds) / 2, dz * pace), mode: CarMode.Air, modeAt: readGameSeconds(step), tumbleTurns: 1, flightSeconds, isBoosting: false, slamAt: -1 });
}

/** Before a round nobody that is still in stands far from every storm: such a truck is set back beside the nearest. */
export function setBack(step: AuthoritativeStep, cars: readonly Counted[], clock: number) {
    const leg = readLegs()[readLegAt(clock)]!;
    if (leg.kind !== LegKind.Cut || clock < leg.to - royale.setsBack) return;
    for (const { entity, isOut, distance, seat, storm } of cars) if (!isOut && distance > royale.farthest) resetCar(step, entity, readArrival(step.world, seat, readGameSeconds(step), storm));
}
