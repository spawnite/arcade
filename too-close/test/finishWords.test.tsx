// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Finish } from "../src/hud/Finish";

const end = vi.hoisted(() => ({ now: null as object | null }));
vi.mock("@spawnite/engine", async (load) => ({ ...(await load<object>()), useWorldRead: () => end.now }));
afterEach(cleanup);

const say = (now: object | null) => {
    end.now = now && { trucks: 32, isOut: false, isHeld: false, rows: 8, ...now };
    const { container } = render(<Finish isTouch={false} />);
    const card = container.querySelector<HTMLElement>(".finish");
    return card && [card.textContent, card.dataset["metal"], !!card.querySelector(".finish-flash"), !!card.querySelector(".finish-rays"), card.classList.contains("is-held")];
};

it.each([
    [1, ["1stof 32", "gold", true, true, false]],
    [2, ["2ndof 32", "silver", false, true, false]],
    [3, ["3rdof 32", "bronze", false, true, false]],
    [8, ["8thof 32", "", false, false, false]],
])("tells place %i, the winner's the grandest", (place, told) => expect(say({ place })).toEqual(told));

it("stands on over the list, in the same metal and with no flash", () => {
    expect([say({ place: 1, isHeld: true }), say({ place: 19, isOut: true, isHeld: true })]).toEqual([["1stof 32", "gold", false, true, true], ["19thof 32", "", false, false, true]]);
});

it("goes from the play to the list as one element, never taken down", () => {
    const at = (isHeld: boolean) => (end.now = { place: 8, trucks: 32, isOut: false, isHeld, rows: 8 });
    at(false);
    const { container, rerender } = render(<Finish isTouch={false} />);
    const words = container.querySelector(".finish-place b");
    at(true);
    rerender(<Finish isTouch={false} />);
    expect([container.querySelector(".is-held .finish-place b") === words, words?.textContent]).toEqual([true, "8th"]);
});

it("tells nothing where there is no place", () => {
    expect(say(null)).toBe(null);
});
