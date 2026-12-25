// @vitest-environment jsdom
import { PerspectiveCamera } from "three";
import { beforeEach, expect, it, onTestFinished } from "vitest";
import { buildHud } from "../src/hud/buildHud";
import { Line, RoundPhase } from "../src/round/roundRecord";
import { shown } from "../src/views/scene";

beforeEach(() => {
    const { phase } = shown;
    onTestFinished(() => void (shown.phase = phase));
});

const open = () => {
    const host = document.body.appendChild(document.createElement("div"));
    const hud = buildHud(host);
    onTestFinished(() => {
        hud.dispose();
        host.remove();
    });
    const camera = new PerspectiveCamera();
    /** The keys the row shows after one picture. */
    return (phase: RoundPhase, isSteered: boolean, line = Line.Off) => {
        shown.phase = phase;
        hud.step(camera, { line, startedAt: 0 }, false, 1 / 60, isSteered);
        return [...host.querySelectorAll<HTMLElement>(".chase-tool")].filter((tool) => tool.style.display !== "none").map((tool) => tool.querySelector(".chase-key")!.textContent);
    };
};
const others = ["Q  E", "Space", "Shift"];
const all = ["WASD or arrows", ...others];

it("shows how to drive until the first drive input of a round, and again in the next one", () => {
    const step = open();
    expect(step(RoundPhase.Storm, false)).toEqual(all);
    expect(step(RoundPhase.Storm, true)).toEqual(others);
    expect(step(RoundPhase.Storm, false)).toEqual(others);
    //  A key still held as the storm ends is no drive of the next round.
    expect(step(RoundPhase.Over, true)).toEqual(all);
    expect(step(RoundPhase.Ready, false)).toEqual(all);
    //  Nor one pressed in the menu on the line.
    expect(step(RoundPhase.Ready, true, Line.Waiting)).toEqual(all);
    expect(step(RoundPhase.Ready, true)).toEqual(others);
});
