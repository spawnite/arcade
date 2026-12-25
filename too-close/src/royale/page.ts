import { readPaid, RoundPhase } from "../round/roundRecord";
import { readJoin, type StormPlan } from "../storm/path";
import { royale } from "./numbers";
import { compare, isLastLeg, LegKind, readCrewOf, readGoOnOf, readLegAt, readLegs, readOwnAt, readTimes, type Runner } from "./rules";

//  What a screen may say of a match, pure: every word and mark reads this, and works nothing out for itself.

export enum Stage {
    /** The trucks stand before their storms. */
    Count = "count",
    Round = "round",
    /** Who goes on is said, and the storms drive at each other. */
    Cut = "cut",
    Board = "board",
}

/** A truck as the room's record has it. */
export interface Listed extends Runner {
    /** The storm that pays it. */
    storm: number;
    /** The one it was given at the start. */
    own: number;
    isOut: boolean;
    /** Its place at the end of the last round it was in, from 1, or 0. */
    place: number;
    /** The round it went out after, or -1. */
    outAfter: number;
    /** Its place among all trucks at the last cut it was in, those that went on first, from 1, or 0. */
    overall?: number;
    /** What people who came together share, or -1. */
    party?: number;
    /** Its driver was away, and has it again. */
    isBack?: boolean;
}

/** A truck's own storm and where it stands among the trucks of it. The one read of that: a mark, an arrow, a list, a
 *  camera and a word all take it from here. */
export interface MyTornado {
    /** Its place in the round's list by now, through every joining: `readStorms(round, clock)[storm]` is where it stands. */
    storm: number;
    /** "3rd of 8": the place, from 1, in a cut as the room gave it, and how many trucks it is counted with. */
    place: number;
    of: number;
    /** How many of those go on from this round, 0 in the final, and whether this truck is one of them as it stands. */
    goOn: number;
    isThrough: boolean;
    /** The seat of who holds the storm's first paid place, or while it pays nobody of the nearest truck that is in and has
     *  it for its own, or -1. */
    closest: number;
    /** The seats of all of them, best first. */
    seats: number[];
}

export interface MatchView<Truck extends Listed = Listed> {
    stage: Stage;
    /** The round that runs, or in a cut the one that ended: from 0, of `rounds`. */
    round: number;
    rounds: number;
    isFinal: boolean;
    /** Seconds until this stage ends. */
    left: number;
    /** Seconds until the storms begin to pay, while the trucks drive out to them at the start, and not there from then on. */
    paysIn?: number;
    /** The last seconds of a round pay more, */
    isDouble: boolean;
    /** so many times over: 2, and 3 in the final. 1 at every other time. */
    times: number;
    /** How many of the board go on from this round, 0 in the final: 4 of the 8 at each storm. */
    goOn: number;
    /** Trucks still in, over all storms, and in a cut those that go on: the one count of who is left. */
    running: number;
    /** By their places in the round's list: how many trucks that are in are at each, none at one that is part of another, and
     *  the one it is about to join, or -1. */
    storms: { trucks: number; into: number }[];
    /** Seconds until the last two that become one in this cut are one, told of a little before the cut, */
    joinsIn?: number;
    /** and how many storms there are then. */
    after?: number;
    /** The trucks I am counted with, best first, those of my own storm: whoever stands before `goOn` goes on. */
    board: Truck[];
    /** Mine, or nothing for a truck that never had one. */
    tornado?: MyTornado;
    /** For who is out, from the step of the cut on: "19th of 32", "5th at your tornado", "top 4 went on". Nothing for who came
     *  too late for this match. */
    out?: { overall: number; trucks: number; place: number; goOn: number };
    mine?: {
        isOut: boolean;
        /** From 1 on that board, or where I ended. */
        place: number;
        /** Whether I would go on, or in a cut do. */
        isThrough: boolean;
        /** Points between me and the first truck on the other side of the line. */
        gap: number;
        /** I was away, and this is the truck I had. */
        isBack?: boolean;
    };
}

interface Round {
    phase: string;
    seed: number;
    storms: StormPlan["storms"];
    onAStorm: number;
    paid?: Parameters<typeof readPaid>[0]["paid"];
}

/** `clock` is the storm's, below 0 in the count. */
export function readMatchView<Truck extends Listed>(round: Round, trucks: readonly Truck[], mySeat: number, clock: number): MatchView<Truck> {
    const legs = readLegs();
    const leg = legs[readLegAt(Math.max(0, clock))]!;
    const stage = round.phase === RoundPhase.Over ? Stage.Board : clock < 0 ? Stage.Count : leg.kind === LegKind.Cut ? Stage.Cut : Stage.Round;
    const isFinal = isLastLeg(leg);
    const goOn = isFinal ? 0 : readGoOnOf(leg.round, round.onAStorm);
    const me = trucks.find(({ seat }) => seat === mySeat);
    const isDecided = stage === Stage.Cut || stage === Stage.Board || clock >= leg.to;
    //  Who drives along with no truck of the match is counted with those of the first storm that is up.
    const crewOf = ({ own }: Listed) => readCrewOf(round.storms, own, leg.round);
    const crew = me ? crewOf(me) : 0;
    const wasIn = (truck: Listed) => !truck.isOut || (isDecided && truck.outAfter === leg.round);
    const board = trucks
        .filter((truck) => crewOf(truck) === crew && wasIn(truck))
        .sort((a, b) => (isDecided && a.place > 0 && b.place > 0 ? a.place - b.place : compare(a, b)));
    const at = board.findIndex(({ seat }) => seat === mySeat);
    const isThrough = at >= 0 && !me!.isOut && (isFinal || at < goOn);
    const other = at < 0 ? undefined : board[isFinal ? (at === 0 ? 1 : 0) : at < goOn ? goOn : goOn - 1];
    return {
        stage,
        round: leg.round,
        rounds: royale.storms.length,
        isFinal,
        left: stage === Stage.Board ? 0 : clock < 0 ? -clock : Math.max(0, leg.to - clock),
        ...(stage === Stage.Round && clock < royale.rests ? { paysIn: royale.rests - clock } : {}),
        isDouble: stage === Stage.Round && readTimes(clock) > 1,
        times: stage === Stage.Round ? Math.max(1, readTimes(clock)) : 1,
        goOn,
        running: stage === Stage.Cut ? countThrough(trucks.filter(wasIn).map(crewOf), goOn) : trucks.filter(({ isOut }) => !isOut).length,
        ...readStormsOf(round, trucks, clock),
        board,
        ...(me && me.own >= 0 ? { tornado: readTornado(round, me, board, clock, goOn, at, isThrough) } : {}),
        ...(me?.isOut && me.outAfter >= 0 ? { out: { overall: me.overall ?? 0, trucks: royale.storms[0]! * round.onAStorm, place: me.place, goOn: readGoOnOf(me.outAfter, round.onAStorm) } } : {}),
        ...(me ? { mine: { isOut: me.isOut, place: at >= 0 ? at + 1 : me.place, isThrough, gap: other ? Math.abs(me.points - other.points) : 0, isBack: me.isBack === true } } : {}),
    };
}

/** How many go on from a cut, by the storm of each truck that was in. Counted by the rule: the room's word of who is out
 *  comes truck by truck, those of computer drivers last. */
function countThrough(crews: readonly number[], goOn: number) {
    return [...new Set(crews)].reduce((sum, crew) => sum + Math.min(goOn, crews.filter((each) => each === crew).length), 0);
}

function readTornado(round: Round, me: Listed, board: readonly Listed[], clock: number, goOn: number, at: number, isThrough: boolean): MyTornado {
    const running = board.filter(({ isOut }) => !isOut);
    const closest = running.reduce<Listed | undefined>((best, truck) => (best && best.distance <= truck.distance ? best : truck), undefined);
    const storm = royale.pays === "own" ? readOwnAt(round, me.own, Math.max(0, clock)) : me.storm;
    const [holds = -1] = round.paid ? readPaid({ paid: round.paid }, storm) : [];
    return {
        storm,
        place: at >= 0 ? at + 1 : me.place,
        of: board.length,
        goOn,
        isThrough,
        closest: holds >= 0 ? holds : (closest?.seat ?? -1),
        seats: board.map(({ seat }) => seat),
    };
}

/** Whom somebody without a truck may watch, the best to watch first: who came with me, then those of my own storm from the
 *  one just before me up, then the others from the nearest to my own place. Empty only when nobody is in. */
export function readWatchable(round: Pick<Round, "storms">, trucks: readonly Listed[], mySeat: number, clock: number): number[] {
    const me = trucks.find(({ seat }) => seat === mySeat);
    const at = readLegs()[readLegAt(Math.max(0, clock))]!.round;
    const crewOf = ({ own }: Listed, after: number) => readCrewOf(round.storms, own, Math.max(0, after));
    const after = me && me.outAfter >= 0 ? me.outAfter : at;
    const rank = (truck: Listed) => (me && (me.party ?? -1) >= 0 && truck.party === me.party ? 0 : me && crewOf(truck, after) === crewOf(me, after) ? 1 : 2);
    const far = (truck: Listed) => Math.abs((truck.overall ?? 0) - (me?.overall ?? 0));
    return trucks
        .filter(({ isOut, seat }) => !isOut && seat !== mySeat)
        .sort((a, b) => rank(a) - rank(b) || far(a) - far(b) || compare(a, b))
        .map(({ seat }) => seat);
}

/** The storms of the list with the trucks at each, and the joining that comes next, from a little before its cut until
 *  the last two are one. */
function readStormsOf(round: Round, trucks: readonly Listed[], clock: number): Pick<MatchView, "storms" | "joinsIn" | "after"> {
    const storms = round.storms.map((_, storm) => ({ trucks: trucks.filter((truck) => !truck.isOut && truck.storm === storm).length, into: -1 }));
    const cut = readLegs().find((leg) => leg.kind === LegKind.Cut && clock < leg.to);
    if (!cut || round.phase === RoundPhase.Over || clock < cut.from - royale.toldBefore) return { storms };
    let last = 0;
    for (const [storm, { into, joinsAt }] of round.storms.entries()) {
        if (into < 0 || joinsAt >= cut.to) continue;
        const joined = readJoin(round, storm);
        last = Math.max(last, joined);
        if (clock < joined) storms[storm]!.into = into;
    }
    return last > clock ? { storms, joinsIn: last - clock, after: royale.storms[cut.round + 1]! } : { storms };
}
