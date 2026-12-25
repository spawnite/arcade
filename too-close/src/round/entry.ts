import { readControlled, readGameSeconds, readLocalPlayer, readPlayerName, readPlayers, type Entity, type World } from "@spawnite/engine/core";
import { readRealPeople } from "../royale/seats";
import { isKeptOut } from "./phones";
import { FriendsAwayTrait, LobbyTrait } from "./quick";
import { After, findRound, isQueued, Line, Mode, QuickState, readRound, StandingTrait, standings } from "./roundRecord";
import { readWay } from "./way";

//  What a page shows of the way in: one plain value for each state. The room decides all of it (quick.ts),
//  and ways.ts has the way out.

/** The lobby. */
export interface Entry {
    mode: Mode;
    /** I am the one who chooses and presses Play. */
    mayChoose: boolean;
    /** "match-on": I chose the lobby, and friends still drive in the match that runs in this room. */
    whyNot: "not-host" | "match-on" | null;
    /** Why the battle royale is closed here: this phone, or a friend's. */
    royaleWhyNot: "phone-me" | "phone-friend" | null;
    /** The private match's screen is open, for everybody here. */
    isPrivate: boolean;
    search: null | {
        state: "finding" | "stopping" | "found";
        /** Whole seconds since the press, counting up. */
        seconds: number;
        mayCancel: boolean;
    };
    /** The last search ended with no match: say so, and offer it again. */
    hasFailed: boolean;
    /** My friends are in a match that began without me: I may play, or wait for them here. */
    areFriendsAway: boolean;
    /** The host is one of those friends, still on the way out: Play is somebody else's in a moment. */
    isHostLeaving: boolean;
    /** Whom I wait for, or null where that is me: the host, or with "match-on" a friend who still plays. */
    host: string | null;
}

/** Whether this page shows the lobby though a match runs in its room: nothing of that match belongs on the screen then. */
export function isInLobby(world: World) {
    const round = readRound(findRound(world));
    const me = readLocalPlayer(world);
    return !!round && !!me && !round.isQuick && round.line !== Line.Waiting && readWay(me) === After.Home;
}

/** Undefined in a match of the queue, and while the lobby's own round runs, but for whoever chose the lobby meanwhile. */
export function readEntry(world: World): Entry | undefined {
    const entity = findRound(world);
    const round = readRound(entity);
    const me = readLocalPlayer(world);
    if (!entity || !round || !me || round.isQuick) return undefined;
    if (round.line !== Line.Waiting) return isInLobby(world) ? readMeanwhile(world, round.mode as Mode) : undefined;
    const quick = round.quick as QuickState;
    const mayChoose = round.starter < 0 || readControlled(world, me, StandingTrait)[0]?.get(StandingTrait)?.seat === round.starter;
    //  Their match is found, and I am not in it: nothing of their move is mine.
    const areFriendsAway = me.has(FriendsAwayTrait);
    const host = readPlayers(world).find((player) => readControlled(world, player, StandingTrait)[0]?.get(StandingTrait)?.seat === round.starter);
    const phones = readPlayers(world).filter(isKeptOut);
    return {
        mode: round.mode as Mode,
        mayChoose,
        whyNot: mayChoose ? null : "not-host",
        royaleWhyNot: phones.includes(me) ? "phone-me" : phones.length > 0 ? "phone-friend" : null,
        isPrivate: !!entity.get(LobbyTrait)?.isPrivate,
        search: isQueued(quick) && !(areFriendsAway && quick === QuickState.Found)
            ? {
                  state: quick === QuickState.Found ? "found" : quick === QuickState.Stopping ? "stopping" : "finding",
                  seconds: Math.max(0, Math.floor(readGameSeconds(world) - round.searchedAt)),
                  mayCancel: mayChoose && (quick === QuickState.Asking || quick === QuickState.Searching),
              }
            : null,
        hasFailed: quick === QuickState.Failed,
        areFriendsAway,
        isHostLeaving: areFriendsAway && !mayChoose && !host?.has(FriendsAwayTrait),
        host: mayChoose ? null : (world.query(standings).map((car) => car.get(StandingTrait)!).find(({ seat }) => seat === round.starter)?.name ?? null),
    };
}

/** The lobby of one who left a match that friends still play: they see it, and it starts nothing until those are done. */
function readMeanwhile(world: World, mode: Mode): Entry {
    const standingOf = (player: Entity) => readControlled(world, player, StandingTrait)[0]?.get(StandingTrait);
    const others = readRealPeople(world).filter((player) => player !== readLocalPlayer(world) && readWay(player) !== After.Home);
    const last = others.find((player) => !standingOf(player)?.isOut) ?? others[0];
    return { mode, mayChoose: false, whyNot: "match-on", royaleWhyNot: null, isPrivate: true, search: null, hasFailed: false, areFriendsAway: false, isHostLeaving: false, host: last ? readPlayerName(last) : null };
}
