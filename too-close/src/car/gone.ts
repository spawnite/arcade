import { createQuery, defineTrait, destroy, editGrid, findEntity, grid, Reach, readTrait, spawn, type AuthoritativeStep, type PredictedStep, type World } from "@spawnite/engine/core";
import { RoundPhase } from "../round/roundRecord";
import type { StormPlan } from "../storm/path";
import { props } from "../world/props";
import { readTimes } from "../world/solids";

//  What trucks have broken in a round. The room's list is the truth and reaches every page, one that comes late too. A
//  driver's own page knows what its truck broke a moment before that word comes, and notes it.

/** The room's list: for each thing the tick of the round it was broken at, from 1, or 0 for one no truck has touched. */
export const GoneTrait = defineTrait("gone", { round: 0, at: grid(Uint16Array, [props.length]) }, { reach: Reach.Everyone });
const lists = createQuery(GoneTrait);

/** The tick of a round's clock, as the list has it. */
export const readTick = (clock: number) => Math.min(65535, Math.max(0, Math.round(clock * 60)) + 1);

/** Whose list a moment is in, the seconds it runs, and whether storms take things in it. Nothing while no truck drives. */
export interface LandRound {
    key: number;
    clock: number;
    hasStorms: boolean;
}
export function readLandRound(round: { readonly phase: string; readonly startedAt: number; readonly phaseAt: number } | undefined, now: number): LandRound | undefined {
    if (!round || round.phase === RoundPhase.Ready) return undefined;
    //  While a match fills, trucks drive with no storm about. What they break then is whole again as it starts.
    if (round.phase === "warm") return { key: round.phaseAt, clock: Math.max(0, now - round.phaseAt), hasStorms: false };
    return { key: round.startedAt, clock: Math.max(0, now - round.startedAt), hasStorms: true };
}

/** A round's list, or nothing before anything was broken in it. */
export function readGone(world: World, key: number) {
    const held = findEntity(world, lists);
    const gone = held && readTrait(held, GoneTrait);
    return gone && gone.round === key ? gone.at : undefined;
}

/** What this page's own truck broke, by the tick it did. */
interface Own {
    round: number;
    at: Map<number, number>;
}
const owns = new WeakMap<World, Own>();
/** Ticks the room may take to say the same before a page drops its own word. */
const waitsFor = 90;

/** What stands at one tick of a round, and the word that something was broken in it. */
export interface Standing {
    isStanding(prop: number): boolean;
    burst(prop: number): void;
}

export function readStanding(step: PredictedStep, { key, clock, hasStorms }: LandRound, plan: StormPlan, until: number): Standing {
    const tick = readTick(clock);
    const taken = hasStorms ? readTimes(plan, until, !step.authoritative) : undefined;
    const told = readGone(step.world, key);
    const isWhole = (prop: number) => (!taken || taken[prop]! > clock) && !isBefore(told?.readAt(prop) ?? 0, tick);
    if (step.authoritative) return { isStanding: isWhole, burst: (prop) => write(step, key, prop, tick) };
    let own = owns.get(step.world);
    if (own?.round !== key) owns.set(step.world, (own = { round: key, at: new Map() }));
    const { at } = own;
    //  A page drives the same ticks again after the room's word: what it broke in them it breaks again.
    for (const [prop, when] of at) if (when >= tick || tick - when > waitsFor) at.delete(prop);
    return { isStanding: (prop) => isWhole(prop) && !isBefore(at.get(prop) ?? 0, tick), burst: (prop) => void at.set(prop, tick) };
}
/** Whether a heavy thing still stands: only storms take one. */
export function readHeavies(plan: StormPlan, land: LandRound | undefined, until: number) {
    if (!land?.hasStorms) return () => true;
    const taken = readTimes(plan, until);
    return (prop: number) => taken[prop]! > land.clock;
}
/** Two trucks that meet a thing in one tick both break it. */
const isBefore = (when: number, tick: number) => when > 0 && when < tick;

function write(step: AuthoritativeStep, key: number, prop: number, tick: number) {
    let held = findEntity(step.world, lists);
    if (held && readTrait(held, GoneTrait)?.round !== key) {
        destroy(step, held);
        held = undefined;
    }
    held ??= spawn(step, { traits: [GoneTrait({ round: key })] });
    const cells = editGrid(step, held, GoneTrait.fields.at);
    if (readTrait(held, GoneTrait)!.at.readAt(prop) === 0) cells.setAt(prop, tick);
}
