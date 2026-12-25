import { readFileSync } from "node:fs";
import { LoadingScreen } from "@spawnite/engine";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

/** The game's own rules, without what it imports, which jsdom reads none of. */
const rules = readFileSync("src/styles.css", "utf8").replace(/@import[^;]*;/g, "");
const sheet = document.createElement("style");
beforeEach(() => {
    sheet.textContent = rules;
    document.head.append(sheet);
});
afterEach(() => (cleanup(), sheet.remove()));

/** The engine's screen in the box it stands in, which the engine marks `inert` from the moment the screen leaves. */
const show = (isLeaving: boolean) => {
    const { container } = render(
        <div data-loading-cover="" inert={isLeaving}>
            <LoadingScreen value={1} title="Too Close" />
        </div>,
    );
    return { foot: getComputedStyle(container.querySelector("[data-loading-foot]")!), screen: container.querySelector<HTMLElement>("[data-loading-screen]")! };
};

it("keeps the loading screen's words while it loads", () => {
    expect(show(false).foot.opacity).not.toBe("0");
});

it("clears the words before the picture as the screen leaves, so they never lie over the lobby's buttons", () => {
    const { foot, screen } = show(true);
    expect(foot.opacity).toBe("0");
    //  The engine fades the picture itself.
    expect(getComputedStyle(screen).opacity).not.toBe("0");
});

it("clears them well inside the engine's own fade of 0.25 s", () => {
    //  jsdom runs no transition, so the rule itself is read.
    const seconds = /\[data-loading-foot\] \{[^}]*transition: opacity ([\d.]+)s/.exec(rules)?.[1];
    expect(Number(seconds)).toBeLessThanOrEqual(0.15);
});

it("has it gone at once for whoever asked for less motion", () => {
    const { screen } = show(true);
    screen.dataset["reducedMotion"] = "";
    //  As the engine's own fade writes it.
    screen.style.opacity = "0.8";
    expect(getComputedStyle(screen).opacity).toBe("0");
});
