// @vitest-environment node
import { expect, it } from "vitest";
import { closesFor, isUnderWords, Moment, makeMoments, pickNext, readCover, stepMoments, takenFor, turnWatched, type Now } from "../src/views/camera/moment";

const base: Now = { isLined: false, isWarm: false, isOver: false, isMatch: true, isOut: false, hasPack: true, watchable: [4, 9, 2], hasWatched: true, hasOwn: false };
/** Runs it at 60 pictures a second and tells of every picture. */
const run = (state: ReturnType<typeof makeMoments>, seconds: number, now: Partial<Now>) => {
    const seen: { moment: Moment; cover: number; isHeld: boolean; watched: number; isUnder: boolean }[] = [];
    const all = { ...base, ...now };
    for (let frame = 0; frame < Math.round(seconds * 60); frame++) {
        stepMoments(state, all, 1 / 60);
        seen.push({ moment: state.moment, cover: readCover(state.dust), isHeld: state.isHeld, watched: state.watched, isUnder: isUnderWords(state) });
    }
    return seen;
};
const line = () => {
    const state = makeMoments();
    run(state, 1, { isLined: true });
    return state;
};

it("cuts from the lobby to the truck behind dust: under half a second, and the lobby's picture stands still until it is covered", () => {
    const state = line();
    const seen = run(state, 2, { isMatch: false });
    expect(seen.filter(({ cover }) => cover > 0).length / 60).toBeLessThan(0.5);
    const covered = seen.findIndex(({ cover }) => cover === 1);
    expect(covered / 60).toBeLessThanOrEqual(closesFor + 0.02);
    expect(seen.slice(0, covered + 1).every(({ isHeld }) => isHeld)).toBe(true);
    //  The picture that first shows it closed is the last of the old place.
    expect(seen.slice(covered + 1).some(({ isHeld }) => isHeld)).toBe(false);
    //  The chase shows nothing more.
    expect(seen.every(({ moment }) => moment === Moment.None)).toBe(true);
});

it("changes nothing behind the dust before a picture has shown it closed: the first of a match is a long one", () => {
    const state = line();
    const { cuts } = state;
    let isShownClosed = false;
    for (let frame = 0; frame < 60 && state.cuts === cuts; frame++) {
        isShownClosed = readCover(state.dust) === 1;
        stepMoments(state, { ...base, hasPack: false }, 1 / 30);
    }
    expect(state.cuts).toBe(cuts + 1);
    expect(isShownClosed).toBe(true);
    expect(readCover(state.dust)).toBe(1);
});

it("cuts to where people drive while the match fills, and from there to the start places before anybody sees the jump", () => {
    const state = line();
    const came = run(state, 2, { isWarm: true });
    expect([came.some(({ cover }) => cover === 1), came.at(-1)!.cover]).toEqual([true, 0]);
    const seen = run(state, 2, {});
    const covered = seen.findIndex(({ cover }) => cover === 1);
    expect(covered / 60).toBeLessThanOrEqual(closesFor + 0.02);
    expect(seen.slice(0, covered + 1).every(({ isHeld }) => isHeld)).toBe(true);
    //  The picture that first shows it closed is the last of the old place.
    expect(seen.slice(covered + 1).some(({ isHeld }) => isHeld)).toBe(false);
    //  Coming into such a room is no cut.
    expect(run(makeMoments(), 1, { isWarm: true }).every(({ moment, cover }) => moment === Moment.None && cover === 0)).toBe(true);
});

it("stays covered until the trucks stand in their places, and never for long", () => {
    const state = line();
    const seen = run(state, 2, { hasPack: false });
    const covered = seen.filter(({ cover }) => cover === 1).length / 60;
    expect(covered).toBeGreaterThan(0.5);
    expect(covered).toBeLessThan(0.75);
});

it("puts a page that comes late straight behind its truck, with no dust over the loading screen", () => {
    expect(run(makeMoments(), 1, {}).every(({ moment, cover }) => moment === Moment.None && cover === 0)).toBe(true);
});

it("shows the storm take my truck, with the words, before it goes to somebody else", () => {
    const state = makeMoments();
    run(state, 1, {});
    const { cuts } = state;
    const taken = run(state, takenFor - 0.1, { isOut: true, hasOwn: true });
    expect(taken.every(({ moment, cover, watched }) => moment === Moment.Out && cover === 0 && watched === -1)).toBe(true);
    expect(state.cuts).toBe(cuts);
    expect(run(state, 1, { isOut: true, hasOwn: true }).at(-1)).toMatchObject({ moment: Moment.Watching, watched: 4, cover: 0 });
    //  Nor back to it.
    expect(run(state, 1, { isOut: true, hasOwn: true, watchable: [4] }).at(-1)).toMatchObject({ moment: Moment.Watching });
});

it("goes from my truck to the first of those to watch as soon as it is gone", () => {
    const state = makeMoments();
    run(state, 1, {});
    const seen = run(state, 2, { isOut: true });
    const watching = seen.findIndex(({ moment }) => moment === Moment.Watching);
    expect(watching / 60).toBeLessThan(0.3);
    //  The change is not seen, and the round goes on behind the dust.
    expect(seen[watching]!.cover).toBe(1);
    expect(seen.some(({ isHeld }) => isHeld)).toBe(false);
    expect(seen.at(-1)).toMatchObject({ watched: 4, cover: 0 });
});

it("lets one who came too late for the match watch at once", () => {
    const state = makeMoments();
    expect(run(state, 0.1, { isOut: true })[0]).toMatchObject({ moment: Moment.Watching, watched: 4, cover: 0 });
});

it("waits at the truck while nobody is left to watch", () => {
    const state = makeMoments();
    run(state, 1, {});
    expect(run(state, 6, { isOut: true, watchable: [] }).every(({ moment }) => moment === Moment.Out)).toBe(true);
});

it("goes on to the next once the one it watches is out, after a look at that", () => {
    const state = makeMoments();
    run(state, 1, { isOut: true });
    const seen = run(state, 4, { isOut: true, watchable: [9, 2] });
    const went = seen.findIndex(({ watched }) => watched === 9);
    expect(went / 60).toBeGreaterThan(1.5);
    expect(went / 60).toBeLessThan(2.4);
    expect(seen[went]!.cover).toBe(1);
});

it("goes on at once from one who is gone from the match", () => {
    const state = makeMoments();
    run(state, 1, { isOut: true });
    const went = run(state, 1, { isOut: true, watchable: [9, 2], hasWatched: false }).findIndex(({ watched }) => watched === 9);
    expect(went / 60).toBeLessThan(0.3);
    expect(went).toBeGreaterThan(0);
});

it("goes left and right through everybody who is in, by their seats, and round", () => {
    const state = makeMoments();
    run(state, 1, { isOut: true });
    turnWatched(state, 1, base.watchable);
    expect(state.watched).toBe(9);
    turnWatched(state, 1, base.watchable);
    expect(state.watched).toBe(2);
    turnWatched(state, -1, base.watchable);
    expect(state.watched).toBe(9);
    //  Not while nothing is watched.
    const driving = makeMoments();
    run(driving, 1, {});
    turnWatched(driving, 1, base.watchable);
    expect(driving.watched).toBe(-1);
});

it("finds the next seat from one that is gone", () => {
    expect(pickNext(5, 1, [2, 4, 9])).toBe(9);
    expect(pickNext(5, -1, [2, 4, 9])).toBe(4);
    expect(pickNext(9, 1, [2, 4, 9])).toBe(2);
    expect(pickNext(2, 1, [2])).toBe(2);
});

it("shows the winner as a match ends, whoever I am, and then leaves the board its place", () => {
    for (const now of [{}, { isOut: true }]) {
        const state = makeMoments();
        run(state, 1, now);
        const seen = run(state, 6, { ...now, isOver: true });
        const from = seen.findIndex(({ moment }) => moment === Moment.Winner);
        const upTo = seen.findIndex(({ moment }) => moment === Moment.Board);
        expect(seen[from]!.cover).toBe(1);
        expect((upTo - from) / 60).toBeGreaterThan(2.7);
        expect((upTo - from) / 60).toBeLessThan(3.5);
        expect(seen.slice(upTo).every(({ moment, cover }) => moment === Moment.Board && cover === 0)).toBe(true);
    }
});

it("shows a page that opens on the board the board", () => {
    const state = makeMoments();
    expect(run(state, 1, { isOver: true }).every(({ moment }) => moment === Moment.Board)).toBe(true);
});

it("leaves the chase's own board alone", () => {
    const state = makeMoments();
    run(state, 1, { isMatch: false });
    expect(run(state, 2, { isMatch: false, isOver: true }).every(({ moment, cover }) => moment === Moment.None && cover === 0)).toBe(true);
});

it("goes behind my own truck again where the board leads straight into the next match", () => {
    const state = makeMoments();
    run(state, 1, { isOut: true });
    run(state, 5, { isOver: true, isOut: true });
    const seen = run(state, 2, {});
    expect(seen[0]!.isHeld).toBe(true);
    expect(seen.at(-1)).toMatchObject({ moment: Moment.None, watched: -1, cover: 0 });
});

it("shows nothing of the next match behind the card before the dust has closed", () => {
    const state = makeMoments();
    run(state, 1, {});
    run(state, 3, { isOut: true });
    const seen = run(state, 1, {});
    const covered = seen.findIndex(({ cover }) => cover === 1);
    expect(seen.slice(0, covered).every(({ isHeld, moment }) => isHeld && moment === Moment.Watching)).toBe(true);
});

it("keeps the clock, the board and the card in sight between two trucks, and the dust off the picture within half a second", () => {
    const state = makeMoments();
    run(state, 1, {});
    const seen = run(state, 3, { isOut: true });
    const dusty = seen.filter(({ cover }) => cover > 0);
    expect(dusty.length / 60).toBeLessThan(0.5);
    expect(dusty.every(({ isUnder }) => isUnder)).toBe(true);
    //  Into the next match the old board must not stand on it.
    const next = run(state, 1, { isLined: true }).filter(({ cover }) => cover > 0);
    expect([next.length > 0, next.some(({ isUnder }) => isUnder)]).toEqual([true, false]);
});
