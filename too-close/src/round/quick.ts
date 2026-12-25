import {
    addTrait,
    boolean,
    defineCommand,
    definePlugin,
    defineSystem,
    defineTrait,
    isQueueServiceConfigured,
    isRoomKind,
    isTicketMatchFound,
    joinQueue,
    kick,
    leaveQueue,
    MatchFoundEvent,
    Phase,
    PlayersReturnedEvent,
    QueueJoinedEvent,
    QueueJoinRefusal,
    QueueLeaveRefusal,
    QueueLeftEvent,
    Reach,
    readCommands,
    readControlled,
    readEvents,
    readMatch,
    readGameSeconds,
    readJoinHint,
    readPlayerId,
    readPlayers,
    readPrivateRoom,
    readTickets,
    removeTrait,
    returnPlayers,
    ReturnRefusal,
    setTrait,
    TicketEndedEvent,
    TicketEndReason,
    type AuthoritativeStep,
    type PlayerEntity,
    type PlayerId,
    type World,
} from "@spawnite/engine/core";
import { isQueueRoom, room, royaleMatch, royaleSearches, royaleSearchSeconds, searchSeconds } from "../room";
import { isDoneOf, readGroupOf, readRealPeople } from "../royale/seats";
import { fillStorm } from "./fill";
import { isHeld, readMaker, readSeat } from "./maker";
import { After, findRound, isQueued, isRoyale, Line, Mode, QuickState, readySeconds, RoundPhase, RoundTrait, StandingTrait, readOverSeconds, readRound } from "./roundRecord";
import { readWarmStart } from "./warm";
import { Again, asks, decideAgain, type Asked, forgetGone, hearCanceled, isCanceled, keepCanceled, type LeaveAnswer, readGone, setGone } from "./searchAgain";
import { answerSeconds, decideGroup, decideWay, endingSeconds, foundSeconds, isOpen, readFriendsCall, readGroup, readSeek, readWay, readWaySince, setGroup, setSeek, setWay } from "./way";

/** The lobby's own screen: Home, or the private match's, which its host opens for everybody here. On the round. */
export const LobbyTrait = defineTrait("lobbyScreen", { isPrivate: false }, { reach: Reach.Everyone });

/** The lobby's own search, while it has one. */
export const readSearch = (step: AuthoritativeStep) => readTickets(step).filter(({ queueName }) => queueName === "quick" || queueName === "royale");

const readPeople = (step: AuthoritativeStep) =>
    readPlayers(step.world).filter((player) => readControlled(step.world, player, StandingTrait)[0]?.get(StandingTrait)?.isPerson);

/** What the lobby's search is now. The press holds from its own second until
 *  the platform says it ended: its list may lag behind its answer, and drops
 *  the search as soon as a match has it, while that match's room still starts. */
export function decideSearch({ state, isListed, tickets, joined, found, ended, left, isGone, since }: {
    state: QuickState;
    /** The list has held this search. */
    isListed: boolean;
    /** The searches listed now: whether each has its match. */
    tickets: readonly { isFound: boolean }[];
    /** This tick's answers: the join's refusal or null, and the ticket's end. */
    joined?: QueueJoinRefusal | null;
    found: boolean;
    ended?: TicketEndReason;
    /** Why a leave was refused, or null for the word that the canceled search is over. */
    left?: QueueLeaveRefusal | null;
    /** Nobody who searched is here any more. */
    isGone: boolean;
    /** Seconds in this state. */
    since: number;
}): QuickState {
    if (isGone) return QuickState.Open;
    //  A new press outlives the end of the search cancelled before it.
    if (ended && !(ended === TicketEndReason.Left && state === QuickState.Asking)) return ended === TicketEndReason.Left ? QuickState.Open : QuickState.Failed;
    if (found || left === QueueLeaveRefusal.AlreadyMatched) return QuickState.Found;
    //  Also where that word comes so late that the lobby shows the search again.
    if (left === null && (state === QuickState.Stopping || state === QuickState.Searching)) return QuickState.Open;
    if (state === QuickState.Asking && joined !== undefined)
        return joined === null || joined === QueueJoinRefusal.AlreadyQueued ? QuickState.Searching : QuickState.Failed;
    const isListedNow = tickets.length > 0;
    //  A match already played can stay on the list for a minute.
    const isOpenSearch = tickets.some((ticket) => !ticket.isFound);
    switch (state) {
        case QuickState.Asking:
            return isListedNow ? QuickState.Searching : since > answerSeconds ? QuickState.Failed : state;
        case QuickState.Stopping:
            return since > stopSeconds ? (isListedNow ? QuickState.Searching : QuickState.Open) : state;
        case QuickState.Searching:
            if (tickets.some((ticket) => ticket.isFound)) return QuickState.Found;
            if (isListedNow) return state;
            //  Off the list with no end said: its match took it.
            if (isListed) return QuickState.Found;
            return since > answerSeconds ? QuickState.Failed : state;
        case QuickState.Found:
            //  A match nobody reached gives the search back.
            if (since <= foundSeconds) return state;
            return isOpenSearch ? QuickState.Searching : QuickState.Failed;
        default:
            //  A search this lobby did not press, or that came back to it.
            return isOpenSearch ? QuickState.Searching : state === QuickState.Failed ? state : QuickState.Open;
    }
}

/** On a player in the lobby whose friends are in a match, or on the way into it, that began before this one came. */
export const FriendsAwayTrait = defineTrait("friendsAway", {}, { reach: Reach.Everyone });

/** On a player whose link this lobby has read. */
const ArrivedTrait = defineTrait("arrived", {}, { reach: Reach.Authority });
/** Lobbies that opened on a mode somebody asked for: a device's own habit comes too late there. */
const opened = new WeakSet<World>();

/** What the lobby opens on: what its host's link says, or what that host's device kept, once. */
function openOn(step: AuthoritativeStep, round: NonNullable<ReturnType<typeof findRound>>) {
    const { line, quick } = readRound(round)!;
    const isFree = line === Line.Waiting && !isQueued(quick);
    const host = readPrivateRoom(step.world)?.leaderPlayerId;
    const isHost = (player: PlayerEntity) => !host || readPlayerId(player) === host;
    const choose = (isRoyale: boolean) => {
        opened.add(step.world);
        setTrait(step, round, RoundTrait, { mode: isRoyale ? Mode.Royale : Mode.Chase });
    };
    for (const player of readRealPeople(step.world)) {
        if (player.has(ArrivedTrait)) continue;
        addTrait(step, player, ArrivedTrait);
        const hint = readJoinHint(player);
        //  Anybody can write a link: only the two words count.
        if (hint?.name === "mode" && (hint.id === Mode.Royale || hint.id === Mode.Chase) && isFree && isHost(player)) choose(hint.id === Mode.Royale);
    }
    for (const command of readCommands(step, quickMatch.commands.opens)) {
        if (isFree && isHost(command.player) && !opened.has(step.world)) choose(command.payload.isRoyale);
        command.accept();
    }
}

/** The host opens the private match's screen, and closes it, for everybody here. It changes nothing else. */
function showPrivate(step: AuthoritativeStep, round: NonNullable<ReturnType<typeof findRound>>) {
    if (!round.has(LobbyTrait)) addTrait(step, round, LobbyTrait);
    const { line, quick, starter } = readRound(round)!;
    for (const command of readCommands(step, quickMatch.commands.private)) {
        if (starter >= 0 && readSeat(step, command.player) !== starter) command.refuse("not-the-maker");
        else if (isQueued(quick)) command.refuse("searching");
        else if (line === Line.Off) command.refuse("round-running");
        else {
            setTrait(step, round, LobbyTrait, { isPrivate: command.payload.isOpen });
            command.accept();
        }
    }
}

/** Seconds from a match found to its start, where the room only plays the search. */
const joinSeconds = 1.5;
/** The private match's own switch, while a public one runs in the same room. */
const driversWere = new WeakMap<World, boolean>();

/** The search where no queue runs, a play link or a developer's page: the same states and seconds as with nobody else
 *  searching, and then its round here. */
export function decideAlone(state: QuickState, since: number, isGone: boolean, longest = searchSeconds): QuickState {
    if (isGone || state === QuickState.None || state === QuickState.Stopping || state === QuickState.Failed) return QuickState.Open;
    if (state === QuickState.Asking) return QuickState.Searching;
    if (state === QuickState.Searching) return since >= longest ? QuickState.Found : state;
    return state;
}

type Record = NonNullable<ReturnType<typeof readRound>>;

/** How the platform ends or refuses a search for what one of its people did elsewhere. */
const endsByOne: ReadonlySet<string> = new Set([TicketEndReason.Left, TicketEndReason.GroupChanged]);
const refusedByOne: ReadonlySet<string> = new Set([QueueJoinRefusal.NotInRoom, QueueJoinRefusal.AlreadyQueued, QueueJoinRefusal.AlreadyInLine]);

/** Asks the queue for a match of the lobby's mode with these people in it. */
function askQueue(step: AuthoritativeStep, record: Record, people: readonly PlayerEntity[], by: PlayerId, endings?: number) {
    const request = joinQueue(step, people, isRoyale(record) ? room.queues!.royale : room.queues!.quick);
    asks.set(step.world, { ids: new Set(people.map(readPlayerId)), by, at: readGameSeconds(step), request, endings });
}

/** Takes the lobby's search out of the queue for good. With `isOpen` the lobby opens before the platform's answer. */
const cancelSearch = (step: AuthoritativeStep, people: readonly PlayerEntity[], isOpen = false) =>
    keepCanceled(step.world, {
        leave: leaveQueue(step, people),
        request: asks.get(step.world)?.request,
        isJoined: !!asks.get(step.world)?.isJoined,
        tickets: new Set(readSearch(step).map(({ id }) => id)),
        at: readGameSeconds(step),
        isEnded: isOpen,
    });

function readLeave({ request, playerIds, refused }: { request: number; playerIds: readonly PlayerId[]; refused: readonly { reason: QueueLeaveRefusal }[] }): LeaveAnswer {
    if (refused.some(({ reason }) => reason !== QueueLeaveRefusal.NotQueued)) return { request, says: "refused" };
    return { request, says: refused.length > 0 && refused.length === playerIds.length ? "none" : "ended" };
}

/** Keeps a search with everybody who is here, as they come and go. What the search is then, or undefined where nothing
 *  of that is under way. */
function askAgain(step: AuthoritativeStep, asked: Asked, record: Record, people: readonly PlayerEntity[], isListed: boolean) {
    const now = readGameSeconds(step);
    const everybody = readRealPeople(step.world);
    const here = new Set(everybody.map(readPlayerId));
    const hasLeft = [...asked.ids].some((id) => !here.has(id));
    const again = decideAgain({
        isHostHere: here.has(asked.by),
        hasLeft,
        hasCome: people.some((player) => !asked.ids.has(readPlayerId(player))),
        isAwaited: everybody.some((player) => isHeld(player) && asked.ids.has(readPlayerId(player))),
        isBack: asked.backAt !== undefined,
        isEnded: !!asked.isEnded,
        isListed,
        endings: asked.endings ?? 0,
        sinceAsk: now - asked.at,
        sinceBack: now - (asked.backAt ?? now),
    });
    if (again === Again.End) {
        cancelSearch(step, everybody, true);
        return QuickState.Open;
    }
    if (again === Again.GiveUp) return QuickState.Failed;
    if (again === Again.Ask && people.length > 0) {
        askQueue(step, record, people, asked.by, hasLeft ? 0 : (asked.endings ?? 0));
        return QuickState.Asking;
    }
    if (again === Again.TakeBack) Object.assign(asked, { backAt: now, back: leaveQueue(step, everybody) });
    if (again === Again.Resume) asked.backAt = undefined;
    //  Between the two it is one search for whoever looks at it.
    return asked.backAt === undefined ? undefined : QuickState.Searching;
}

/** Tells whoever stayed behind where the others are. */
function tellFriendsAway(step: AuthoritativeStep, now: number, isMoving: boolean) {
    const here = readRealPeople(step.world);
    const away = readGone(step.world, new Set(here.map(readPlayerId)), now, isMoving);
    for (const player of here) {
        const isLeft = !!away && !away.has(readPlayerId(player));
        if (isLeft && !player.has(FriendsAwayTrait)) addTrait(step, player, FriendsAwayTrait);
        else if (!isLeft && player.has(FriendsAwayTrait)) removeTrait(step, player, FriendsAwayTrait);
    }
}

/** In the lobby: one press takes everybody to a match of the chosen mode with whoever comes. */
function runLobby(step: AuthoritativeStep) {
    const round = findRound(step.world);
    if (!round) return;
    openOn(step, round);
    showPrivate(step, round);
    //  Whoever chose the lobby in the last match is in it, and in the next match with everybody.
    for (const player of readRealPeople(step.world)) if (readWay(player) === After.Home && !isDoneHere(step.world, player)) setWay(step, player, After.None, readGameSeconds(step));
    const record = readRound(round)!;
    const now = readGameSeconds(step);
    const people = readPeople(step).filter((player) => !isHeld(player));
    const was = record.quick as QuickState;
    let state = was;
    let isListed = record.isListed;
    const hasQueue = isQueueServiceConfigured(step);
    let began = {};
    const beginHere = () => {
        state = QuickState.Open;
        driversWere.set(step.world, record.hasDrivers);
        began = isRoyale(record) ? readWarmStart(now) : { line: Line.Off, phaseAt: now, startedAt: now + readySeconds, hasDrivers: true };
    };
    if (record.line === Line.Waiting && driversWere.has(step.world)) {
        began = { hasDrivers: driversWere.get(step.world)! };
        driversWere.delete(step.world);
    }
    if (!hasQueue) {
        const since = now - record.quickAt;
        state = decideAlone(was, since, people.length === 0, isRoyale(record) ? royaleSearchSeconds : searchSeconds);
        if (state === QuickState.Found && was === QuickState.Found && since >= joinSeconds) beginHere();
    } else {
        const asked = asks.get(step.world);
        //  What the platform says of a search that was taken back comes after the next one began.
        const isOurs = (request: number | null) => !asked || request === null || request === asked.request;
        const answers = readEvents(step, QueueLeftEvent);
        //  Only the leave of this search ends it here: another, for a friend who came or went, may be answered before it.
        const isOver = hearCanceled(step.world, answers.map(({ record }) => readLeave(record)), now).some(({ request }) => request === asked?.request);
        const tickets = readSearch(step)
            .filter((ticket) => isOurs(ticket.joinRequest) && !isCanceled(step.world, ticket))
            .map((ticket) => ({ isFound: ticket.matchId !== null || isTicketMatchFound(step, ticket) }));
        const last = <T,>(records: readonly { record: T }[]) => records.at(-1)?.record;
        const refusals = answers.flatMap(({ record: { refused } }) => refused.map(({ reason }) => reason)).filter((reason) => reason !== QueueLeaveRefusal.NotQueued);
        const refusal = refusals.find((reason) => reason === QueueLeaveRefusal.AlreadyMatched) ?? refusals.at(-1);
        //  A canceled search has ended for this lobby already: the word of it comes as late as the list.
        const end = last(readEvents(step, TicketEndedEvent).filter(({ record: { ticketId: id, joinRequest } }) => isOurs(joinRequest) && !isCanceled(step.world, { id, joinRequest })));
        const ended = end?.reason;
        //  An end that names no request may be of a search cancelled before this one.
        const isEndByOne = endsByOne.has(ended ?? "") && (was === QuickState.Searching || end?.joinRequest === asked?.request);
        const found = readEvents(step, MatchFoundEvent).some(({ record }) => isOurs(record.joinRequest));
        const isMatched = found || refusal === QueueLeaveRefusal.AlreadyMatched || tickets.some(({ isFound }) => isFound);
        const joined = last(readEvents(step, QueueJoinedEvent).filter(({ record: { request } }) => isOurs(request)))?.reason;
        if (asked && joined === null) asked.isJoined = true;
        if (asked && isMatched) asked.backAt = undefined;
        //  Nobody here asked for this end: the search goes on with whoever stays.
        else if (asked && asked.backAt === undefined && (isEndByOne || (asked.endings !== undefined && refusedByOne.has(joined ?? ""))))
            Object.assign(asked, { backAt: now, isEnded: true, endings: (asked.endings ?? 0) + 1 });
        if (asked && ended !== undefined) asked.isEnded = true;
        if (asked && refusal === undefined && answers.some(({ record: { request } }) => request === asked.back)) asked.isEnded = true;
        const goesOn = asked && !isMatched && !isOver && (was === QuickState.Asking || was === QuickState.Searching) ? askAgain(step, asked, record, people, tickets.length > 0) : undefined;
        state = goesOn ?? decideSearch({
            state: was === QuickState.None ? QuickState.Open : was,
            isListed,
            tickets,
            joined,
            found,
            ended,
            left: isOver ? null : refusal,
            isGone: !people.some((player) => asked?.ids.has(readPlayerId(player)) ?? true),
            since: now - record.quickAt,
        });
        if (goesOn === QuickState.Asking) isListed = false;
        else isListed = isQueued(state) && (isListed || tickets.length > 0);
        //  The platform may move them in the very step that says so.
        if (asked && isMatched) setGone(step.world, asked.ids, now);
        if (state === QuickState.Failed) forgetGone(step.world);
        if (!isQueued(state)) asks.delete(step.world);
        tellFriendsAway(step, now, isMatched || state === QuickState.Found);
    }

    const maker = readMaker(step);
    let searchedAt = record.searchedAt;
    for (const command of readCommands(step, quickMatch.commands.search)) {
        if (record.line === Line.Off || "line" in began) command.refuse("round-running");
        else if (maker >= 0 && readSeat(step, command.player) !== maker) command.refuse("not-the-maker");
        else {
            //  A second press finds the search under way, and changes nothing.
            if (isRoyale(record) && !royaleSearches) {
                setTrait(step, round, LobbyTrait, { isPrivate: false });
                beginHere();
            } else if (!isQueued(state)) {
                if (hasQueue) askQueue(step, record, people, readPlayerId(command.player));
                setTrait(step, round, LobbyTrait, { isPrivate: false });
                state = QuickState.Asking;
                isListed = false;
                searchedAt = now;
            }
            command.accept();
        }
    }
    for (const command of readCommands(step, quickMatch.commands.cancel)) {
        if (maker >= 0 && readSeat(step, command.player) !== maker) command.refuse("not-the-maker");
        else {
            if (state === QuickState.Asking || state === QuickState.Searching) {
                if (hasQueue) cancelSearch(step, people);
                state = QuickState.Stopping;
            }
            command.accept();
        }
    }
    for (const command of [...readCommands(step, quickMatch.commands.goBack), ...readCommands(step, quickMatch.commands.again), ...readCommands(step, quickMatch.commands.stay)]) command.refuse("not-here");
    setTrait(step, round, RoundTrait, { isQuick: false, quick: state, isListed, searchedAt, ...began, ...(state === was ? {} : { quickAt: now }) });
}

const stopSeconds = 8;
/** At the end, for whoever's way back stays refused and who presses nothing. */
const refusedSeconds = 30;

/** In the match it led to: whoever is out of it, or stands at its board, goes on to another match or back to the lobby
 *  they came from. Only who pressed goes on, and friends who pressed go together. */
function runMatch(step: AuthoritativeStep) {
    const round = findRound(step.world);
    if (!round) return;
    setTrait(step, round, RoundTrait, { isQuick: true, quick: QuickState.None });
    const now = readGameSeconds(step);
    const record = readRound(round)!;
    const { phase, phaseAt } = record;
    const lastCallAt = phaseAt + readOverSeconds(record);
    const everybody = readRealPeople(step.world);
    fillStorm(step, everybody.length);
    const isOver = phase === RoundPhase.Over;
    const isLastCall = isOver && now >= lastCallAt;
    const isDone = (player: PlayerEntity) => isOver || isOut(step.world, player);

    //  What the platform said of each search and each way home.
    const answers = new Map<string, { joined?: QueueJoinRefusal | null; ended?: TicketEndReason; isFound?: boolean; isHomeRefused?: boolean; hasEnded?: boolean }>();
    const hear = (ids: readonly string[], answer: object) => {
        for (const id of ids) answers.set(id, { ...answers.get(id), ...answer });
    };
    for (const { record } of readEvents(step, QueueJoinedEvent)) hear(record.playerIds, { joined: record.reason });
    for (const { record } of readEvents(step, TicketEndedEvent)) hear(record.playerIds, { ended: record.reason });
    for (const { record } of readEvents(step, MatchFoundEvent)) hear(record.playerIds, { isFound: true });
    for (const { record } of readEvents(step, PlayersReturnedEvent)) {
        //  A second press while the first still opens the lobby: it is on its way.
        const refused = record.refused.filter(({ reason }) => reason !== ReturnRefusal.AlreadyMoving);
        hear(refused.map(({ playerId }) => playerId), { isHomeRefused: true });
    }
    for (const { record } of readEvents(step, QueueLeftEvent))
        for (const { playerId, reason, ticketPlayers } of record.refused) {
            //  Too late: a match has them all, and its room takes them.
            if (reason === QueueLeaveRefusal.AlreadyMatched) hear(ticketPlayers ? [...ticketPlayers.playerIds, ...ticketPlayers.waitingPlayerIds] : [playerId], { isFound: true });
            //  Any other refusal may leave the search alive: its end is waited for a while.
            else if (reason === QueueLeaveRefusal.NotQueued) hear([playerId], { hasEnded: true });
        }
    const searching = new Set<string>(readSearch(step).flatMap(({ playerIds, waitingPlayerIds }) => [...playerIds, ...waitingPlayerIds]));
    for (const player of everybody) {
        const id = readPlayerId(player);
        const answer = answers.get(id);
        const hasTicket = searching.has(id);
        const { isListed, isWilling, endingAt } = readSeek(player);
        setWay(step, player, decideWay({ isFound: false, isHomeRefused: false, ...answer, after: readWay(player), since: now - readWaySince(player), hasTicket, isListed, isWilling }), now);
        if (hasTicket && !isListed) setSeek(step, player, { isListed: true });
        //  A leave the platform never took: the search of somebody who wants none is taken back again.
        if (hasTicket && !isWilling && readWay(player) === After.None && now - endingAt > endingSeconds) {
            leaveQueue(step, [player]);
            setSeek(step, player, { endingAt: now });
        } else if (endingAt >= 0 && (answer?.ended || answer?.joined || answer?.isFound || answer?.hasEnded || now - endingAt > endingSeconds)) setSeek(step, player, { endingAt: -1 });
    }

    /** Ends a search. It holds everybody who pressed with this one, who wait for each other again once it has ended. */
    const takeBack = (player: PlayerEntity) => {
        leaveQueue(step, [player]);
        setSeek(step, player, { isWilling: false });
        for (const each of everybody)
            if (readGroup(each) === readGroup(player) && (readWay(each) === After.Asking || readWay(each) === After.Searching)) setSeek(step, each, { endingAt: now });
    };
    const sendHome = (players: readonly PlayerEntity[]) => {
        if (players.length === 0) return;
        returnPlayers(step, players);
        for (const player of players) setWay(step, player, After.Home, now);
    };
    //  In the order they were pressed: two can come in one step.
    const { again, stay, goBack } = quickMatch.commands;
    for (const command of readCommands(step, [again, stay, goBack])) {
        const after = readWay(command.player);
        const isLooking = after === After.Asking || after === After.Searching;
        if (command.key !== "stay" && !isDone(command.player)) {
            command.refuse("round-running");
            continue;
        }
        if (command.key === "again") {
            if (isOpen(after)) {
                setWay(step, command.player, After.Waits, now);
                setSeek(step, command.player, { isWilling: true });
            }
        } else {
            //  That ends the search of the friends in it too, who are then queued again without this one.
            if (isLooking) takeBack(command.player);
            if (command.key === "stay" && (isLooking || after === After.Waits)) setWay(step, command.player, After.None, now);
            if (command.key === "goBack" && (isLooking || after === After.Waits || isOpen(after))) sendHome([command.player]);
        }
        command.accept();
    }
    for (const command of [
        ...readCommands(step, quickMatch.commands.search),
        ...readCommands(step, quickMatch.commands.cancel),
        ...readCommands(step, quickMatch.commands.private),
    ])
        command.refuse("not-here");
    for (const command of readCommands(step, quickMatch.commands.opens)) command.accept();

    const groupOf = readGroupOf(step);
    const groups = new Map<string, PlayerEntity[]>();
    for (const player of everybody) groups.set(groupOf(player), [...(groups.get(groupOf(player)) ?? []), player]);
    for (const [group, players] of groups) for (const player of players) setGroup(step, player, group);
    //  Until this match is whole its players are in it for the queue too, which refuses them another.
    const isWhole = readMatch(step)?.assembled !== null;
    for (const group of isWhole ? groups.values() : []) {
        const { goes } = decideGroup(group.map((player) => ({ after: readWay(player), isHeld: isHeld(player), isEnding: readSeek(player).endingAt >= 0 })), isOver && now >= readFriendsCall(phaseAt, lastCallAt, group));
        if (goes.length === 0) continue;
        const going = goes.map((index) => group[index]!);
        //  Never a friend who is back in the lobby and pressed nothing.
        joinQueue(step, going, isRoomKind(step.world, royaleMatch) ? room.queues!.royale : room.queues!.quick, { includeWaiting: false });
        for (const player of going) {
            setWay(step, player, After.Asking, now);
            setSeek(step, player, { isListed: false });
        }
    }
    if (!isLastCall) return;
    //  One refused earlier in the match gets another try: their lobby may be open again.
    const isLeft = (player: PlayerEntity) => {
        const after = readWay(player);
        return after === After.None || after === After.Failed || (after === After.Refused && readWaySince(player) < lastCallAt);
    };
    sendHome(everybody.filter((player) => !isHeld(player) && isLeft(player)));
    //  The game's page says the message, and its Play opens a lobby.
    for (const player of everybody)
        if (readWay(player) === After.Refused && now - readWaySince(player) > refusedSeconds) kick(step, player, { message: "The lobby did not open. Press Play for a new one." });
}

/** Whether this person is out of the match that runs in a lobby's room, or at its board. */
const isDoneHere = (world: World, player: PlayerEntity) => readRound(findRound(world))?.phase === RoundPhase.Over || isDoneOf(world, player);

/** Out of a match of the royale, a driver may go before it is over. */
const isOut = (world: World, player: PlayerEntity) => !!readControlled(world, player, StandingTrait)[0]?.get(StandingTrait)?.isOut;

const refusals = ["not-here", "not-the-maker", "round-running", "searching"] as const;

/** Playing online: out of the lobby into a match that starts by itself, and out of that one again. */
export const quickMatch = definePlugin(() => ({
    name: "quick-match",
    commands: {
        /** Into the queue of the mode the lobby chose. */
        search: defineCommand({}, { refusals }),
        cancel: defineCommand({}, { refusals }),
        goBack: defineCommand({}, { refusals }),
        again: defineCommand({}, { refusals }),
        /** Takes Play again back, a search with it. */
        stay: defineCommand({}, { refusals }),
        /** The mode this device would open on, said once as its page comes. */
        opens: defineCommand({ isRoyale: boolean() }),
        private: defineCommand({ isOpen: boolean() }, { refusals }),
    },
    systems: [
        defineSystem({
            name: "run",
            phase: Phase.Rules,
            answers: ["search", "cancel", "goBack", "again", "stay", "opens", "private"],
            run: (step) => (isQueueRoom(step.world) ? runMatch(step) : runLobby(step)),
        }),
    ],
}));
