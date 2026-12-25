import { readGameSeconds, type World } from "@spawnite/engine/core";
import { isInLobby } from "../round/entry";
import { findRound, isRoyale, readMyStanding, readRound, RoundPhase } from "../round/roundRecord";
import { readMatchEnd } from "../royale/rules";
import { finish } from "../views/camera/finish";
import { Moment } from "../views/camera/moment";
import { readMoment } from "../views/camera/watch";
import { readMatch } from "./match";

//  My own place among all who began, which stands on the picture from the match's last second until the lobby: over the play,
//  and then over the final's list. One reading for both, so the words are one and never leave.

/** The seconds after a match's last one, in which all still drive. */
export function readIsEnding(world: World) {
    const round = readRound(findRound(world));
    return !!round && isRoyale(round) && round.phase === RoundPhase.Storm && readGameSeconds(world) - round.startedAt >= readMatchEnd();
}

/** Nothing before it, nor for who came too late for the match. */
export function readOwnEnd(world: World) {
    const moment = readMoment();
    const isHeld = moment === Moment.Winner || moment === Moment.Board;
    if ((!isHeld && finish.age < 0) || isInLobby(world)) return null;
    const mine = readMyStanding(world);
    const match = mine && readMatch(world, readRound(findRound(world)), mine.seat, readGameSeconds(world));
    if (!match) return null;
    const { view, trucks } = match;
    const place = view.out?.overall ?? (mine.isOut ? 0 : finish.age >= 0 ? finish.place : (view.mine?.place ?? 0));
    if (place <= 0) return null;
    return { place, trucks, isOut: mine.isOut, isHeld, rows: view.board.length };
}
