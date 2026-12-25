// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RoomStatus } from "@spawnite/engine";

const room = { status: RoomStatus.Joined as string, bytesPerSecond: 900 };
const loading = { covered: false };
const hears = new Set<(state: typeof room) => void>();
let distance = 10;
let draw = () => {};
vi.mock("@react-three/fiber", async (load) => ({ ...(await load<object>()), useFrame: (step: () => void) => void (draw = step) }));
vi.mock("@spawnite/engine", async (load) => ({
    ...(await load<object>()),
    useRoom: { getState: () => room, subscribe: (each: (state: typeof room) => void) => (hears.add(each), () => hears.delete(each)) },
    useLoading: { getState: () => loading },
    useWorld: () => ({ query: () => [{ get: () => ({ distance }) }] }),
}));
const { LostLine } = await import("../src/hud/LostLine");

let now = 0;
/** So many seconds of pictures. */
const play = (seconds: number) => act(() => { for (let k = 0; k < seconds * 60; k++) { now += 1000 / 60; draw(); } });
const hide = (state: string) => vi.spyOn(document, "visibilityState", "get").mockReturnValue(state as DocumentVisibilityState);
beforeEach(() => {
    vi.spyOn(performance, "now").mockImplementation(() => now);
    Object.assign(room, { status: RoomStatus.Joined, bytesPerSecond: 900 });
    loading.covered = false;
    render(<LostLine />);
    play(6);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const read = () => screen.queryByRole("status")?.textContent ?? "";
const cut = () => { room.bytesPerSecond = 0; play(2); };

it("says that the connection is lost", () => {
    expect(read()).toBe("");
    cut();
    expect(read()).toBe("Connection lost. Waiting for it to come back");
});

it("goes in the picture that shows a truck's next word, before the engine's count of the second is out", () => {
    cut();
    distance += 1;
    play(1 / 60);
    expect(read()).toBe("");
});

it.each([RoomStatus.Reconnecting, RoomStatus.Rejoining, RoomStatus.Closed])("leaves the word to the site once the engine has given the line up: %s", (status) => {
    cut();
    room.status = status;
    play(1 / 60);
    expect(read()).toBe("");
});

it("says nothing under the loading screen", () => {
    loading.covered = true;
    cut();
    expect(read()).toBe("");
});

/** The browser hides the page, or brings it back. It draws nothing meanwhile. */
const turn = (state: string) => act(() => { hide(state); document.dispatchEvent(new Event("visibilitychange")); });

it.each([["with the line up", true], ["with a room it heard", false]])("waits anew on a page that comes back %s", (_, wasLost) => {
    if (wasLost) cut();
    turn("hidden");
    now += 30_000;
    turn("visible");
    room.bytesPerSecond = 0;
    expect(read()).toBe("");
    play(4.8);
    expect(read()).toBe("");
    play(0.5);
    expect(read()).toBe("Connection lost. Waiting for it to come back");
});

it("goes with the engine's word also where no picture is drawn any more", () => {
    cut();
    room.status = RoomStatus.Reconnecting;
    act(() => hears.forEach((each) => each(room)));
    expect(read()).toBe("");
});
