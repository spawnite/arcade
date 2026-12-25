import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { bodyItems, findNearPaint, paintItems } from "../src/car/items";

const open = async () => {
    vi.resetModules();
    return await import("../src/hud/keptTruck");
};
beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

it("names every item once, by ids that never change", () => {
    const ids = [...bodyItems, ...paintItems].map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    //  On players' devices: a new one is added, and none of these is renamed.
    expect(ids).toEqual(expect.arrayContaining(["body.wagon", "body.pickup", "body.hatch", "paint.red", "paint.orange", "paint.blue", "paint.yellow", "paint.teal", "paint.bone", "paint.purple", "paint.lime", "paint.pink", "paint.sky", "paint.rust", "paint.tar"]));
});

it("keeps a body and a paint on the device, each on its own", async () => {
    const page = await open();
    expect(page.readKeptTruck()).toEqual({ body: -1, paint: -1 });
    page.keepItem(paintItems[8]!);
    expect(page.readKeptTruck()).toEqual({ body: -1, paint: 8 });
    page.keepItem(bodyItems[2]!);
    expect((await open()).readKeptTruck()).toEqual({ body: 2, paint: 8 });
});

it.each(["{", "7", "null", '"paint.red"', '{"body":3,"paint":"paint.gold"}'])("takes %s for nothing kept", async (kept) => {
    localStorage.setItem("too-close-truck", kept);
    expect((await open()).readKeptTruck()).toEqual({ body: -1, paint: -1 });
});

it("keeps a choice as long as the page where the browser keeps nothing", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    const page = await open();
    page.keepItem(bodyItems[1]!);
    page.keepItem(paintItems[4]!);
    expect(page.readKeptTruck()).toEqual({ body: 1, paint: 4 });
});

it("trusts what was just chosen where the browser reads its store and does not write it", async () => {
    localStorage.setItem("too-close-truck", '{"body":"body.hatch","paint":"paint.red"}');
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
    const page = await open();
    page.keepItem(paintItems[8]!);
    expect(page.readKeptTruck()).toEqual({ body: 2, paint: 8 });
});

it("asks a match for the truck the lobby showed, and a lobby for the one chosen last", async () => {
    const page = await open();
    expect(page.readWantedTruck(false)).toEqual({ body: -1, paint: -1 });
    //  Given by the lobby's room, never chosen.
    page.keepSeen(1, 1);
    expect((await open()).readWantedTruck(false)).toEqual({ body: 1, paint: 1 });
    //  Chosen, and then worn by a friend in the next lobby.
    const next = await open();
    next.keepItem(paintItems[8]!);
    expect(next.readWantedTruck(false)).toEqual({ body: 1, paint: 8 });
    next.keepSeen(1, 3);
    expect(next.readWantedTruck(false)).toEqual({ body: 1, paint: 3 });
    expect(next.readWantedTruck(true)).toEqual({ body: 1, paint: 8 });
    expect(next.readKeptTruck()).toEqual({ body: -1, paint: 8 });
});

it("finds the paint nearest to one that is worn", () => {
    expect(findNearPaint(1, [])).toBe(1);
    expect(paintItems[findNearPaint(1, [1])]!.name).toBe("Yellow");
    expect(findNearPaint(1, [...paintItems.keys()])).toBe(-1);
});
