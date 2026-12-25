import { defineTrait, randomInt, Reach, setTrait, type AuthoritativeStep, type Entity } from "@spawnite/engine/core";
import { toldAhead } from "../storm/news";
import { findNearPlaces } from "../storm/path";
import { bringStorm } from "./bring";
import { rehearsal } from "./maker";
import { readRound } from "./roundRecord";

//  In some rounds a second storm comes down, and the pack has to choose. The room alone knows of it until its row is in
//  the round's record.

/** Whether a round may draw a second storm. Off, every round is the chase with its one storm, step for step: nothing is
 *  drawn, written or told. A room started with TAKE_SECOND, or with TAKE_ASKS for a page's `?second`, brings one anyway. */
export const drawsSecond: boolean = false;

/** The seconds of the storm's clock between which it touches down. */
export const comesFrom: [earliest: number, latest: number] = [50, 70];
/** Seconds after it is down that the two turn for each other. */
export const staysFor = 45;
/** Seconds before anybody is told of it that its row is written: a page works out its way in that time. */
const writtenAhead = 2;
/** The places tried, one a step. Of 400 rounds one would have none. */
const placesTried = 4;

export const SecondTrait = defineTrait(
    "secondStorm",
    {
        /** The storm's clock as it touches down, 0 for a round with none. */
        from: 0,
        tried: 0,
        /** What a page asked for, for every round of this room: a clock, 0 for one drawn, -1 for nothing. */
        asked: -1,
    },
    { reach: Reach.Authority },
);

const drawClock = (step: AuthoritativeStep) => randomInt(step, ...comesFrom);

/** The clock this round's second storm comes at, 0 for none: one round in two where that is on, or what a recording names. */
export function drawSecond(step: AuthoritativeStep, isOn = drawsSecond) {
    const named = rehearsal["TAKE_SECOND"];
    if (named === "none") return 0;
    if (named === "always") return drawClock(step);
    if (named) return Number(named);
    return isOn && randomInt(step, 0, 1) === 1 ? drawClock(step) : 0;
}

/** For a new round. */
export function planSecond(step: AuthoritativeStep, round: Entity) {
    const { asked } = round.get(SecondTrait)!;
    setTrait(step, round, SecondTrait, { from: asked < 0 ? drawSecond(step) : asked || drawClock(step), tried: 0 });
}

/** What the page of a play link asks for, now and in every round after. */
export function askSecond(step: AuthoritativeStep, round: Entity, asked: number, clock: number) {
    const from = Math.max(asked || drawClock(step), Math.ceil(clock) + toldAhead + writtenAhead);
    setTrait(step, round, SecondTrait, { asked, from: from <= comesFrom[1] ? from : 0, tried: 0 });
}

/** Writes it into the round as its time comes. A round that has no place for it stays as it is, and nothing is said. */
export function stepSecond(step: AuthoritativeStep, round: Entity, clock: number) {
    const { from, tried } = round.get(SecondTrait)!;
    if (from === 0 || clock < from - toldAhead - writtenAhead) return;
    const plan = readRound(round)!;
    const ask = { from, into: 0, joinsAt: from + staysFor };
    const place = findNearPlaces(plan, ask)[tried];
    //  It is told of in time or not at all.
    const canCome = plan.storms.length === 1 && clock <= from - toldAhead && tried < placesTried && place;
    const isOver = !canCome || bringStorm(step, round, ask, place);
    setTrait(step, round, SecondTrait, isOver ? { from: 0 } : { tried: tried + 1 });
}
