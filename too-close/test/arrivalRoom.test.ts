// @vitest-environment node
import { readGameSeconds, readLocalPlayer, requirePlayerId, requireRoomId, sendCommand, type Entity } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom } from "@spawnite/room/testing";
import { beforeEach, expect, it, onTestFinished } from "vitest";
import { game } from "../src/game";
import { arrivals, goingHome, leaving } from "../src/hud/arrival";
import { readArrival } from "../src/hud/KeepArrival";
import { quickMatch } from "../src/round/quick";
import { After, findRound, readOverSeconds, readRound, RoundPhase, RoundTrait } from "../src/round/roundRecord";
import { WayTrait } from "../src/round/way";

beforeEach(() => void (leaving.isOn = goingHome.isOn = false));

it("reads on each page of a lobby where its search leads, but for a friend who leaves it", async () => {
    const room = await startTestRoom({ game, queue: createTestQueue(), kind: "lobby", roomId: requireRoomId("lobby"), privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const [host, friend] = await room.joinPages([{ name: "Ada" }, { name: "Bea" }]);
    await room.play(0.5);
    const read = () => [host, friend].map((page) => readArrival(page!.world));
    expect(read()).toEqual([undefined, undefined]);
    await room.playUntil(sendCommand(host!.world, quickMatch.commands.search, {}));
    await room.play(1);
    const [first, second] = read();
    expect(first?.title).toBe(arrivals.royale.title);
    expect(second).toBe(first);
    leaving.isOn = true;
    expect(readArrival(friend!.world)).toBeUndefined();
    leaving.isOn = false;
    await room.playUntil(sendCommand(host!.world, quickMatch.commands.cancel, {}));
    await room.play(1);
    expect(read()).toEqual([undefined, undefined]);
});

it("reads the way home at the end of the board, also where this page's clock is ahead of its room's word, and from the press on", async () => {
    const room = await startTestRoom({ game, queue: createTestQueue(), kind: "lobby", roomId: requireRoomId("lobby") });
    onTestFinished(() => room.close());
    const [page] = await room.joinPages([{ name: "Ada" }]);
    await room.play(0.5);
    const { world } = page!;
    //  A page only reads its world: this writes into its copy what a room would have sent.
    const copyOf = (entity: unknown) => entity as Entity & { set: (trait: unknown, value: object) => void; add: (trait: unknown) => void };
    const round = copyOf(findRound(world));
    /** What this page has of its match, with so many seconds left on the board. */
    const at = (left: number) => {
        round.set(RoundTrait, { isQuick: true, phase: RoundPhase.Over });
        round.set(RoundTrait, { phaseAt: readGameSeconds(world) + left - readOverSeconds(readRound(round)) });
        return readArrival(world);
    };
    expect([5, 1.5, 0.9, 0, -0.4].map(at)).toEqual([undefined, undefined, arrivals.lobby, arrivals.lobby, arrivals.lobby]);
    const me = copyOf(readLocalPlayer(world));
    if (!me.has(WayTrait)) me.add(WayTrait);
    const go = (after: After) => me.set(WayTrait, { after });
    go(After.Searching);
    const match = at(5);
    expect(match?.label).toBe("Loading your match");
    goingHome.isOn = true;
    expect(at(5)).toBe(arrivals.lobby);
    go(After.Found);
    expect(at(5)).toBe(match);
    goingHome.isOn = true;
    go(After.Refused);
    expect(at(5)).toBeUndefined();
    expect(goingHome.isOn).toBe(false);
});
