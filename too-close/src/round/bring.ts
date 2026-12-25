import { readGameSeconds, setTrait, type AuthoritativeStep, type Entity } from "@spawnite/engine/core";
import { windRadius } from "../car/drive";
import { toldAhead } from "../storm/news";
import { findPlace, landHalf, readClear, readWay, type StormPlace, type StormTimes } from "../storm/path";
import { mostStorms, readRound, RoundTrait, stormSeconds } from "./roundRecord";

/** Metres a storm goes from the middle of its land, at the least: it turns no tighter. */
const leastReach = 100;
/** And before one that is up turns for another: a page that hears of it late, after some seconds with
 *  no word from the room, still has every storm it shows where it is. */
export const turnsAhead = 10;

/** Metres that any two storms keep between them for one more to come, but for two on their way to each other: no car
 *  is ever in the wind of two that stay two. */
export const safelyApart = windRadius * 2;

/** When a storm comes, and with both of the others the storm before it that it turns for and when. Without them it stays to the end. */
export type StormAsk = { from: number; into?: never; joinsAt?: never } | StormTimes;

const readTenth = (seconds: number) => Math.ceil(seconds * 10) / 10;

/** Adds a storm to the round that runs, a mode's or an event's one way to another, where it keeps farthest from the
 *  others or at a `place` of the caller's own. False, with nothing added, where any two would come too near each other
 *  before the round is over: the same ask is safe in one round and not in the next, so the caller has to look.
 *  An ask no round could grant throws. */
export function bringStorm(step: AuthoritativeStep, round: Entity, ask: StormAsk, place?: StormPlace) {
    const { seed, storms: before, startedAt } = readRound(round)!;
    const clock = readGameSeconds(step) - startedAt;
    //  Whole metres and tenths of a second, as the record asks for.
    const from = readTenth(ask.from);
    if (!(from < stormSeconds)) throw new Error("A storm comes while the round runs.");
    if (from < clock + toldAhead) throw new Error(`A storm is told of ${toldAhead} s before it is down.`);
    if (before.length >= mostStorms) throw new Error(`A round holds ${mostStorms} storms.`);
    let [into, joinsAt] = [-1, 0];
    if (ask.into !== undefined || ask.joinsAt !== undefined) {
        [into, joinsAt] = [ask.into ?? -1, readTenth(ask.joinsAt ?? Number.NaN)];
        const other = before[into];
        if (!other || !(joinsAt >= Math.max(from, other.from, clock + turnsAhead) && joinsAt <= stormSeconds))
            throw new Error(`A storm joins one before it in the list, once both are down, ${turnsAhead} s after it is told of and before the round is over.`);
    }
    const land = place ?? findPlace({ seed, storms: before }, { from, into, joinsAt }, stormSeconds);
    const [x, z, reach] = [Math.round(land.x), Math.round(land.z), Math.round(land.reach)];
    //  It wanders free over half its reach, and bends home from there.
    if (!(reach >= leastReach && Math.max(Math.abs(x), Math.abs(z)) + reach / 2 <= landHalf)) throw new Error(`A storm wanders at least ${leastReach} m, on the land.`);
    const row = { x, z, reach, from, into, joinsAt };
    const plan = { seed, storms: [...before, row] };
    if (readClear(plan, stormSeconds) < safelyApart) return false;
    setTrait(step, round, RoundTrait, { storms: [...before, { ...row, way: readWay(plan, before.length) }] });
    return true;
}
