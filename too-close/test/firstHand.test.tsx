import { InputType } from "@spawnite/engine";
import { act, render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

//  What the engine says: a phone that claims a mouse is a computer to it until it is touched.
const said = vi.hoisted(() => ({ input: "", isCoarse: true, tell: () => {} }));
vi.mock("@spawnite/engine", async (original) => {
    const { useSyncExternalStore } = await import("react");
    return {
        ...(await original<object>()),
        useCoarsePointer: () => said.isCoarse,
        usePreferredInput: () => useSyncExternalStore((tell) => ((said.tell = tell), () => {}), () => said.input),
    };
});

const say = (input: InputType) => act(() => ((said.input = input), said.tell()));
const happen = (type: string, more: object = {}) => act(() => void window.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), more)));

/** A page just opened: nothing is pressed yet. */
async function open(input: InputType = InputType.KeyboardAndMouse, isCoarse = true) {
    Object.assign(said, { input, isCoarse });
    const { useIsTouch } = await import("../src/hud/byFinger");
    const seen = { isTouch: undefined as boolean | undefined };
    const Look = () => ((seen.isTouch = useIsTouch()), null);
    return { seen, Look, ...render(<Look />) };
}
beforeEach(() => void vi.resetModules());

it("plays by finger from the first picture on a phone that claims a mouse", async () => {
    expect((await open()).seen.isTouch).toBe(true);
});

it("plays by finger from the first picture on any other phone, and never on a computer with a touch screen", async () => {
    expect((await open(InputType.Touch)).seen.isTouch).toBe(true);
    vi.resetModules();
    const { seen } = await open(InputType.KeyboardAndMouse, false);
    expect(seen.isTouch).toBe(false);
    say(InputType.Touch);
    expect(seen.isTouch).toBe(false);
});

it("stays by finger as a finger presses and draws over the page", async () => {
    const { seen } = await open();
    happen("pointermove", { pointerType: "touch", movementX: 300, movementY: 0 });
    happen("pointerdown", { pointerType: "touch" });
    expect(seen.isTouch).toBe(true);
    say(InputType.Touch);
    expect(seen.isTouch).toBe(true);
});

it.each([
    ["a key", "keydown", {}],
    ["a mouse's button", "pointerdown", { pointerType: "mouse" }],
    ["a pen", "pointerdown", { pointerType: "pen" }],
    ["a wheel", "wheel", {}],
])("goes to the keys with %s, and back with a finger", async (_, type, more) => {
    const { seen } = await open();
    happen(type, more);
    expect(seen.isTouch).toBe(false);
    say(InputType.Touch);
    expect(seen.isTouch).toBe(true);
    say(InputType.KeyboardAndMouse);
    expect(seen.isTouch).toBe(false);
});

it("goes to the keys as a mouse moves, and not for a nudge of the desk", async () => {
    const { seen } = await open();
    happen("pointermove", { pointerType: "mouse", movementX: 9, movementY: 0 });
    expect(seen.isTouch).toBe(true);
    happen("pointermove", { pointerType: "mouse", movementX: -9, movementY: 0 });
    expect(seen.isTouch).toBe(false);
});

it("goes to a gamepad, and from that to the keys whether or not the page heard the key", async () => {
    const { seen } = await open();
    say(InputType.Gamepad);
    expect(seen.isTouch).toBe(false);
    say(InputType.KeyboardAndMouse);
    expect(seen.isTouch).toBe(false);
});

it("counts a key pressed as the game loads", async () => {
    Object.assign(said, { input: InputType.KeyboardAndMouse, isCoarse: true });
    await import("../src/hud/byFinger");
    happen("keydown");
    const { useIsTouch } = await import("../src/hud/byFinger");
    let isTouch: boolean | undefined;
    const Look = () => ((isTouch = useIsTouch()), null);
    render(<Look />);
    expect(isTouch).toBe(false);
});
