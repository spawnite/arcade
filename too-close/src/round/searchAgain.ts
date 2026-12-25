import type { PlayerId, TicketRecord, World } from "@spawnite/engine/core";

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
    /** The platform took it. */
    isJoined?: boolean;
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

/** Seconds the platform's list may still hold a search after the answer that it ended. After them the list is believed. */
export const listSeconds = 20;

/** A search this lobby took out of the queue for good. */
export interface Canceled {
    /** What the platform calls the leave. */
    leave: number;
    /** What the lobby asked for it, where it did, and the tickets it was listed by. */
    request: number | undefined;
    /** The platform had taken what the lobby asked. */
    isJoined: boolean;
    tickets: ReadonlySet<string>;
    /** The game second of the leave, and then of its answer. */
    at: number;
    /** It counts as ended: the platform said so, or nobody is here to wait for its word. */
    isEnded: boolean;
}
const canceled = new WeakMap<World, readonly Canceled[]>();
export const keepCanceled = (world: World, search: Canceled) => void canceled.set(world, [...(canceled.get(world) ?? []), search]);

/** The platform's answer to a leave: it ended the search, held none, or let it run on. */
export type LeaveAnswer = { request: number; says: "ended" | "none" | "refused" };

/** What stands of these after the answers, and which of them the platform has just said are over. One that runs on is
 *  shown for as long as it is listed. */
export function hearLeaves(searches: readonly Canceled[], answers: readonly LeaveAnswer[], now: number): { kept: readonly Canceled[]; over: readonly Canceled[] } {
    const kept: Canceled[] = [];
    const over: Canceled[] = [];
    for (const each of searches) {
        const says = answers.find(({ request }) => request === each.leave)?.says;
        if (says === "ended" || says === "none") {
            over.push(each);
            //  None held yet: the lobby's own ask can still be on its way, and that search is real.
            kept.push({ ...each, isEnded: true, at: now, request: says === "none" && !each.isJoined ? undefined : each.request });
        } else if (!says && now - each.at <= listSeconds) kept.push(each);
    }
    return { kept, over };
}
export function hearCanceled(world: World, answers: readonly LeaveAnswer[], now: number) {
    const all = canceled.get(world);
    if (!all) return [];
    const { kept, over } = hearLeaves(all, answers, now);
    canceled.set(world, kept);
    return over;
}

/** Whether the list holds this search only because it lags behind the word that it ended. */
export const isAmong = (searches: readonly Canceled[], { id, joinRequest }: Pick<TicketRecord, "id" | "joinRequest">) =>
    searches.some(({ isEnded, request, tickets }) => isEnded && (tickets.has(id) || (joinRequest !== null && joinRequest === request)));
export const isCanceled = (world: World, ticket: Pick<TicketRecord, "id" | "joinRequest">) => isAmong(canceled.get(world) ?? [], ticket);
