import { act, fireEvent, render, screen } from "@testing-library/react";
import { ProductOwnership } from "@spawnite/engine/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OfferBought, SayBought } from "../src/hud/SayBought";
import { shown } from "../src/views/scene";

/** What the platform and the room say on this page. */
const page = vi.hoisted(() => ({ isReady: true, owned: [] as string[], lent: [] as string[], wears: "", isLobby: true, asked: [] as string[], answer: null as string | null }));
vi.mock("@spawnite/engine", async (original) => ({
    ...(await original<object>()),
    useWorld: () => ({}),
    useWorldRead: (read: () => unknown) => (read.name === "readComing" ? read() : page.isLobby),
    useProducts: () => ({
        isReady: page.isReady,
        owns: (key: string) => page.owned.includes(key),
        ownership: (key: string) => (page.lent.includes(key) ? "subscription" : page.owned.includes(key) ? "bought" : null),
        equipped: () => page.wears || null,
        equip: (key: string) => (page.asked.push(key), Promise.resolve(page.answer)),
    }),
}));
beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(page, { isReady: true, owned: [], lent: [], wears: "", isLobby: true, asked: [], answer: null });
    shown.coming = undefined;
});
afterEach(() => {
    vi.useRealTimers();
    document.querySelector("dialog")?.remove();
});
const openShop = () => {
    const dialog = document.createElement("dialog");
    dialog.setAttribute("data-standard-shop", "true");
    dialog.setAttribute("open", "");
    document.body.append(dialog);
};
const closeShop = () => document.querySelector("dialog")!.remove();
const wait = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
const start = () => {
    //  The offer stands in the lobby alone.
    const both = () => (
        <>
            <SayBought />
            {page.isLobby && <OfferBought />}
        </>
    );
    const { rerender } = render(both());
    return (change: Partial<typeof page>) => {
        Object.assign(page, change);
        rerender(both());
    };
};
const said = () => screen.queryByRole("status")?.textContent ?? "";
const equip = () => screen.queryByRole("button", { name: "Equip" });

it("tells a buyer whose shop a friend's round closed: a line in the round, and in the next lobby with Equip", async () => {
    openShop();
    const set = start();
    closeShop();
    set({ isLobby: false });
    set({ owned: ["farmPickup"] });
    expect(said()).toBe("The Farm Pickup is yoursEquip it in the lobby");
    expect(equip()).toBeNull();
    await wait(7);
    expect(said()).toBe("");
    set({ isLobby: true });
    expect(said()).toContain("The Farm Pickup is yours");
    fireEvent.click(equip()!);
    expect(page.asked).toEqual(["farmPickup"]);
    await wait(0);
    set({ wears: "farmPickup" });
    expect(said()).toBe("");
});

it("never calls the Plus truck the player's own, for it goes with Plus", async () => {
    const set = start();
    set({ isLobby: false, owned: ["iceCreamTruck"], lent: ["iceCreamTruck"] });
    expect(ProductOwnership.Subscription).toBe("subscription");
    expect(said()).toBe("The Ice Cream Truck is included with your Spawnite PlusEquip it in the lobby");
    //  Worn already, such as Plus that came back.
    set({ wears: "iceCreamTruck" });
    expect(said()).toBe("The Ice Cream Truck is included with your Spawnite Plus");
    set({ isLobby: true, wears: "" });
    expect(said()).toBe("The Ice Cream Truck is included with your Spawnite Plus Equip");
    expect(document.body.textContent).not.toMatch(/yours/i);
});

it("says nothing over a shop that is open and says it itself, nor of what was owned before", async () => {
    const set = start();
    openShop();
    set({ owned: ["farmPickup"] });
    await wait(5);
    closeShop();
    set({ isLobby: false });
    set({ isLobby: true });
    expect(said()).toBe("");
});

it("says it after all where the round closed the shop as it began to say it", async () => {
    const set = start();
    openShop();
    set({ owned: ["farmPickup"] });
    await wait(1);
    closeShop();
    set({ isLobby: false });
    expect(said()).toContain("The Farm Pickup is yours");
});

it("knows what is owned from the platform's first word on, and not before", () => {
    page.isReady = false;
    const set = start();
    set({ isReady: true, owned: ["schoolBus"] });
    expect(said()).toBe("");
    set({ owned: ["schoolBus", "littleHouse"] });
    expect(said()).toContain("The Little House is yours");
});

it("offers Equip again where the room had not heard yet, and is gone with a refund and with the next round", async () => {
    const set = start();
    set({ owned: ["farmPickup"], answer: "not-arrived" });
    fireEvent.click(equip()!);
    expect(equip()).toBeNull();
    await wait(0);
    expect(equip()).toBeTruthy();
    set({ owned: [] });
    expect(said()).toBe("");
    set({ owned: ["farmPickup"] });
    await wait(5);
    set({ isLobby: false });
    set({ isLobby: true });
    expect(said()).toBe("");
});

it("offers a truck no more once it was worn here, whichever comes after it", async () => {
    const set = start();
    set({ owned: ["farmPickup", "schoolBus"] });
    expect(equip()).toBeTruthy();
    set({ wears: "farmPickup" });
    set({ wears: "schoolBus" });
    expect(said()).toBe("");
});

it("says that a truck is on its way for as long as its driver still stands in the free one, and offers it no more", async () => {
    const set = start();
    set({ owned: ["farmPickup", "schoolBus"] });
    expect(equip()).toBeTruthy();
    shown.coming = "farmPickup";
    set({ wears: "farmPickup" });
    expect(said()).toBe("The Farm Pickup is yours On its way…");
    expect(equip()).toBeNull();
    //  Another before it came.
    shown.coming = "schoolBus";
    set({ wears: "schoolBus" });
    expect(said()).toBe("The School Bus is yours On its way…");
    shown.coming = undefined;
    set({});
    expect(said()).toBe("");
});

it("says nothing of a truck whose purchase was given back while it was on its way", () => {
    const set = start();
    shown.coming = "farmPickup";
    set({ owned: ["farmPickup"], wears: "farmPickup" });
    expect(said()).toContain("On its way");
    set({ owned: [] });
    expect(said()).toBe("");
});
