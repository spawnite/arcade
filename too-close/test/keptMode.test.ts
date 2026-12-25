// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";

/** The page as it loads anew on the same device. */
const load = async () => {
    vi.resetModules();
    return import("../src/hud/keptMode");
};
beforeEach(() => localStorage.clear());

it("opens a new device on the battle royale", async () => {
    expect((await load()).readKeptRoyale()).toBe(true);
});

it("opens a device that kept the chase before the battle royale was the default on the battle royale", async () => {
    localStorage.setItem("too-close-mode", "chase");
    expect((await load()).readKeptRoyale()).toBe(true);
    expect((await load()).readKeptRoyale()).toBe(true);
});

it("keeps what its player chooses from then on, on later visits too", async () => {
    localStorage.setItem("too-close-mode", "chase");
    (await load()).keepRoyale(false);
    const second = await load();
    expect(second.readKeptRoyale()).toBe(false);
    second.keepRoyale(true);
    expect((await load()).readKeptRoyale()).toBe(true);
});
