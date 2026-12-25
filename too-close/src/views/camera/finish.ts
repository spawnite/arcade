import { readGameSeconds, type World } from "@spawnite/engine/core";
import { findRound, isRoyale, readMyStanding, readRound, RoundPhase, StandingTrait, standings } from "../../round/roundRecord";
import { royale } from "../../royale/numbers";
import { readMatchEnd } from "../../royale/rules";
import { winnerStage } from "./winner";

//  The seconds after a match's last one, in which everybody still drives: my place hits the picture, and a gold light goes
//  up at the winner's truck. The words, the light, the sparks and the sound read it, stepped once a picture.

/** Seconds after the last one that it comes: the end is heard first, and the room's word of the places is here by then. */
export const comesAt = 0.35;

export const finish = {
    /** Seconds it has stood, or below 0 while there is none. */
    age: -1,
    /** The winner's seat, or -1. */
    winner: -1,
    /** My own place, or 0 for who drove no more. */
    place: 0,
    /** Of how many. */
    trucks: 0,
};
const none = { age: -1, winner: -1, place: 0, trucks: 0 };

export function stepFinish(world: World, seconds: number) {
    const round = readRound(findRound(world));
    //  It stands until the dust has closed over it.
    if (finish.age >= 0 && round?.phase === RoundPhase.Over && !winnerStage.isUp) return void (finish.age += seconds);
    const age = round && isRoyale(round) && round.phase === RoundPhase.Storm ? readGameSeconds(world) - round.startedAt - readMatchEnd() - comesAt : -1;
    //  The room gives all places of the final in one step. Until they are here nothing is told: a place never changes on the picture.
    const winner = age < 0 ? undefined : world.query(standings).map((entity) => entity.get(StandingTrait)!).find(({ isOut, place }) => !isOut && place === 1);
    if (!round || !winner) return void Object.assign(finish, none);
    const mine = readMyStanding(world);
    Object.assign(finish, { age: finish.age < 0 ? 0 : finish.age + seconds, winner: winner.seat, place: mine && !mine.isOut ? mine.place : 0, trucks: royale.storms[0]! * round.onAStorm });
}
