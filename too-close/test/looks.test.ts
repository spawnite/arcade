// @vitest-environment node
//  What a driver wears on the roof: chosen between rounds, held through one, and theirs only as long as they own it.
import { defineProducts, equipProduct, ownsProduct, ProductOwnership, readEquippedProduct, requirePlayerId, requireRoomId, sendCommand, unequipProductSlot } from "@spawnite/engine/core";
import { setOwnedProductsForTest } from "@spawnite/engine/testing";
import { createTestQueue, startTestRoom, type TestPage, type TestRoom } from "@spawnite/room/testing";
import { afterEach, expect, it, onTestFinished } from "vitest";
import { pickLook } from "../src/car/trucks";
import { game } from "../src/game";
import { roof, trucks as wholeTrucks, type Look } from "../src/products";
import { pieces } from "../src/shop/onRoof";
import { RoundPhase } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";
import { readLegs, readTrucks } from "../src/royale/rules";
import { named, putBack, roundOf, skipTo, storm, trucksOf, truckOf } from "./royaleRoom";

afterEach(putBack);

const { Subscription } = ProductOwnership;
//  Whether or not the shop sells the pieces for the roof just now.
const products = defineProducts({ ...pieces, ...wholeTrucks });
/** The look of a driver as each page draws it. */
const seenBy = (pages: readonly TestPage[], name: string) => pages.map((page) => trucksOf(page.world).find((truck) => truck.name === name)?.look);
const wear = (room: TestRoom, page: TestPage, look: Look | null) =>
    room.runAuthoritativeSystem((step) => void (look ? expect(equipProduct(step, page.player, look)).toBe(null) : unequipProductSlot(step, page.player, roof)));

/** The platform's answer of what a player owns. */
const own = (room: TestRoom, page: TestPage, owned: Parameters<typeof setOwnedProductsForTest>[2]) => setOwnedProductsForTest(room.world as Parameters<typeof setOwnedProductsForTest>[0], page.player, owned);

const openLobby = async () => {
    const room = await startTestRoom({ game, products, saves: true, kind: "lobby", privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const pages = [
        await room.joinPage({ name: "Ada" }),
        await room.joinPage({ name: "Bea" }),
    ] as const;
    own(room, pages[0], { tubeMan: Subscription });
    own(room, pages[1], { tubeMan: Subscription });
    await room.play(0.5);
    return { room, pages, ada: pages[0], bea: pages[1] };
};

it.each([
    ["puts on what they wear between rounds", "", "cow", true, true, "cow"],
    ["takes it off between rounds", "cow", "", true, true, ""],
    ["holds it in a round, whatever they wear by now", "cow", "tubeMan", false, true, "cow"],
    ["holds a bare roof in a round", "", "cow", false, true, ""],
    ["takes off in a round what is no longer theirs", "cow", "", false, false, ""],
] as const)("%s", (_, has, wears, mayChoose, isTheirs, next) => {
    expect(pickLook(has, wears, mayChoose, () => isTheirs)).toBe(next);
});

it("shows what is owned only once it is worn, on every page", async () => {
    const { room, pages, ada, bea } = await openLobby();
    expect(ownsProduct(room.world, ada.player, "tubeMan")).toBe(true);
    expect(seenBy(pages, "Ada")).toEqual(["", ""]);
    await wear(room, ada, "tubeMan");
    await wear(room, bea, "tubeMan");
    await room.play(0.5);
    expect(seenBy(pages, "Ada")).toEqual(["tubeMan", "tubeMan"]);
    expect(seenBy(pages, "Bea")).toEqual(["tubeMan", "tubeMan"]);
    await wear(room, ada, null);
    await room.play(0.5);
    expect(seenBy(pages, "Ada")).toEqual(["", ""]);
}, 60_000);

it("refuses a look that is not owned, with nothing drawn", async () => {
    const { room, pages, bea } = await openLobby();
    own(room, bea, {});
    await room.runAuthoritativeSystem((step) => void expect(equipProduct(step, bea.player, "tubeMan")).toBe("not-owned"));
    await room.play(0.3);
    expect(seenBy(pages, "Bea")).toEqual(["", ""]);
}, 60_000);

it("holds a look through a round, and takes it off at once when Plus ends", async () => {
    const { room, pages, ada, bea } = await openLobby();
    await wear(room, ada, "tubeMan");
    await wear(room, bea, "tubeMan");
    await room.play(0.3);
    expect(await room.playUntil(sendCommand(ada.world, rounds.commands.start, {}))).toMatchObject({ status: "accepted" });
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Storm, { maxSeconds: 10 });
    await wear(room, ada, null);
    await room.play(0.5);
    expect(readEquippedProduct(room.world, ada.player, roof)).toBeNull();
    expect(seenBy(pages, "Ada")).toEqual(["tubeMan", "tubeMan"]);
    own(room, bea, {});
    await room.play(0.5);
    expect(seenBy(pages, "Bea")).toEqual(["", ""]);
    //  A driver who drops out and is back in the same round has what the round began with.
    await ada.drop();
    await room.play(0.5);
    await ada.rejoin();
    await room.play(1);
    expect(seenBy([bea], "Ada")).toEqual(["tubeMan"]);
    //  No computer driver wears anything.
    expect(trucksOf(room.world).filter((truck) => !truck.isPerson && truck.look)).toEqual([]);
}, 120_000);

/** A match of the queue, where nobody was in the lobby's room before. */
it("puts it on in the room of a match as it fills, among all its trucks, and holds it", async () => {
    const room = await startTestRoom({ game, products, saves: true, queue: createTestQueue(), kind: "royale", roomId: requireRoomId("match") });
    onTestFinished(() => room.close());
    const ada = await room.joinPage({ name: "Ada" });
    own(room, ada, { tubeMan: Subscription });
    const bea = await room.joinPage({ name: "Bea" });
    await wear(room, ada, "tubeMan");
    await room.play(0.5 + readTrucks() / 60);
    expect(trucksOf(room.world)).toHaveLength(readTrucks());
    expect(seenBy([ada, bea], "Ada")).toEqual(["tubeMan", "tubeMan"]);
    await wear(room, ada, null);
    await room.play(0.3);
    expect(seenBy([bea], "Ada")).toEqual([""]);
    await wear(room, ada, "tubeMan");
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Storm, { maxSeconds: 90 });
    expect(trucksOf(room.world).filter(({ look }) => look).map(({ name }) => name)).toEqual(["Ada"]);
}, 240_000);

it("keeps it through a match's cut, and gives a truck its driver left to nobody with it", async () => {
    const { room, pages, ada, bea } = await openLobby();
    await wear(room, ada, "tubeMan");
    await wear(room, bea, "tubeMan");
    expect(await room.playUntil(sendCommand(ada.world, rounds.commands.mode, { isRoyale: true }))).toMatchObject({ status: "accepted" });
    expect(await room.playUntil(sendCommand(ada.world, rounds.commands.start, {}))).toMatchObject({ status: "accepted" });
    await room.play(0.5 + readTrucks() / 60);
    await storm(room);
    await skipTo(room, readLegs()[0]!.to - 0.1);
    await room.play(1);
    expect(roundOf(room.world).leg).toBe(1);
    expect([seenBy(pages, "Ada"), seenBy(pages, "Bea")]).toEqual([["tubeMan", "tubeMan"], ["tubeMan", "tubeMan"]]);
    await bea.drop();
    await room.play(32);
    expect(trucksOf(room.world).filter(({ look }) => look).map(({ name }) => name)).toEqual(["Ada"]);
    expect(truckOf(ada, room.world)?.look).toBe("tubeMan");
    //  Bought and given back in a match.
    own(room, ada, {});
    await room.play(0.5);
    expect(named(room.world, "Ada")?.look).toBe("");
}, 240_000);

it("puts it on again for a player who left and comes back later", async () => {
    const { room, ada, bea } = await openLobby();
    await wear(room, bea, "tubeMan");
    await room.play(0.3);
    await bea.leave();
    await room.play(1);
    const again = await room.joinPage({ name: "Bea" });
    own(room, again, { tubeMan: Subscription });
    await room.play(0.5);
    expect(seenBy([ada, again], "Bea")).toEqual(["tubeMan", "tubeMan"]);
}, 60_000);

