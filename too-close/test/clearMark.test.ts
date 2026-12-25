import { expect, it } from "vitest";
import { clearMark } from "../src/hud/clearMark";

//  A phone held upright, 480 wide: the board at the left, the clock right of the middle.
const board = { left: 86, half: 68, top: 0, foot: 265 };
const clock = { left: 306, half: 34, top: 0, foot: 125 };
const mark = { left: 80, top: 215, half: 52, tall: 36, width: 480 };
const own = (left: number, half: number) => ({ left, half, top: 0, foot: 1000 });

it("leaves a mark that lies on nothing where it is", () => {
    expect(clearMark({ ...mark, left: 300 }, [board, clock], [])).toEqual({ left: 300, top: 215 });
});

it("goes to the nearer side of what it lies on, and to the other where the picture ends", () => {
    expect(clearMark({ ...mark, left: 300 }, [], [own(290, 60)]).left).toBe(402);
    expect(clearMark(mark, [board, clock], [])).toEqual({ left: 206, top: 215 });
});

it("clears one thing without landing on another", () => {
    const words = { left: 300, half: 60, top: 0, foot: 300 };
    expect(clearMark({ ...mark, left: 240 }, [board, words], [])).toEqual({ left: 412, top: 215 });
});

it("never lies on the board, even where its own storm fills the rest of the picture", () => {
    expect(clearMark(mark, [board, clock], [own(300, 170)])).toEqual({ left: 206, top: 215 });
});

it("goes under what fills the picture at its height", () => {
    const words = { left: 320, half: 160, top: 0, foot: 290 };
    expect(clearMark(mark, [board, words], [])).toEqual({ left: 80, top: 326 });
});
