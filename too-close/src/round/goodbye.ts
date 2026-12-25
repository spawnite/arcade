import {
    defineCommand,
    definePlugin,
    defineSystem,
    endRejoinHold,
    endRoom,
    Phase,
    readBackfill,
    readCommands,
    readGameSeconds,
    readMatch,
    readPlayerId,
    readPrivateRoom,
    readTickets,
    type AuthoritativeStep,
    type PlayerEntity,
    type World,
} from "@spawnite/engine/core";
import { isQueueRoom } from "../room";
import { readRealPeople } from "../royale/seats";
import { isHeld } from "./maker";

//  The platform keeps a room whose last page closed for a minute, and counts it among the rooms this game may hold. One
//  that everybody left by closing the page ends sooner.

/** Seconds from the last page's goodbye to the room's end: a page that only loads anew says goodbye too, and is back
 *  within them. Less than the 30 s a seat is held: seats that end by themselves leave the room its whole minute. */
export const goodbyeSeconds = 25;
/** What a connection lost without a goodbye, such as a phone's that went to send the invite, leaves the room beyond the
 *  hold on its seat: with the hold's 30 s the platform's own minute. */
const keptSeconds = 30;
/** A page that is still there this long after its goodbye did not go. */
const stayedSeconds = 3;
/** From the seats given up to the room's end: the platform hears of them first, or it opens a lobby for people who left.
 *  The room hears of a friend whose page loads in the same answers, which come 5 s apart. */
export const letGoSeconds = 6;
/** A goodbye this old is no page that only loads anew. */
const goneSeconds = 10;

export enum Farewell {
    Stay = "stay",
    /** Give up the seats held for those who said goodbye. */
    LetGo = "let-go",
    End = "end",
}

/** What a room does about the people who said goodbye. */
export function decideFarewell({ now, people, keepUntil, isAwaited, letGoAt }: {
    now: number;
    /** Everybody with a seat here, and the second of each one's goodbye. */
    people: readonly { isHeld: boolean; byeAt: number | undefined }[];
    /** Until then somebody may come back whose connection was lost. */
    keepUntil: number;
    /** A search of theirs is under way, or somebody is on the way here. */
    isAwaited: boolean;
    /** When the seats were given up, if nobody came since. */
    letGoAt?: number | undefined;
}): Farewell {
    if (isAwaited || now < keepUntil) return Farewell.Stay;
    if (people.length === 0) return letGoAt !== undefined && now - letGoAt >= letGoSeconds ? Farewell.End : Farewell.Stay;
    return people.every((each) => each.isHeld && each.byeAt !== undefined && now - each.byeAt >= goodbyeSeconds) ? Farewell.LetGo : Farewell.Stay;
}

interface Leaving {
    byes: Map<PlayerEntity, number>;
    keepUntil: number;
    letGoAt?: number | undefined;
    hasEnded: boolean;
}
const leaving = new WeakMap<World, Leaving>();
const readLeaving = (world: World) => {
    let state = leaving.get(world);
    if (!state) leaving.set(world, (state = { byes: new Map(), keepUntil: 0, hasEnded: false }));
    return state;
};

/** Whether everybody here closed the page a while ago, so nobody new is asked for. */
export function hasSaidGoodbye(world: World) {
    const { byes } = readLeaving(world);
    const people = readRealPeople(world);
    const now = readGameSeconds(world);
    return people.length > 0 && people.every((player) => isHeld(player) && now - (byes.get(player) ?? now) >= goneSeconds);
}

/** Whether a friend of the lobby has a seat here and is not in the room yet: their page loads. */
function isFriendComing(world: World, people: readonly PlayerEntity[]) {
    const here = new Set(people.map(readPlayerId));
    return (readPrivateRoom(world)?.members ?? []).some(({ playerId, isAway }) => !isAway && !here.has(playerId));
}

function run(step: AuthoritativeStep) {
    const state = readLeaving(step.world);
    const now = readGameSeconds(step);
    for (const command of readCommands(step, goodbye.commands.say)) {
        state.byes.set(command.player, now);
        command.accept();
    }
    const people = readRealPeople(step.world);
    for (const [player, at] of state.byes) if (!people.includes(player) || (!isHeld(player) && now - at > stayedSeconds)) state.byes.delete(player);
    if (people.some((player) => isHeld(player) && !state.byes.has(player))) state.keepUntil = now + keptSeconds;
    //  A stranger on the way is not heard of any more once the ask for people has ended.
    const isStrangerComing = (readBackfill(step)?.pendingPlayerIds.length ?? 0) > 0;
    if (isStrangerComing) state.keepUntil = now + keptSeconds;
    if (people.some((player) => !isHeld(player))) state.letGoAt = undefined;
    if (state.hasEnded) return;
    const next = decideFarewell({
        now,
        people: people.map((player) => ({ isHeld: isHeld(player), byeAt: state.byes.get(player) })),
        keepUntil: state.keepUntil,
        isAwaited:
            readTickets(step).length > 0 ||
            isStrangerComing ||
            (isQueueRoom(step.world) && !readMatch(step)?.assembled) ||
            isFriendComing(step.world, people),
        letGoAt: state.letGoAt,
    });
    //  First the seats, then the room: its end would send whoever still holds one on to a lobby, which is a room again.
    if (next === Farewell.LetGo) {
        state.letGoAt = now;
        for (const player of people) endRejoinHold(step, player);
    }
    if (next === Farewell.End) {
        state.hasEnded = true;
        endRoom(step);
    }
}

export const goodbye = definePlugin(() => ({
    name: "goodbye",
    commands: {
        /** This page closes, or loads anew. */
        say: defineCommand({}),
    },
    systems: [defineSystem({ name: "run", phase: Phase.Rules, answers: ["say"], run })],
    //  Back from a page that loaded anew.
    onPlayerReconnect: ({ step, player }) => void readLeaving(step.world).byes.delete(player),
}));
