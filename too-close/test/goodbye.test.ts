// @vitest-environment node
import { requirePlayerId, requireRoomId, sendCommand } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom } from "@spawnite/room/testing";
import { expect, it, onTestFinished, vi } from "vitest";
import { game } from "../src/game";
import { decideFarewell, Farewell, goodbye, goodbyeSeconds, letGoSeconds } from "../src/round/goodbye";
import { quickMatch } from "../src/round/quick";
import { rounds } from "../src/round/rounds";
import { readRealPeople } from "../src/royale/seats";
import { storm } from "./royaleRoom";

//  A local room has no list of the party: this gives it one whose page still loads, as the platform does from the seat on.
const platform = vi.hoisted(() => ({ ends: 0, loading: [] as string[], coming: [] as string[] }));
vi.mock("@spawnite/engine/core", async (original) => {
    const core = await original<typeof import("@spawnite/engine/core")>();
    return {
        ...core,
        endRoom: () => void platform.ends++,
        readBackfill: (...said: Parameters<typeof core.readBackfill>) => (platform.coming.length > 0 ? { pendingPlayerIds: platform.coming } : core.readBackfill(...said)),
        readPrivateRoom: (...said: Parameters<typeof core.readPrivateRoom>) => {
            const party = core.readPrivateRoom(...said);
            return party && { ...party, members: [...(party.members ?? []), ...platform.loading.map((playerId) => ({ playerId, isAway: false }))] };
        },
    };
});

const gone = (byeAt?: number) => ({ isHeld: true, byeAt });
it.each([
    ["everybody closed the page long enough ago", { people: [gone(5), gone(10)] }, Farewell.LetGo],
    ["the last one closed it just now", { people: [gone(5), gone(11)] }, Farewell.Stay],
    ["one lost the connection and said nothing", { people: [gone(5), gone()] }, Farewell.Stay],
    ["one is here", { people: [gone(5), { isHeld: false, byeAt: undefined }] }, Farewell.Stay],
    ["a search is under way, or a stranger on the way", { people: [gone(5)], isAwaited: true }, Farewell.Stay],
    ["somebody whose connection was lost may still come back", { people: [gone(5)], keepUntil: 11 + goodbyeSeconds }, Farewell.Stay],
    ["nobody is left of those who said goodbye", { people: [], letGoAt: 10 + goodbyeSeconds - letGoSeconds }, Farewell.End],
    ["the platform may not have heard yet that they are gone", { people: [], letGoAt: 9 + goodbyeSeconds }, Farewell.Stay],
    ["a friend comes in after the seats were given up", { people: [], letGoAt: 0, isAwaited: true }, Farewell.Stay],
    ["everybody left by choice, which the platform sees", { people: [] }, Farewell.Stay],
])("decides when %s", (_, now, next) => {
    expect(decideFarewell({ now: 10 + goodbyeSeconds, keepUntil: 0, isAwaited: false, ...now })).toBe(next);
});

const open = async (names: string[]) => {
    Object.assign(platform, { ends: 0, loading: [], coming: [] });
    const room = await startTestRoom({ game, queue: createTestQueue(), kind: "lobby", roomId: requireRoomId("lobby"), privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const pages = await room.joinPages(names.map((name) => ({ name })));
    await room.play(0.5);
    const close = async (page = pages[0]!) => {
        await room.playUntil(sendCommand(page.world, goodbye.commands.say, {}));
        await page.drop();
    };
    return { room, pages, close, people: () => readRealPeople(room.world).length };
};

it("ends the lobby once every page in it closed, and not before", async () => {
    const { room, pages, close, people } = await open(["Ada", "Bea"]);
    await close();
    await room.play(goodbyeSeconds + 2);
    expect(people()).toBe(2);
    await close(pages[1]);
    await room.play(goodbyeSeconds - 1);
    expect(platform.ends).toBe(0);
    await room.play(2);
    expect([people(), platform.ends]).toEqual([0, 0]);
    await room.play(letGoSeconds);
    expect([people(), platform.ends]).toEqual([0, 1]);
    await room.play(3);
    expect(platform.ends).toBe(1);
}, 60_000);

it("keeps the lobby for a page that only loads anew", async () => {
    const { room, pages, close, people } = await open(["Ada"]);
    await close();
    await room.play(goodbyeSeconds - 2);
    await pages[0]!.rejoin();
    await room.play(goodbyeSeconds + 5);
    expect([people(), platform.ends]).toEqual([1, 0]);
    //  The old goodbye is forgotten: this connection is lost, as a phone's is.
    await pages[0]!.drop();
    await room.play(goodbyeSeconds + 2);
    expect([people(), platform.ends]).toEqual([1, 0]);
}, 60_000);

it("keeps the lobby for a friend whose page still loads into it", async () => {
    const { room, close } = await open(["Ada"]);
    await close();
    await room.play(goodbyeSeconds - 8);
    platform.loading = ["Bea"];
    //  Past the goodbye's seconds, and before the hold of Ada's seat runs out: from then on the platform's minute decides.
    await room.play(10);
    expect(platform.ends).toBe(0);
    //  Bea gave up.
    platform.loading = [];
    await room.play(letGoSeconds + 1);
    expect(platform.ends).toBe(1);
}, 60_000);

it("keeps the room for a stranger on the way also once the ask for people has ended", async () => {
    const { room, close } = await open(["Ada"]);
    await close();
    await room.play(9);
    platform.coming = ["Cal"];
    await room.play(1);
    platform.coming = [];
    await room.play(goodbyeSeconds - 10 + letGoSeconds + 1);
    expect(platform.ends).toBe(0);
}, 60_000);

it("waits its whole minute for a friend whose connection was lost, also after the friend's seat", async () => {
    const { room, pages, close } = await open(["Ada", "Bea"]);
    await pages[1]!.drop();
    await room.play(8);
    await close();
    await room.play(goodbyeSeconds + 20);
    expect(platform.ends).toBe(0);
}, 60_000);

it("ends a match in the lobby's room that nobody drives in any more", async () => {
    const { room, pages, close, people } = await open(["Ada"]);
    await room.playUntil(sendCommand(pages[0]!.world, rounds.commands.mode, { isRoyale: true }));
    await room.playUntil(sendCommand(pages[0]!.world, quickMatch.commands.private, { isOpen: true }));
    await room.playUntil(sendCommand(pages[0]!.world, rounds.commands.start, {}));
    await storm(room);
    await close();
    await room.play(goodbyeSeconds + letGoSeconds + 1);
    expect([people(), platform.ends]).toEqual([0, 1]);
}, 90_000);
