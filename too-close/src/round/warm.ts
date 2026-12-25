import { addTrait, defineTrait, Reach, readMatch, readPlayerId, setTrait, type AuthoritativeStep, type Entity } from "@spawnite/engine/core";
import { isShowing } from "../royale/loading";
import { readRealPeople } from "../royale/seats";
import { readSent } from "./gather";
import { isHeld } from "./maker";
import { Line, RoundPhase, RoundTrait } from "./roundRecord";
import { countOnWay, noWait, stepSent, stepWait, warmWait, type Wait } from "./warmWait";

//  The waiting area of a public battle royale. Whoever comes drives at once round the crossroads, in one of the match's
//  own trucks among computer drivers, until enough people came or the time is up. Then every truck goes to its place and
//  the count runs. When it ends is worked out in warmWait.ts.

/** Seconds ahead that the storms' clock starts while a match fills: no storm is there. */
const farAhead = 600;

/** The waiting time of this match, on the round. */
export const WarmTrait = defineTrait("warmWait", {
        ...noWait,
        /** The game second the round it belongs to began to fill. */
        of: -1,
    }, { reach: Reach.Everyone });

/** Whom this match waits for, one id a line, which the room alone knows. */
const SentTrait = defineTrait("warmSent", { of: -1, known: "", came: "" }, { reach: Reach.Authority });

function keepSent(step: AuthoritativeStep, round: Entity, of: number, isFilling: boolean, sent: readonly string[], here: readonly string[]) {
    const had = round.get(SentTrait);
    const read = (ids: string | undefined) => (ids ? ids.split("\n") : []);
    //  Who left one wait is not on the way to the next.
    const next = stepSent({ known: had?.of === of ? read(had.known) : [], came: read(had?.came) }, isFilling, sent, here);
    const kept = { of, known: next.known.join("\n"), came: next.came.join("\n") };
    if (!had) addTrait(step, round, SentTrait, kept);
    else if (had.of !== of || had.known !== kept.known || had.came !== kept.came) setTrait(step, round, SentTrait, kept);
    return next;
}

/** What a round is set to when its match begins to fill. */
export const readWarmStart = (now: number) => ({ line: Line.Off as string, phase: RoundPhase.Warm as string, phaseAt: now, startedAt: now + farAhead, leg: -1, hasDrivers: true });

/** One step of the waiting time, and whether it was the last: then the match is dealt anew, with whoever is here. */
export function runWarm(step: AuthoritativeStep, round: Entity, now: number) {
    const { phaseAt } = round.get(RoundTrait)!;
    const had = round.get(WarmTrait);
    const was: Wait = had?.of === phaseAt ? had : noWait;
    const here = readRealPeople(step.world);
    const sent = readSent(readMatch(step));
    const awaited = keepSent(step, round, phaseAt, was.endsAt === 0 || now < was.endsAt, sent, here.map(readPlayerId));
    const people = here.map((player) => ({ isAwaited: !isHeld(player) && awaited.known.includes(readPlayerId(player)), isShown: isShowing(step, player) }));
    const { wait, isOver } = stepWait(was, now, people, countOnWay(awaited, sent));
    if (isOver) {
        setTrait(step, round, RoundTrait, { phase: RoundPhase.Ready, phaseAt: now, startedAt: now + warmWait.countSeconds, leg: -1 });
        return true;
    }
    const next = { ...wait, of: phaseAt };
    if (!had) addTrait(step, round, WarmTrait, next);
    else if (Object.entries(next).some(([key, value]) => had[key as keyof typeof had] !== value)) setTrait(step, round, WarmTrait, next);
    return false;
}
