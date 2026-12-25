// @vitest-environment node
import { expect, it } from "vitest";
import { isLevel, isJoining, isNamed, ordinal, Plate, readFriends, readHead, readMatchCall, readMatchClock, readNews, readNextWords, readPlate, readSlot, readUnpaid, readWatchedPlace, Slot } from "../src/hud/matchWords";
import { Next } from "../src/round/roundRecord";
import { CallTone, readClock } from "../src/round/calls";
import { royale } from "../src/royale/numbers";
import { Stage, type MatchView } from "../src/royale/page";

const long = (round: number) => readClock(royale.roundSeconds[round]!);
const mine = { isOut: false, place: 3, isThrough: true, gap: 124.6 };
/** Eight trucks at my storm, all with points. */
const eight = Array.from({ length: 8 }, (_, at) => ({ points: 80 - at })) as MatchView["board"];
const view = (other: Partial<MatchView> = {}): MatchView => ({ stage: Stage.Round, round: 0, rounds: 3, isFinal: false, left: 40, isDouble: false, times: 1, goOn: 4, running: 32, storms: [], board: eight, mine, ...other });
const final = { round: 2, isFinal: true, goOn: 0, running: 8 };

it("counts places", () => expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 32].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "32nd"]));

it.each([
    ["before the storms come", view({ stage: Stage.Count, left: 3 }), "", Plate.None, ""],
    ["over the line", view(), "3rd of 8", Plate.In, "Top 4 make round 2"],
    ["under it", view({ mine: { isOut: false, place: 6, isThrough: false, gap: 80 } }), "6th of 8", Plate.Short, "Top 4 make round 2"],
    ["in the cut", view({ stage: Stage.Cut, left: 9, running: 16 }), "", Plate.None, ""],
    ["in the last cut", view({ stage: Stage.Cut, round: 1, left: 9, running: 8 }), "", Plate.None, ""],
    ["not going on", view({ stage: Stage.Cut, mine: { isOut: true, place: 6, isThrough: false, gap: 80 } }), "Out", Plate.Out, "You were 6th"],
    ["out, rounds later", view({ ...final, mine: { isOut: true, place: 5, isThrough: false, gap: 0 } }), "Out", Plate.Out, "You were 5th"],
    ["too late for this match", view({ mine: { isOut: true, place: 0, isThrough: false, gap: 0 } }), "Out", Plate.Out, "You are in the next match"],
    ["leading the final", view({ ...final, mine: { ...mine, place: 1, gap: 310 } }), "1st of 8", Plate.In, ""],
    ["behind in the final", view({ ...final, mine: { ...mine, place: 3, gap: 310 } }), "3rd of 8", Plate.Short, ""],
    ["without a truck", view({ mine: undefined }), "", Plate.None, "Top 4 make round 2"],
    ["without a truck in a cut, whose next round has another rule", view({ stage: Stage.Cut, mine: undefined }), "", Plate.None, ""],
])("says where I stand, %s", (_, now, chip, plate, words) => expect(readPlate(now)).toEqual({ chip, plate, words }));

it("names the clock while it counts to the next round, and only then", () => {
    const read = (other: Partial<MatchView>) => readMatchClock(view(other));
    expect([read({ left: 39.2 }), read({ stage: Stage.Cut, left: 6.4 }), read({ stage: Stage.Cut, round: 1, left: 6.4 }), read({ ...final, left: 61 }), read({ stage: Stage.Count, left: 3 })]).toEqual(["0:40", "0:07", "0:07", "1:01", long(0)]);
});

it("says no place until somebody has points of the round", () => {
    const board = (...points: number[]) => points.map((each) => ({ points: each })) as MatchView["board"];
    expect(readPlate(view({ round: 1, goOn: 8, board: board(0, 0) }))).toEqual({ chip: "", plate: Plate.None, words: "Top 8 make the final" });
    expect(readPlate(view({ round: 1, goOn: 8, board: board(3, 0) })).chip).toBe("3rd of 2");
    expect([Stage.Count, Stage.Round, Stage.Cut, Stage.Board].map((stage) => isLevel(view({ stage, board: board(0, 0) })))).toEqual([true, true, false, false]);
    expect(readMatchCall(view({ board: board(0, 0), mine: { ...mine, isBack: true } }), 1)?.words).toBe("You are in");
});

it("holds the place back while the go stands where it would be, in every round", () => {
    for (const round of [0, 1, 2]) {
        const at = (since: number, other: Partial<MatchView> = {}) => view({ round, isFinal: round === 2, left: royale.roundSeconds[round]! - since, ...other });
        for (let since = 0; since < 3; since += 0.05) {
            const isGo = readMatchCall(at(since))?.words === "Go";
            expect([since, readPlate(at(since)).chip]).toEqual([since, isGo ? "" : "3rd of 8"]);
        }
        //  Who is out has no go to wait for.
        expect(readPlate(at(0.3, { mine: { isOut: true, place: 6, isThrough: false, gap: 0 } })).chip).toBe("Out");
    }
});

it("says over the points that they count double, in place of the round, for as long as they do", () => {
    const round = (other: Partial<MatchView>) => readHead(view(other)).round;
    expect([round({ round: 1 }), round({ round: 1, isDouble: true, times: 2 }), round({ isFinal: true, isDouble: true, times: 3 }), round({ stage: Stage.Cut })]).toEqual(["Round 2 of 3", "Points ×2", "Points ×3", "Result"]);
    expect(round({ isFinal: true, isDouble: true, times: 3, left: 0 })).toBe("Final");
});

it("says on the bar what to do, while I have no paid place", () => {
    const out = { isOut: true, place: 20, isThrough: false, gap: 0 };
    const read = (other: Partial<MatchView>, more = {}) => readUnpaid(view(other), more);
    expect([read({}), read({ stage: Stage.Cut }), read({ mine: out }), read({ stage: Stage.Count })]).toEqual(["", "", "", ""]);
    expect([7.2, 3, 0.4].map((paysIn) => read({ paysIn }))).toEqual(["", "Scoring in 3", "Scoring in 1"]);
    expect([read({ paysIn: 9 }, { tellsScore: true }), read({}, { tellsScore: true, isAlien: true })]).toEqual(["The 3 closest score", "No points here"]);
});

it("gives each second one place for a sentence: the middle, then the rule, then the bar", () => {
    const start = royale.roundSeconds[1]!;
    const level = eight.map(() => ({ points: 0 })) as MatchView["board"];
    const at = (since: number, other: Partial<MatchView> = {}) => view({ round: 1, left: start - since, board: level, ...other });
    //  The go is alone.
    expect([0, 0.8, 1, 4.8].map((since) => readSlot(at(since), false, "No points here"))).toEqual([Slot.None, Slot.None, Slot.Plate, Slot.Plate]);
    expect([readSlot(at(5), false, "No points here"), readSlot(at(5), false, "")]).toEqual([Slot.Bar, Slot.None]);
    expect([readSlot(at(20, { board: eight }), false, ""), readSlot(at(20, { board: eight }), false, "No points here"), readSlot(at(20, { board: eight }), true, "No points here")]).toEqual([Slot.Plate, Slot.Bar, Slot.None]);
    expect([Stage.Count, Stage.Cut, Stage.Board].map((stage) => readSlot(at(20, { stage }), false, ""))).toEqual([Slot.None, Slot.None, Slot.None]);
    expect(readSlot(view({ ...final, left: 0 }), false, "No points here")).toBe(Slot.None);
    //  Too far off to score: what to do stands in the rule's place, whoever has points, and never in the rule's own seconds.
    const far = (now: MatchView) => [readSlot(now, false, "", true), readPlate(now, true).words];
    expect([at(3), at(8), at(20, { board: eight })].map(far)).toEqual([[Slot.Plate, "Top 4 make the final"], [Slot.Plate, "Get closer to score"], [Slot.Plate, "Get closer to score"]]);
    //  A final has no rule to tell, so its seconds are the bar's, and what to do is still said.
    const last = (since: number) => view({ ...final, left: royale.roundSeconds[2]! - since });
    expect([readSlot(last(1), false, "No points here"), ...far(last(3)), ...far(last(20))]).toEqual([Slot.Bar, Slot.Plate, "Get closer to score", Slot.Plate, "Get closer to score"]);
    expect(readPlate(view({ ...final, mine: undefined })).words).toBe("");
    expect([0.5, 1, 5.8, 6].map((since) => isNamed(at(since)))).toEqual([false, true, true, false]);
});

it("calls the count, the start, the double pay and the last seconds of every round", () => {
    const call = (other: Partial<MatchView>, came = Infinity) => readMatchCall(view(other), came);
    expect(call({ stage: Stage.Count, left: 3.2 })).toBeUndefined();
    expect(call({ stage: Stage.Count, left: 2.5 })).toEqual({ tone: CallTone.Count, words: "3" });
    //  The last digit stands until the round begins, however late its word comes.
    expect([Stage.Count, Stage.Cut, Stage.Round].map((stage) => call({ stage, left: 0 })?.words)).toEqual(["1", "1", undefined]);
    expect(call({ left: royale.roundSeconds[0]! - 0.5 })).toEqual({ tone: CallTone.Go, words: "Go" });
    expect(call({ left: 40 })).toBeUndefined();
    expect(call({ left: 14.5, isDouble: true, times: 2 })).toEqual({ tone: CallTone.Left, words: "Points count double for 15 seconds" });
    expect(call({ left: 14.5, isDouble: true, times: 3 })).toEqual({ tone: CallTone.Left, words: "Points count triple for 15 seconds" });
    expect(call({ left: 12, isDouble: true })).toBeUndefined();
    expect(call({ left: 9.4, isDouble: true })).toEqual({ tone: CallTone.Last, words: "10" });
    expect(call({ stage: Stage.Cut, left: 6 })).toBeUndefined();
    expect(call({ stage: Stage.Cut, left: 2.5 })).toEqual({ tone: CallTone.Count, words: "3" });
    expect(call({ ...final, left: 89.5 })).toEqual({ tone: CallTone.Go, words: "Go" });
    expect(call({ stage: Stage.Board, left: 0 })).toBeUndefined();
    //  No round's end is called, the final's neither: the place comes.
    expect([call({ ...final, left: 0 }), call({ round: 1, left: 0 })]).toEqual([undefined, undefined]);
});

it("starts nothing for a driver who is out", () => {
    const out = { mine: { isOut: true, place: 6, isThrough: false, gap: 0 } };
    expect(readMatchCall(view({ ...out, stage: Stage.Cut, left: 2.5 }))).toBeUndefined();
    expect(readMatchCall(view({ ...out, round: 1, left: royale.roundSeconds[1]! - 0.5 }))).toBeUndefined();
});

it("tells somebody who comes into a match whose place that is", () => {
    expect(readMatchCall(view({ mine: { ...mine, place: 5 } }), 1)).toEqual({ tone: CallTone.Joined, words: "You take over 5th place" });
    expect(readMatchCall(view({ mine: { ...mine, place: 5, isBack: true } }), 1)?.words).toBe("Back in 5th place");
    expect(readMatchCall(view({ mine: { ...mine, isOut: true, place: 0 } }), 1)?.words).toBe("Too late for this match. You are in the next");
    expect(readMatchCall(view({ mine: { ...mine, isOut: true, place: 6 } }), 1)).toBeUndefined();
    expect(readMatchCall(view(), 3.5)).toBeUndefined();
});

it("says a cut and the final as they come, once each, to nobody who just came or is out", () => {
    const cut = view({ stage: Stage.Cut, left: 11.9, running: 16 });
    expect(readNews(view(), cut)).toEqual({ big: "You made round 2", small: "", tone: "through" });
    expect(readNews(view(), { ...cut, mine: { isOut: true, place: 6, isThrough: false, gap: 0 } })).toBeUndefined();
    expect(readNews(cut, cut)).toBeUndefined();
    expect(readNews(undefined, cut)).toBeUndefined();
    expect(readNews(view({ round: 1 }), { ...cut, round: 1, running: 8 })).toEqual({ big: "You made the final", small: "", tone: "final" });
    //  A round begins with the go alone.
    expect([readNews(view({ stage: Stage.Cut, round: 1 }), view(final)), readNews(view({ stage: Stage.Cut }), view({ round: 1 })), readNews(view({ stage: Stage.Count }), view({ left: royale.roundSeconds[0]! }))]).toEqual([undefined, undefined, undefined]);
    //  Who went out before hears nothing of a later cut.
    const gone = { isOut: true, place: 6, isThrough: false, gap: 0 };
    expect(readNews(view({ round: 1, mine: gone }), view({ stage: Stage.Cut, round: 1, mine: gone }))).toBeUndefined();
});

it("says when the next match comes", () => {
    expect(readNextWords({ isMine: true, asked: Next.None, waitsFor: ["Bea"], ready: [] })).toBe("");
    expect(readNextWords({ isMine: true, asked: Next.None, waitsFor: ["Bea"], ready: ["Cy"] })).toBe("Cy is ready");
    expect(readNextWords({ isMine: true, asked: Next.None, waitsFor: [], ready: ["Cy", "Dee"] })).toBe("Cy and Dee are ready");
    expect(readNextWords({ isMine: true, asked: Next.Match, waitsFor: ["Bea"], ready: [] })).toBe("Next match when Bea is out");
    expect(readNextWords({ isMine: true, asked: Next.Match, waitsFor: ["Bea", "Cy"], ready: [] })).toBe("Next match when Bea and Cy are out");
    expect(readNextWords({ isMine: false, asked: Next.Match, waitsFor: ["Bea", "Cy", "Dee"], ready: [] })).toBe("Next match when 3 drivers are out");
    expect(readNextWords({ isMine: false, asked: Next.None, host: "Ada", waitsFor: ["Ada"], ready: [] })).toBe("Ada starts the next match");
    expect(readNextWords({ isMine: false, asked: Next.None, host: "Ada", isHostIn: true, waitsFor: ["Ada"], ready: [] })).toBe("Ada is still in, then starts the next match");
    expect(readNextWords({ isMine: true, asked: Next.Lobby, waitsFor: ["Bea"], ready: [] })).toBe("Lobby when Bea is out");
});

it("shows on the map which become one, in the pause alone", () => expect([isJoining(view({ stage: Stage.Cut, joinsIn: 4 })), isJoining(view({ joinsIn: 16.2 })), isJoining(view({ stage: Stage.Cut }))]).toEqual([true, false, false]));

it("says five seconds after a cut, once, that the tornadoes merge", () => {
    const at = (left: number, other: Partial<MatchView> = {}) => view({ stage: Stage.Cut, left, ...other });
    expect(readNews(at(7.1), at(6.9))).toEqual({ big: "Tornadoes are merging", small: "", tone: "" });
    const out = { mine: { ...mine, isOut: true } };
    expect([readNews(at(6.9), at(6.8)), readNews(at(11), at(7.1)), readNews(view({ left: 7.1 }), view({ left: 6.9 })), readNews(at(7.1, out), at(6.9, out))]).toEqual([undefined, undefined, undefined, undefined]);
});

it("heads the board with whose trucks these are and the round of their points", () => expect([readHead(view()), readHead(view(final))]).toEqual([{ name: "Your tornado", round: "Round 1 of 3", isDouble: false }, { name: "Your tornado", round: "Final", isDouble: false }]));

it("knows my friends as the people I came with, never a computer driver and never me", () => {
    const truck = (seat: number, party: number, isPerson = true) => ({ seat, party, isPerson });
    const all = [truck(0, -1), truck(1, 2), truck(2, 2), truck(3, 0), truck(4, 2, false), truck(5, -1)];
    expect([all[1], all[0], undefined].map((me) => [...readFriends(all, me)])).toEqual([[2], [], []]);
});

it("tells of the driver I watch the place the board has, and none before the board has any", () => {
    const board = [{ points: 0 }, { points: 0 }] as MatchView["board"];
    expect([view(), view({ round: 1, board }), view({ stage: Stage.Cut, board }), undefined].map(readWatchedPlace)).toEqual([3, 0, 3, 0]);
});
