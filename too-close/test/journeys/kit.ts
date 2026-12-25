//  What the party journeys share: rooms the queue moves people between, and one look that says whether everybody is in
//  the same place, with the right name and truck on every page, and with something to press or to wait for.
import { appendFileSync } from "node:fs";
import { CommandStatus, readControlled, readGameSeconds, readLocalPlayer, readPlayerName, requirePlayerId, requireRoomId, sendCommand, setTrait, type World } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom, type TestPage, type TestQueueJoinRequest, type TestRoom } from "@spawnite/room/testing";
import { afterEach, it, onTestFinished } from "vitest";
import { trucks } from "../../src/car/trucks";
import { game } from "../../src/game";
import { askPaint } from "../../src/hud/askPaint";
import { isInLobby, readEntry } from "../../src/round/entry";
import { isHeld } from "../../src/round/maker";
import { quickMatch, readSearch } from "../../src/round/quick";
import { After, findRound, Line, Mode, readRound, RoundPhase, StandingTrait, stormSeconds } from "../../src/round/roundRecord";
import { rounds } from "../../src/round/rounds";
import { warmWait } from "../../src/round/warmWait";
import { goNext, readWays } from "../../src/round/ways";
import { readMatchEnd } from "../../src/royale/rules";
import { readRealPeople } from "../../src/royale/seats";
import { putBack, skipTo } from "../royaleRoom";

//  A public match fills for two seconds here. warm.test.ts has the real ones.
Object.assign(warmWait, { waitSeconds: 2, loadSeconds: 2, manySeconds: 2 });
afterEach(putBack);

/** Real seconds that one journey may take, on a loaded machine too. */
const limitSeconds = 300;
const say = (row: object) => {
    const to = process.env["JOURNEYS_OUT"];
    if (to) appendFileSync(to, `${JSON.stringify(row)}\n`);
};

export interface Trip {
    /** Names the part that runs now, for the table. */
    step(what: string): void;
    /** What was seen, for the table. */
    saw(what: string): void;
}

/** One case of the table. */
export const journey = (name: string, should: string, run: (trip: Trip) => Promise<void>) =>
    it(name, async () => {
        const from = Date.now();
        const seen: string[] = [];
        let at = "the start";
        const end = (isGreen: boolean, happened: string) => say({ name, should, happened, isGreen, seconds: Math.round((Date.now() - from) / 100) / 10 });
        //  A journey that hangs is told by the time limit of its test, which says nothing here.
        say({ name, should, isBegun: true });
        try {
            await run({ step: (what) => void (at = what), saw: (what) => void seen.push(what) });
        } catch (error) {
            const [first = ""] = String((error as Error)?.message ?? error).split("\n");
            end(false, `${seen.length > 0 ? `${seen.join("; ")}; then ` : ""}at "${at}": ${first}`);
            throw error;
        }
        end(true, seen.join("; "));
    }, limitSeconds * 1000);

export function must(isTrue: unknown, otherwise: string): asserts isTrue {
    if (!isTrue) throw new Error(otherwise);
}

export const roundOf = (room: TestRoom) => readRound(findRound(room.world))!;
/** The page this person has in the room now: a return and a new join each come behind the ones before. */
export const pageOf = (room: TestRoom, name: string) => {
    const page = [...room.pages].reverse().find((each) => readPlayerName(each.player) === name);
    must(page, `${name} has no page in this room`);
    return page;
};
const standingOf = (world: World, player: Parameters<typeof readControlled>[1]) => readControlled(world, player, StandingTrait)[0]?.get(StandingTrait);
export const truckOf = (room: TestRoom, name: string) => {
    const player = readRealPeople(room.world).find((each) => readPlayerName(each) === name);
    return player && standingOf(room.world, player);
};
export const peopleOf = (room: TestRoom) => readRealPeople(room.world).map(readPlayerName).sort();
const trucksOf = (world: World) => world.query(StandingTrait).map((car) => car.get(StandingTrait)!).sort((a, b) => a.seat - b.seat || Number(a.isOut) - Number(b.isOut));
export const inOf = (room: TestRoom) => trucksOf(room.world).filter(({ isOut }) => !isOut);

/** The truck each of them stood in the lobby with, as their devices keep it. */
const picked = new Map<string, { body: number; paint: number }>();

/** What a person can press, or whom they wait for, as their own page reads it. Nothing where they are stuck. */
export function readWayOn(room: TestRoom, name: string): string | undefined {
    const { world } = pageOf(room, name);
    const isHere = (who: string | null) => !!who && readRealPeople(room.world).some((each) => readPlayerName(each) === who && !isHeld(each));
    const entry = readEntry(world);
    if (entry) {
        if (entry.search?.mayCancel) return "may cancel the search";
        if (entry.search) return entry.search.state !== "finding" ? "is about to move" : isHere(entry.host) ? `searches with ${entry.host}` : undefined;
        if (entry.mayChoose) return "may press Play";
        return isHere(entry.host) ? `waits for ${entry.host}` : undefined;
    }
    const ways = readWays(world);
    if (ways) {
        if (ways.after === After.Searching || ways.after === After.Asking || ways.after === After.Found) return "searches again";
        return ways.after === After.Waits ? `waits for ${ways.waitsFor.join(" and ") || "the next match"}` : "may press Play again or Lobby";
    }
    const mine = standingOf(world, readLocalPlayer(world)!);
    const { phase, line, isQuick } = readRound(findRound(world))!;
    if (mine && !mine.isOut && (line === Line.Off || isQuick)) return phase === RoundPhase.Over ? "sees the board" : "drives";
    return undefined;
}

export interface Place {
    /** Trucks that are in, computer drivers and all. */
    trucks?: number;
    mode?: Mode;
    /** What each of them can do. */
    ways?: Record<string, string | RegExp>;
}

/** What is wrong with these people being here together. */
function readFaults(room: TestRoom, names: readonly string[], { trucks: count, mode, ways = {} }: Place) {
    const faults: string[] = [];
    const here = peopleOf(room);
    const wanted = [...names].sort();
    if (here.join() !== wanted.join()) return [`here are ${here.join(", ") || "nobody"} and not ${wanted.join(", ")}`];
    const round = roundOf(room);
    if (mode && round.mode !== mode) faults.push(`the mode is ${round.mode}`);
    const all = inOf(room);
    if (count !== undefined && all.length !== count) faults.push(`${all.length} trucks are in and not ${count}`);
    const twice = (values: readonly unknown[]) => values.length !== new Set(values).size;
    if (twice(all.map(({ name }) => name))) faults.push("two trucks have one name");
    if (twice(all.filter(({ isPerson }) => isPerson).map(({ paint }) => paint))) faults.push("two people wear one paint");
    const tell = (world: World) => trucksOf(world).map(({ seat, name, paint, body, isPerson, isOut }) => [seat, name, paint, body, isPerson, isOut].join(" ")).join("\n");
    const truth = tell(room.world);
    for (const name of names) {
        const page = pageOf(room, name);
        const player = readRealPeople(room.world).find((each) => readPlayerName(each) === name)!;
        const truck = standingOf(room.world, player);
        if (!truck) faults.push(`${name} has no truck`);
        else if (truck.name !== name) faults.push(`${name}'s truck is named ${truck.name}`);
        if (isHeld(player)) continue;
        const seen = readRound(findRound(page.world));
        if (!seen || (["mode", "line", "phase", "quick"] as const).some((each) => seen[each] !== round[each])) faults.push(`${name}'s page shows another round`);
        else if (tell(page.world) !== truth) faults.push(`${name}'s page shows other trucks`);
        const way = readWayOn(room, name);
        const should = ways[name];
        if (!way) faults.push(`${name} is stuck: nothing to press and nobody to wait for`);
        else if (should !== undefined && !(typeof should === "string" ? way === should : should.test(way))) faults.push(`${name} ${way}, and not ${should}`);
    }
    return faults;
}

/** All of them are in this room, see the same, and nobody is stuck. Pages hear of a change a moment later. */
export async function together(room: TestRoom, names: readonly string[], place: Place = {}, maxSeconds = 4) {
    try {
        await room.playUntil(() => readFaults(room, names, place).length === 0, { maxSeconds });
    } catch (error) {
        const faults = readFaults(room, names, place);
        throw faults.length > 0 ? new Error(faults.slice(0, 4).join("; ")) : error;
    }
}

/** A lobby whose host is the first of these, everybody with a truck of their own choice, and the queue. */
export async function open(names: readonly string[], { onJoinQueue }: { onJoinQueue?: (request: TestQueueJoinRequest) => void } = {}) {
    picked.clear();
    const asked: string[] = [];
    const queue = createTestQueue({
        onJoinQueue: (request) => {
            asked.push(`${request.queueName}: ${[...request.playerIds].sort().join(" ")}`);
            onJoinQueue?.(request);
            return undefined;
        },
    });
    const lobby = await startTestRoom({ game, queue, kind: "lobby", roomId: requireRoomId("lobby"), privateRoom: { leaderPlayerId: requirePlayerId(names[0]!) } });
    onTestFinished(() => lobby.close());
    await lobby.joinPages(names.map((name) => ({ name })));
    await lobby.play(0.5);
    for (const [index, name] of names.entries()) await pick(lobby, name, index);

    let rooms = 0;
    /** A match for whoever searches in this room, everybody moved there by the platform. `meanwhile` runs between the match
     *  and the move. */
    const move = async (from: TestRoom, kind: "royale" | "quick", meanwhile?: () => Promise<void>) => {
        const match = await startTestRoom({ game, queue, kind, matchRoom: true, roomId: requireRoomId(`${kind}-${++rooms}`) });
        onTestFinished(() => match.close());
        const tickets = await from.runAuthoritativeSystem(readSearch);
        const going = tickets.flatMap(({ playerIds, waitingPlayerIds }) => [...playerIds, ...waitingPlayerIds]);
        must(going.length > 0, "nobody searches");
        queue.assignMatch({ room: match, ticketIds: tickets.map(({ id }) => id) });
        await meanwhile?.();
        await from.playUntil(() => match.pages.length === going.length, { maxSeconds: 10 });
        await match.play(0.4);
        await wear(match, match.pages.map((page) => readPlayerName(page.player)));
        return match;
    };
    return { lobby, queue, move, asked };
}

/** A match of the queue that these came to in one moment, each with another truck from their lobby. For a party too large
 *  for a test to hold in two rooms. */
export async function openMatch(names: readonly string[]) {
    picked.clear();
    for (const [index, name] of names.entries()) picked.set(name, { body: (index + 1) % 3, paint: 11 - (index % 12) });
    const match = await startTestRoom({ game, queue: createTestQueue(), kind: "royale", roomId: requireRoomId("match") });
    onTestFinished(() => match.close());
    await match.joinPages(names.map((name) => ({ name })));
    await match.play(0.4);
    await wear(match, names);
    return match;
}

/** Asks for the truck this device keeps, as the page does with each car it gets (hud/KeepTruck.tsx). */
async function askTruck(room: TestRoom, name: string) {
    const own = picked.get(name);
    const { world } = pageOf(room, name);
    const mine = standingOf(world, readLocalPlayer(world)!);
    if (!own || !mine || mine.isOut) return;
    if (own.body !== mine.body) void sendCommand(world, trucks.commands.chooseBody, { body: own.body });
    await askPaint(world, own.paint);
}
/** Everybody's page asks in the same moment. */
export const wear = (room: TestRoom, names: readonly string[]) => room.playUntil(Promise.all(names.map((name) => askTruck(room, name))), { maxSeconds: 5 });
/** Picks a truck in the lobby, another for each, and keeps what the lobby then shows. */
export async function pick(room: TestRoom, name: string, index: number) {
    //  From the last paint down, so nobody has by luck what the room gives anyway.
    picked.set(name, { body: (index + 1) % 3, paint: 11 - (index % 12) });
    await wear(room, [name]);
    await room.play(0.2);
    const { body, paint } = truckOf(room, name)!;
    picked.set(name, { body, paint });
}
/** Whose truck has another body than in the lobby, or another paint. */
export const readOthers = (room: TestRoom, names: readonly string[], what: "body" | "paint") => names.filter((name) => truckOf(room, name)![what] !== picked.get(name)![what]);
/** Everybody drives the truck they had in the lobby. */
export function wearOwn(room: TestRoom, names: readonly string[]) {
    for (const what of ["body", "paint"] as const) {
        const others = readOthers(room, names, what);
        must(others.length === 0, `${others.join(", ")} drive another ${what} than in the lobby`);
    }
}

type Press = "search" | "cancel" | "again" | "goBack" | "start" | "royale" | "chase" | "drivers" | "noDrivers" | "private";
const presses: Record<Press, (world: World) => Promise<{ status: CommandStatus; reason?: unknown }>> = {
    search: (world: World) => sendCommand(world, quickMatch.commands.search, {}),
    cancel: (world: World) => sendCommand(world, quickMatch.commands.cancel, {}),
    again: (world: World) => sendCommand(world, quickMatch.commands.again, {}),
    goBack: (world: World) => sendCommand(world, quickMatch.commands.goBack, {}),
    start: (world: World) => sendCommand(world, rounds.commands.start, {}),
    royale: (world: World) => sendCommand(world, rounds.commands.mode, { isRoyale: true }),
    chase: (world: World) => sendCommand(world, rounds.commands.mode, { isRoyale: false }),
    drivers: (world: World) => sendCommand(world, rounds.commands.drivers, { isOn: true }),
    noDrivers: (world: World) => sendCommand(world, rounds.commands.drivers, { isOn: false }),
    private: (world: World) => sendCommand(world, quickMatch.commands.private, { isOpen: true }),
};

/** A press, and what the room says: "yes" or why not. */
export async function press(room: TestRoom, name: string, what: Press) {
    const answer = await room.playUntil(presses[what](pageOf(room, name).world), { maxSeconds: 5 });
    return answer.status === CommandStatus.Accepted ? "yes" : "reason" in answer ? String(answer.reason) : String(answer.status);
}
/** Two presses at once, of one or of two people. */
export const pressBoth = async (room: TestRoom, one: [string, Press], other: [string, Press]) =>
    (await room.playUntil(Promise.all([one, other].map(([name, what]) => presses[what](pageOf(room, name).world))), { maxSeconds: 5 })).map((answer) => (answer.status === CommandStatus.Accepted ? "yes" : "reason" in answer ? String(answer.reason) : String(answer.status)));
export async function mustPress(room: TestRoom, name: string, what: Press) {
    const answer = await press(room, name, what);
    must(answer === "yes", `${name}'s press on ${what} is refused: ${answer}`);
}
/** A press on one of the ways out of a match. A page on its way home hears no answer. */
export const go = async (room: TestRoom, name: string, way: "again" | "lobby" | "stay") => {
    void goNext(pageOf(room, name).world, way).catch(() => undefined);
    await room.play(0.3);
};

export const untilPhase = (room: TestRoom, phase: RoundPhase, maxSeconds: number) => room.playUntil(() => roundOf(room).phase === phase, { maxSeconds });
/** The storm blows, whatever led to it. */
export async function untilStorm(room: TestRoom) {
    await untilPhase(room, RoundPhase.Storm, 45);
    await room.play(0.5);
}
/** To the final board, on the clock. */
export async function toBoard(room: TestRoom) {
    await skipTo(room, (roundOf(room).mode === Mode.Royale ? readMatchEnd() : stormSeconds) - 1);
    await untilPhase(room, RoundPhase.Over, 10);
    await room.play(0.5);
}
/** Puts these out of their match, as a cut does. */
export async function putOut(room: TestRoom, ...names: string[]) {
    await room.runAuthoritativeSystem((step) => {
        for (const name of names) setTrait(step, step.world.query(StandingTrait).find((each) => each.get(StandingTrait)!.name === name)!, StandingTrait, { isOut: true });
    });
    await room.play(0.4);
}
/** The way home from a match into the lobby: whoever pressed is there, and the lobby has heard of it. */
export async function arrive(match: TestRoom, lobby: TestRoom, names: readonly string[], maxSeconds = 8) {
    await match.playUntil(() => names.every((name) => peopleOf(lobby).includes(name)), { maxSeconds });
    await lobby.play(0.4);
    await wear(lobby, names);
}
/** Two people start this match at one storm. */
export const mustShareStorm = (room: TestRoom, names: readonly string[]) => {
    const storms = new Set(names.map((name) => truckOf(room, name)!.own));
    must(storms.size === Math.ceil(names.length / 8), `${names.length} friends start at ${storms.size} storms`);
};
export const isShowingLobby = (room: TestRoom, name: string) => isInLobby(pageOf(room, name).world);
export const clock = (room: TestRoom) => readGameSeconds(room.world);
export { After, Line, Mode, RoundPhase };
