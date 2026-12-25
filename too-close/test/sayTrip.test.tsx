// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { Trip } from "../src/round/tripLine";

const page = vi.hoisted(() => ({ said: [] as unknown[], hasPlace: false, loading: { loading: true, shadersCompiled: false, covered: true } }));
vi.mock("@spawnite/engine", async (load) => ({
    ...(await load<object>()),
    useWorld: () => ({}),
    useWorldRead: () => page.hasPlace,
    useLoading: (read: (state: typeof page.loading) => unknown) => read(page.loading),
    sendCommand: (_: unknown, __: unknown, line: unknown) => (page.said.push(line), Promise.resolve()),
}));
import { SayTrip } from "../src/hud/SayTrip";

it("tells its place and its picture once each, in this order, also where the loading screen comes back", () => {
    const { rerender } = render(<SayTrip />);
    const next = (change: () => void) => act(() => (change(), rerender(<SayTrip key="same" />)));
    expect(page.said).toHaveLength(0);
    next(() => void (page.hasPlace = true));
    next(() => void (page.loading = { loading: false, shadersCompiled: true, covered: true }));
    next(() => void (page.loading = { loading: false, shadersCompiled: true, covered: false }));
    next(() => void (page.loading = { loading: false, shadersCompiled: false, covered: true }));
    next(() => void (page.loading = { loading: false, shadersCompiled: true, covered: false }));
    expect((page.said as Trip[]).map(({ step }) => step)).toEqual([3, 5]);
    expect((page.said as Trip[]).map(({ files }) => files > 0)).toEqual([false, true]);
});
