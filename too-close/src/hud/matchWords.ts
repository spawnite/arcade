import { CallTone, lastSeconds, readClock, type Call } from "../round/calls";
import { score } from "../round/leader";
import { Next } from "../round/roundRecord";
import { royale } from "../royale/numbers";
import { Stage, type MatchView } from "../royale/page";
import { line, readNext, says } from "./says";

//  Every word of a match of the royale, pure. What it says of the match is the room's own (royale/page.ts).

export const ordinal = (place: number) => {
    const last = place % 100 > 10 && place % 100 < 14 ? 0 : place % 10;
    return `${place}${["th", "st", "nd", "rd"][last] ?? "th"}`;
};
const list = (names: readonly string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** How the plate under the clock stands. */
export enum Plate {
    None = "none",
    /** I would go on now, or do. */
    In = "in",
    /** Still in, and on the wrong side of the line. */
    Short = "short",
    Out = "out",
}

export const readRule = ({ isFinal, goOn, round: at, rounds }: Pick<MatchView, "isFinal" | "goOn" | "round" | "rounds">) => (isFinal ? "" : line.rule(goOn, readNext(at, rounds)));

const readLength = ({ round: at }: Pick<MatchView, "round">) => readClock(royale.roundSeconds[at]!);

/** The one storm that pays me, or the driver I watch once I am out. */
export const readYours = (isWatched: boolean) => (isWatched ? "Their tornado" : "Your tornado");

/** Whether the final's time is up: everybody still drives, and nobody earns any more. */
export const isTimeUp = ({ stage, isFinal, left }: Pick<MatchView, "stage" | "isFinal" | "left">) => stage === Stage.Round && isFinal && left <= 0;

/** Over the board: whose trucks these are, and of which round the points, or that they count more for now. */
export const readHead = (view: Pick<MatchView, "stage" | "round" | "rounds" | "isFinal" | "isDouble" | "times" | "left">, isWatched = false) => {
    const { stage, round: at, rounds, isFinal, times } = view;
    const isDouble = view.isDouble && !isTimeUp(view);
    return { name: readYours(isWatched), round: stage === Stage.Cut ? "Result" : isDouble ? `Points ×${times}` : isFinal ? "Final" : `Round ${at + 1} of ${rounds}`, isDouble };
};

/** The clock at the top: in the count how long the round is, and in a cut the time to the next one. */
export const readMatchClock = (view: MatchView) => (view.stage === Stage.Count ? readLength(view) : readClock(Math.ceil(view.left)));

/** Whether nobody has a point of this round yet: a place says nothing until then. */
export const isLevel = ({ stage, board }: Pick<MatchView, "stage" | "board">) => (stage === Stage.Round || stage === Stage.Count) && board.length > 0 && board.every(({ points }) => points <= 0);

/** Where I stand, under the clock: my place, whether it is on the right side of the line, and under it the rule, the same words all the
 *  round. In its place, to one who has been out of reach for a while (`isFar`), what to do. `readSlot` says when that line is seen. */
export function readPlate(view: MatchView, isFar = false): { chip: string; plate: Plate; words: string } {
    const { stage, mine, isFinal, board } = view;
    const none = { chip: "", plate: Plate.None, words: "" };
    //  The words in the middle say it in the count, and in the pause.
    if (stage === Stage.Cut && !mine?.isOut) return none;
    if (!mine) return { ...none, words: readRule(view) };
    const { isOut, place, isThrough } = mine;
    if (isOut) return { chip: "Out", plate: Plate.Out, words: place > 0 ? `You were ${ordinal(place)}` : "You are in the next match" };
    if (stage === Stage.Count) return none;
    const words = isFar && !isRuleAlone(view) ? line.far : readRule(view);
    //  In a final trucks score in the first second, while the go still stands there.
    if (isLevel(view) || isGo(view)) return { ...none, words };
    return { chip: `${ordinal(place)} of ${board.length}`, plate: (isFinal ? place === 1 : isThrough) ? Plate.In : Plate.Short, words };
}

/** Beside the clock, after how many are left: of how many that began, shorter where there is little room. */
export const readLeft = (trucks: number, isShort: boolean) => `of ${trucks} ${isShort ? "left" : "trucks left"}`;

const goStands = 0.9;
/** Seconds after the go that the rule stands alone, and that my mark has its name. */
const ruleStands = 4;
const nameStands = 5;
/** Seconds that the bar tells who scores, once in a match. */
export const scoreStands = 4;
/** The last seconds before a round that are counted: at the start the dust of the way to it is gone by then. */
export const countsIn = 3;
/** Beside the bar for as long as I am at another tornado. */
export const wrongTornado = "No points here";

const readSince = ({ stage, round: at, left }: Pick<MatchView, "stage" | "round" | "left">) => (stage === Stage.Round ? royale.roundSeconds[at]! - left : -1);

/** Whether the go stands in the middle, where the place would be. */
const isGo = (view: MatchView) => view.stage === Stage.Round && readSince(view) < goStands;
/** Whether the rule has its seconds after the go. A final has none to tell. */
const isRuleAlone = (view: MatchView) => !view.isFinal && readSince(view) >= goStands && readSince(view) < goStands + ruleStands;
/** Seconds out of the reach of any points before I am told to get closer. */
export const farFor = 5;

/** What the bar at the foot says while I have no paid place. */
export function readUnpaid(view: MatchView, { isAlien = false, tellsScore = false }: { isAlien?: boolean; tellsScore?: boolean } = {}) {
    const { stage, mine, paysIn } = view;
    if (!mine || mine.isOut || stage !== Stage.Round) return "";
    if (isAlien) return wrongTornado;
    if (paysIn && paysIn <= countsIn) return `Scoring in ${Math.ceil(paysIn)}`;
    return tellsScore ? `The ${score.shares.length} closest score` : "";
}

/** Where a sentence stands now, besides the middle. */
export enum Slot {
    None = "none",
    /** The rule by the clock. */
    Plate = "plate",
    /** What the bar says. */
    Bar = "bar",
}
/** One sentence at a time: the middle's first, then for some seconds the rule, then what the bar has to say, and the line under my place
 *  for the rest of the round. `isTelling`: something stands in the middle. */
export function readSlot(view: MatchView, isTelling: boolean, bar: string, isFar = false) {
    const since = readSince(view);
    //  Nor once a final's time is up.
    if (isTelling || since < goStands || view.left <= 0) return Slot.None;
    if (isRuleAlone(view)) return Slot.Plate;
    if (bar) return Slot.Bar;
    return isLevel(view) && !isFar ? Slot.None : Slot.Plate;
}
/** Whether my mark has its name: in the first seconds after the go. */
export const isNamed = (view: MatchView) => readSince(view) >= goStands && readSince(view) < goStands + nameStands;
/** Whether the bar may begin to tell who scores: in the first round, as I come near enough for its scale, and not once its end pays more. */
export const isScoreDue = (view: MatchView, isNear: boolean) => view.round === 0 && isNear && view.left > royale.doubleSeconds && readSince(view) >= goStands + ruleStands;

/** Whether the map shows which storms become one. */
export const isJoining = ({ stage, joinsIn }: Pick<MatchView, "stage" | "joinsIn">) => stage === Stage.Cut && joinsIn !== undefined && joinsIn > 0;

/** The place of the driver I watch, as the board tells it, or 0 while it has none to tell. */
export const readWatchedPlace = (view: MatchView | undefined) => (!view || isLevel(view) ? 0 : (view.mine?.place ?? 0));

/** The seats of the people I came with: my party, or in a private match everybody but the computer drivers. */
export const readFriends = (trucks: readonly { seat: number; party?: number; isPerson: boolean }[], me: { seat: number; party?: number } | undefined) =>
    new Set(me && (me.party ?? -1) >= 0 ? trucks.filter(({ seat, party, isPerson }) => isPerson && party === me.party && seat !== me.seat).map(({ seat }) => seat) : []);

/** The small word beside a storm that pays me nothing. */
export const notYours = "Not yours";
const doubleStands = 2.6;
const joinedStands = 3;
/** Seconds after a cut that the joining of the storms is told: the word that I go on is gone by then, and the count is not there yet. */
const joinTold = 5;
/** What stands in the middle of the picture now. `came` is seconds since this page came into a match under way. */
export function readMatchCall(view: MatchView, came = Infinity): Call | undefined {
    const { stage, left, isDouble, times, mine } = view;
    const digits = String(Math.max(1, Math.ceil(left)));
    //  The last digit of a count stands until the round begins.
    if (stage === Stage.Board) return undefined;
    if (stage === Stage.Round && left <= 0) return undefined;
    if (stage === Stage.Count) return left <= countsIn ? { tone: CallTone.Count, words: digits } : undefined;
    if (came < joinedStands && mine && !(mine.isOut && mine.place > 0))
        return { tone: CallTone.Joined, words: mine.isOut ? says.tooLate : isLevel(view) ? says.cameIn : (mine.isBack ? says.cameBack : says.tookOver)(ordinal(mine.place)) };
    if (stage === Stage.Cut) return left <= countsIn && !mine?.isOut ? { tone: CallTone.Count, words: digits } : undefined;
    if (isGo(view)) return mine?.isOut ? undefined : { tone: CallTone.Go, words: "Go" };
    if (left <= lastSeconds) return { tone: CallTone.Last, words: digits };
    return isDouble && left > royale.doubleSeconds - doubleStands ? { tone: CallTone.Left, words: says.pays(times, royale.doubleSeconds) } : undefined;
}

/** What is said once as the match goes from one state to the next. */
export function readNews(was: MatchView | undefined, now: MatchView): { big: string; small: string; tone: string } | undefined {
    //  The page of who is out says all of it.
    if (!was || !now.mine || was.mine?.isOut || now.mine.isOut) return undefined;
    if (was.stage === now.stage && was.round === now.round) {
        const isPast = (left: number) => was.left > left && now.left <= left;
        return now.stage === Stage.Cut && isPast(royale.cutSeconds - joinTold) ? { ...says.joining, tone: "" } : undefined;
    }
    //  A round begins with the go alone: the board says which one it is.
    if (now.stage !== Stage.Cut) return undefined;
    return now.round + 2 === now.rounds ? { ...says.throughToFinal, tone: "final" } : { ...says.through(now.round + 2), tone: "through" };
}

/** What comes after this match and when, beside its button. `isMine`: my press decides it. */
export function readNextWords({ isMine, asked, host, isHostIn, waitsFor, ready }: { isMine: boolean; asked: string; host?: string; isHostIn?: boolean; waitsFor: readonly string[]; ready: readonly string[] }) {
    if (asked !== Next.None && waitsFor.length > 0)
        return `${asked === Next.Lobby ? "Lobby" : "Next match"} when ${waitsFor.length > 2 ? `${waitsFor.length} drivers` : list(waitsFor)} ${waitsFor.length > 1 ? "are" : "is"} out`;
    if (!isMine) return host ? (isHostIn ? `${host} is still in, then starts the next match` : `${host} starts the next match`) : "";
    return ready.length === 0 ? "" : ready.length > 2 ? `${ready.length} are ready` : `${list(ready)} ${ready.length > 1 ? "are" : "is"} ready`;
}
