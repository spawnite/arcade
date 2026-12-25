import { hitLoses, score } from "../round/leader";
import { useLoading } from "@spawnite/engine";
import { Vector3, type PerspectiveCamera } from "three";
import { CarMode, liftRadius, slam } from "../car/drive";
import { type Call, CallTone, lastSeconds, readCall, readClock } from "../round/calls";
import { Line, paceSteps, readPaceStep, RoundPhase, stormSeconds } from "../round/roundRecord";
import { readPaint } from "../views/car/paints";
import { isAimedAt } from "../views/duel";
import { royale } from "../royale/numbers";
import { Stage, type MatchView } from "../royale/page";
import { readTrucks } from "../royale/rules";
import { readHeight } from "../world/land";
import { ChaseEvent, emit, hear, type ChaseNote } from "../views/events";
import { readApart as readNamesApart, readNameHigh, readShape } from "../views/lineUp";
import { shown, type ShownCar } from "../views/scene";
import { micMark, speaking } from "./Speaking";
import { clearMark } from "./clearMark";
import type { Match, MatchTruck } from "./match";
import { countsIn, farFor, isJoining, isLevel, isNamed, isScoreDue, isTimeUp, notYours, Plate, readHead, readLeft, readMatchCall, readMatchClock, readNews, readPlate, readSlot, readUnpaid, readYours, scoreStands, Slot } from "./matchWords";
import { says } from "./says";
import { layNames, nameRule, type NameBox, type Named } from "./truckNames";
import { funnelMark, layMap, makeRoundMap, type MapStorm, type Shifts } from "./roundMap";
import { clearRun, isAtMine, isTellingOff, layMarks, passBoard, readAlien, readOwn, Side, type Mark, type Marked } from "./stormMarks";
import { isDark, isPale, makeBoardHead, makeFlag } from "./tornadoFlag";
import { make, setClass, setData, setStyle, setText } from "./write";
import "./chaseHud.css";
import "./tornadoFlag.css";
import "./standing.css";
import "./matchPhone.css";

//  The interface: who is how close, on one line with the funnel at its
//  middle, the points that run for the closest, and what one car just did to
//  another.

/** A small microphone, seen while its row's or its tag's player speaks. */
const makeMark = (into: HTMLElement) => {
    make("chase-speaks", into).innerHTML = micMark.html;
};

/** Metres from which the nearest truck of a chase carries a name. A match has a rule of its own (truckNames.ts). */
const namedWithin = 62;
/** Metres a speaking player's name is seen from. */
const speaksWithin = 400;

interface Row {
    root: HTMLElement;
    chip: HTMLElement;
    place: HTMLElement;
    name: HTMLElement;
    rate: HTMLElement;
    time: HTMLElement;
    fill: HTMLElement;
}
interface Pip {
    root: HTMLElement;
    label: HTMLElement;
}
interface Tag {
    root: HTMLElement;
    name: HTMLElement;
    /** " is closest", which no long name takes the room of. */
    rest: HTMLElement;
    /** Page pixels, before its scale. */
    wide: number;
    isShown: boolean;
    /** When it last was as it should be. */
    settledAt: number;
    cameAt: number;
    /** Where it stands across the picture, and how fast it goes to a side. */
    x: number;
    pace: number;
    /** Its name in a match, how much of it shows, and how far it is lifted over another's. */
    named: Named;
    shows: number;
    raised: number;
}

/** Seconds a name waits before it comes or goes, so it never blinks. */
const tagWaits = 0.2;
const tagReads = 0.8;
/** How much wider than itself a name needs room beside another to come up. */
const tagApart = 1.4;
/** Metres the line runs to. */
const lineReach = 72;
/** Metres from a funnel's middle to its side, at the height where the other storm's mark stands. */
const funnelHalf = 22;
const place = new Vector3();
const onScreen = new Vector3();
/** Rows the board has room for beside my own. */
const boardRows = 8;
const ranks = ["Closest", "2nd closest", "3rd closest"];
const rankOf = (index: number) => ranks[index] ?? `${index + 1}th closest`;
/** Page pixels from the foot up that the thumbs' controls take. */
const thumbsTall = 210;
/** How far in from a side they reach, by what the phone keeps for itself there (Thumbs.tsx). */
const readThumbs = (inset: number) => Math.max(240, inset + 205);
/** Up to the top of the horn, the highest of them. */
const hornTall = 230;
/** Seconds that each truck takes to go from the count of who is left. */
const leftTicks = 0.06;
/** The most of the picture's width that a mark stands off the middle of a storm close by. */
const markOff = 0.2;
/** Seconds a cut's word stands, with no hit's word over it. */
const newsStands = 3;
/** Metres of my first match after which I know the keys I drive with. */
const drivesFor = 8;
/** Seconds off the ground that are only a hop. */
const hopStands = 0.5;
/** Seconds the words in the middle take to go, with a frame or two over (.chase-moment). */
const wordsFade = 0.3;
/** Seconds my last run hangs over my car once I lose the spot. */
const runLinger = 0.35;

/** The interface's own letters, in its units (chaseHud.css). */
const rootFont = 1.35;

export function buildHud(host: HTMLElement) {
    const root = make("chase", host);
    //  Read here and never in a frame: after the frame's first write a read of
    //  the size makes the browser lay the page out again.
    const size = { width: root.clientWidth, height: root.clientHeight };
    const sizes = new ResizeObserver(([entry]) => {
        if (!entry) return;
        size.width = entry.contentRect.width;
        size.height = entry.contentRect.height;
    });
    sizes.observe(root);
    const board = make("chase-board", root);
    //  Under thumbs the board and the foot stand elsewhere, so the names keep
    //  clear of where they are found. Measured as they change, never in a frame.
    const taken = { boardLeft: 0, boardFoot: 0, boardHalf: 0, footTop: 0, footHalf: 0, clockFoot: 0, clockLeft: 0, clockHalf: 0, runTall: 0, runHalf: 0, farHalf: 0, farTall: 0, farLeft: 0, farFoot: 0, wordsFoot: 0, wordsLeft: 0, wordsHalf: 0, mapFoot: 0, mapLeft: 0, mapHalf: 0, mapWide: 0, unit: 0, insetLeft: 0, insetRight: 0, insetFoot: 0 };
    const places = new ResizeObserver(() => {
        const page = root.getBoundingClientRect();
        const list = board.getBoundingClientRect();
        const block = foot.getBoundingClientRect();
        if (list.width > 0) Object.assign(taken, { boardLeft: (list.left + list.right) / 2 - page.left, boardFoot: list.bottom - page.top, boardHalf: list.width / 2 });
        root.style.setProperty("--board-foot", `${taken.boardFoot.toFixed(0)}px`);
        if (block.width > 0) Object.assign(taken, { footTop: block.top - page.top, footHalf: block.width / 2 });
        const time = clock.getBoundingClientRect();
        const stand = plate.getBoundingClientRect();
        //  The clock, how many are left beside it, and my place under them.
        const row = [time, stand, leftMark.getBoundingClientRect()].filter(({ width }) => width > 0);
        const from = Math.min(...row.map((each) => each.left));
        const to = Math.max(...row.map((each) => each.right));
        if (time.width > 0) Object.assign(taken, { clockFoot: Math.max(...row.map((each) => each.bottom)) - page.top, clockLeft: (from + to) / 2 - page.left, clockHalf: (to - from) / 2 });
        taken.runTall = mineRun.offsetHeight || taken.runTall;
        taken.runHalf = mineRun.offsetWidth / 2 || taken.runHalf;
        readOtherBox();
        const round = map.getBoundingClientRect();
        if (round.width > 0) Object.assign(taken, { mapFoot: round.bottom - page.top, mapLeft: (round.left + round.right) / 2 - page.left, mapHalf: round.width / 2, mapWide: mapCanvas.clientWidth, unit: (parseFloat(getComputedStyle(root).fontSize) || 0) / rootFont });
        for (const mark of marks) mark.readBox();
        const given = getComputedStyle(root);
        Object.assign(taken, { insetLeft: parseFloat(given.getPropertyValue("--left")) || 0, insetRight: parseFloat(given.getPropertyValue("--right")) || 0, insetFoot: parseFloat(given.getPropertyValue("--under")) || 0 });
        readWords();
    });
    /** Where the words in the middle stand: also read as they stand, since they move with what is over them and keep their size. */
    function readWords() {
        const page = root.getBoundingClientRect();
        //  The letters: each line's own box is as wide as the place it has.
        const lines = [big, small].map((line) => {
            const letters = document.createRange();
            letters.selectNodeContents(line);
            return letters.getBoundingClientRect?.() ?? line.getBoundingClientRect();
        });
        const from = Math.min(...lines.map(({ left }) => left));
        const to = Math.max(...lines.map(({ right }) => right));
        Object.assign(taken, { wordsFoot: moment.getBoundingClientRect().bottom - page.top, wordsLeft: (from + to) / 2 - page.left, wordsHalf: (to - from) / 2 });
    }
    /** The other storm's mark: how large, and at the edge of the picture where, since its place there is the style's. */
    function readOtherBox() {
        taken.farHalf = other.offsetWidth / 2 || taken.farHalf;
        taken.farTall = other.offsetHeight || taken.farTall;
        taken.farLeft = other.offsetLeft + other.offsetWidth / 2;
        taken.farFoot = other.offsetTop + other.offsetHeight;
    }
    let edge = "";
    let isTouch = false;
    const rows: Row[] = [];
    const clock = make("chase-clock", root);
    //  In a match of the royale: whether I am in, and by how much.
    const plate = make("chase-plate", root);
    const plateChip = make("chase-plate-chip", plate);
    const plateWords = make("chase-plate-words", plate);
    const call = make("chase-call", root);
    const moment = make("chase-moment", root);
    const big = make("chase-big", moment);
    const small = make("chase-small", moment);
    const tags = make("chase-tags", root);
    const mineRun = make("chase-run", root);
    const mineRunPoints = make("chase-run-points", mineRun);
    const mineRunTimes = make("chase-run-times", mineRun);
    let runLeft = 0;
    let lastRank = 1;
    let wasAloft = false;
    let wasRank = 0;
    const foot = make("chase-foot", root);
    const state = make("chase-state", foot);
    const stateName = make("chase-state-name", state);
    const stateFar = make("chase-state-far", state);
    //  Up in the wind: the one thing a driver can do there.
    const way = make("chase-way", root);
    const wayKey = make("chase-key", way);
    make("chase-way-word", way).textContent = "Hold to break free";
    //  Turned away from the storm: which way it stands.
    const find = make("chase-find", root);
    make("chase-find-way", find);
    make("chase-find-funnel", find);
    const ownWords = make("chase-far-words", find);
    make("chase-far-name", ownWords).textContent = "Yours";
    const ownFar = make("chase-far-metres", ownWords);
    let lostFor = 0;
    //  The storm I am not on: over it while it is in the picture, and at the edge toward it while it is not.
    const other = make("chase-find chase-far", root);
    make("chase-find-way", other);
    make("chase-find-funnel", other);
    const otherWords = make("chase-far-words", other);
    const otherName = make("chase-far-name", otherWords);
    const otherFar = make("chase-far-metres", otherWords);
    /** Where it stands across the picture and up it, in page pixels: it glides where something comes in its way. */
    const otherAt = { x: Number.NaN, y: 0 };
    /** Seconds since the last step. */
    let passed = 0;
    //  In a match: every storm, in a corner and at the edge toward it.
    const map = make("chase-map", root);
    const mapCanvas = make("chase-map-round", map, "canvas") as HTMLCanvasElement;
    //  Its own element, so it stands while the map gives way to a large card.
    const leftMark = make("chase-left", root);
    const leftCount = make("chase-left-count", leftMark, "b");
    const leftWords = make("chase-left-words", leftMark, "span");
    const drawMap = makeRoundMap(mapCanvas);
    const mapShifts: Shifts = { seconds: 0, bySeat: new Map() };
    const marks = Array.from({ length: royale.storms[0]! }, () => makeFlag(root));
    const boardHead = makeBoardHead(board);
    const line = make("chase-line", foot);
    make("chase-line-lift", line).style.width = `${(liftRadius / lineReach) * 100}%`;
    //  What a second there is worth, on the line itself.
    let from = liftRadius;
    for (const { within, times } of [...paceSteps, { within: lineReach, times: 1 }]) {
        const zone = make("chase-line-zone", line);
        zone.dataset["times"] = String(times);
        zone.style.left = `${(from / lineReach) * 100}%`;
        zone.style.width = `${((within - from) / lineReach) * 100}%`;
        make("chase-line-times", zone).textContent = `×${times}`;
        from = within;
    }
    make("chase-line-funnel", line);
    //  In a match it is my storm's mark, the same as everywhere.
    const lineMark = make("chase-line-mark", line);
    lineMark.innerHTML = funnelMark;
    const gap = make("chase-line-gap", line);
    const tools = make("chase-tools", foot);
    const makeTool = (key: string, label: string) => {
        const tool = make("chase-tool", tools);
        make("chase-key", tool).textContent = key;
        const body = make("chase-tool-body", tool);
        make("chase-tool-label", body).textContent = label;
        const bar = make("chase-tool-bar", body);
        return { tool, fill: make("chase-tool-fill", bar) };
    };
    /** What I have used in the matches of this page: its key need not be told again. */
    const used = { slam: false, slide: false, boost: false };
    //  For whoever has not driven yet in this round.
    const driveTool = makeTool("WASD or arrows", "Drive");
    const driveKey = driveTool.tool.querySelector<HTMLElement>(".chase-key")!;
    let hasDriven = false;
    /** Metres I have driven myself in the matches of this page. */
    let drivenFar = 0;
    const slamTool = makeTool("Q  E", "Slam");
    const slideTool = makeTool("Space", "Slide");
    for (const { tool, fill } of [driveTool, slideTool]) {
        setClass(tool, "is-ready", true);
        fill.parentElement?.remove();
    }
    const boostTool = makeTool("Shift", "Boost");
    for (const each of [root, board, foot, clock, leftMark, plate, mineRun, other, moment, big, map, ...marks.map((mark) => mark.root)]) places.observe(each);
    const pips = new Map<unknown, Pip>();
    const tagOf = new Map<unknown, Tag>();
    //  How wide each name came out, for the room it needs. Measured as it changes, never in a frame.
    const tagWides = new WeakMap<Element, Tag>();
    const wides = new ResizeObserver((entries) => {
        for (const { target, borderBoxSize } of entries) {
            const tag = tagWides.get(target);
            const wide = borderBoxSize[0]?.inlineSize ?? 0;
            if (tag && wide > 0) tag.wide = wide;
        }
    });
    const over = make("chase-over", root);
    const overHead = make("chase-over-head", over);
    const overBoard = make("chase-over-board", over);
    //  A long name takes room from the bars, all of them alike.
    const overNames = new ResizeObserver(() => {
        const letters = document.createRange();
        let widest = 0;
        for (const name of overBoard.querySelectorAll(".chase-over-name")) {
            letters.selectNodeContents(name);
            widest = Math.max(widest, letters.getBoundingClientRect().width);
        }
        overBoard.style.setProperty("--widest", `${Math.ceil(widest)}px`);
    });
    const placed: { left: number; top: number; tall: number; half: number; isRun?: boolean }[] = [];
    let momentUntil = 0;
    /** When the place of the words was last read. */
    let wordsAt = 0;
    /** Where the words of the last call stand on the page. */
    const words = { left: 0, right: 0, top: 0, foot: 0 };
    let lastLeader = -1;
    let lastOn = 0;
    /** When I last was the closest to my storm. */
    let ledAt = -Infinity;
    /** Whether this page has told of the two that became one, whether I led one of them, and until when that stands. */
    let hasToldJoin = false;
    let hasLed = false;
    let joinUntil = 0;
    let overFor = -1;
    /** The match of the royale as this picture has it, and as the last one had it. */
    let match: Match | undefined;
    let wasMatch: MatchView | undefined;
    /** The storm that is no more my own and that I am at, or -1, and whether this page has told of it. */
    let alien = -1;
    let isAlienTold = false;
    let alienUntil = 0;
    /** Whether I am at my own storm, with no mark of it. */
    let isAt = false;
    /** Seconds I have been out of the reach of any points. */
    let outFor = 0;
    /** Until when the bar tells who scores: once in a match. */
    let scoreUntil = 0;
    /** No hit's word stands until then. */
    let newsUntil = 0;
    /** The game second this page came into a round under way. */
    let cameAt = -Infinity;
    /** Whether the round's last seconds are counted out. */
    let isEnding = false;

    const nameOf = (seat: number) => {
        const car = shown.cars.find((each) => each.seat === seat);
        return car?.isMine ? "You" : (car?.name ?? "Someone");
    };
    /** Whether the picture follows another driver, since I am out: every mark is theirs then. */
    const isWatching = () => !!shown.mine && !shown.mine.isMine;
    const paintOf = (seat: number) =>
        readPaint(shown.cars.find((each) => each.seat === seat)?.paint ?? 0);
    const strong = (seat: number, isObject = false) => {
        const name = nameOf(seat);
        const text = name === "You" && isObject ? "you" : name;
        const made = document.createElement("b");
        made.className = "chase-name";
        made.style.color = paintOf(seat);
        made.textContent = text;
        return made;
    };
    const say = (parts: (Node | string)[], line2: string, seconds: number, tone: string) => {
        big.replaceChildren();
        for (const part of parts) if (typeof part === "string") make("", big, "span").textContent = part; else big.append(part);
        setText(small, line2);
        moment.dataset["tone"] = tone;
        moment.classList.remove("is-in");
        //  Laid out here once, so the call's own motion starts again: its words are measured with it.
        const page = root.getBoundingClientRect();
        const boxes = [...big.children].map((part) => part.getBoundingClientRect());
        words.left = Math.min(...boxes.map((box) => box.left)) - page.left;
        words.right = Math.max(...boxes.map((box) => box.right)) - page.left;
        words.top = Math.min(...boxes.map((box) => box.top)) - page.top;
        //  In a match its second line too: a truck beside mine in the count has its name there.
        words.foot = Math.max(...boxes.map((box) => box.bottom), ...(match && line2 ? [small.getBoundingClientRect().bottom] : [])) - page.top;
        moment.classList.add("is-in");
        momentUntil = shown.clock + seconds;
    };
    /** Where the call stands, in page pixels. */
    const callBox = { left: 0, half: 0, top: 0, foot: 0 };
    /** Each word lands as its sound does: once, when it changes. */
    let called = "";
    /** While the page of who is out or who won stands, the words in the middle are hidden. */
    const isHushed = () => "moment" in document.documentElement.dataset;
    /** Whether a call can be seen in a match: the count before a later round is hidden. */
    const hasCall = () => !!match && !isHushed() && called !== "" && !(root.classList.contains("is-later") && call.dataset["tone"] === CallTone.Count);
    /** Whether the loading screen was up at the last step, and the seconds that
     *  were left as it went from a storm under way. */
    let wasCovered = true;
    let came = Infinity;
    const stepCame = (left: number) => {
        const { covered } = useLoading.getState();
        if (wasCovered && !covered && shown.phase === RoundPhase.Storm && shown.stormClock > 3) cameAt = shown.clock;
        if (wasCovered && !covered) came = shown.phase === RoundPhase.Storm && shown.stormClock > 3 ? left : Infinity;
        else if (shown.phase !== RoundPhase.Storm) came = Infinity;
        wasCovered = covered;
    };
    const stepCall = (now: Call | undefined, left: number) => {
        //  That one tells the time as it stands, and is one call all the while.
        const word = !now ? "" : now.tone === CallTone.Joined ? now.tone : `${now.tone} ${now.words}`;
        if (now?.tone === CallTone.Joined) setText(call, now.words);
        if (word === called) return;
        called = word;
        setClass(call, "is-in", !!now);
        if (!now) return;
        setText(call, now.words);
        setData(call, "tone", now.tone);
        call.classList.remove("is-new");
        void call.offsetWidth;
        if (match) {
            //  Laid out here anyway: no storm's mark lies on it.
            const letters = document.createRange();
            letters.selectNodeContents(call);
            const page = root.getBoundingClientRect(), box = letters.getBoundingClientRect?.() ?? page;
            //  The digits of a count are not all as wide.
            Object.assign(callBox, { left: (box.left + box.right) / 2 - page.left, half: Math.max(box.width / 2, now.tone === CallTone.Count ? box.height * 0.36 : 0), top: box.top - page.top, foot: box.bottom - page.top });
        }
        call.classList.add("is-new");
        emit({ kind: ChaseEvent.Called, seat: -1, by: -1, tone: now.tone, left });
    };
    const stop = hear((note: ChaseNote) => {
        const mine = shown.mine?.seat ?? -2;
        //  Nothing hits who is out, nor who only watches.
        if (match && (isWatching() || match.view.mine?.isOut)) return;
        if (shown.clock < newsUntil && newsUntil <= shown.clock + newsStands) return;
        //  Nor does anything take the eye off the last seconds of a round, and in the pause after it nobody scores.
        if (match && (match.view.stage !== Stage.Round || match.view.left <= lastSeconds)) return;
        if (note.kind === ChaseEvent.Slammed) {
            if (note.seat === mine) say([strong(note.by), " slammed you"], "", 1.3, "bad");
            else if (note.by === mine) say(["You slammed ", strong(note.seat, true)], "", 1.2, "good");
        } else if (note.kind === ChaseEvent.Clashed) {
            if (note.seat === mine) say(["You flipped ", strong(note.by, true)], "", 1.5, "good");
            else if (note.by === mine) say([strong(note.seat), " flipped you"], "", 1.5, "bad");
        } else if (note.kind === ChaseEvent.Lifted) {
            const isPut = note.by >= 0 && note.by !== note.seat;
            if (note.seat === mine)
                say(isPut ? [strong(note.by), " put you in"] : ["Too close"], "", 1.9, "bad");
            else if (isPut && note.by === mine) say(["You put ", strong(note.seat, true), " in"], "", 1.7, "good");
        }
    });

    /** The board's order by the points it shows. Equal rows stay as they were. */
    const held: number[] = [];
    const ordered: ShownCar[] = [];
    function stepOrder() {
        ordered.length = 0;
        for (const seat of held) {
            const car = shown.cars.find((each) => each.seat === seat);
            if (car) ordered.push(car);
        }
        if (ordered.length < shown.cars.length) ordered.push(...shown.cars.filter((car) => !held.includes(car.seat)).sort((a, b) => b.points - a.points || a.seat - b.seat));
        for (let index = ordered.length - 1; index > 0; index--) {
            const car = ordered[index] as ShownCar;
            const above = ordered[index - 1] as ShownCar;
            //  Two that both score would trade places at every picture.
            if (Math.floor(car.points) <= Math.floor(above.points) + (car.share > 0 && above.share > 0 ? 12 : 0)) continue;
            ordered[index] = above;
            ordered[index - 1] = car;
        }
        held.length = 0;
        for (const car of ordered) held.push(car.seat);
        return ordered;
    }

    /** The line on the board: whoever stands over it goes on. */
    const cut = make("chase-cut", board);
    function stepCut() {
        //  In the final one wins.
        const goOn = !match || isLevel(match.view) ? 0 : match.view.isFinal ? 1 : match.view.goOn;
        //  Under the clock it is said what it means, once.
        setStyle(cut, "display", goOn > 0 ? "" : "none");
        if (goOn > 0) setStyle(cut, "order", String(goOn * 2 - 1));
        //  With no truck and nobody to watch, the eight on the board are not mine.
        if (match) boardHead.step(shown.mine ? readHead(match.view, isWatching()) : undefined, readPaint(shown.mine?.paint ?? 0));
    }

    function stepBoard() {
        stepCut();
        //  Until somebody has points it is a list of who is here, mine first, and no rank.
        const isList = !!match && isLevel(match.view);
        const goOn = !match || isList ? 0 : match.view.goOn;
        //  In the first steps of a match's count its trucks still come: a list that grows says less than none.
        const isComing = match?.view.stage === Stage.Count && shown.cars.length < readTrucks();
        const told = isComing ? [] : match?.view.board.filter(({ seat }) => shown.cars.some((car) => car.seat === seat));
        const order = told ? told.map(({ seat }) => shown.cars.find((car) => car.seat === seat)!) : stepOrder();
        if (isList) order.sort((a, b) => Number(b === shown.mine) - Number(a === shown.mine));
        while (rows.length < order.length) {
            const row = make("chase-row", board);
            const fill = make("chase-row-fill", row);
            const chip = make("chase-chip", row);
            const place = make("chase-row-place", row);
            const name = make("chase-row-name", row);
            makeMark(row);
            const rate = make("chase-row-rate", row);
            rows.push({ root: row, fill, chip, place, name, rate, time: make("chase-row-time", row) });
        }
        rows.forEach((row, index) => {
            const car = order[index];
            //  Everybody, or the first eight and me. My row is lit whole, so I
            //  find it at once. The closest car's carries a small funnel.
            //  With two storms each has its own, and the one of the storm I am not on is quieter.
            const isScoring = !!car && shown.leaders.includes(car.seat);
            const isListed = car && (!!match || index < boardRows || car.isMine);
            //  Its place is the match's own, as under the clock, also while this page still waits for a truck before it.
            const at = match && car && !isList ? match.view.board.findIndex(({ seat }) => seat === car.seat) : index;
            setStyle(row.root, "order", String(at * 2));
            setStyle(row.root, "display", isListed ? "" : "none");
            if (!car) return;
            if (match) setText(row.place, isList ? "" : String(at + 1));
            setClass(row.root, "is-mine", car.isMine || (!!match && car === shown.mine));
            //  Out once the cut says so: while the round runs the line alone tells who would be.
            setClass(row.root, "is-gone", goOn > 0 && at >= goOn && match?.view.stage === Stage.Cut);
            //  In a match three score at each storm, so no row is marked alone.
            setClass(row.root, "is-lead", isScoring && !match);
            setClass(row.root, "is-friend", match?.friends?.has(car.seat) === true);
            setClass(row.root, "is-elsewhere", isScoring && car.seat !== shown.leader);
            setClass(row.root, "is-speaking", speaking.has(car.entity));
            const paint = readPaint(car.paint);
            setStyle(row.chip, "background", paint);
            setStyle(row.fill, "background", paint);
            setClass(row.root, "is-pale", isPale(paint));
            setText(row.name, car.isMine ? "You" : car.name);
            //  In a match the points of the same second as the places.
            setText(row.time, String(Math.floor(told?.[index]?.points ?? car.points)));
        });
    }

    function stepLine(leader: ShownCar | undefined) {
        for (const car of shown.cars) {
            let pip = pips.get(car.entity);
            const isHere = car.storm === shown.on && (car.isMine || !match?.out.has(car.seat));
            if (!pip) {
                if (!isHere) continue;
                const pipRoot = make("chase-pip", line);
                pip = { root: pipRoot, label: make("chase-pip-label", pipRoot) };
                pips.set(car.entity, pip);
            }
            setStyle(pip.root, "display", isHere ? "" : "none");
            if (!isHere) continue;
            setClass(pip.root, "is-mine", car.isMine);
            setClass(pip.root, "is-lead", car === leader);
            //  Up in the wind, or just hit: it cannot score, however near it is.
            setClass(pip.root, "is-up", car.mode === CarMode.Lifted || (car.shovedAge >= 0 && car.shovedAge < hitLoses));
            setStyle(pip.root, "--paint", readPaint(car.paint));
            //  The lead takes a second to change hands: until it has, a car a
            //  hair nearer stands level with the closest and not before it.
            const far = leader && car !== leader && car.mode !== CarMode.Lifted ? Math.max(car.distance, leader.distance + 0.8) : car.distance;
            setStyle(pip.root, "left", `${(Math.min(1, far / lineReach) * 100).toFixed(2)}%`);
            if (!car.isMine) continue;
            //  Past the line's end my marker waits there. The way to go is my pin's to tell.
            const isFar = !!match && car.mode !== CarMode.Lifted && car.distance > lineReach;
            setClass(pip.root, "is-far", isFar);
            setClass(pip.root, "is-pale", isPale(readPaint(car.paint)));
        }
        for (const [entity, pip] of pips)
            if (!shown.cars.some((car) => car.entity === entity)) {
                pip.root.remove();
                pips.delete(entity);
            }
        const mine = shown.mine;
        if (mine && leader && leader !== mine && mine.mode !== CarMode.Lifted) {
            const from = Math.min(1, leader.distance / lineReach);
            const to = Math.min(1, mine.distance / lineReach);
            setStyle(gap, "left", `${(from * 100).toFixed(2)}%`);
            setStyle(gap, "width", `${(Math.max(0, to - from) * 100).toFixed(2)}%`);
            setStyle(gap, "opacity", "1");
        } else setStyle(gap, "opacity", "0");
    }

    /** The one car I am in a fight with: it threw me, it leans at me, or I
     *  threw it. While there is one, no other car carries a name. */
    function readFoe(nearestFirst: ShownCar[]) {
        const mine = shown.mine;
        if (!mine) return undefined;
        const by = mine.shovedAge >= 0 && mine.shovedAge < 2.2 ? nearestFirst.find((car) => !car.isMine && car.seat === mine.shovedBy) : undefined;
        return (
            by ??
            nearestFirst.find((car) => !car.isMine && isAimedAt(car, mine)) ??
            nearestFirst.find((car) => !car.isMine && car.shovedBy === mine.seat && car.shovedAge >= 0 && car.shovedAge < 1.2)
        );
    }

    /** In the lobby everybody has a name over their truck, no wider than their place, and mine says that it is me.
     *  @param most px from one name in a row to the next. */
    function showOnLine(tag: Tag, car: ShownCar, away: number, most: number) {
        const scale = Math.max(isTouch ? 1 : 0.85, Math.min(1.3, 11 / away));
        setStyle(tag.root, "display", place.z < 1 ? "" : "none");
        setStyle(tag.root, "transform", `translate(${(((place.x + 1) / 2) * size.width).toFixed(1)}px, ${(((1 - place.y) / 2) * size.height).toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(3)})`);
        setStyle(tag.root, "--paint", readPaint(car.paint));
        setStyle(tag.root, "--most", `${((most * 0.94) / scale).toFixed(0)}px`);
        setText(tag.name, car.isMine ? "You" : car.name);
        //  Where there is no room for the words the name is pale, and the start says whom it waits for.
        const isWaited = car.isLoading && !car.isMine;
        setText(tag.rest, isWaited && most > 150 ? "is loading" : "");
        setClass(tag.root, "is-waited", isWaited && most <= 150);
        setClass(tag.root, "is-lead", false);
        setClass(tag.root, "is-speaking", speaking.has(car.entity));
        setClass(tag.root, "is-winding", false);
    }

    const tagFor = (car: ShownCar): Tag => {
        const had = tagOf.get(car.entity);
        if (had) return had;
        const tagRoot = make("chase-tag", tags);
        makeMark(tagRoot);
        const line = make("chase-tag-name", tagRoot);
        const named: Named = { left: 0, top: 0, half: 0, tall: 0, far: 0, isAlways: false, isFree: false, wasOn: false, wasRaised: false, wasLeft: Number.NaN, pace: 0, stood: 0, waited: 0, shows: 0, raised: 0 };
        const tag: Tag = { root: tagRoot, name: make("chase-name", line, "span"), rest: make("chase-tag-rest", line, "span"), wide: 0, isShown: false, settledAt: shown.clock, cameAt: 0, x: Number.NaN, pace: 0, named, shows: 0, raised: 0 };
        tagOf.set(car.entity, tag);
        tagWides.set(line, tag);
        wides.observe(line, { box: "border-box" });
        return tag;
    };
    /** Takes away the names of trucks that are gone. */
    function dropTags() {
        for (const [entity, tag] of tagOf)
            if (!shown.cars.some((car) => car.entity === entity)) {
                wides.unobserve(tag.name.parentElement as Element);
                tag.root.remove();
                tagOf.delete(entity);
            }
    }

    const names: Named[] = [];
    const barred: NameBox[] = [];
    /** The names in a match, by one rule (truckNames.ts): who is near, and always my friends and whoever I watch. */
    function stepNames(camera: PerspectiveCamera, { view, out, friends }: Match) {
        const { width, height } = size;
        const { mine } = shown;
        const lines = isTouch ? Math.max(height, 410) : height;
        const scale = isTouch ? 1 : 0.9;
        const footTop = isTouch ? taken.footTop : height * (width < height ? 0.63 : 0.74);
        const footHalf = isTouch ? taken.footHalf : width * (width < height ? 0.45 : 0.25);
        const thumbsTop = isTouch ? height - hornTall - taken.insetFoot : height;
        //  Not on a storm's mark, on what just happened, on the clock or on the truck I look at.
        barred.length = 0;
        //  While the match fills only the wait's line is there (WaitLine.tsx).
        const unit = isTouch ? Math.max(7.3, Math.min(width / 100, height * 0.0178)) : Math.min(width * 0.019, height * 0.0178);
        if (view.isWarm) barred.push({ left: width / 2, top: unit * 6, tall: unit * 6, half: unit * 16 });
        else barred.push(...placed);
        if (!view.isWarm && shown.clock < momentUntil) barred.push({ left: (words.left + words.right) / 2, top: words.foot, tall: words.foot - words.top, half: (words.right - words.left) / 2 });
        if (!view.isWarm && taken.clockHalf > 0) barred.push({ left: taken.clockLeft, top: taken.clockFoot, tall: taken.clockFoot, half: taken.clockHalf });
        if (mine) {
            onScreen.copy(mine.position);
            const metre = height / (2 * onScreen.distanceTo(camera.position) * Math.tan((camera.fov * Math.PI) / 360));
            onScreen.project(camera);
            if (onScreen.z < 1) barred.push({ left: ((onScreen.x + 1) / 2) * width, top: ((1 - onScreen.y) / 2) * height, tall: 2.2 * metre, half: 1.2 * metre, isSoft: true });
        }
        names.length = 0;
        for (const car of shown.cars) {
            const tag = tagFor(car);
            const { named } = tag;
            place.copy(car.position);
            place.y += 2.7;
            place.project(camera);
            const isSpeaking = speaking.has(car.entity);
            named.half = (Math.max(lines * 0.12, tag.wide) / 2 + (isSpeaking ? lines * 0.037 : 0)) * scale;
            named.tall = lines * 0.045 * scale;
            //  Whole at the picture's edge too.
            named.left = Math.max(named.half, Math.min(width - named.half, ((place.x + 1) / 2) * width));
            named.top = ((1 - place.y) / 2) * height;
            named.far = mine ? car.position.distanceTo(mine.position) : Infinity;
            named.isAlways = car === mine || isSpeaking || friends?.has(car.seat) === true;
            const isUnder = named.top > footTop && Math.abs(named.left - width / 2) < footHalf;
            const isByThumb = named.top > thumbsTop && Math.abs(named.left - width / 2) > footHalf;
            named.isFree = !car.isMine && (car === mine || !out.has(car.seat)) && place.z < 1 && Math.abs(place.x) < 0.97 && named.top > named.tall && named.top < height * 0.9 && !isUnder && !isByThumb;
            if (place.z >= 1) tag.shows = 0;
            named.wasOn = tag.shows > 0;
            named.wasRaised = tag.raised > named.tall / 2;
            names.push(named);
        }
        layNames(names, barred, isTouch ? nameRule.mostByFinger : nameRule.most, passed, width);
        for (const car of shown.cars) {
            const tag = tagFor(car);
            const { named } = tag;
            const isNew = tag.shows === 0;
            tag.shows = named.shows > tag.shows ? Math.min(named.shows, tag.shows + passed / nameRule.comes) : Math.max(named.shows, tag.shows - passed / nameRule.goes);
            if (tag.shows === 0) {
                setStyle(tag.root, "display", "none");
                continue;
            }
            //  It glides over the other's name and down again, and stands there at once as it comes.
            if (named.shows > 0) tag.raised = isNew ? named.raised : tag.raised + (named.raised - tag.raised) * Math.min(1, passed * 24);
            setStyle(tag.root, "display", "");
            setStyle(tag.root, "opacity", tag.shows.toFixed(2));
            setStyle(tag.root, "transform", `translate(${named.left.toFixed(1)}px, ${(named.top - tag.raised).toFixed(1)}px) translate(-50%, -100%) scale(${scale})`);
            setStyle(tag.root, "--paint", readPaint(car.paint));
            setText(tag.name, car.name);
            setText(tag.rest, "");
            setClass(tag.root, "is-lead", false);
            setClass(tag.root, "is-friend", friends?.has(car.seat) === true);
            setClass(tag.root, "is-dim", !isPale(readPaint(car.paint)));
            setClass(tag.root, "is-speaking", speaking.has(car.entity));
            //  On a plate of its paint: that one comes for me now.
            setClass(tag.root, "is-winding", !!mine?.isMine && isAimedAt(car, mine));
        }
        dropTags();
    }

    function stepTags(camera: PerspectiveCamera, leader: ShownCar | undefined) {
        const { width, height } = size;
        let nearNamed = 0;
        //  Nearest first: a farther name gives way to a nearer one.
        //  The closest car's comes before it: it says whose ring that is. First
        //  of all is whoever speaks, for as long as they do.
        //  Whoever's name just came up keeps its place until it can be read.
        const isNew = ({ entity }: ShownCar) => {
            const tag = tagOf.get(entity);
            return tag !== undefined && tag.isShown && shown.clock - tag.cameAt < tagReads;
        };
        const order = [...shown.cars].sort(
            (a, b) =>
                Number(speaking.has(b.entity)) - Number(speaking.has(a.entity)) ||
                Number(isNew(b)) - Number(isNew(a)) ||
                Number(b === leader) - Number(a === leader) ||
                a.position.distanceToSquared(camera.position) -
                b.position.distanceToSquared(camera.position),
        );
        //  Up in the wind the names of the pack below are only clutter.
        const isUp = shown.mine !== undefined && shown.mine !== null && shown.mine.mode === CarMode.Lifted;
        const foe = readFoe(order);
        //  Who is about to hit me keeps its place, and the others give way.
        if (foe) order.unshift(...order.splice(order.indexOf(foe), 1));
        //  Where my own truck stands in the picture: no other name lies on it.
        const own = shown.mine;
        const ownAway = own ? own.position.distanceTo(camera.position) : 0;
        if (own) onScreen.copy(own.position).setY(own.position.y + 0.9).project(camera);
        const ownTall = own ? 1.5 / (ownAway * Math.tan((camera.fov * Math.PI) / 360)) : 0;
        //  The block at the foot, taller while the wind has the car.
        const isTall = width < height;
        const footTop = (isTouch ? 0.96 - (2 * taken.footTop) / height : isTall ? -0.26 : -0.48) + (isUp ? 0.28 : 0);
        const footWide = isTouch ? (2 * taken.footHalf) / width + 0.05 : isTall ? 0.9 : 0.5;
        const shape = readShape();
        const apart = shown.isLined ? readNamesApart(camera, shape) * width : 0;
        for (const car of order) {
            if (car.isMine && !shown.isLined) {
                const own = tagOf.get(car.entity);
                if (own) setStyle(own.root, "display", "none");
                continue;
            }
            const tag = tagFor(car);
            setStyle(tag.root, "opacity", "");
            place.copy(car.position);
            place.y += shown.isLined ? readNameHigh(shown.cars.length, shape, place.z) : 2.7;
            //  In the lobby over the middle of what shows of the truck, which is its near end.
            if (shown.isLined) place.z += 1.5;
            const away = place.distanceTo(camera.position);
            place.project(camera);
            if (shown.isLined) {
                showOnLine(tag, car, away, apart);
                continue;
            }
            const isSpeaking = speaking.has(car.entity);
            const isOn = place.z < 1 && Math.abs(place.x) < 0.97 && place.y > -0.62 && place.y < 0.97 && away < (isSpeaking ? speaksWithin : car === leader ? 130 : namedWithin);
            //  A phone's names are never smaller than its other words.
            const scale = Math.max(car === foe ? 1.4 : isTouch ? 1 : 0.62, Math.min(1.15, 17 / away + 0.42));
            const lines = isTouch ? Math.max(height, 410) : height;
            //  Room for the whole name, and for the mark beside it.
            const half = Math.max(lines * (car === leader ? 0.12 : 0.06), tag.wide / 2 + (isSpeaking ? lines * 0.037 : 0)) * scale;
            //  Whole at the screen's edge too.
            const left = Math.max(half, Math.min(width - half, ((place.x + 1) / 2) * width));
            const top = ((1 - place.y) / 2) * height;
            const tall = lines * 0.045 * scale;
            //  Never over the line that says what just happened, nor close by it.
            //  A tall screen has it beside the board, right of the middle.
            const isByWords = isTall && !isTouch ? place.y > 0.45 && Math.abs(place.x - 0.32) < 0.65 : place.y > 0.5 && Math.abs(place.x) < 0.42;
            const isOnWords = shown.clock < momentUntil && (isByWords || (left + half > words.left && left - half < words.right && top > words.top && top - tall < words.foot));
            //  Nor under a thumb.
            const isByThumb = isTouch && ((1 + place.y) / 2) * height < thumbsTall && Math.abs(place.x) > footWide;
            const isUnder = isOnWords || isByThumb || (place.y < footTop && Math.abs(place.x) < footWide);
            //  Nor over the contact itself.
            const blow = car.shovedBy === shown.mine?.seat ? car.blowAge : shown.mine?.shovedBy === car.seat ? shown.mine.blowAge : -1;
            const isOnMine =
                own !== undefined && own !== null && car !== foe && !isSpeaking && away > ownAway &&
                Math.abs(place.y - onScreen.y) < ownTall && Math.abs(place.x - onScreen.x) < (ownTall * 1.7 * height) / width;
            const isWanted =
                isOn &&
                !isUnder &&
                !isOnMine &&
                !(blow >= 0 && blow < 0.5) &&
                (isSpeaking || (foe ? car === foe : car === leader ||
                car.mode === CarMode.Lifted ||
                car.slamAge < slam.windUp + 0.15 ||
                (!isUp && nearNamed++ < 1)));
            //  A name that would lie on another is left out, never stacked
            //  into a tower over the cars. The one I just hit gives way only to
            //  the board, which is placed first.
            const room = tag.isShown ? half : half * tagApart;
            const isClear = !placed.some((other, at) => (car !== foe || at === 0) && Math.abs(other.left - left) < other.half + room && top > other.top - other.tall && top - tall < other.top);
            //  One that is out of the picture before anybody read it never comes up.
            if (passed > 0 && !Number.isNaN(tag.x)) tag.pace += ((place.x - tag.x) / passed - tag.pace) * Math.min(1, passed * 10);
            tag.x = place.x;
            const stays = Math.abs(place.x + tag.pace * (tagWaits + tagReads)) < 0.97;
            const isDue = isWanted && isClear && (tag.isShown || car === foe || isSpeaking || stays);
            if (isDue === tag.isShown || tag.settledAt > shown.clock) tag.settledAt = shown.clock;
            //  Out of the picture it goes at once, and so it does at a contact.
            //  And under a name already drawn: two never print over each other.
            const isGone = !isOn || !isClear || isOnWords || (blow >= 0 && blow < 0.5);
            //  Once up it stays long enough to be read.
            if (isGone || shown.clock - tag.settledAt > (tag.isShown ? tagReads : tagWaits)) {
                if (!tag.isShown) tag.cameAt = shown.clock;
                tag.isShown = isDue && !isGone;
                tag.settledAt = shown.clock;
            }
            if (!tag.isShown) {
                setStyle(tag.root, "display", "none");
                continue;
            }
            placed.push({ left, top, tall, half });
            setStyle(tag.root, "display", "");
            setStyle(tag.root, "transform", `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(3)})`);
            setStyle(tag.root, "--paint", readPaint(car.paint));
            setText(tag.name, car.name);
            setText(tag.rest, car === leader && car !== foe ? " is closest" : "");
            setClass(tag.root, "is-lead", car === leader);
            setClass(tag.root, "is-dim", false);
            setClass(tag.root, "is-friend", false);
            setClass(tag.root, "is-speaking", isSpeaking);
            setClass(tag.root, "is-winding", car === foe || car.slamAge < slam.windUp + 0.15);
        }
        dropTags();
    }

    /** My own points, running over my own car while it is paid, with its
     *  place: larger and brighter from the third to the closest. */
    function stepMine(camera: PerspectiveCamera, isMine: boolean) {
        const mine = shown.mine;
        const isPaid = isMine || (!!mine && mine.share > 0);
        if (isPaid && shown.phase === RoundPhase.Storm) runLeft = runLinger;
        else runLeft = Math.max(0, runLeft - passed);
        const isOn = !!mine && runLeft > 0 && mine.run >= 1 && mine.mode !== CarMode.Lifted;
        placed.length = 0;
        //  No name lies on the board.
        const isTall = size.width < size.height;
        const unit = isTall ? size.width * 0.019 : Math.min(size.width / 100, size.height * 0.0178);
        const head = isTall ? size.height * (isTouch ? 0.09 : 0.13) : unit * 6.4;
        if (isTouch && !match) placed.push({ left: taken.boardLeft, top: taken.boardFoot, tall: taken.boardFoot, half: taken.boardHalf });
        else if (match) placed.push({ left: taken.boardLeft, top: taken.boardFoot, tall: taken.boardFoot, half: taken.boardHalf }, { left: taken.mapLeft, top: taken.mapFoot, tall: taken.mapFoot, half: taken.mapHalf });
        else placed.push({ left: unit * 10, top: head + unit * rows.length * 2.4, tall: head + unit * rows.length * 2.4, half: unit * 8.2 });
        //  Nor on a count or a call.
        if (hasCall()) placed.push({ left: callBox.left, top: callBox.foot, tall: callBox.foot - callBox.top, half: callBox.half });
        setStyle(mineRun, "display", isOn ? "" : "none");
        if (!isOn || !mine) return;
        place.copy(mine.position);
        //  Clear of the instrument on the roof.
        place.y += 4.5;
        place.project(camera);
        const gone = 1 - runLeft / runLinger;
        const isSaid = shown.clock < momentUntil + 0.5;
        let left = ((place.x + 1) / 2) * size.width;
        let top = ((1 - place.y) / 2 - gone * 0.06) * size.height;
        if (isTall) {
            //  Under the clock and that line, beside the board where they
            //  would meet, and whole at the edge while it lands (--pop).
            top = Math.max(top, head + unit * ((isEnding ? 16 : 10.5) + (isSaid ? 6 : 0)));
            const half = mineRun.offsetWidth * 0.65 + unit;
            const board = placed[0];
            if (board && top - unit * 5 < board.top) left = Math.max(left, board.left + board.half + half);
            left = Math.min(left, size.width - half);
        }
        //  Under the clock and that line, never on them.
        //  On a low screen the words are held at 12 px, and a share of its height is too little.
        else top = Math.max(top, (isSaid ? 0.36 : isEnding ? 0.33 : 0.2) * size.height, taken.clockFoot + taken.runTall + 2);
        //  A match tells two lines there, and measures them.
        if (match && isSaid) top = Math.max(top, taken.wordsFoot + taken.runTall + unit);
        if (match) {
            left = clearRun(
                { left, foot: top, tall: taken.runTall, half: taken.runHalf * 1.3 + unit },
                {
                    board: { left: taken.boardLeft, half: taken.boardHalf, foot: taken.boardFoot },
                    //  Under the map of a phone on its side are its buttons.
                    map: { left: taken.mapLeft, half: taken.mapHalf, foot: isTouch && !isTall ? size.height : taken.mapFoot },
                },
                size.width,
            );
        }
        //  Rivals' names give way to it.
        placed.push({ left, top, tall: size.height * 0.1, half: size.height * 0.12, isRun: true });
        setStyle(mineRun, "transform", `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) translate(-50%, -100%)`);
        //  In the second of a hit the two cars have the picture to themselves.
        const sinceHit = Math.min(...shown.cars.map((car) => (car.shovedAge >= 0 && (car === mine || car.shovedBy === mine.seat) ? car.shovedAge : 9)));
        //  The start's word and the time left stand alone too.
        const isCalled = called !== "" && call.dataset["tone"] !== CallTone.Last;
        setStyle(mineRun, "opacity", isCalled ? "0" : ((1 - gone * gone) * Math.max(0, Math.min(1, (sinceHit - 1.2) * 4))).toFixed(2));
        setStyle(mineRun, "--paint", readPaint(mine.paint));
        setText(mineRunPoints, `+${Math.floor(mine.run)}`);
        const rank = isMine ? 1 : mine.share >= 0.5 ? 2 : mine.share > 0 ? 3 : lastRank;
        lastRank = rank;
        const times = readPaceStep(mine.distance);
        //  A place alone would be read as the one in the match.
        setText(mineRunTimes, match ? rankOf(rank - 1) : rank === 1 ? "Closest" : rank === 2 ? "2nd" : "3rd");
        setData(mineRun, "times", rank === 1 ? String(times) : "place");
        setData(mineRun, "rank", String(rank));
    }

    const tellMetres = (far: number) => `${far >= 100 ? Math.round(far / 10) * 10 : Math.round(far)} m`;

    function stepFind(camera: PerspectiveCamera) {
        place.set(shown.storm.x, 12, shown.storm.z).applyMatrix4(camera.matrixWorldInverse);
        const wide = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
        const isLost = place.z > -1 || Math.abs(place.x) - 14 > -place.z * wide;
        lostFor = isLost && !match && shown.phase === RoundPhase.Storm && shown.mine?.mode !== CarMode.Lifted ? lostFor + passed : 0;
        setClass(find, "is-in", lostFor > 0.5);
        if (isLost) setData(find, "side", place.x < 0 ? "left" : "right");
        //  With another in the picture it says which one this is.
        const isTwo = !match && readOther(shown.mine).index >= 0;
        setClass(find, "is-told", isTwo);
        if (isTwo && shown.mine) setText(ownFar, tellMetres(shown.mine.distance));
    }

    /** The nearest of the storms I am not on, down or coming, or -1. */
    function readOther(mine: ShownCar | undefined) {
        let nearest = -1;
        let least = Infinity;
        for (const [index, { x, z, share }] of shown.news.storms.entries()) {
            if (index === shown.on || share === 0 || !mine || shown.news.joinedAge !== null && index > 0 && share < 1) continue;
            const far = Math.hypot(x - mine.position.x, z - mine.position.z);
            if (far < least) [nearest, least] = [index, far];
        }
        return { index: nearest, far: least };
    }

    /** Where a storm's mark lies on nothing else. */
    function clearOther(camera: PerspectiveCamera, left: number, top: number, box = { half: taken.farHalf, tall: taken.farTall }) {
        const half = box.half + 8;
        //  Over my own storm it would be read as that one's.
        const { x, z } = shown.storm;
        place.set(x, 46, z).applyMatrix4(camera.matrixWorldInverse);
        const away = -place.z;
        place.applyMatrix4(camera.projectionMatrix);
        const own = away > 1 && !match ? [{ left: ((place.x + 1) / 2) * size.width, half: (funnelHalf / away) * camera.projectionMatrix.elements[5]! * (size.height / 2), top: 0, foot: size.height }] : [];
        const hard = [
            //  With room for a flag's arrow beside it.
            { left: taken.boardLeft, half: taken.boardHalf + (match ? taken.unit * 2 : 0), top: 0, foot: taken.boardFoot },
            { left: taken.clockLeft, half: taken.clockHalf, top: 0, foot: taken.clockFoot },
            ...(hasCall() ? [callBox] : []),
            ...(shown.clock < momentUntil && !(match && isHushed()) ? [{ left: taken.wordsLeft, half: taken.wordsHalf, top: 0, foot: taken.wordsFoot }] : []),
            ...(match && isTouch ? [readThumbs(taken.insetLeft) / 2, size.width - readThumbs(taken.insetRight) / 2].map((middle, side) => ({ left: middle, half: readThumbs(side ? taken.insetRight : taken.insetLeft) / 2, top: size.height - hornTall - taken.insetFoot, foot: size.height + box.tall })) : []),
            ...(match ? [{ left: taken.mapLeft, half: taken.mapHalf, top: 0, foot: taken.mapFoot + taken.unit * 1.5 }] : []),
            //  A mark close beside a run's words is read as one line with them.
            ...placed.slice(1).map((run) => ({ left: run.left, half: Math.max(run.half, taken.runHalf + (match && run.isRun ? taken.unit * 6 : 0)), top: run.top - run.tall, foot: run.top })),
        ].filter((block) => block.half > 0);
        return clearMark({ left, top, half, tall: box.tall, width: size.width }, hard, own);
    }

    function stepOther(camera: PerspectiveCamera) {
        const { index, far } = readOther(shown.mine);
        const storm = shown.news.storms[index];
        //  At the height where the funnel is narrow and stands clear of the trees.
        if (storm) place.set(storm.x, 46, storm.z).applyMatrix4(camera.matrixWorldInverse);
        const isBehind = place.z > -1;
        const side = place.x < 0 ? "left" : "right";
        if (storm) place.applyMatrix4(camera.projectionMatrix);
        const isAside = isBehind || Math.abs(place.x) > 0.9;
        const isOn = !!storm && shown.phase === RoundPhase.Storm && !match;
        setClass(other, "is-in", isOn);
        if (!isOn) {
            otherAt.x = Number.NaN;
            return;
        }
        const isComing = storm.age < 0;
        setClass(other, "is-coming", isComing);
        const leader = shown.cars.find((car) => car.seat === shown.leaders[index]);
        setText(otherName, isComing ? "" : leader ? leader.name : shown.cars.some((car) => car.storm === index) ? "" : "Nobody there");
        setStyle(otherName, "--paint", leader && !isComing ? readPaint(leader.paint) : "transparent");
        setText(otherFar, tellMetres(far));
        if (isAside) {
            const isSecond = find.classList.contains("is-in") && find.dataset["side"] === side;
            setData(other, "side", side);
            setClass(other, "is-second", isSecond);
            setStyle(other, "transform", "none");
            otherAt.x = Number.NaN;
            //  Read once as it comes there, and again when its words change its size.
            if (edge !== (edge = `${side}${isSecond}`)) readOtherBox();
            placed.push({ left: taken.farLeft, top: taken.farFoot, tall: taken.farTall, half: taken.farHalf });
            return;
        }
        edge = "";
        setData(other, "side", "in");
        const wide = ((place.x + 1) / 2) * size.width;
        const high = Math.max(taken.clockFoot + taken.farTall * 1.2, Math.min(size.height * 0.46, ((1 - place.y) / 2) * size.height));
        const { left, top } = clearOther(camera, wide, high);
        //  It goes with its storm at once, and to the side of something in its way by and by.
        const off = left - wide;
        if (Number.isNaN(otherAt.x)) Object.assign(otherAt, { x: off, y: top });
        const ease = 1 - Math.exp(-passed * 9);
        otherAt.x += (off - otherAt.x) * ease;
        otherAt.y += (top - otherAt.y) * ease;
        const x = Math.max(taken.farHalf, Math.min(size.width - taken.farHalf, wide + otherAt.x));
        setStyle(other, "transform", `translate(${x.toFixed(1)}px, ${otherAt.y.toFixed(1)}px) translate(-50%, -100%)`);
        placed.push({ left: x, top: otherAt.y, tall: taken.farTall, half: taken.farHalf });
    }

    /** As two storms become one: who of the two that led has it now. */
    function stepJoin(leader: ShownCar | undefined) {
        const { joinedAge } = shown.news;
        const readWords = () => (!leader ? "" : leader.isMine ? (hasLed ? "You kept the lead" : "You are closest") : `${leader.name} ${hasLed ? "took the lead" : "is closest"}`);
        if (joinedAge === null) hasToldJoin = false;
        //  The room pays one three again, and its word of that is here.
        else if (!hasToldJoin && joinedAge > 0.35) {
            hasToldJoin = true;
            if (joinedAge > 2 || shown.phase !== RoundPhase.Storm) return;
            hasLed = shown.clock - ledAt < joinedAge + 0.5;
            say(["One tornado"], readWords(), 2.4, leader?.isMine ? "good" : hasLed ? "bad" : "");
            joinUntil = momentUntil;
        }
        //  Everybody fights for it now: it never names one who has lost it again.
        else if (joinUntil === momentUntil && shown.clock < joinUntil) setText(small, readWords());
    }

    /** Under the clock at every second of a match: whether I am in, and by how much. */
    function stepPlate(up: readonly (Marked | undefined)[]) {
        if (!match || match.view.isWarm) return;
        const { chip, plate: state, words } = readPlate(match.view, outFor > farFor);
        setData(plate, "state", state);
        //  Its room stays while there is no place to tell, so the words under it do not move.
        setStyle(plateChip, "visibility", state === Plate.None ? "hidden" : "");
        setText(plateChip, chip || "\u00a0");
        setText(plateWords, words);
        //  All through the count, and the same word for as long as it is.
        if (match.view.stage === Stage.Count && match.view.mine && !match.view.mine.isOut) {
            if (moment.dataset["tone"] !== "start" || !moment.classList.contains("is-in")) say([says.start.big], says.start.small, 0.5, "start");
            scoreUntil = 0;
            momentUntil = newsUntil = shown.clock + 0.5;
        }
        //  The go stands alone where they stood.
        else if (moment.dataset["tone"] === "start" && momentUntil > shown.clock) momentUntil = newsUntil = 0;
        const news = readNews(wasMatch, match.view);
        if (match.view.stage === Stage.Cut && wasMatch && wasMatch.stage !== Stage.Cut && match.view.mine && !wasMatch.mine?.isOut) emit({ kind: ChaseEvent.Called, seat: -1, by: -1, tone: CallTone.Left });
        wasMatch = { ...match.view };
        const isAt = match.view.stage === Stage.Round ? readAlien(up, readMine(), alien) : -1;
        if (isAt !== alien) isAlienTold = false;
        alien = isAt;
        //  A call in the middle and the round's own words come first.
        if (alien >= 0 && !isAlienTold && shown.mine && !news && !hasCall() && shown.clock >= newsUntil) {
            isAlienTold = true;
            say([says.alien.big], says.alien.small, newsStands, "bad");
            alienUntil = momentUntil;
        }
        if (!news) return;
        say([news.big], news.small, newsStands, news.tone);
        newsUntil = momentUntil;
    }

    /** The storms of the match that stand now, each at its place in the list. */
    const readUp = () => {
        const { mine } = shown;
        return shown.storms.map((storm): Marked | undefined => (storm.isUp && mine ? { x: storm.x, z: storm.z, far: Math.hypot(storm.x - mine.position.x, storm.z - mine.position.z) } : undefined));
    };
    /** Which of them pays me, or -1. */
    const readMine = () => (!match || match.view.mine?.isOut ? -1 : readOwn(match.view.storms, match.view.tornado?.storm ?? -1, (index) => !!shown.storms[index]?.isUp));
    /** The side each mark stood on at the last picture. */
    let sides: (Side | undefined)[] = [];
    /** On which side of each storm its words stand: it changes only where the storm is well past the middle. */
    const besides = marks.map(() => 1);
    /** How far from its storm the words of each stand now, in page pixels: they go with the storm at once, and round what is in their way by and by. */
    const offs = marks.map(() => ({ x: Number.NaN, y: 0 }));
    /** My pin at the last picture: where its point was, what is left of the way there from where it stood before, and how high it may be. */
    const pin = { index: -1, side: Side.In, isAside: false, x: Number.NaN, y: 0, offX: 0, offY: 0, floor: Number.NaN };
    /** Whether words stand in the middle, which every mark is under. */
    const hasWords = () => !isHushed() && shown.clock < momentUntil && moment.classList.contains("is-in");
    /** The same, and while they fade: a mark that goes up at once would lie on them. */
    const hasWordsYet = () => hasWords() || (!isHushed() && shown.clock >= momentUntil && shown.clock < momentUntil + wordsFade);
    /** My pin, on the storm itself as I turn, or an arrow at the picture's edge toward it. It is never put beside what is in its way:
     *  it only stands lower under it, and glides where it changes places. */
    function stepPin(index: number, at: Mark, far: number) {
        const mark = marks[index]!;
        const { view } = match!;
        const { half, tall } = mark.box;
        const { unit } = taken;
        const isIn = at.side === Side.In;
        const hasName = isIn && isNamed(view);
        mark.step({ isMine: true, words: hasName ? readYours(isWatching()) : "", far: tellMetres(far), paint: readPaint(shown.mine?.paint ?? 0), side: at.side });
        //  At the edge the metres under the arrow are wider than it is.
        const aside = Math.max(half, unit * 3.2) + unit * 0.6;
        const on = Math.max(half + unit, Math.min(size.width - half - unit, ((at.x + 1) / 2) * size.width));
        //  On a phone on its side the board reaches down to where I steer.
        const isLow = isTouch && size.width > size.height;
        const beside = isIn && isLow ? passBoard(on, { left: taken.boardLeft, half: taken.boardHalf }, half + unit * 1.5, size.width, pin.isAside) : { x: on, isAside: false };
        const x = isIn ? beside.x : at.side === Side.Left ? taken.insetLeft + aside : size.width - taken.insetRight - aside;
        const over = [
            //  Never higher than the foot of the clock and my place, also beside them, so it does not hop as I turn.
            { left: x, half: 0, foot: taken.clockFoot },
            { left: taken.boardLeft, half: taken.boardHalf, foot: taken.boardFoot },
            { left: taken.mapLeft, half: taken.mapHalf, foot: taken.mapFoot },
            ...(hasWordsYet() ? [{ left: taken.wordsLeft, half: taken.wordsHalf, foot: taken.wordsFoot }] : []),
        ];
        const under = (all: { left: number; half: number; foot: number }[]) => Math.max(0, ...all.filter((each) => Math.abs(each.left - x) < each.half + half + unit).map(({ foot }) => foot)) + tall + unit * (hasName ? 5.4 : 3.2);
        //  Over the storm's head, and never down in the middle, where I steer. At the edge clear of the thumb that steers.
        const wanted = isIn ? Math.min(size.height * 0.34, ((1 - at.head) / 2) * size.height) : size.height * (isLow && at.side === Side.Left ? 0.36 : 0.52);
        const isLine = hasCall() && [CallTone.Left, CallTone.Joined, CallTone.Go].includes(call.dataset["tone"] as CallTone);
        //  Under a line of words only where it would stand on it: on an upright phone that line is far below.
        const floor = isLine && Math.max(under(over), wanted) > callBox.top ? under([...over, callBox]) : under(over);
        const isNew = Number.isNaN(pin.x);
        const eased = Math.exp(-passed * 9);
        pin.floor = isNew ? floor : floor + (pin.floor - floor) * eased;
        const y = Math.max(pin.floor, wanted);
        if (isNew || (!isIn && pin.side !== Side.In && pin.side !== at.side)) pin.offX = pin.offY = 0;
        else if (pin.side !== at.side || pin.index !== index || pin.isAside !== beside.isAside) Object.assign(pin, { offX: pin.x - x, offY: pin.y - y });
        pin.offX *= eased;
        pin.offY *= eased;
        Object.assign(pin, { index, side: at.side, isAside: beside.isAside, x: x + pin.offX, y: y + pin.offY });
        setClass(mark.root, "is-in", true);
        setClass(mark.root, "is-at", false);
        setStyle(mark.pin, "transform", isIn ? "" : `rotate(${at.turn.toFixed(2)}rad)`);
        setStyle(mark.root, "transform", `translate(${pin.x.toFixed(1)}px, ${pin.y.toFixed(1)}px) translate(-50%, -100%)`);
        placed.push({ left: pin.x, top: pin.y, tall, half });
    }

    /** My pin, and beside every other storm in the picture that it is not mine. */
    function stepMarks(camera: PerspectiveCamera, up: readonly (Marked | undefined)[]) {
        //  With the time up there is no way to go to any.
        const isOn = !!match && !match.view.isWarm && !isTimeUp(match.view) && (shown.phase === RoundPhase.Storm || match.view.stage === Stage.Count);
        const laid = isOn ? layMarks(camera, up, sides) : [];
        sides = laid.map((mark) => mark?.side);
        const own = readMine();
        const mine = own >= 0 ? laid[own] : undefined;
        isAt = !!mine && isAtMine(up[own]!.far, (shown.mine?.share ?? 0) > 0, isAt);
        if (mine && !isAt) stepPin(own, mine, up[own]!.far);
        else pin.x = Number.NaN;
        for (const [index, mark] of marks.entries()) if (index !== own || Number.isNaN(pin.x)) setClass(mark.root, "is-in", false);
        //  Each keeps off the ones before it.
        const order = [...marks.keys()].filter((index) => index !== own).sort((a, b) => (up[a]?.far ?? 0) - (up[b]?.far ?? 0));
        for (const index of order) {
            const mark = marks[index]!;
            const at = laid[index];
            const off = offs[index]!;
            //  Where the others are is no help: they pay me nothing. In the pause nobody is paid, and the map shows which become one.
            //  Nor while the words in the middle say the same of the one I am at.
            const isSaid = index === alien && shown.clock < alienUntil && momentUntil === alienUntil;
            if (!at || own < 0 || at.side !== Side.In || isWatching() || isSaid || match!.view.stage === Stage.Cut || !isTellingOff(up[index]!.far, up[own]?.far ?? 0)) {
                off.x = Number.NaN;
                continue;
            }
            setClass(mark.root, "is-at", index === alien);
            mark.step({ isMine: false, words: notYours, far: "", paint: "", side: at.side });
            const { half, tall } = mark.box;
            const { unit } = taken;
            const middle = ((at.x + 1) / 2) * size.width;
            if (Math.abs(at.x) > 0.08) besides[index] = at.x > 0 ? -1 : 1;
            //  Beside it and never over it: the storm itself is what there is to see.
            const aside = Math.min(markOff * size.width, (funnelHalf / at.away) * camera.projectionMatrix.elements[5]! * (size.height / 2)) + unit * 0.8 + half;
            const wanted = middle + besides[index]! * aside;
            //  Under the words while some stand, and still beside its storm.
            const foot = Math.max((hasWordsYet() ? Math.max(taken.clockFoot, taken.wordsFoot) : taken.clockFoot) + tall * 1.2, Math.min(size.height * 0.46, ((1 - at.y) / 2) * size.height + tall / 2));
            const { left, top } = clearOther(camera, wanted, foot, mark.box);
            if (Number.isNaN(off.x)) Object.assign(off, { x: left - middle, y: top });
            const ease = 1 - Math.exp(-passed * 9);
            off.x += (left - middle - off.x) * ease;
            off.y += (top - off.y) * ease;
            const x = Math.max(half, Math.min(size.width - half, middle + off.x));
            //  Off its storm it would be read as another's.
            if (Math.abs(left - wanted) > unit * 4 || Math.abs(top - foot) > unit * 4) continue;
            setClass(mark.root, "is-in", true);
            setData(mark.root, "beside", Math.abs(left - wanted) > unit || Math.abs(top - foot) > unit ? "" : besides[index]! > 0 ? "right" : "left");
            setStyle(mark.root, "transform", `translate(${x.toFixed(1)}px, ${off.y.toFixed(1)}px) translate(-50%, -100%)`);
            placed.push({ left, top, tall, half });
        }
    }

    /** Trucks still in, on the page: it counts down to the room's number one by one. */
    let leftNow = 0;
    function stepLeft() {
        const to = match && !match.view.isWarm ? match.view.running : 0;
        leftNow = to > leftNow || match?.view.stage === Stage.Count ? to : Math.max(to, leftNow - passed / leftTicks);
        setText(leftCount, String(Math.ceil(leftNow)));
        if (match) setText(leftWords, readLeft(match.trucks, isTouch));
    }

    /** The way the picture looks, as a yaw. */
    const readLook = ({ matrixWorld: { elements } }: PerspectiveCamera) => Math.atan2(elements[8]!, elements[10]!);

    function stepMap(camera: PerspectiveCamera, up: readonly (Marked | undefined)[]) {
        const { mine } = shown;
        if (!match) return;
        const { view, out } = match;
        setClass(map, "is-joining", isJoining(view));
        const own = readMine();
        const storms = up.map((storm, index): MapStorm | undefined => storm && { ...storm, isMine: index === own, into: view.storms[index]?.into ?? -1 });
        const trucks = shown.cars.filter((car) => car !== mine && !out.has(car.seat)).map(({ position, storm, seat, paint }) => ({ seat, x: position.x, z: position.z, isRival: storm === own, friend: match!.friends?.has(seat) ? readPaint(paint) : undefined }));
        //  What is ahead of me is up on it: with north up a quick look sent readers the wrong way.
        const turn = readLook(camera);
        //  With no truck of mine it is around the picture's own place.
        const me = mine && { x: mine.position.x, z: mine.position.z, yaw: mine.yaw };
        mapShifts.seconds = passed;
        drawMap(layMap(me ?? camera.position, turn, me, storms, trucks, mapShifts), taken.mapWide, shown.clock, readPaint(mine?.paint ?? 0));
    }

    /** Everybody's score, the winner first. A match of the royale shows its first three trucks instead (OutCard.tsx). */
    function fillOver(all: readonly ShownCar[]) {
        const first = all[0];
        const own = shown.mine?.seat;
        overHead.replaceChildren(first ? strong(first.seat) : "", first && first.seat === own ? " win" : " wins");
        overBoard.replaceChildren();
        overBoard.style.setProperty("--rows", String(all.length));
        for (const { seat, name, paint, told } of all) {
            const isMine = seat === own;
            const row = make("chase-over-row", overBoard);
            make("chase-over-rank", row).textContent = String(overBoard.children.length);
            make("chase-over-name", row).textContent = isMine ? "You" : name;
            const bar = make("chase-over-bar", row);
            bar.style.background = readPaint(paint);
            bar.classList.toggle("is-dark", isDark(readPaint(paint)));
            bar.style.setProperty("--share", String(told / Math.max(1, first?.told ?? 1)));
            make("chase-over-time", row).textContent = String(Math.floor(told));
            row.classList.toggle("is-mine", isMine);
        }
    }

    return {
        step(camera: PerspectiveCamera, round: { line: string; startedAt: number } | undefined, isByFinger: boolean, since: number, isSteered: boolean, nowMatch?: Match, isSliding = false) {
            match = nowMatch;
            //  Before the frame's first write, so the page is laid out as it is.
            if (match && hasWords() && Math.abs(shown.clock - wordsAt) > 0.2) {
                wordsAt = shown.clock;
                readWords();
            }
            const isWarm = !!match?.view.isWarm;
            //  What a match still had to say is over with it.
            if (!match && wasMatch) momentUntil = newsUntil = 0;
            if (!match || isWarm) wasMatch = undefined;
            setClass(root, "is-warm", isWarm);
            setClass(root, "is-royale", !!match);
            setClass(root, "is-dark", !!match && !!shown.mine && isDark(readPaint(shown.mine.paint)));
            setClass(root, "is-out", !!match?.view.mine?.isOut);
            //  From the first cut on the clock alone counts, and the round's name is its start: the storms are told of there.
            setClass(root, "is-later", match?.view.stage === Stage.Cut || (match?.view.stage === Stage.Round && match.view.round > 0));
            isTouch = isByFinger;
            passed = since;
            setClass(root, "is-touch", isTouch);
            setText(wayKey, isTouch ? "Boost" : "Shift");
            const leader = isWarm ? undefined : shown.closest;
            const mine = shown.mine;
            stepBoard();
            stepLine(leader);
            const lit = leader ? String(readPaceStep(leader.distance)) : "";
            setData(line, "lit", lit);
            setStyle(line, "--lead", leader ? readPaint(leader.paint) : "transparent");
            const isMine = !!mine && leader === mine;
            stepMine(camera, isMine);
            stepFind(camera);
            stepOther(camera);
            const up = match ? readUp() : [];
            stepMarks(camera, up);
            if (match) setStyle(lineMark, "--paint", readPaint(mine?.paint ?? 0));
            stepMap(camera, up);
            stepLeft();
            if (match && !shown.isLined) stepNames(camera, match);
            else stepTags(camera, leader);
            //  The storm behind a lobby is nobody's news.
            if (!match && (round?.line ?? Line.Off) === Line.Off) stepJoin(leader);
            if (isMine) ledAt = shown.clock;
            const isStorm = shown.phase === RoundPhase.Storm;
            const left = match ? match.view.left : Math.max(0, stormSeconds - Math.max(0, shown.stormClock));
            setText(clock, match ? readMatchClock(match.view) : readClock(left));
            //  Whoever flies has no wheels to get closer with, and whoever scores from there is close enough.
            const isDriven = mine?.mode === CarMode.Ground || (mine?.mode === CarMode.Air && mine.modeAge < hopStands);
            outFor = match?.view.stage === Stage.Round && match.view.left > 0 && mine && !mine.share && mine.distance > lineReach && isDriven ? outFor + since : 0;
            stepPlate(up);
            stepCame(left);
            //  The last seconds are called out in the clock's own place (round/calls.ts).
            const isLast = isStorm && left <= lastSeconds && match?.view.stage !== Stage.Cut && !(match && left <= 0);
            isEnding = isLast;
            setClass(clock, "is-last", isLast);
            setClass(root, "is-ending", isLast);
            setClass(root, "is-done", !!match && isTimeUp(match.view));
            const isNext = match?.view.stage === Stage.Cut && left <= countsIn && !match.view.mine?.isOut;
            setClass(clock, "is-near", isStorm && !isLast && (match ? match.view.isDouble || isNext : left <= 30));
            setClass(root, "is-over", shown.phase === RoundPhase.Over);
            if (leader && isStorm && leader.seat !== lastLeader) {
                lastLeader = leader.seat;
                //  At a storm I just came to somebody else leads, and nothing changed there.
                if (shown.on === lastOn) emit({ kind: ChaseEvent.Lead, seat: leader.seat, by: -1 });
            }
            lastOn = shown.on;
            setClass(state, "is-mine", isMine);
            const rank = !mine || !isStorm || mine.mode === CarMode.Lifted ? 0 : isMine ? 1 : mine.share >= 0.5 ? 2 : mine.share > 0 ? 3 : 0;
            setData(state, "rank", String(rank));
            if (mine) {
                setStyle(state, "--paint", readPaint(mine.paint));
                setClass(state, "is-pale", isPale(readPaint(mine.paint)));
            }
            //  Each step up is a beat: the mark over my car lands and settles.
            if (rank && (!wasRank || rank < wasRank)) {
                mineRun.classList.remove("is-up");
                void mineRun.offsetWidth;
                mineRun.classList.add("is-up");
            }
            wasRank = rank;
            const ahead = shown.cars.filter(
                (car) => car !== mine && car.storm === shown.on && car.mode !== CarMode.Lifted && !car.isTumbling && mine && car.distance < mine.distance,
            ).length;
            //  Never a place behind the last: hit and unpaid for a moment, it is one of the few at its storm.
            const most = Math.max(1, shown.cars.filter((car) => car.storm === shown.on).length - 1);
            //  Thrown clear and still falling, it is as high as it is, and nobody's rival.
            const high = mine ? mine.position.y - readHeight(mine.position.x, mine.position.z) : 0;
            //  Once up it stays so until it is down: the last metres count as well.
            const isAloft = !!mine && (mine.mode === CarMode.Lifted || (mine.mode === CarMode.Air && (wasAloft || (!isMine && high > 5))));
            wasAloft = isAloft;
            const isLined = !!round && round.line !== Line.Off;
            const isNear = !!mine && mine.distance <= lineReach;
            stepCall(!round || isLined || isWarm ? undefined : match ? readMatchCall(match.view, shown.clock - cameAt) : readCall(shown.phase, round.startedAt - shown.clock, came, shown.news.announced?.age), left);
            const isLine = hasCall() && ![CallTone.Last, CallTone.Count, CallTone.Go].includes(call.dataset["tone"] as CallTone);
            //  The middle is one slot: a line of the round's own takes it from whatever stands there.
            setClass(root, "is-calling", isLine);
            if (shown.clock > momentUntil || momentUntil > shown.clock + 10) setClass(moment, "is-in", false);
            const isTelling = isLine || hasWords();
            if (match && !scoreUntil && !rank && !isAloft && !isTelling && isScoreDue(match.view, isNear)) scoreUntil = shown.clock + scoreStands;
            const unpaid = !match || rank || isAloft ? "" : readUnpaid(match.view, { isAlien: alien >= 0, tellsScore: shown.clock < scoreUntil });
            const slot = match ? readSlot(match.view, isTelling, unpaid, outFor > farFor) : Slot.None;
            const isDriving = !!match?.view.mine && !match.view.mine.isOut;
            setStyle(plateWords, "visibility", isDriving && slot !== Slot.Plate ? "hidden" : "");
            const readApart = () => (slot === Slot.Bar ? unpaid : alien < 0 && match!.view.stage === Stage.Round && isNear && ahead >= score.shares.length ? rankOf(ahead) : "");
            setText(
                stateName,
                //  A paid place is the room's word, so the line and my car agree.
                !mine || isAloft ? "" : match && !rank ? readApart() : isMine ? "Closest" : mine.share >= 0.5 ? rankOf(1) : mine.share > 0 ? rankOf(2) : rankOf(Math.min(Math.max(shown.phase === RoundPhase.Storm ? 3 : 1, ahead), most)),
            );
            //  In a match my metres stand on my storm's pin alone.
            setText(stateFar, mine && !match
                ? isAloft
                    ? `${Math.max(1, Math.round(high))} m up`
                    : `${Math.round(mine.distance)} m`
                : "");
            if (mine) {
                const ready = Math.min(1, mine.slamAge / slam.cooldown);
                setStyle(slamTool.fill, "transform", `scaleX(${ready.toFixed(3)})`);
                setClass(slamTool.tool, "is-ready", ready >= 1);
                setStyle(boostTool.fill, "transform", `scaleX(${mine.boost.toFixed(3)})`);
                setClass(boostTool.tool, "is-ready", mine.boost > 0.3);
            }
            setClass(way, "is-in", mine?.mode === CarMode.Lifted && mine.modeAge > 0.35 && !mine.isBoosting);
            setClass(root, "is-lined", isLined);
            //  For the scripts that play it: one word for what stands on the screen.
            setData(root, "now", shown.phase === RoundPhase.Over ? "end" : isLined ? "lobby" : isWarm ? "fills" : match && (isWatching() || match.view.mine?.isOut) ? "out" : match?.view.stage === Stage.Cut ? "cut" : isStorm ? "round" : "count");
            hasDriven = !isLined && shown.phase !== RoundPhase.Over && (hasDriven || isSteered);
            const isMatch = !!match && !isWarm;
            if (isMatch && isSteered && mine?.isMine && mine.mode === CarMode.Ground && match!.view.stage === Stage.Round) drivenFar += mine.velocity.length() * since;
            if (isMatch && mine?.isMine && match!.view.stage === Stage.Round) {
                used.slam ||= mine.slamAge < slam.cooldown;
                used.boost ||= mine.isBoosting;
                used.slide ||= isSliding && mine.mode === CarMode.Ground;
            }
            setClass(slamTool.tool, "is-known", isMatch && used.slam);
            setClass(boostTool.tool, "is-known", isMatch && used.boost);
            //  It has no bar, so nothing of it is left to read.
            setStyle(slideTool.tool, "display", isMatch && used.slide ? "none" : "");
            setText(driveKey, isMatch ? "W A S D" : "WASD or arrows");
            setStyle(driveTool.tool, "display", (isMatch ? drivenFar >= drivesFor : hasDriven) ? "none" : "");
            if (shown.phase === RoundPhase.Over && !match && overFor !== shown.seed) {
                overFor = shown.seed;
                fillOver([...shown.cars].sort((a, b) => b.told - a.told));
                overNames.disconnect();
                overNames.observe(over);
            }
            if (shown.phase !== RoundPhase.Over) overFor = -1;
        },
        dispose() {
            stop();
            sizes.disconnect();
            places.disconnect();
            wides.disconnect();
            overNames.disconnect();
            root.remove();
        },
    };
}
