// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";

const load = async () => {
    vi.resetModules();
    return import("../src/hud/keptSteer");
};
beforeEach(() => localStorage.clear());

it("says what the stick is for until it was moved once on this phone, on later visits too", async () => {
    const first = await load();
    expect(first.readSteered()).toBe(false);
    first.keepSteered();
    expect(first.readSteered()).toBe(true);
    expect((await load()).readSteered()).toBe(true);
});
