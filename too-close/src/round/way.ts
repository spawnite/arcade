import { addTrait, defineTrait, QueueJoinRefusal, Reach, readTrait, setTrait, TicketEndReason, type AuthoritativeStep, type Entity, type PlayerEntity } from "@spawnite/engine/core";
import { After, friendSeconds } from "./roundRecord";

//  Where each person goes next from a match of the queue. On the player and not on the truck: a truck that is out
//  leaves the match, its driver does not.

export const WayTrait = defineTrait(
    "way",
    {
        after: After.None as string,
        /** The game second of that. */
        afterAt: 0,
        /** Whom this person came to the match with: the same for friends, "" before the room knows. */
        group: "",
    },
    { reach: Reach.Everyone },
);
/** What the room alone knows of a person's search. */
const SeekTrait = defineTrait(
    "seek",
    {
        /** The platform's list has held it. */
        isListed: false,
        /** The game second somebody of us took it back, until the platform says it ended. */
        endingAt: -1,
        /** Pressed Play again and took it back since: a search that ends then is not begun again. */
        isWilling: true,
    },
    { reach: Reach.Authority },
);
export const readSeek = (player: Entity) => readTrait(player, SeekTrait) ?? { isListed: false, endingAt: -1, isWilling: true };
export function setSeek(step: AuthoritativeStep, player: PlayerEntity, seek: { isListed?: boolean; endingAt?: number; isWilling?: boolean }) {
    if (player.has(SeekTrait)) setTrait(step, player, SeekTrait, seek);
    else addTrait(step, player, SeekTrait, seek);
}

export const readWay = (player: Entity) => (readTrait(player, WayTrait)?.after ?? After.None) as After;
export const readWaySince = (player: Entity) => readTrait(player, WayTrait)?.afterAt ?? 0;

export const readGroup = (player: Entity) => readTrait(player, WayTrait)?.group ?? "";

export function setGroup(step: AuthoritativeStep, player: PlayerEntity, group: string) {
    if (!player.has(WayTrait)) addTrait(step, player, WayTrait, { group });
    else if (readGroup(player) !== group) setTrait(step, player, WayTrait, { group });
}

export function setWay(step: AuthoritativeStep, player: PlayerEntity, after: After, now: number) {
    if (readWay(player) === after) return;
    if (player.has(WayTrait)) setTrait(step, player, WayTrait, { after, afterAt: now });
    else addTrait(step, player, WayTrait, { after, afterAt: now });
}

/** An answer of the platform's that never came, and a match nobody was brought to: the platform gives a match's players
 *  60 seconds to be reached. */
export const answerSeconds = 30;
/** A way home cannot be taken back, so the buttons come again after this long. One that opens later still takes them. */
const moveSeconds = 20;
export const foundSeconds = 75;
/** The end of a search somebody took back, where the platform never says it. */
export const endingSeconds = 8;

/** Ends of a search that say nothing against the others in it: a friend ended it, or left. */
const friendsEnds: readonly TicketEndReason[] = [TicketEndReason.Left, TicketEndReason.GroupChanged, TicketEndReason.MemberMissed];

/** What the platform made of one person's choice, this step. */
export function decideWay({ after, since, joined, ended, isFound, isHomeRefused, hasTicket, isListed, isWilling }: {
    after: After;
    /** Seconds in this state. */
    since: number;
    /** This step's answers: the join's refusal, or null for a yes, and the search's end. */
    joined?: QueueJoinRefusal | null;
    ended?: TicketEndReason;
    /** A match has this person: its room takes them, whatever they pressed since. */
    isFound: boolean;
    isHomeRefused: boolean;
    /** The platform lists a search with this person. */
    hasTicket: boolean;
    /** Or has listed it before. */
    isListed: boolean;
    /** Has not taken Play again back. */
    isWilling: boolean;
}): After {
    if (isFound) return After.Found;
    switch (after) {
        case After.Asking:
        case After.Searching:
        case After.Found:
            if (ended) return isWilling && friendsEnds.includes(ended) ? After.Waits : After.Failed;
            break;
        case After.Home:
            return isHomeRefused || since > moveSeconds ? After.Refused : after;
        default:
            return after;
    }
    if (after === After.Asking) {
        if (hasTicket || joined === null || joined === QueueJoinRefusal.AlreadyQueued) return After.Searching;
        return joined || since > answerSeconds ? After.Failed : after;
    }
    //  A match nobody was brought to gives the search back.
    if (after === After.Found) return since > foundSeconds ? (hasTicket ? After.Searching : After.Failed) : after;
    if (hasTicket) return after;
    //  Off the list with no end said: its match took it. The list may lag behind the queue's yes.
    if (isListed) return After.Found;
    return since > answerSeconds ? After.Failed : after;
}

/** Whether this person still has to say where to go. */
export const isOpen = (after: After) => after === After.None || after === After.Failed || after === After.Refused;

/** The second from which friends who pressed wait for no other: counted from the board, or from the first press if that
 *  is later, and no later than the board's end. */
export const readFriendsCall = (phaseAt: number, lastCallAt: number, group: readonly Entity[]) =>
    Math.min(lastCallAt, friendSeconds + Math.max(phaseAt, Math.min(...group.filter((player) => readWay(player) === After.Waits).map(readWaySince))));

/** Friends go to the next match together: who of a group is queued now, and whom they wait for, by their places in the
 *  list. Only who pressed ever goes, and only once the search they took back has ended, for each of them. */
export function decideGroup(members: readonly { after: After; isHeld: boolean; isEnding: boolean }[], isLastCall: boolean) {
    const at = members.map((_, index) => index);
    const goes = at.filter((index) => members[index]!.after === After.Waits && !members[index]!.isHeld);
    if (goes.length === 0 || members.some(({ isEnding }) => isEnding)) return { goes: [], waitsFor: [] };
    //  A friend whose connection dropped may be back within the seat's hold.
    //  Nor does anybody go apart from a friend whose search is still on.
    if (!isLastCall && members.some(({ after }) => after === After.Asking || after === After.Searching)) return { goes: [], waitsFor: [] };
    const waitsFor = isLastCall ? [] : at.filter((index) => isOpen(members[index]!.after) || (members[index]!.isHeld && members[index]!.after === After.Waits));
    return { goes: waitsFor.length > 0 ? [] : goes, waitsFor };
}
