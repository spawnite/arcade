import { QualityLevel } from "@spawnite/engine";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SmootherRow } from "../src/hud/SmootherRow";
import { finer, readLevel } from "../src/views/level";

const seen = vi.hoisted(() => ({ isTouch: true, isOn: false, level: 0 as unknown, row: vi.fn((_: { defaultValue: unknown; value: unknown }) => null) }));
vi.mock("@spawnite/engine", async (load) => ({
    ...(await load<object>()),
    useCoarsePointer: () => seen.isTouch,
    useActiveQualityLevel: () => seen.level,
    useDeviceSetting: () => [seen.isOn, vi.fn()],
    SettingRow: seen.row,
}));
afterEach(() => {
    cleanup();
    seen.row.mockClear();
    seen.isOn = false;
    history.replaceState(null, "", "/");
});

it("offers the smoother picture on the speed test's link, to a phone on its plainest level alone, and off", () => {
    history.replaceState(null, "", "/?probe");
    const isOffered = (isTouch: boolean, level: QualityLevel) => {
        seen.isTouch = isTouch;
        seen.level = level;
        seen.row.mockClear();
        render(<SmootherRow />);
        return seen.row.mock.calls.length > 0;
    };
    expect(isOffered(false, QualityLevel.Minimum)).toBe(false);
    expect(isOffered(true, QualityLevel.High)).toBe(false);
    expect(isOffered(true, QualityLevel.Minimum)).toBe(true);
    expect(seen.row.mock.calls[0]?.[0]).toMatchObject({ value: false, defaultValue: false });
    history.replaceState(null, "", "/");
    expect(isOffered(true, QualityLevel.Minimum)).toBe(false);
});

it("still shows the row to a phone that has it on, so it can be turned off without that link", () => {
    Object.assign(seen, { isOn: true, isTouch: true, level: QualityLevel.Minimum });
    render(<SmootherRow />);
    expect(seen.row.mock.calls[0]?.[0]).toMatchObject({ value: true });
});

it("takes more looks into the storm and a finer sky, and needs no other shader for it", () => {
    const plain = readLevel(QualityLevel.Minimum);
    const smooth = finer(plain);
    expect(smooth.storm[0]).toBeGreaterThan(plain.storm[0]);
    expect(smooth.sky).toBeGreaterThan(plain.sky);
    expect(smooth).toEqual({ ...plain, storm: smooth.storm, sky: smooth.sky });
});
