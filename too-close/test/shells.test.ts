// @vitest-environment node
//  A whole truck out of the shop: worn over the free car by the arrows, held through a round, and gone with what is owned.
import { core, defineProducts, equipProduct, ProductOwnership, readEquippedProduct, readGameSeconds, requirePlayerId, sendCommand, setTrait } from "@spawnite/engine/core";
import { setOwnedProductsForTest } from "@spawnite/engine/testing";
import { startTestRoom, type TestPage, type TestRoom } from "@spawnite/room/testing";
import { afterEach, expect, it, onTestFinished } from "vitest";
import { bodyItems } from "../src/car/items";
import { placeOf, readRowName, rowLength, shellAt } from "../src/car/row";
import { soldTrucks } from "../src/views/car/trucks";
import { chooseBody, dropRepeat } from "../src/car/chooseBody";
import { trucks } from "../src/car/trucks";
import { game } from "../src/game";
import { roof, shells, trucks as wholeTrucks, whole, type Shell } from "../src/products";
import { pieces } from "../src/shop/onRoof";
import { findRound, RoundPhase, RoundTrait, stormSeconds } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";
import { putBack, roundOf, trucksOf } from "./royaleRoom";

afterEach(putBack);

const { Bought, Subscription } = ProductOwnership;
//  Whether or not the shop sells the pieces for the roof just now.
const products = defineProducts({ ...pieces, ...wholeTrucks });
const own = (room: TestRoom, page: TestPage, owned: Parameters<typeof setOwnedProductsForTest>[2]) => setOwnedProductsForTest(room.world as Parameters<typeof setOwnedProductsForTest>[0], page.player, owned);
const seen = (page: TestPage, name = "Ada") => {
    const { body, shell, look } = trucksOf(page.world).find((truck) => truck.name === name)!;
    return { body, shell, look };
};
const [first, second] = shells as [Shell, Shell];
const place = placeOf({ body: 0, shell: first });
const take = (room: TestRoom, page: TestPage, body: number) => room.playUntil(sendCommand(page.world, trucks.commands.chooseBody, { body }));
const keep = (room: TestRoom, page: TestPage, body: number) => room.playUntil(sendCommand(page.world, trucks.commands.keepBody, { body }));

const open = async () => {
    const room = await startTestRoom({ game, products, saves: true, kind: "lobby", privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const ada = await room.joinPage({ name: "Ada" });
    const bea = await room.joinPage({ name: "Bea" });
    own(room, ada, { [first]: Bought, [second]: Bought, tubeMan: Subscription });
    await room.play(0.5);
    return { room, ada, bea };
};

it("draws every truck the shop has, and has every one it draws", () => {
    expect(Object.keys(soldTrucks).sort()).toEqual([...shells].sort());
});
it("lines the shop's trucks up behind the free cars", () => {
    expect(rowLength).toBe(bodyItems.length + shells.length);
    expect(shellAt(bodyItems.length - 1)).toBeUndefined();
    for (const [index, shell] of shells.entries()) {
        const at = placeOf({ body: 1, shell });
        expect([at, shellAt(at), readRowName(at)]).toEqual([bodyItems.length + index, shell, products[shell].name]);
    }
    expect([placeOf({ body: 1, shell: "" }), placeOf({ body: 1, shell: "something newer" })]).toEqual([1, 1]);
});

it("wears an owned truck over the free car on every page, and refuses one that is not owned", async () => {
    const { room, ada, bea } = await open();
    expect(await take(room, ada, 1)).toMatchObject({ status: "accepted" });
    expect(await take(room, ada, place)).toMatchObject({ status: "accepted" });
    await room.play(0.3);
    for (const page of [ada, bea]) expect(seen(page)).toEqual({ body: 1, shell: first, look: "" });
    expect(await take(room, bea, place)).toMatchObject({ status: "refused", reason: "not-owned" });
    expect(seen(ada, "Bea").shell).toBe("");
    //  A page that asks for its kept car leaves the truck over it.
    expect(await keep(room, ada, 2)).toMatchObject({ status: "accepted" });
    await room.play(0.3);
    expect(seen(bea)).toEqual({ body: 2, shell: first, look: "" });
    expect(await take(room, ada, 0)).toMatchObject({ status: "accepted" });
    await room.play(0.3);
    expect(seen(bea)).toEqual({ body: 0, shell: "", look: "" });
    expect(readEquippedProduct(room.world, ada.player, whole)).toBeNull();
}, 60_000);

it("ends where the last of many quick presses went", async () => {
    const { room, ada, bea } = await open();
    const said = await room.playUntil(Promise.all([place, 0, place, 1, place, 2, place].map((body) => sendCommand(ada.world, trucks.commands.chooseBody, { body }))));
    expect(said.map(({ status }) => status)).toEqual(said.map(() => "accepted"));
    await room.play(0.3);
    expect(seen(bea)).toEqual({ body: 2, shell: first, look: "" });
}, 60_000);

it("wears what the shop's own Wear put on, with the roof's piece kept beside it", async () => {
    const { room, ada, bea } = await open();
    await room.runAuthoritativeSystem((step) => {
        expect(equipProduct(step, ada.player, "tubeMan")).toBeNull();
        expect(equipProduct(step, ada.player, first)).toBeNull();
    });
    await room.play(0.3);
    expect(seen(bea)).toMatchObject({ shell: first, look: "tubeMan" });
    await take(room, ada, 0);
    await room.play(0.3);
    expect(seen(bea)).toMatchObject({ shell: "", look: "tubeMan" });
    expect(readEquippedProduct(room.world, ada.player, roof)).toBe("tubeMan");
}, 60_000);

it("is held through a round, falls back to the free car as it is given back, and is on no computer driver", async () => {
    const { room, ada, bea } = await open();
    await take(room, ada, 2);
    await take(room, ada, place);
    expect(await room.playUntil(sendCommand(ada.world, rounds.commands.start, {}))).toMatchObject({ status: "accepted" });
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Storm, { maxSeconds: 10 });
    expect(await take(room, ada, 0)).toMatchObject({ status: "refused", reason: "round-running" });
    expect(await keep(room, ada, 0)).toMatchObject({ status: "refused", reason: "round-running" });
    //  The shop's own Wear asks no round.
    await room.runAuthoritativeSystem((step) => void expect(equipProduct(step, ada.player, second)).toBeNull());
    await room.play(0.3);
    expect(seen(bea)).toMatchObject({ body: 2, shell: first });
    expect(trucksOf(room.world).filter((truck) => !truck.isPerson && truck.shell)).toEqual([]);
    own(room, ada, { tubeMan: Subscription });
    await room.play(0.5);
    for (const page of [ada, bea]) expect(seen(page)).toMatchObject({ body: 2, shell: "" });
}, 120_000);

it("comes off in the lobby at a refund and as Plus ends, and the free car stands there", async () => {
    const { room, ada, bea } = await open();
    await take(room, ada, 2);
    for (const by of [Bought, Subscription]) {
        own(room, ada, { [first]: by });
        await room.play(0.3);
        expect(await take(room, ada, place)).toMatchObject({ status: "accepted" });
        await room.play(0.3);
        for (const page of [ada, bea]) expect(seen(page)).toMatchObject({ body: 2, shell: first });
        own(room, ada, {});
        await room.play(0.5);
        for (const page of [ada, bea]) expect(seen(page)).toMatchObject({ body: 2, shell: "" });
    }
}, 60_000);

it("comes back with the next round for whoever owns it again, though nobody went home between the two", async () => {
    const { room, ada, bea } = await open();
    await take(room, ada, place);
    await room.playUntil(sendCommand(ada.world, rounds.commands.start, {}));
    const reach = (phase: string) => room.playUntil(() => roundOf(room.world).phase === phase, { maxSeconds: 10 });
    await reach(RoundPhase.Storm);
    own(room, ada, {});
    await room.play(0.3);
    own(room, ada, { [first]: Bought });
    await room.play(0.5);
    expect(seen(bea).shell).toBe("");
    await room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { startedAt: readGameSeconds(step) - stormSeconds }));
    await reach(RoundPhase.Over);
    for (const page of [ada, bea]) await room.playUntil(sendCommand(page.world, rounds.commands.ready, { isOn: true, isLobby: false }));
    await reach(RoundPhase.Storm);
    expect(seen(bea).shell).toBe(first);
}, 120_000);

/** The shop's Equip on what this page was told is bought, before the room was. */
const equipSoon = (page: TestPage, key: Shell) => sendCommand(page.world, core.commands.equipProductWhenOwned, { key, revision: 1000 });
/** The platform's word reaches the room. */
const arrive = async (room: TestRoom, page: TestPage) => {
    for (let revision = 0; revision < 1000; revision++) own(room, page, { [first]: Bought, [second]: Bought });
    await room.play(0.5);
};

it("wears what was bought once the room hears of it, and not where the arrows went elsewhere since", async () => {
    const { room, ada, bea } = await open();
    void equipSoon(ada, first).catch(() => undefined);
    await room.play(0.5);
    expect(seen(bea).shell).toBe("");
    await arrive(room, ada);
    expect(seen(bea).shell).toBe(first);
}, 60_000);

it.each([
    ["a free car", 1, { body: 1, shell: "" }],
    ["another truck of the shop", placeOf({ body: 0, shell: second }), { body: 0, shell: second }],
])("keeps %s that was chosen after an Equip that still waits", async (_, place, wanted) => {
    const { room, ada, bea } = await open();
    void equipSoon(ada, first).catch(() => undefined);
    await room.play(0.5);
    expect(await room.playUntil(chooseBody(ada.world, place))).toBe("accepted");
    await new Promise((done) => setTimeout(done, 600));
    await room.play(0.3);
    await arrive(room, ada);
    expect(seen(bea)).toMatchObject(wanted);
}, 60_000);

it("keeps what the lobby's own Equip put on after an arrow whose answer was still under way", async () => {
    const { room, ada, bea } = await open();
    const answer = chooseBody(ada.world, 1);
    dropRepeat(ada.world);
    //  Two presses are never one step of the room.
    await room.play(0.05);
    const worn = sendCommand(ada.world, core.commands.equipProduct, { key: first });
    await room.playUntil(Promise.all([answer, worn]));
    await new Promise((done) => setTimeout(done, 600));
    await room.play(0.5);
    expect(seen(bea)).toMatchObject({ body: 1, shell: first });
}, 60_000);
