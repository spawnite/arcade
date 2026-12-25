import type { Entity, World } from "@spawnite/engine/core";
import { isFilling, isRoyale, readMyStanding, RoundPhase, standings, StandingTrait, type readRound } from "../round/roundRecord";
import { readMatchView, type Listed, type MatchView } from "../royale/page";
import { royale } from "../royale/numbers";
import { isLastLeg, readLegs } from "../royale/rules";
import { readFriends } from "./matchWords";

/** A truck of the match as the screens show it. */
export interface MatchTruck extends Listed {
    entity: Entity;
    name: string;
    paint: number;
    isPerson: boolean;
    isReady: boolean;
}

export interface Match {
    /** `isWarm` while the match fills: nothing of the round is shown then (WaitLine.tsx). */
    view: MatchView<MatchTruck> & { isWarm?: true };
    /** The seats that are paid no more. */
    out: ReadonlySet<number>;
    /** The round I went out after, or -1. */
    outAfter: number;
    /** My own seat, and while I watch the one of who I watch: my own again on the final's board. */
    seat: number;
    /** The truck of that seat in this match. */
    own?: MatchTruck;
    /** How many began it. */
    trucks: number;
    /** The seats of the people I came with, also while I watch another. */
    friends?: ReadonlySet<number>;
}

/** Seconds a board stands before its places are read again: two that score side by side would trade at every picture. */
const standsFor = 0.4;

/** The match by the room's last word, or nothing while none runs. */
export function readMatch(world: World, round: ReturnType<typeof readRound>, mySeat: number, now: number): Match | undefined {
    if (!round || !isRoyale(round) || round.leg < 0) return undefined;
    const trucks = world.query(standings).map((entity): MatchTruck => ({ entity, ...entity.get(StandingTrait)! }));
    const leg = readLegs()[round.leg]!;
    const clock = now - round.startedAt;
    //  The page's clock may pass a cut before the room's word of who goes on is here: the stage waits for it.
    const isBefore = round.phase === RoundPhase.Ready || isFilling(round);
    const told = isBefore ? Math.min(clock, -0.001) : Math.max(leg.from, isLastLeg(leg) ? clock : Math.min(clock, leg.to - 0.001));
    const own = trucks.find(({ seat }) => seat === mySeat);
    return {
        //  Nothing is left of it all that while: a rest of the last second would be counted again at each reading.
        view: { ...readMatchView(round, trucks, mySeat, told), ...(!isBefore && clock >= leg.to ? { left: 0 } : {}), ...(isFilling(round) ? { isWarm: true } : {}) },
        out: new Set(trucks.filter(({ isOut }) => isOut).map(({ seat }) => seat)),
        outAfter: own?.outAfter ?? -1,
        seat: mySeat,
        own,
        trucks: royale.storms[0]! * round.onAStorm,
        friends: readFriends(trucks, readMyStanding(world)),
    };
}

/** The same for every picture: its places settle, and its seconds run. */
export function makeMatchReader() {
    let match: Match | undefined;
    let state = "";
    let readAt = 0;
    let left = 0;
    let joinsIn: number | undefined;
    let paysIn: number | undefined;
    return (world: World, round: ReturnType<typeof readRound>, mySeat: number, now: number) => {
        const next = round ? `${round.mode} ${round.leg} ${round.phase} ${round.line} ${round.startedAt} ${mySeat}` : "";
        if (next !== state || now < readAt || now - readAt >= standsFor) {
            state = next;
            readAt = now;
            match = readMatch(world, round, mySeat, now);
            left = match?.view.left ?? 0;
            joinsIn = match?.view.joinsIn;
            paysIn = match?.view.paysIn;
        } else if (match) {
            match.view.left = Math.max(0, left - (now - readAt));
            if (joinsIn !== undefined) match.view.joinsIn = Math.max(0, joinsIn - (now - readAt));
            if (paysIn !== undefined) match.view.paysIn = Math.max(0, paysIn - (now - readAt));
        }
        return match;
    };
}
