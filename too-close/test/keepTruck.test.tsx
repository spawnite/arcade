import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { bodyItems, findNearPaint, paintItems } from "../src/car/items";
import { KeepTruck } from "../src/hud/KeepTruck";
import { keepItem } from "../src/hud/keptTruck";

/** The page's world: the car it drives, and what it asks the room for. */
const page = vi.hoisted(() => {
    const makeCar = (standing: { body: number; paint: number }) => ({ get: () => standing });
    const page = { makeCar, car: undefined as ReturnType<typeof makeCar> | undefined, asked: [] as unknown[], answers: [] as object[], others: [] as unknown[], query: () => page.others, queryFirst: () => undefined };
    return page;
});
const sendCommand = vi.hoisted(() => (_: unknown, __: unknown, choice: unknown) => {
    page.asked.push(choice);
    return Promise.resolve(page.answers.shift() ?? { status: "accepted" });
});
vi.mock("@spawnite/engine", async (original) => ({
    ...(await original<object>()),
    useWorld: () => page,
    useWorldRead: (read: (world: unknown) => unknown) => read(page),
    sendCommand,
}));
vi.mock("@spawnite/engine/core", async (original) => ({
    ...(await original<object>()),
    sendCommand,
    readLocalPlayer: () => 1,
    findEntity: () => undefined,
    readControlled: () => (page.car ? [page.car] : []),
}));

it("asks for the kept truck once for each car this page gets, on one world too", () => {
    keepItem(bodyItems[1]!);
    keepItem(paintItems[9]!);
    const { rerender } = render(<KeepTruck />);
    const take = (car: typeof page.car) => {
        page.car = car;
        page.asked.length = 0;
        rerender(<KeepTruck />);
        rerender(<KeepTruck />);
        return page.asked;
    };
    expect(take(undefined)).toEqual([]);
    expect(take(page.makeCar({ body: 0, paint: 0 }))).toEqual([{ body: 1 }, { paint: 9 }]);
    //  Back after the room gave the place away: another car, with nothing between the two.
    expect(take(page.makeCar({ body: 1, paint: 4 }))).toEqual([{ paint: 9 }]);
    //  In it already: the room still hears that it was asked for, or it gives it to the next who asks.
    expect(take(page.makeCar({ body: 1, paint: 9 }))).toEqual([{ paint: 9 }]);
});

it("asks for the own paint first, for the nearest where its wearer asked for it too, and for the next where somebody was faster", async () => {
    page.others = [page.makeCar({ body: 0, paint: 9, isPerson: true } as never), page.makeCar({ body: 0, paint: 2, isPerson: false } as never)];
    page.answers.push({ status: "refused", reason: "taken" }, { status: "refused", reason: "taken" });
    page.asked.length = 0;
    page.car = page.makeCar({ body: 1, paint: 0 });
    render(<KeepTruck />);
    await vi.waitFor(() => expect(page.asked).toHaveLength(3));
    const near = findNearPaint(9, [9]);
    expect(page.asked).toEqual([{ paint: 9 }, { paint: near }, { paint: findNearPaint(9, [9, near]) }]);
});
