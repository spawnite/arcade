// @vitest-environment node
//  The quick chase, somebody who comes late, and the end of Plus between rounds.
import { defineProducts, equipProduct, holdInput, ProductOwnership, requirePlayerId, requireRoomId, unequipProductSlot } from "@spawnite/engine/core";
import { setOwnedProductsForTest } from "@spawnite/engine/testing";
import { createTestQueue, startTestRoom, type TestPage, type TestRoom } from "@spawnite/room/testing";
import { expect, it, onTestFinished } from "vitest";
import { game } from "../src/game";
import { roof, trucks as wholeTrucks, type Look } from "../src/products";
import { pieces } from "../src/shop/onRoof";
import { RoundPhase } from "../src/round/roundRecord";
import { driving } from "../src/car/inputs";
import { roundOf, trucksOf } from "./royaleRoom";

const { Subscription } = ProductOwnership;
//  Whether or not the shop sells the pieces for the roof just now.
const products = defineProducts({ ...pieces, ...wholeTrucks });
const own = (room: TestRoom, page: TestPage, owned: Parameters<typeof setOwnedProductsForTest>[2]) => setOwnedProductsForTest(room.world as never, page.player, owned);
const wear = (room: TestRoom, page: TestPage, look: Look) => room.runAuthoritativeSystem((step) => void expect(equipProduct(step, page.player, look)).toBe(null));
const seen = (page: TestPage, name: string) => trucksOf(page.world).find((truck) => truck.name === name)?.look;

it("quick chase: worn as it fills, held in the storm, and on somebody who comes late", async () => {
    const room = await startTestRoom({ game, products, saves: true, queue: createTestQueue(), kind: "quick", roomId: requireRoomId("storm") });
    onTestFinished(() => room.close());
    const ada = await room.joinPage({ name: "Ada" });
    own(room, ada, { tubeMan: Subscription });
    await wear(room, ada, "tubeMan");
    await room.play(0.5);
    expect(seen(ada, "Ada")).toBe("tubeMan");
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Storm, { maxSeconds: 12 });
    holdInput(ada, driving.inputs.throttle, 1);
    await room.play(1);
    await room.runAuthoritativeSystem((step) => unequipProductSlot(step, ada.player, roof));
    await room.play(1);
    expect(seen(ada, "Ada")).toBe("tubeMan");
    const bea = await room.joinPage({ name: "Bea" });
    own(room, bea, { tubeMan: Subscription });
    await wear(room, bea, "tubeMan");
    await room.play(1);
    expect([seen(ada, "Bea"), seen(bea, "Bea"), seen(bea, "Ada")]).toEqual(["tubeMan", "tubeMan", "tubeMan"]);
    own(room, bea, {});
    await room.play(0.5);
    expect([seen(ada, "Bea"), seen(bea, "Bea")]).toEqual(["", ""]);
}, 120_000);

it("Plus ends between rounds: off at once", async () => {
    const room = await startTestRoom({ game, products, saves: true, kind: "lobby", privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const ada = await room.joinPage({ name: "Ada" });
    own(room, ada, { tubeMan: Subscription });
    await wear(room, ada, "tubeMan");
    await room.play(0.5);
    expect(seen(ada, "Ada")).toBe("tubeMan");
    own(room, ada, {});
    await room.play(0.5);
    expect(seen(ada, "Ada")).toBe("");
}, 60_000);
