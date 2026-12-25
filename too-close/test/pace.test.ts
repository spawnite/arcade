import { describe, expect, it } from "vitest";
import { isDue } from "../src/views/beat";
import { sharpness } from "../src/views/level";
import { createLean, createPace, createSharp, createSlow, type PaceMoment, type SlowMoment } from "../src/views/pace";

//  The share of the finest level's card time each one takes, as measured
//  beside the storm.
const shares = [0.36, 0.5, 0.75, 1];

/** Shows `count` pictures on a card that takes `finest` ms for the finest. */
function show(pace: ReturnType<typeof createPace>, finest: number, count: number, moment: Partial<PaceMoment> = {}) {
    const seen = [pace.rung];
    for (let at = 0; at < count; at++) {
        pace.step({ took: 17, card: finest * (shares[pace.rung] ?? 1), sharp: 1, isSeen: true, ...moment });
        if (seen.at(-1) !== pace.rung) seen.push(pace.rung);
    }
    return seen;
}

it.each([
    ["a strong card goes up", 6, 2, [2, 3]],
    ["one that holds the middle stays there", 12, 2, [2]],
    ["a weak card goes down", 20, 2, [2, 1]],
    ["a laptop's own graphics go to the plainest", 70, 2, [2, 1, 0]],
    ["one found strong last time stays up", 9, 3, [3]],
    ["one found weak last time comes back up on a better card", 6, 0, [0, 1, 2, 3]],
])("%s", (_, finest, start, expected) => {
    const pace = createPace(start);
    expect(show(pace, finest, 400)).toEqual(expected);
    expect(pace.isSettled).toBe(true);
});

it("turns round once at most, whatever the card, and then holds", () => {
    for (const start of [0, 1, 2, 3])
        for (let finest = 2; finest < 90; finest += 0.25) {
            const pace = createPace(start);
            const seen = show(pace, finest, 600);
            const ways = seen.slice(1).map((rung, at) => Math.sign(rung - seen[at]!));
            expect(ways.filter((way, at) => at > 0 && way !== ways[at - 1]).length, `${finest} ms: ${seen}`).toBeLessThanOrEqual(1);
            expect(pace.isSettled).toBe(true);
            expect(show(pace, 90, 200)).toHaveLength(1);
        }
});

it("a slow first second does not fool it", () => {
    const pace = createPace(2);
    show(pace, 6, 10, { took: 400, card: 60 });
    show(pace, 6, 12, { took: 90 });
    expect(show(pace, 6, 200).at(-1)).toBe(3);
});

it("one dear stretch is not enough to go down", () => {
    const pace = createPace(2);
    show(pace, 30, 20);
    expect(pace.rung).toBe(2);
    expect(show(pace, 12, 200)).toEqual([2]);
});

it("a tab in the background decides nothing", () => {
    const pace = createPace(2);
    expect(show(pace, 90, 500, { isSeen: false })).toEqual([2]);
    expect(pace.isSettled).toBe(false);
});

it("a card that tells no time keeps the level it has", () => {
    const pace = createPace(2);
    expect(show(pace, 90, 500, { card: 0, took: 40 })).toEqual([2]);
});

it("a picture drawn small does not pass for a cheap one", () => {
    const pace = createPace(2);
    expect(show(pace, 20, 300, { sharp: 0.6 }).at(-1)).toBeLessThan(2);
});

it("a round begun early keeps the level it has, and the next start line goes on", () => {
    const pace = createPace(2);
    show(pace, 90, 35);
    for (let at = 0; at < 500; at++) pace.rest();
    expect(pace.rung).toBe(2);
    expect(pace.isSettled).toBe(false);
    expect(show(pace, 90, 500)).toEqual([2, 1, 0]);
});

//  Card times as told on WebGL2 on an RTX 3070 Ti, whose clock also counts
//  what else the card did in between, and which fall for the first seconds.
const noisy = [30.1, 19.7, 23.5, 17.7, 10.6, 17.3, 13.3, 19.4, 22.6, 10.3, 12.8, 20.1, 18.9, 18.8, 17.6, 23.5, 15.2, 14.9, 18.5, 15.4, 16, 20.6, 13.5, 20.5, 18.1, 19.1, 12.4, 17.5, 11.9, 9.3, 17.6, 17.1];
const calmed = [12.9, 8.4, 15.2, 9.2, 13.9, 10.5, 8.8, 15, 6.5, 8.8, 14.8, 11.9, 8.5, 8.4, 14.5, 8.7, 8.7, 7.7, 11, 7.2];

it("times that swing and still fall do not send a good card down", () => {
    const pace = createPace(2);
    for (let at = 0; at < 400; at++) pace.step({ took: 30, card: noisy[at] ?? calmed[at % calmed.length]!, sharp: 1, isSeen: true });
    expect(pace.rung).toBe(2);
    expect(pace.isSettled).toBe(true);
});

describe("a leaner round for a phone that fell behind", () => {
    const round = (lean: ReturnType<typeof createLean>, took: number, pictures: number) => {
        for (let each = 0; each < pictures; each++) lean.step(took, true, true);
    };
    it("changes nothing while the round runs, and the next one is leaner", () => {
        const lean = createLean(false);
        round(lean, 45, 2000);
        expect(lean.isLean).toBe(false);
        lean.step(33, false, true);
        expect(lean.isLean).toBe(true);
    });
    it("stays whole where 30 a second held", () => {
        const lean = createLean(false);
        round(lean, 33.4, 3000);
        lean.step(33, false, true);
        expect(lean.isLean).toBe(false);
    });
    it("takes no word from a page looked away from, one long stop or a few pictures", () => {
        const lean = createLean(false);
        for (let each = 0; each < 900; each++) lean.step(100, true, false);
        lean.step(4000, true, true);
        round(lean, 60, 100);
        lean.step(33, false, true);
        expect(lean.isLean).toBe(false);
    });
});

describe("a lower level for a computer that fell behind", () => {
    type Slow = ReturnType<typeof createSlow>;
    const storm: SlowMoment = { isStorm: true, isWait: false, isSeen: true, cap: null };
    const board = { ...storm, isStorm: false };
    const wait = { ...board, isWait: true };
    /** `seconds` of pictures that take `tooks` in turn. */
    const play = (slow: Slow, seconds: number, tooks: number | number[], moment: Partial<SlowMoment> = {}) => {
        const all = [tooks].flat();
        for (let now = 0, at = 0; now < seconds * 1000; at++) {
            slow.step(all[at % all.length]!, { ...storm, ...moment });
            now += all[at % all.length]!;
        }
    };

    it("stays as it is through the storm and the board, and is lower in the wait before the next round", () => {
        const slow = createSlow(2);
        play(slow, 60, [16.7, 33.3]);
        expect(slow.rung).toBe(2);
        slow.step(30, board);
        expect(slow.rung).toBe(2);
        slow.step(30, wait);
        expect(slow.rung).toBe(1);
    });
    it("is known for the next visit before the round is over, since most leave in one", () => {
        const slow = createSlow(2);
        play(slow, 12, 40);
        expect(slow.held).toBe(2);
        play(slow, 8, 40);
        expect(slow.held).toBe(1);
        expect(slow.rung).toBe(2);
    });
    it("goes one down a round, and never under the plainest", () => {
        const slow = createSlow(2);
        const seen = [];
        for (let round = 0; round < 4; round++) {
            play(slow, 60, 100);
            slow.step(100, wait);
            seen.push(slow.rung);
        }
        expect(seen).toEqual([1, 0, 0, 0]);
    });
    it.each([
        ["60 a second", 2, 16.7],
        ["120 a second", 2, 8.3],
        ["a screen that turns 50 times", 2, 20],
        ["a screen that turns 48 times", 2, 20.8],
        ["an even 30, as a browser saving the battery gives", 2, 33.3],
        ["45 a second on Low, where the next is the plainest", 1, 22.2],
    ])("holds at %s", (_, rung, took) => {
        const slow = createSlow(rung);
        play(slow, 200, took);
        slow.step(16, wait);
        expect(slow.rung).toBe(rung);
    });
    it.each([
        ["about 45 a second in the middle", 2, [16.7, 33.3, 16.7]],
        ["30 a second that is not even", 1, [16.7, 50, 33.3]],
        ["15 a second", 1, 66],
    ])("goes down at %s", (_, rung, tooks) => {
        const slow = createSlow(rung);
        play(slow, 60, tooks);
        slow.step(16, wait);
        expect(slow.rung).toBe(rung - 1);
    });
    it.each([
        ["an even 30", 1, 33.3],
        ["a screen that turns 48 times", 2, 20.8],
        ["60 a second", 2, 16.7],
    ])("a hitch now and then is not lateness at %s", (_, rung, took) => {
        const slow = createSlow(rung);
        for (let spell = 0; spell < 20; spell++) {
            play(slow, 4.6, took);
            slow.step(200, storm);
        }
        expect(slow.held).toBe(rung);
    });
    it("a slow machine that also stops now and then is helped", () => {
        const slow = createSlow(1);
        for (let at = 0; at < 20; at++) {
            play(slow, 4, 50);
            slow.step(300, storm);
        }
        expect(slow.held).toBe(0);
    });
    it("a few slow seconds are not a slow round, nor are those of two rounds together", () => {
        const slow = createSlow(2);
        for (let round = 0; round < 3; round++) {
            play(slow, 10, 40);
            play(slow, 60, 16.7);
            slow.step(16, wait);
        }
        expect(slow.rung).toBe(2);
        expect(slow.held).toBe(2);
    });
    it("a slow storm in a round that was quick before it counts", () => {
        const slow = createSlow(2);
        play(slow, 150, 16.7);
        play(slow, 20, 30);
        slow.step(16, wait);
        expect(slow.rung).toBe(1);
    });
    it("says nothing of a page looked away from, of long stops, or of the wait and the board", () => {
        const slow = createSlow(2);
        play(slow, 100, 100, { isSeen: false });
        play(slow, 100, 400);
        play(slow, 100, 60, board);
        play(slow, 100, 60, wait);
        expect(slow.held).toBe(2);
    });
    it("a limit the player set is not lateness, and falling behind it is", () => {
        const slow = createSlow(2);
        play(slow, 60, 41.7, { cap: 24 });
        expect(slow.held).toBe(2);
        play(slow, 60, 60, { cap: 24 });
        expect(slow.held).toBe(1);
    });
});

/** The gaps between the pictures drawn on a screen that turns every `turn(at)` ms, held to `cap`. */
function beatOn(turn: (at: number) => number, cap: number | null, long = 6000) {
    const gaps: number[] = [];
    let last = 0;
    for (let now = 0; now < long; now += turn(now)) {
        if (!isDue(now, last, cap)) continue;
        gaps.push(now - last);
        last = now;
    }
    return gaps.slice(1);
}

it.each([60, 90, 120, 144, 240])("draws an even 30 a second on a screen of %i", (rate) => {
    const gaps = beatOn(() => 1000 / rate, 30);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.01);
    expect(1000 / gaps[0]!).toBeGreaterThan(28);
    expect(1000 / gaps[0]!).toBeLessThan(31);
});

it("keeps an even 30 on a screen that goes from 120 turns to 60 and back", () => {
    const gaps = beatOn((now) => (now >= 3000 && now < 6000 ? 1000 / 60 : 1000 / 120), 30, 9000);
    //  Only the picture at each change may wait half a turn of the slow screen more.
    expect(gaps.filter((gap) => Math.abs(gap - 1000 / 30) > 0.01).length).toBeLessThanOrEqual(2);
    expect(Math.min(...gaps)).toBeGreaterThan(29);
    expect(Math.max(...gaps)).toBeLessThan(42);
});

it("draws every turn with no limit, and every second of 120 at 60", () => {
    expect(beatOn(() => 1000 / 60, null).every((gap) => gap < 17)).toBe(true);
    expect(beatOn(() => 1000 / 120, 60).every((gap) => gap > 16 && gap < 17)).toBe(true);
});

/** Shows pictures on a phone that needs `needs(lines, seconds)` ms for one and is held to 30. */
function look(needs: (lines: number, seconds: number) => number, seconds: number, { start = 0, busy = 11 } = {}) {
    const sharp = createSharp(start, sharpness.length - 1);
    const seen = [sharp.step];
    let at = 0;
    while (at < seconds * 1000) {
        const took = Math.max(33.3, needs(sharpness[sharp.step]!, at / 1000));
        at += took;
        sharp.next(took, busy, true);
        if (seen.at(-1) !== sharp.step) seen.push(sharp.step);
    }
    return { seen, at: sharpness[sharp.step] };
}

describe("a phone's sharpness", () => {
    //  A fixed part, and one that goes with the dots.
    const phone = (full: number) => (lines: number) => 7 + (full - 7) * (lines / 900) ** 2;

    it("stays whole on a phone that holds it", () => {
        expect(look(phone(23), 200).seen).toEqual([0]);
        expect(look(phone(33), 200).seen).toEqual([0]);
    });
    it("comes to what a slower phone holds, within seconds, and stays there", () => {
        for (const full of [38, 45, 60, 80]) {
            const { at } = look(phone(full), 20);
            expect(phone(full)(at!), `${full}`).toBeLessThan(36.5);
            expect(look(phone(full), 200).at).toBe(at);
        }
    });
    it("goes down as the phone grows hot, a step at a time", () => {
        const { seen } = look((lines, seconds) => phone(23)(lines) * (1 + seconds / 200), 200);
        expect(seen).toEqual([0, 1]);
    });
    it("leaves the size alone when the page's own work is late, and takes back what brings nothing", () => {
        expect(look(() => 60, 60, { busy: 50 }).seen).toEqual([0]);
        expect(look(() => 41, 60).seen).toEqual([0, 1, 2, 0]);
        expect(look(() => 60, 60).seen).toEqual([0, 1, 2, 0]);
    });
    it("says that fewer dots have nothing to give when the page's own work is what is late", () => {
        const sharp = createSharp(0, 3);
        for (let at = 0; at < 100; at++) sharp.next(50, 11, true);
        expect(sharp.isSpent).toBe(false);
        for (let at = 0; at < 100; at++) sharp.next(50, 45, true);
        expect(sharp.isSpent).toBe(true);
    });
    it("is not moved by one long wait, nor by the page being away", () => {
        const sharp = createSharp(0, 4);
        for (let at = 0; at < 900; at++) sharp.next(at % 60 === 0 ? 120 : 33.3, 12, true);
        for (let at = 0; at < 300; at++) sharp.next(60, 12, false);
        expect(sharp.step).toBe(0);
    });
});
