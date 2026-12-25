import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { driving } from "../src/car/inputs";
import { paintItems } from "../src/car/items";
import { keepItem, readKeptTruck } from "../src/hud/keptTruck";
import { findNext, TruckChoice } from "../src/hud/TruckChoice";

/** The room as this block meets it: my truck, Bea's, the keys now down, and each choice until it is answered. */
const room = vi.hoisted(() => {
    const mine = { body: 0, paint: 0, shell: "", name: "Ada", isPerson: true };
    const cars = [mine, { body: 0, paint: 1, name: "Bea", isPerson: true }, { body: 0, paint: 3, name: "Vera", isPerson: false }].map((standing) => ({ get: () => standing }));
    return { mine, cars, owned: new Set<string>(), query: () => cars, held: new Map<unknown, unknown>(), waiting: [] as [Partial<typeof mine>, (answer: { status: string }) => void][] };
});
const sendCommand = vi.hoisted(() => (_: unknown, __: unknown, choice: object) => new Promise<{ status: string }>((done) => room.waiting.push([choice, done])));
vi.mock("@spawnite/engine/core", async (original) => ({ ...(await original<object>()), sendCommand }));
vi.mock("@spawnite/engine", async (original) => ({
    ...(await original<object>()),
    useWorld: () => room,
    useWorldRead: (read: (world: unknown) => unknown) => read(room),
    readLocalPlayer: () => 1,
    readControlled: () => room.cars,
    //  A room's read. On a page it says no whatever is owned.
    ownsProduct: () => false,
    useProducts: () => ({ owns: (key: string) => room.owned.has(key) }),
    readInput: (_: unknown, input: unknown) => room.held.get(input) ?? 0,
    sendCommand,
}));

/** What this page keeps, empty for each test. */
const kept = vi.hoisted(() => ({ body: -1, paint: -1 }));
vi.mock("../src/hud/keptTruck", async () => {
    const { bodyItems, findItem, paintItems } = await import("../src/car/items");
    return { readKeptTruck: () => kept, keepItem: ({ kind, id }: { kind: "body" | "paint"; id: string }) => void (kept[kind] = findItem(kind === "body" ? bodyItems : paintItems, id)) };
});

const answer = (status = "accepted") =>
    act(async () => {
        for (const [choice, done] of room.waiting.splice(0)) {
            if (status === "accepted") Object.assign(room.mine, choice);
            done({ status });
        }
    });
const open = () => {
    const { getByRole, rerender } = render(<TruckChoice />);
    return {
        press: (name: string) => fireEvent.click(getByRole("button", { name })),
        hold: (input: unknown, on: unknown) => {
            room.held.set(input, on);
            rerender(<TruckChoice />);
        },
        draw: () => rerender(<TruckChoice />),
    };
};
const asked = () => room.waiting.map(([choice]) => choice);

beforeEach(() => {
    Object.assign(kept, { body: -1, paint: -1 });
    Object.assign(room.mine, { body: 0, paint: 0, shell: "" });
    room.owned.clear();
    room.held.clear();
    room.waiting.length = 0;
});

it("goes round to the next free place, or stays where there is none", () => {
    const isFree = (index: number) => ![0, 2, 3].includes(index);
    expect([findNext(1, 1, 5, isFree), findNext(1, -1, 5, isFree), findNext(4, 1, 5, isFree)]).toEqual([4, 4, 1]);
    expect(findNext(1, 1, 5, () => false)).toBe(1);
});

it("steps the body once a press, however late the room's answer is, and keeps what it took", async () => {
    const { press, draw } = open();
    press("Next car");
    press("Next car");
    press("Next car");
    press("Last car");
    expect(asked()).toEqual([{ body: 1 }, { body: 2 }, { body: 0 }, { body: 2 }]);
    expect(readKeptTruck()).toEqual({ body: -1, paint: -1 });
    await answer();
    expect(readKeptTruck()).toEqual({ body: 2, paint: -1 });
    draw();
    press("Next car");
    expect(asked()).toEqual([{ body: 0 }]);
});

it("goes on from the free cars to a truck of the shop that is owned, past those that are not, and names it", async () => {
    const { press, draw } = open();
    press("Last car");
    expect(asked()).toEqual([{ body: 2 }]);
    await answer("refused");
    room.owned.add("farmPickup");
    room.mine.shell = "farmPickup";
    draw();
    expect(screen.getByText("Farm Pickup")).toBeTruthy();
    press("Next car");
    press("Last car");
    press("Last car");
    expect(asked()).toEqual([{ body: 0 }, { body: 4 }, { body: 2 }]);
});

it("asks for no paint a person has, and keeps none the room refused", async () => {
    const { press } = open();
    press("Paint");
    press(`${paintItems[1]!.name}, taken by Bea`);
    expect(asked()).toEqual([]);
    //  A computer driver's is free to ask for.
    press(paintItems[3]!.name);
    expect(asked()).toEqual([{ paint: 3 }]);
    await answer("refused");
    expect(readKeptTruck().paint).toBe(-1);
});

it("takes a key held since before the block came up for no press", () => {
    const { steer, slamLeft } = driving.inputs;
    room.held.set(steer, 1);
    room.held.set(slamLeft, true);
    const { hold } = open();
    hold(steer, 0);
    hold(slamLeft, false);
    expect(asked()).toEqual([]);
    hold(steer, 1);
    expect(asked()).toEqual([{ body: 1 }]);
});

it("turns the body with what steers and the paint with what slams, once a press", () => {
    const { steer, slamLeft, slamRight } = driving.inputs;
    const { hold } = open();
    //  A stick on its way over is one press.
    for (const way of [0.6, 0.8, 1, 0]) hold(steer, way);
    expect(asked()).toEqual([{ body: 1 }]);
    hold(steer, -1);
    hold(steer, 0);
    expect(asked()).toEqual([{ body: 1 }, { body: 0 }]);
    room.waiting.length = 0;
    //  Over Bea's to the next.
    hold(slamRight, true);
    hold(slamRight, false);
    hold(slamLeft, true);
    expect(asked()).toEqual([{ paint: 2 }, { paint: 0 }]);
});

it("says that the favorite is taken only while somebody here wears it", () => {
    const say = () => document.querySelector(".paints-say")?.textContent;
    const { draw } = open();
    expect(say()).toBeUndefined();
    keepItem(paintItems[1]!);
    draw();
    expect(say()).toBe("Orange is taken. You're red this match.");
    //  Free again, or a computer driver's.
    keepItem(paintItems[3]!);
    draw();
    expect(say()).toBeUndefined();
});

it("keeps one square and one arrow in the paint's button while a color is picked", async () => {
    const { press, draw } = open();
    const button = () => document.querySelector(".truck-paint")!;
    press("Paint");
    const inside = button().firstElementChild;
    press("White");
    await answer();
    draw();
    expect(document.querySelector(".truck-says")!.textContent).toBe("White paint");
    //  A second copy of what is in it, for the time of a fade, is what pushed the bar aside.
    expect(button().children).toHaveLength(1);
    expect(button().firstElementChild).toBe(inside);
    expect(button().querySelectorAll(".truck-swatch, .truck-arrow")).toHaveLength(2);
});
