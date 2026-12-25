import type { PlayerId, World } from "@spawnite/engine/core";

//  A search of the platform's queue holds the people it began with. The host's press stands for whoever is in the lobby:
//  when somebody comes or goes, the room takes the search back and asks again with everybody here.

/** Seconds between two asks, however quickly people come and go. The platform takes twelve a minute of each person, and ten at once. */
export const askRestSeconds = 2;
/** Seconds the platform has to answer that a search is taken back. */
const backSeconds = 8;
/** Seconds that a lobby says where the friends of its last search are: longer than a match, and gone by itself. */
const awaySeconds = 480;
/** How often in a row the platform may end a search for one who then stays. */
const mostEndings = 3;

/** The lobby's search as the room asked for it. */
export interface Asked {
    /** Whom the queue was asked for. */
    ids: ReadonlySet<PlayerId>;
    /** Whose press it was. The search ends with them. */
    by: PlayerId;
    /** The game second of the last ask, and what the platform calls it. */
    at: number;
    request: number;
    /** The game second it was taken back to be asked again, and what the platform calls that. */
    backAt?: number;
    back?: number;
    /** The platform said that it ended. */
    isEnded?: boolean;
    /** How often in a row it ended for the act of one who is still here. Undefined for the search of a press. */
    endings?: number;
}
export const asks = new WeakMap<World, Asked>();

export enum Again {
    /** Nothing to do, or nothing yet. */
    No = "no",
    TakeBack = "take-back",
    Ask = "ask",
    /** Its host is gone. */
    End = "end",
    /** The platform never took it back, and it still runs. */
    Resume = "resume",
    /** It ends each time, and nobody leaves. */
    GiveUp = "give-up",
}

export function decideAgain({ isHostHere, hasLeft, hasCome, isAwaited, isBack, isEnded, isListed, endings, sinceAsk, sinceBack }: {
    isHostHere: boolean;
    /** Somebody it was asked for is gone, or somebody is here it was not asked for. */
    hasLeft: boolean;
    hasCome: boolean;
    /** Somebody it was asked for lost the connection, and the room holds the seat: asked again now it would lose them. */
    isAwaited: boolean;
    /** It was taken back for this, or ended for one of them, and the platform has said that it ended. */
    isBack: boolean;
    isEnded: boolean;
    /** The platform still lists it. */
    isListed: boolean;
    /** How often in a row it ended for the act of one who is still here, such as another invite accepted: their seat goes later. */
    endings: number;
    sinceAsk: number;
    sinceBack: number;
}): Again {
    if (!isHostHere) return Again.End;
    if (!isBack) return hasLeft || (hasCome && !isAwaited) ? Again.TakeBack : Again.No;
    if (!isEnded && sinceBack < backSeconds) return Again.No;
    if (!isEnded && isListed) return Again.Resume;
    if (sinceAsk < askRestSeconds) return Again.No;
    if (hasLeft || endings === 0) return Again.Ask;
    if (endings > mostEndings) return Again.GiveUp;
    return sinceBack < askRestSeconds * 2 ** (endings - 1) ? Again.No : Again.Ask;
}

/** Who went from this lobby into a match, and when. */
const gone = new WeakMap<World, { ids: ReadonlySet<PlayerId>; at: number }>();
export const setGone = (world: World, ids: ReadonlySet<PlayerId>, at: number) => void gone.set(world, { ids, at });
/** Whom this lobby's last match took, until one of them is back. */
export function readGone(world: World, here: ReadonlySet<PlayerId>, now: number, isMoving: boolean) {
    const last = gone.get(world);
    if (!last) return undefined;
    if (!isMoving && (now - last.at > awaySeconds || [...last.ids].some((id) => here.has(id)))) return void gone.delete(world);
    return last.ids;
}
export const forgetGone = (world: World) => void gone.delete(world);
