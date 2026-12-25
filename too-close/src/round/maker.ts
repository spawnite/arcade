import {
    ConnectionState,
    ConnectionTrait,
    readControlled,
    readPlayerId,
    readPlayerName,
    readPlayers,
    readPrivateRoom,
    readSecondsSince,
    readTrait,
    type AuthoritativeStep,
    type PlayerEntity,
} from "@spawnite/engine/core";
import { LoadTrait, StandingTrait, waitsForPage } from "./roundRecord";

/** Set by the recorder and the checks alone: which storm comes first, when,
 *  and for how long. */
export const rehearsal: Record<string, string | undefined> =
    (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

export const isHeld = (player: PlayerEntity) => readTrait(player, ConnectionTrait)?.state === ConnectionState.Held;

export function readSeat(step: AuthoritativeStep, player: PlayerEntity) {
    const [car] = readControlled(step.world, player, StandingTrait);
    return car?.get(StandingTrait)?.seat ?? -1;
}

/** Whether a player's page has loaded for so long that nobody waits for it. */
function isStuck(step: AuthoritativeStep, player: PlayerEntity) {
    const [car] = readControlled(step.world, player, StandingTrait);
    const since = car?.get(LoadTrait)?.loadsSince ?? 0;
    return since > 0 && readSecondsSince(step, since) >= waitsForPage;
}

function findMaker(step: AuthoritativeStep) {
    const maker = readPrivateRoom(step.world)?.leaderPlayerId;
    //  A local room has no maker: a check names one.
    const named = rehearsal["TAKE_MAKER"];
    return readPlayers(step.world).find((each) => (maker ? readPlayerId(each) === maker : named && readPlayerName(each) === named));
}

/** The seat of whoever made this room, while that player is here and has the lobby before them. */
export function readMaker(step: AuthoritativeStep) {
    const player = findMaker(step);
    return !player || isHeld(player) || isStuck(step, player) ? -1 : readSeat(step, player);
}

/** Whether the host's connection dropped a moment ago and their seat is kept: nobody else leads the room for that long. */
export function isMakerAway(step: AuthoritativeStep) {
    const player = findMaker(step);
    return !!player && isHeld(player);
}
