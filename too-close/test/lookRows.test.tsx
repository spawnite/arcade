// @vitest-environment jsdom
import { SettingKind, SettingsTab, useSettings, type GameSettingRow } from "@spawnite/engine";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ rows: [] as unknown[], isTouch: false }));
vi.mock("@spawnite/engine", async (load) => ({
    ...(await load<object>()),
    useCoarsePointer: () => held.isTouch,
    SettingRow: (row: unknown) => {
        held.rows.push(row);
        return null;
    },
}));
const { listenToMouse, makeLook, myLook } = await import("../src/views/camera/look");
const { LookRows } = await import("../src/hud/LookRows");

const show = () => {
    held.rows = [];
    render(<LookRows />);
    return held.rows as GameSettingRow[];
};
beforeEach(() => {
    held.isTouch = false;
    useSettings.getState().resetSettings(["mouseSensitivity", "invertLook"]);
});
afterEach(cleanup);

it("gives a player with a mouse the camera's speed among the controls, in the setting the camera reads", () => {
    const [speed] = show();
    if (speed?.kind !== SettingKind.Slider) throw new Error("no slider");
    expect(speed).toMatchObject({ tab: SettingsTab.Controls, label: "Camera sensitivity", value: 1, defaultValue: 1 });
    speed.onChange(0.35);
    expect(useSettings.getState().mouseSensitivity).toBe(0.35);
    cleanup();
    expect(show()[0]).toMatchObject({ value: 0.35 });
});

it("stands under a heading of its own, never under the controller's", () => {
    expect(show().map(({ section }) => section)).toEqual(["Mouse", "Mouse"]);
});

it("turns the mouse upside down", () => {
    const inverted = show()[1];
    if (inverted?.kind !== SettingKind.Toggle) throw new Error("no switch");
    expect(inverted.value).toBe(false);
    inverted.onChange(true);
    expect(useSettings.getState().invertLook).toBe(true);
});

it("is not there for a finger, which turns nothing here", () => {
    held.isTouch = true;
    expect(show()).toEqual([]);
});

it("turns the view by half with half the speed, and the other way up", () => {
    const stop = listenToMouse(
        () => true,
        () => ({ speed: useSettings.getState().mouseSensitivity, isInverted: useSettings.getState().invertLook }),
    );
    const canvas = document.body.appendChild(document.createElement("canvas"));
    const move = () => {
        Object.assign(myLook, makeLook());
        const event = Object.assign(new MouseEvent("pointermove", { bubbles: true, buttons: 1 }), { pointerType: "mouse" });
        Object.defineProperties(event, { movementX: { value: 100 }, movementY: { value: 50 } });
        canvas.dispatchEvent(event);
        return [myLook.yaw, myLook.pitch];
    };
    const [yaw = 0, pitch = 0] = move();
    expect(yaw).toBeGreaterThan(0);
    useSettings.getState().changeSetting("mouseSensitivity", 0.5);
    useSettings.getState().changeSetting("invertLook", true);
    expect(move()).toEqual([yaw / 2, -pitch / 2]);
    stop();
    canvas.remove();
});
