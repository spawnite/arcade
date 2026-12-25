import { expect, it } from "vitest";
import { noLine, stepLine, type Line } from "../src/hud/lostLine";

/** The page's pictures beside a line that brings something at each of `heard`, in seconds. The engine publishes once a
 *  second what the last second brought. `gap` is a picture's length at a moment. */
function run({ until, isHeard, gap = () => 1 / 60, isWatched = () => true }: { until: number; isHeard: (at: number) => boolean; gap?: (at: number) => number; isWatched?: (at: number) => boolean }) {
    let [line, rate, count, from]: [Line, number, number, number] = [noLine, 1, 0, 0];
    const said: { at: number; isLost: boolean }[] = [];
    for (let at = 0; at < until; ) {
        const seconds = gap(at);
        at += seconds;
        if (isHeard(at)) count++;
        if (at - from >= 1) [rate, count, from] = [count / (at - from), 0, at];
        line = stepLine(line, { seconds, isWatched: isWatched(at), isEmpty: rate === 0 });
        if (line.isLost !== (said.at(-1)?.isLost ?? false)) said.push({ at, isLost: line.isLost });
    }
    return said;
}

it("says nothing while the room is heard", () => expect(run({ until: 60, isHeard: () => true })).toEqual([]));

it("says so between two and three and a half seconds after the last word, and stops with the next", () => {
    for (const cut of [10, 10.3, 10.6, 10.9]) {
        const said = run({ until: 40, isHeard: (at) => at < cut || at > 20 });
        expect(said.map(({ isLost }) => isLost)).toEqual([true, false]);
        expect(said[0]!.at - cut).toBeGreaterThan(2);
        expect(said[0]!.at - cut).toBeLessThan(3.5);
        expect(said[1]!.at - 20).toBeLessThan(1.1);
    }
});

it("leaves a line alone that is quiet for a second and a half", () => expect(run({ until: 40, isHeard: (at) => at % 10 > 1.5 })).toEqual([]));

it("leaves a page that stands still alone: it heard nothing because it did nothing", () => {
    expect(run({ until: 60, isHeard: (at) => at < 10 || at > 16, gap: (at) => (at >= 10 && at < 10.1 ? 5.9 : 1 / 60) })).toEqual([]);
    //  Nor one that stumbles all the time.
    expect(run({ until: 60, isHeard: (at) => at < 10, gap: (at) => (Math.floor(at) % 2 === 0 ? 0.4 : 1 / 60) })).toEqual([]);
});

it("counts on at a phone's thirty pictures a second, and at ten", () => {
    for (const rate of [30, 10]) expect(run({ until: 20, isHeard: (at) => at < 10, gap: () => 1 / rate })).toHaveLength(1);
});

it("starts anew on a page that comes back: hidden, it drew nothing, and its first picture spans that time", () => {
    //  Away from 10 to 40, and the room is still silent as it comes back.
    const said = run({ until: 60, isHeard: (at) => at < 10, gap: (at) => (at >= 10 && at < 10.1 ? 30 : 1 / 60) });
    expect(said).toHaveLength(1);
    expect(said[0]!.at - 40).toBeGreaterThan(5);
});

it("counts no time that stood still into the first seconds", () => {
    const said = run({ until: 30, isHeard: () => false, gap: (at) => (at >= 0.5 && at < 0.6 ? 0.9 : 1 / 60) });
    expect(said[0]!.at).toBeGreaterThan(5.8);
});

it("waits in the first seconds of a page in its room, and after a time it was covered", () => {
    expect(run({ until: 30, isHeard: () => false })[0]!.at).toBeGreaterThan(5);
    const back = run({ until: 30, isHeard: () => false, isWatched: (at) => at < 8 || at > 12 });
    expect(back.map(({ isLost }) => isLost)).toEqual([true, false, true]);
    expect(back[1]!.at).toBeCloseTo(8, 1);
    expect(back[2]!.at - 12).toBeGreaterThan(5);
});
