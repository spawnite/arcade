import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useWaitForStage } from "../src/views/load/waitForStage";

/** What holds the loading screen now, by its name, with its limit. */
const holds = new Map<string, number | undefined>();
vi.mock("@spawnite/engine", () => ({
    useLoadingHold: (name: string, isHolding: boolean, { limitSeconds }: { limitSeconds?: number } = {}) => void (isHolding ? holds.set(name, limitSeconds) : holds.delete(name)),
}));

const open = () => {
    let [resolve, reject] = [() => {}, () => {}];
    return { promise: new Promise<void>((done, fail) => ([resolve, reject] = [done, fail])), resolve: () => resolve(), reject: () => reject() };
};
let [land, trucks] = [open(), open()];
function Stage() {
    useWaitForStage(() => ({ land: land.promise, trucks: trucks.promise }));
    return null;
}
beforeEach(() => {
    vi.useFakeTimers();
    holds.clear();
    [land, trucks] = [open(), open()];
    render(<Stage />);
});
afterEach(() => void vi.useRealTimers());
const pass = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));

it("holds for the land and for the trucks, each with a limit of its own", async () => {
    await pass(30);
    expect([...holds]).toEqual([
        ["the fields and the leaves", 45],
        ["the trucks", 45],
    ]);
});

it("lets go of each as it is in", async () => {
    land.resolve();
    await pass(0);
    expect([...holds.keys()]).toEqual(["the trucks"]);
    trucks.resolve();
    await pass(0);
    expect(holds.size).toBe(0);
});

it("shows nobody a road without trucks, however late they are", async () => {
    land.resolve();
    await pass(40);
    expect([...holds.keys()]).toEqual(["the trucks"]);
});

it("lets go of trucks that fail", async () => {
    land.resolve();
    trucks.reject();
    await pass(0);
    expect(holds.size).toBe(0);
});
