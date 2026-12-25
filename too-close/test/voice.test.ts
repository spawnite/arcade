// @vitest-environment node
//  Who hears whom: V reaches the trucks around and one's friends in a public battle royale, and everybody in any other room.
//  B reaches friends alone.
import { readPlayerName, requirePlayerId, requireRoomId, sendCommand, setTrait, type World } from "@spawnite/engine/core";
import { readVoiceRoutes } from "@spawnite/engine/testing";
import { createTestQueue, startTestRoom, type TestRoom } from "@spawnite/room/testing";
import { expect, it, onTestFinished } from "vitest";
import { game } from "../src/game";
import { voiceChat } from "../src/room";
import { quickMatch, readSearch } from "../src/round/quick";
import { Line, RoundPhase, StandingTrait } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";
import { CarTrait, setCarFromRoom } from "../src/car/car";
import { isDoneOf, readRealPeople, readTruck } from "../src/royale/seats";
import { nearby, outOfReach } from "../src/round/voice";
import { readLegs } from "../src/royale/rules";
import { roundOf, skipTo } from "./royaleRoom";

type Key = "pushToTalk" | "pushToTalkGroup";
/** Each pair that hears on that key, as "Ada > Bea", with its volume where that is not full. */
const heard = (world: World, talkAction: Key) =>
    readVoiceRoutes(world, voiceChat, { talkAction })
        .map(({ speaker, listener, volume }) => `${readPlayerName(speaker)} > ${readPlayerName(listener)}${volume === 1 ? "" : ` at ${volume.toFixed(1)}`}`)
        .sort();
const [V, B] = ["pushToTalk", "pushToTalkGroup"] as const;
/** The channels that carry a voice there on V. */
const channelsOf = (world: World) => [...new Set(readVoiceRoutes(world, voiceChat, { talkAction: V }).flatMap(({ channels }) => channels.map(({ channel }) => channel)))].sort();
const allOf = (...groups: string[][]) => groups.flatMap((names) => names.flatMap((one) => names.filter((other) => other !== one).map((other) => `${one} > ${other}`))).sort();
const personOf = (world: World, name: string) => readRealPeople(world).find((player) => readPlayerName(player) === name)!;
/** Whom B reaches, or undefined where a phone offers no switch to them. */
const friendsOf = (world: World, name: string) => voiceChat.channels.only.groupBy!(world, personOf(world, name));
/** Sets each person's truck that many metres along a line, and steps once. */
const standAt = async (match: TestRoom, places: Record<string, number>) => {
    await match.runAuthoritativeSystem((step) => {
        for (const [name, x] of Object.entries(places)) {
            const truck = readTruck(step.world, personOf(step.world, name))!;
            const { position, velocity } = truck.get(CarTrait)!;
            setCarFromRoom(step, truck, { position: position.clone().set(x, position.y, 0), velocity: velocity.clone().set(0, 0, 0) });
        }
    });
    await match.play(1 / 60);
};
const putOut = async (match: TestRoom, name: string) => {
    await match.runAuthoritativeSystem((step) => setTrait(step, readTruck(step.world, personOf(step.world, name))!, StandingTrait, { isOut: true }));
    await match.play(0.1);
};

const openLobby = async (queue: ReturnType<typeof createTestQueue>, names: string[], isRoyale: boolean) => {
    const lobby = await startTestRoom({ game, queue, kind: "lobby", roomId: requireRoomId(`lobby-${names[0]}`), privateRoom: { leaderPlayerId: requirePlayerId(names[0]!) } });
    onTestFinished(() => lobby.close());
    const pages = await lobby.joinPages(names.map((name) => ({ name })));
    await lobby.play(0.5);
    expect(await lobby.playUntil(sendCommand(pages[0]!.world, rounds.commands.mode, { isRoyale }))).toMatchObject({ status: "accepted" });
    return { lobby, leader: pages[0]! };
};
/** Lobbies of these people, brought to one match of the queue. */
const bring = async (lobbies: string[][], isRoyale: boolean) => {
    const queue = createTestQueue();
    const from: TestRoom[] = [];
    const ticketIds: ReturnType<typeof readSearch>[number]["id"][] = [];
    for (const names of lobbies) {
        const { lobby, leader } = await openLobby(queue, names, isRoyale);
        expect(await lobby.playUntil(sendCommand(leader.world, quickMatch.commands.search, {}))).toMatchObject({ status: "accepted" });
        await lobby.play(0.5);
        ticketIds.push(...(await lobby.runAuthoritativeSystem(readSearch)).map(({ id }) => id));
        from.push(lobby);
    }
    const match = await startTestRoom({ game, queue, kind: isRoyale ? "royale" : "quick", matchRoom: true, roomId: requireRoomId("match") });
    onTestFinished(() => match.close());
    queue.assignMatch({ room: match, ticketIds });
    let count = 0;
    for (const [index, lobby] of from.entries()) {
        count += lobbies[index]!.length;
        await lobby.playUntil(() => match.pages.length === count, { maxSeconds: 10 });
    }
    await match.play(1);
    return match;
};

it("carries V to the trucks around, by distance, and to friends anywhere, and B to friends alone", async () => {
    const match = await bring([["Ada", "Bea"], ["Cal"], ["Dot"]], true);
    //  Bea is Ada's friend, far away. Cal is a stranger halfway to silence, and Dot one a little past it.
    const half = (nearby.minDistance + nearby.maxDistance) / 2;
    await standAt(match, { Ada: 0, Bea: 500, Cal: half, Dot: -nearby.maxDistance - 5 });
    expect(heard(match.world, V)).toEqual(["Ada > Bea", "Ada > Cal at 0.5", "Bea > Ada", "Cal > Ada at 0.5"]);
    expect(heard(match.world, B)).toEqual(allOf(["Ada", "Bea"]));
    //  Side by side: a stranger is heard in full, from the truck. So is a friend.
    await standAt(match, { Ada: 0, Bea: 6, Cal: 12, Dot: 600 });
    expect(heard(match.world, V)).toEqual(allOf(["Ada", "Bea", "Cal"]));
    expect(readVoiceRoutes(match.world, voiceChat, { talkAction: V }).every(({ isPlaced }) => isPlaced)).toBe(true);
    expect(heard(match.world, B)).toEqual(allOf(["Ada", "Bea"]));
}, 120_000);

it("lets whoever is out hear and reach friends only", async () => {
    const match = await bring([["Ada", "Bea"], ["Cal"], ["Dot"]], true);
    const trucks = { Ada: 0, Bea: 6, Cal: 12, Dot: 3 };
    await standAt(match, trucks);
    expect(heard(match.world, V)).toEqual(allOf(Object.keys(trucks)));
    await putOut(match, "Ada");
    await putOut(match, "Dot");
    expect(heard(match.world, V)).toEqual(["Ada > Bea", "Bea > Ada", "Bea > Cal", "Cal > Bea"]);
    expect(heard(match.world, B)).toEqual(allOf(["Ada", "Bea"]));
    //  Dot, who came alone, reads why on a press. The player's app shows 80 characters.
    expect(voiceChat.channels.nearby.canSend!(match.world, personOf(match.world, "Dot"))).toBe(outOfReach);
    expect(outOfReach.length).toBeLessThanOrEqual(80);
}, 120_000);

it("takes a stranger's voice at the cut, and leaves friends theirs", async () => {
    const match = await bring([["Ada", "Bea"], ["Cal"], ["Dot"]], true);
    await match.playUntil(() => roundOf(match.world).phase === RoundPhase.Storm, { maxSeconds: 60 });
    await match.runAuthoritativeSystem((step) => {
        for (const [name, points] of [["Ada", 90_000], ["Bea", 0], ["Cal", 80_000], ["Dot", 0]] as const) setTrait(step, readTruck(step.world, personOf(step.world, name))!, StandingTrait, { points });
    });
    await skipTo(match, readLegs()[0]!.to - 0.1);
    await match.play(1);
    expect(["Ada", "Bea", "Cal", "Dot"].map((name) => isDoneOf(match.world, personOf(match.world, name)))).toEqual([false, true, false, true]);
    await standAt(match, { Ada: 0, Bea: 3, Cal: 6, Dot: 9 });
    expect(heard(match.world, V)).toEqual(allOf(["Ada", "Bea"], ["Ada", "Cal"]));
    expect(channelsOf(match.world)).toEqual(["friends", "nearby"]);
}, 120_000);

it("gives B to nobody whose friend has left the match", async () => {
    const match = await bring([["Ada", "Bea"], ["Cal"]], true);
    await match.pages.find(({ player }) => readPlayerName(player) === "Bea")!.leave();
    await match.playUntil(() => readRealPeople(match.world).length === 2, { maxSeconds: 90 });
    expect(["Ada", "Cal"].map((name) => friendsOf(match.world, name))).toEqual([undefined, undefined]);
    expect(heard(match.world, B)).toEqual([]);
}, 120_000);

it("carries V to everybody in a public chase, and B to friends alone", async () => {
    const { world } = await bring([["Ada", "Bea"], ["Cal"]], false);
    expect(heard(world, V)).toEqual(allOf(["Ada", "Bea", "Cal"]));
    //  The app writes the channel by a speaker's name: Cal is no friend.
    expect(channelsOf(world)).toEqual(["everyone"]);
    expect(heard(world, B)).toEqual(allOf(["Ada", "Bea"]));
}, 120_000);

it("carries both keys to everybody in the lobby and in its private battle royale", async () => {
    const { lobby, leader } = await openLobby(createTestQueue(), ["Ada", "Bea", "Cal"], true);
    for (const key of [V, B]) expect(heard(lobby.world, key)).toEqual(allOf(["Ada", "Bea", "Cal"]));
    expect(await lobby.playUntil(sendCommand(leader.world, rounds.commands.start, {}))).toMatchObject({ status: "accepted" });
    await lobby.play(1.5);
    expect(roundOf(lobby.world).line).toBe(Line.Off);
    for (const key of [V, B]) expect(heard(lobby.world, key)).toEqual(allOf(["Ada", "Bea", "Cal"]));
}, 120_000);

it("offers no friends to talk to in a lobby with nobody else, computer drivers or not", async () => {
    const { lobby, leader } = await openLobby(createTestQueue(), ["Ada"], true);
    expect(friendsOf(lobby.world, "Ada")).toBeUndefined();
    expect(await lobby.playUntil(sendCommand(leader.world, rounds.commands.start, {}))).toMatchObject({ status: "accepted" });
    await lobby.play(1.5);
    expect(friendsOf(lobby.world, "Ada")).toBeUndefined();
}, 120_000);
