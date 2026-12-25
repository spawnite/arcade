// @vitest-environment node
//  A full room of people who come, leave, drop and come back through a whole match, in the lobby's own room and in a
//  room the queue filled.
import { readPlayerName, requirePlayerId, requireRoomId, sendCommand, type World } from "@spawnite/engine/core";
import { capturePageTraffic, type CapturedPage } from "@spawnite/engine/testing";
import { createTestQueue, startTestRoom, type TestRoom } from "@spawnite/room/testing";
import { afterEach, expect, it, onTestFinished } from "vitest";
import { game } from "../src/game";
import { Line, RoundPhase, StandingTrait } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";
import { warmWait } from "../src/round/warmWait";
import { goNext, readWays } from "../src/round/ways";
import { LegKind, readLegs, readTrucks } from "../src/royale/rules";
import { putBack, roundOf, skipTo, storm, truckOf, trucksOf } from "./royaleRoom";

//  The match fills for two seconds here; warm.test.ts has the real ones.
Object.assign(warmWait, { waitSeconds: 2, loadSeconds: 2, manySeconds: 2 });
afterEach(putBack);

/** A person here, with the world of their page where it holds one. */
type Person = CapturedPage & { readonly world?: World };

/** What must hold at every moment of a match: a truck and a place for each person here, no name or seat twice. */
const check = (room: TestRoom, here: readonly Person[], when: string) => {
    const all = trucksOf(room.world);
    expect(new Set(all.map(({ seat }) => seat)).size, when).toBe(all.length);
    expect(new Set(all.map(({ name }) => name)).size, when).toBe(all.length);
    for (const page of here) {
        const mine = truckOf(page, room.world);
        expect(mine, `${when}: ${readPlayerName(page.player)}`).toMatchObject({ isPerson: true });
        //  Whoever is out has the two ways, and nobody else.
        if (page.world) expect(readWays(page.world) !== null, `${when}: ${mine!.name}`).toBe(mine!.isOut || roundOf(room.world).phase === RoundPhase.Over);
    }
};

const churn = async (room: TestRoom, pages: readonly Person[], begin: () => Promise<unknown>) => {
    const names = Array.from({ length: pages.length }, (_, index) => index);
    const here = new Set<Person>(pages);
    //  One leaves in the count, and one drops there.
    await begin();
    await room.play(0.5);
    await pages.at(-1)!.leave();
    here.delete(pages.at(-1)!);
    await pages.at(-2)!.drop();
    await storm(room);
    await room.play(0.5);
    await pages.at(-2)!.rejoin();
    await room.play(1);
    expect(trucksOf(room.world).filter(({ isOut }) => !isOut)).toHaveLength(readTrucks());
    check(room, [...here], "round one");
    //  Somebody new takes a computer's truck in round one.
    const late = await room.joinPage({ name: "Late" });
    here.add(late);
    await room.play(1);
    expect(truckOf(late, room.world)!.isOut).toBe(false);
    for (const [index, leg] of readLegs().entries()) {
        if (roundOf(room.world).leg < index) await room.playUntil(() => roundOf(room.world).leg >= index, { maxSeconds: 5 });
        await room.play(1);
        const page = pages[names[index + 1]!];
        if (leg.kind === LegKind.Round && page && here.has(page)) {
            await page.drop();
            await room.play(3);
            await page.rejoin();
            await room.play(1);
        } else if (page && here.has(page)) {
            await page.leave();
            here.delete(page);
            await room.play(1);
        }
        check(room, [...here], `leg ${index}`);
        await skipTo(room, leg.to - 0.3);
        await room.play(0.6);
    }
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Over, { maxSeconds: 10 });
    //  A page hears of the end a few steps after the room has it, and then everybody has the ways on.
    await room.playUntil(() => [...here].every(({ world }) => !world || roundOf(world).phase === RoundPhase.Over), { maxSeconds: 0.25 });
    check(room, [...here], "the board");
    return [...here];
};

it("keeps a full lobby of twelve whole through a match and back", async () => {
    const room = await startTestRoom({ game, queue: createTestQueue(), kind: "lobby", roomId: requireRoomId("lobby"), privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const pages = await room.joinPages(["Ada", ...Array.from({ length: 11 }, (_, index) => `P${index}`)].map((name) => ({ name })));
    await room.play(0.5);
    const [ada] = pages;
    await room.playUntil(sendCommand(ada!.world, rounds.commands.mode, { isRoyale: true }));
    const here = await churn(room, pages, () => room.playUntil(sendCommand(ada!.world, rounds.commands.start, {})));
    await room.playUntil(goNext(ada!.world, "lobby"));
    await room.play(0.5);
    expect(roundOf(room.world).line).toBe(Line.Waiting);
    expect(trucksOf(room.world).map(({ name }) => name).sort()).toEqual(here.map((page) => readPlayerName(page.player)).sort());
    expect(room.world.query(StandingTrait)).toHaveLength(here.length);
}, 300_000);

it("keeps thirty-two strangers whole through a match", async () => {
    const room = await startTestRoom({ game, queue: createTestQueue(), kind: "royale", roomId: requireRoomId("match") });
    onTestFinished(() => room.close());
    //  A test holds sixteen worlds: the other people are connections alone, as a page's before its first picture.
    const pages = await room.joinPages(Array.from({ length: 10 }, (_, index) => ({ name: `P${index}` })));
    const { pages: others } = await capturePageTraffic(room, { players: 22 });
    await churn(room, [...pages, ...others], () => room.playUntil(() => roundOf(room.world).phase === RoundPhase.Ready && roundOf(room.world).line === Line.Off, { maxSeconds: 30 }));
}, 300_000);
