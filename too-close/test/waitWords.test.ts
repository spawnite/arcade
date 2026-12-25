import { expect, it } from "vitest";
import { readWaitWords } from "../src/hud/waitWords";

it.each([
    ["nothing before the first picture", { shownAt: 0, endsAt: 0, missing: 0 }, 5, ""],
    ["the seconds left, rounded up", { shownAt: 10, endsAt: 40, missing: 0 }, 16.2, "Match starts in 0:24"],
    ["never 0:00, which would stand still", { shownAt: 10, endsAt: 40, missing: 0 }, 40, "Match starts in 0:01"],
    ["that it waits, and never for how many", { shownAt: 10, endsAt: 40, missing: 3 }, 41, "Waiting for players"],
])("says %s", (_, wait, now, words) => {
    expect(readWaitWords(wait, now)).toBe(words);
});

it("says nothing without a wait", () => {
    expect(readWaitWords(undefined, 5)).toBe("");
});
