import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AskSecond, readAsked } from "../src/hud/AskSecond";
import { rounds } from "../src/round/rounds";

const seen = vi.hoisted(() => ({ isBuilt: false, world: {}, send: vi.fn() }));
vi.mock("@spawnite/engine", async (load) => ({
    ...(await load<object>()),
    useWorld: () => seen.world,
    useLoading: (read: (state: { shadersCompiled: boolean }) => unknown) => read({ shadersCompiled: seen.isBuilt }),
    sendCommand: seen.send,
}));
afterEach(cleanup);

it("reads what a play link's address asks for, and nothing from any other", () => {
    expect(["", "?name=Ash", "?second", "?second=55", "?second=54.6", "?second=900", "?second=-4", "?second=soon"].map(readAsked)).toEqual([undefined, undefined, 0, 55, 55, 0, 0, 0]);
});

it("asks the room once its first picture comes, and only where the address does", () => {
    const { rerender } = render(<AskSecond search="?second=55" />);
    expect(seen.send).not.toHaveBeenCalled();
    seen.isBuilt = true;
    rerender(<AskSecond search="?second=55" />);
    rerender(<AskSecond search="?second=55" />);
    expect(seen.send.mock.calls).toEqual([[seen.world, rounds.commands.askSecond, { from: 55 }]]);
    seen.send.mockClear();
    render(<AskSecond search="?name=Ash" />);
    expect(seen.send).not.toHaveBeenCalled();
});
