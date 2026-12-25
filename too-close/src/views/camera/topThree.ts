import type { World } from "@spawnite/engine/core";
import { CarTrait } from "../../car/car";
import { makeTrail, readBurn, readTrail } from "../../royale/fire";
import { findRound, readRound, StandingTrait, standings } from "../../round/roundRecord";
import { makeStormMoment, readStorm } from "../../storm/path";
import { clearGround } from "../land/scar";
import { Moment } from "./moment";
import { readMoment } from "./watch";
import { clearStage, findStage, standAt, winnerStage } from "./winner";

/** The trucks on the last picture, the winner first: those of the final by their places. Fewer where fewer are left. */
export function readFirst(world: World) {
    return world
        .query(standings)
        .map((entity) => ({ entity, ...entity.get(StandingTrait)! }))
        .filter(({ isOut, place }) => !isOut && place >= 1 && place <= 3)
        .sort((a, b) => a.place - b.place);
}

const trail = makeTrail();
const last = makeStormMoment();

/** Sets the last picture up as the dust is closed, and takes it down with the next. Once a picture, before the trucks are read. */
export function stepTopThree(world: World, seconds: number) {
    const moment = readMoment();
    if (moment !== Moment.Winner && moment !== Moment.Board) {
        if (winnerStage.isUp) clearStage();
        return;
    }
    if (winnerStage.isUp) return void (winnerStage.age += seconds);
    const round = readRound(findRound(world));
    const first = readFirst(world);
    const winner = first.map(({ entity }) => entity.get(CarTrait)?.position).find((each) => each);
    if (!round || !winner) return;
    const until = Math.max(0, round.phaseAt - round.startedAt);
    //  The last storm is the one that joined no other.
    const storm = readStorm(round, Math.max(0, round.storms.findIndex(({ into }) => into < 0)), until, last);
    readTrail(round, until, trail);
    const { middle, way } = findStage(storm, winner, (x, z) => readBurn(trail, x, z) >= 0);
    clearStage();
    clearGround(middle, way);
    const places = standAt(middle, way);
    for (const { seat, place } of first) winnerStage.stands.set(seat, places[place - 1]!);
    for (const entity of world.query(standings)) {
        const { seat } = entity.get(StandingTrait)!;
        if (!winnerStage.stands.has(seat)) winnerStage.cleared.add(seat);
    }
    Object.assign(winnerStage, { isUp: true, seat: first[0]!.seat, until, middle, way });
}
