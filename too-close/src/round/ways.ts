import { CommandStatus, readControlled, readGameSeconds, readLocalPlayer, readPlayerName, sendCommand, type Entity, type PlayerEntity, type World } from "@spawnite/engine/core";
import { compare } from "../royale/rules";
import { readRealPeople } from "../royale/seats";
import { quickMatch } from "./quick";
import { After, findRound, isMatchOn, Next, readOverSeconds, readRound, RoundPhase, StandingTrait, standings } from "./roundRecord";
import { isHeld } from "./maker";
import { rounds } from "./rounds";
import { isOpen, readFriendsCall, readGroup, readWay } from "./way";

//  The way out of a match, for whoever is out of it or stands at its board: the same words in a queue's room, where each
//  person goes a way of their own, and in a lobby's room, where the host leads and everybody stays.

/** A friend whom the next match waits for. */
export interface AwaitedFriend {
    name: string;
    seat: number;
    /** Still in the match: worth watching. False once out and not decided. */
    isDriving: boolean;
    /** Among the trucks still in, from 1, as in "8th of 16". Both 0 once out. */
    place: number;
    of: number;
}

export interface Ways {
    /** What I chose, and what came of it. In a lobby's room only None and Waits. */
    after: After;
    /** The friends who still drive or have not chosen, by name. */
    waitsFor: string[];
    friends: AwaitedFriend[];
    /** Who of us pressed Play again, me among them. */
    pressed: string[];
    /** At the board, until the lobby comes by itself, or until the search begins without the friends I wait for. Else 0. */
    seconds: number;
    isHost: boolean;
    /** The host's name, once they went back to the lobby: everybody meets there, and no press here starts a match. */
    inLobby: string | null;
    /** This match belongs to the lobby's own room: its host alone starts the next one. */
    isPrivate: boolean;
}

const standingOf = (world: World, player: Entity) => readControlled(world, player, StandingTrait)[0]?.get(StandingTrait);
const hasPressed = (after: After) => after === After.Waits || after === After.Asking || after === After.Searching || after === After.Found;

/** Null for whoever drives, and in the lobby, one that somebody chose while friends play on among them. */
export function readWays(world: World): Ways | null {
    const round = readRound(findRound(world));
    const me = readLocalPlayer(world);
    if (!round || !me) return null;
    const mine = standingOf(world, me);
    const isOver = round.phase === RoundPhase.Over;
    if (!isOver && !(isMatchOn(round) && mine?.isOut)) return null;
    const isPrivate = !round.isQuick;
    if (isPrivate && readWay(me) === After.Home) return null;
    const isHost = round.starter < 0 || round.starter === mine?.seat;
    const people = readRealPeople(world).filter((player) => player !== me);
    const isIn = (player: Entity) => !isOver && !standingOf(world, player)?.isOut;
    const all = world.query(standings).map((car) => car.get(StandingTrait)!).filter(({ isOut }) => !isOut).sort(compare);
    const say = (player: Entity): AwaitedFriend => {
        const seat = standingOf(world, player)?.seat ?? -1;
        const place = isIn(player) ? all.findIndex((each) => each.seat === seat) + 1 : 0;
        return { name: readPlayerName(player), seat, isDriving: place > 0, place, of: place > 0 ? all.length : 0 };
    };
    const lastCallAt = round.phaseAt + readOverSeconds(round);
    const secondsTo = (at: number) => (isOver ? Math.max(0, Math.ceil(at - readGameSeconds(world))) : 0);

    if (!isPrivate) {
        const group = readGroup(me);
        const ours = people.filter((player) => group !== "" && readGroup(player) === group);
        const isWaiting = readWay(me) === After.Waits;
        //  Who waits does so for a friend's own search too, and for one who pressed and lost the connection.
        const isAwaited = (after: After, player: PlayerEntity) =>
            isOpen(after) || (isWaiting && (after === After.Asking || after === After.Searching || (after === After.Waits && isHeld(player))));
        const friends = ours.filter((player) => isAwaited(readWay(player), player)).map(say);
        const seconds = secondsTo(isWaiting ? readFriendsCall(round.phaseAt, lastCallAt, [me, ...ours]) : lastCallAt);
        const pressed = [me, ...ours].filter((player) => hasPressed(readWay(player))).map(readPlayerName);
        return { after: readWay(me), waitsFor: friends.map(({ name }) => name), friends, pressed, seconds, isHost, inLobby: null, isPrivate };
    }
    //  The host's word leads, and the match goes on until nobody of the lobby drives in it. Each one's own press is read,
    //  the host's too: the word stays when the host goes, and is not the next one's.
    const asked = round.next as Next;
    const seconds = secondsTo(lastCallAt);
    const isLed = (player: Entity) => standingOf(world, player)?.seat === round.starter;
    const isReady = (player: Entity) => !!standingOf(world, player)?.isReady;
    //  The next match has only who pressed, or waits in the lobby: it begins with the last of them.
    //  Nobody waits for a friend whose connection is gone.
    //  At the board, and with the host gone, it waits for each of the others.
    const isAwaited = (player: PlayerEntity) =>
        !isHeld(player) && !isReady(player) && readWay(player) !== After.Home && (isLed(player) || asked !== Next.None || ((isOver || round.starter < 0) && !!mine?.isReady));
    const friends = people.filter((player) => isIn(player) || isAwaited(player)).map(say);
    const isMeReady = !!mine?.isReady;
    const pressed = [...(isMeReady ? [me] : []), ...people.filter(isReady)].map(readPlayerName);
    const after = isMeReady ? After.Waits : After.None;
    const gone = asked === Next.Lobby ? people.find((player) => readWay(player) === After.Home && standingOf(world, player)?.seat === round.nextBy) : undefined;
    return { after, waitsFor: friends.map(({ name }) => name), friends, pressed, seconds, isHost, inLobby: gone ? readPlayerName(gone) : null, isPrivate };
}

/** The press on one of the ways: "again" for the next match, "lobby", or "stay" to take either back. Answers whether the
 *  room took it. */
export async function goNext(world: World, way: "again" | "lobby" | "stay"): Promise<boolean> {
    if (readRound(findRound(world))?.isQuick) {
        const { again, goBack, stay } = quickMatch.commands;
        return (await sendCommand(world, way === "again" ? again : way === "lobby" ? goBack : stay, {})).status === CommandStatus.Accepted;
    }
    return (await sendCommand(world, rounds.commands.ready, { isOn: way !== "stay", isLobby: way === "lobby" })).status === CommandStatus.Accepted;
}
