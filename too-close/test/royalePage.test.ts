// @vitest-environment node
import { afterEach, expect, it } from "vitest";
import { RoundPhase } from "../src/round/roundRecord";
import { royale } from "../src/royale/numbers";
import { readMatchView, Stage, type Listed } from "../src/royale/page";
import { neverScored, pickLand } from "../src/royale/rules";
import { readJoin } from "../src/storm/path";

const table = { ...royale };
afterEach(() => void Object.assign(royale, table));

const land = pickLand(() => 11);
const truck = (seat: number, points: number, other: Partial<Listed> = {}): Listed => ({ seat, storm: seat % 4, own: seat % 4, points, distance: 40 + seat, scoredAt: neverScored, isOut: false, place: 0, outAfter: -1, ...other });
const round = { phase: RoundPhase.Storm as string, ...land, onAStorm: 8 };
/** The first is the best, and each is 100 ahead of the next. */
const all = Array.from({ length: 32 }, (_, seat) => truck(seat, 4000 - seat * 100));

it("says before the storms come how long that is", () => {
    expect(readMatchView(round, all, 0, -3)).toMatchObject({ stage: Stage.Count, left: 3, round: 0, rounds: 3, goOn: 4 });
});

it("counts a truck with those of its own tornado alone, wherever they drive", () => {
    const strayed = all.map((each) => (each.seat === 5 ? { ...each, distance: 2 } : each.seat === 9 ? { ...each, distance: 11 } : each));
    const seen = readMatchView(round, strayed, 13, 63);
    expect(seen).toMatchObject({ stage: Stage.Round, goOn: 4, running: 32, mine: { place: 4, isThrough: true, gap: 400 } });
    expect(seen.board.map(({ seat }) => seat)).toEqual([1, 5, 9, 13, 17, 21, 25, 29]);
    expect(seen.tornado).toEqual({ storm: 1, place: 4, of: 8, goOn: 4, isThrough: true, closest: 5, seats: [1, 5, 9, 13, 17, 21, 25, 29] });
    expect(readMatchView(round, strayed, 17, 63)).toMatchObject({ mine: { place: 5, isThrough: false, gap: 400 }, tornado: { place: 5, isThrough: false } });
});

it("follows a tornado into the one it joins: the eight of both are one list from the next round on", () => {
    //  The first four of each go on.
    const cut = all.map((each) => ({ ...each, place: Math.floor(each.seat / 4) + 1, isOut: each.seat >= 16, outAfter: each.seat >= 16 ? 0 : -1 }));
    const joins = readJoin(land, 1);
    const at = (seat: number, clock: number) => readMatchView(round, cut, seat, clock).tornado!;
    expect(at(5, joins - 0.1)).toMatchObject({ storm: 1, place: 2, of: 8, goOn: 4, isThrough: true });
    expect(at(5, joins + 0.1)).toMatchObject({ storm: 0, place: 2, of: 8 });
    //  Out: its place stands, and the storm it is shown by goes on.
    expect(at(21, 101.9)).toMatchObject({ storm: 0, place: 6, isThrough: false });
    expect(at(5, 110)).toMatchObject({ storm: 0, place: 4, of: 8, goOn: 4, isThrough: true, seats: [0, 1, 4, 5, 8, 9, 12, 13] });
    expect(at(2, 110)).toMatchObject({ storm: 2, seats: [2, 3, 6, 7, 10, 11, 14, 15] });
    expect(at(3, 200)).toMatchObject({ storm: 0, goOn: 0, of: 16 });
});

it("counts everybody in one list where any storm pays, and says how far the line is", () => {
    royale.pays = "any";
    const next = readMatchView(round, all, 16, 78);
    expect(next).toMatchObject({ stage: Stage.Round, left: 12, isDouble: true, running: 32, mine: { isOut: false, place: 17, isThrough: false, gap: 100 } });
    expect(next.board.map(({ seat }) => seat)).toEqual(all.map(({ seat }) => seat));
    expect(readMatchView(round, all, 0, 30)).toMatchObject({ isDouble: false, mine: { place: 1, isThrough: true, gap: 1600 } });
});

it("says at a cut how many go on, before the room's word of each truck is here", () => {
    //  The trucks of computer drivers are sent less often: 5 of the 16 that go out are told of as the cut is.
    const some = all.map((each) => (each.seat >= 27 ? { ...each, isOut: true, outAfter: 0, place: Math.floor(each.seat / 4) + 1 } : each));
    expect(readMatchView(round, some, 0, 90.1)).toMatchObject({ stage: Stage.Cut, running: 16 });
    const second = all.map((each) => (each.seat >= 16 ? { ...each, isOut: true, outAfter: 0 } : each.seat >= 14 ? { ...each, isOut: true, outAfter: 1 } : each));
    expect(readMatchView(round, second, 0, 177.1)).toMatchObject({ stage: Stage.Cut, round: 1, running: 8 });
});

it("holds the cut's own places while the trucks drive on", () => {
    royale.pays = "any";
    const after = all.map((each) => ({ ...each, place: 32 - each.seat, isOut: each.seat < 16, outAfter: each.seat < 16 ? 0 : -1 }));
    const seen = readMatchView(round, after, 3, 95);
    expect(seen).toMatchObject({ stage: Stage.Cut, left: 7, running: 16, mine: { isOut: true, place: 29, isThrough: false } });
    expect(seen.board.map(({ seat }) => seat)).toEqual(all.map(({ seat }) => 31 - seat));
    expect(readMatchView(round, after, 31, 95).mine).toMatchObject({ isThrough: true, place: 1 });
    //  In the next round only who is in stands on the board, and who is out keeps the place.
    const next = readMatchView(round, after, 3, 110);
    expect([next.goOn, next.board.length, next.board[0]!.seat]).toEqual([8, 16, 16]);
    expect(next.mine).toMatchObject({ isOut: true, place: 29 });
});

it("has no line in the final, and stands still on the board", () => {
    const last = all.slice(0, 8).map((each) => ({ ...each, place: each.seat + 1 }));
    expect(readMatchView(round, last, 1, 200)).toMatchObject({ isFinal: true, goOn: 0, mine: { place: 2, isThrough: true, gap: 100 } });
    expect(readMatchView({ ...round, phase: RoundPhase.Over }, last, 1, 255)).toMatchObject({ stage: Stage.Board, left: 0, mine: { place: 2 } });
});

it("counts who is in at each storm", () => {
    const some = all.map((each) => (each.seat === 4 ? { ...each, isOut: true } : each.seat === 5 ? { ...each, storm: 2 } : each));
    expect(readMatchView(round, some, 0, 30).storms).toEqual([7, 7, 9, 8].map((trucks) => ({ trucks, into: -1 })));
});

it("tells of the storms that join from ten seconds before the cut until the last two are one", () => {
    const at = (clock: number) => {
        const { joinsIn, after, storms } = readMatchView(round, all, 0, clock);
        return { joinsIn, after, into: storms.map(({ into }) => into) };
    };
    const none = { joinsIn: undefined, after: undefined, into: [-1, -1, -1, -1] };
    const [first, last] = [1, 3].map((storm) => readJoin(land, storm)).sort((a, b) => a - b) as [number, number];
    expect(at(79)).toEqual(none);
    expect(at(81)).toEqual({ joinsIn: last - 81, after: 2, into: [-1, 0, -1, 2] });
    expect(at((first + last) / 2).into.filter((into) => into >= 0)).toHaveLength(1);
    expect(at(last + 0.1)).toEqual(none);
    expect(at(170)).toEqual({ joinsIn: readJoin(land, 2) - 170, after: 1, into: [-1, -1, 0, -1] });
    expect([at(readJoin(land, 2) + 0.1), at(230)]).toEqual([none, none]);
});

it("has something to say to a page without a truck", () => {
    expect(readMatchView(round, [], -1, 10)).toMatchObject({ board: [], running: 0 });
});
