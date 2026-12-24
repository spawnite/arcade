import { hitLoses } from "../round/leader";
import { useLoading } from "@spawnite/engine";
import { Vector3, type PerspectiveCamera } from "three";
import { CarMode, liftRadius, slam } from "../car/drive";
import { type Call, CallTone, lastSeconds, readCall, readClock } from "../round/calls";
import { Line, paceSteps, readPaceStep, RoundPhase, stormSeconds } from "../round/roundRecord";
import { readPaint } from "../views/car/paints";
import { isAimedAt } from "../views/duel";
import { readHeight } from "../world/land";
import { ChaseEvent, emit, hear, type ChaseNote } from "../views/events";
import { shown, type ShownCar } from "../views/scene";
import { micMark, speaking } from "./Speaking";
import "./chaseHud.css";

//  The interface: who is how close, on one line with the funnel at its
//  middle, the points that run for the closest, and what one car just did to
//  another.

const make = (name: string, into: HTMLElement, tag = "div") => {
    const made = document.createElement(tag);
    made.className = name;
    into.appendChild(made);
    return made;
};

//  A write to the page costs even where it changes nothing, and most of these
//  are the same from one frame to the next: each is made only when it differs.
const styles = new WeakMap<HTMLElement, Record<string, string>>();
const setStyle = (of: HTMLElement, name: "display" | "background" | "left" | "width" | "opacity" | "transform" | `--${string}`, value: string) => {
    let written = styles.get(of);
    if (!written) styles.set(of, (written = {}));
    if (written[name] === value) return;
    written[name] = value;
    of.style.setProperty(name, value);
};
const setText = (of: HTMLElement, value: string) => {
    if (of.textContent !== value) of.textContent = value;
};
const setClass = (of: HTMLElement, name: string, isOn: boolean) => {
    if (of.classList.contains(name) !== isOn) of.classList.toggle(name, isOn);
};
const setData = (of: HTMLElement, name: string, value: string) => {
    if (of.dataset[name] !== value) of.dataset[name] = value;
};

/** A small microphone, seen while its row's or its tag's player speaks. */
const makeMark = (into: HTMLElement) => {
    make("chase-speaks", into).innerHTML = micMark.html;
};

/** Metres a speaking player's name is seen from. */
const speaksWithin = 400;

interface Row {
    root: HTMLElement;
    chip: HTMLElement;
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
}

/** Seconds a name waits before it comes or goes, so it never blinks. */
const tagWaits = 0.2;
const tagReads = 0.8;
/** How much wider than itself a name needs room beside another to come up. */
const tagApart = 1.4;
/** Metres the line runs to. */
const lineReach = 72;
const place = new Vector3();
const onScreen = new Vector3();
/** Rows the board has room for beside my own. */
const boardRows = 8;
const ranks = ["Closest", "2nd closest", "3rd closest"];
const rankOf = (index: number) => ranks[index] ?? `${index + 1}th closest`;
/** Page pixels from the foot up that the thumbs' controls take. */
const thumbsTall = 210;
/** Seconds my last run hangs over my car once I lose the spot. */
const runLinger = 0.35;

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
    const taken = { boardLeft: 0, boardFoot: 0, boardHalf: 0, footTop: 0, footHalf: 0, clockFoot: 0, runTall: 0 };
    const places = new ResizeObserver(() => {
        const page = root.getBoundingClientRect();
        const list = board.getBoundingClientRect();
        const block = foot.getBoundingClientRect();
        if (list.width > 0) Object.assign(taken, { boardLeft: (list.left + list.right) / 2 - page.left, boardFoot: list.bottom - page.top, boardHalf: list.width / 2 });
        root.style.setProperty("--board-foot", `${taken.boardFoot.toFixed(0)}px`);
        if (block.width > 0) Object.assign(taken, { footTop: block.top - page.top, footHalf: block.width / 2 });
        const time = clock.getBoundingClientRect();
        if (time.width > 0) taken.clockFoot = time.bottom - page.top;
        taken.runTall = mineRun.offsetHeight || taken.runTall;
    });
    let isTouch = false;
    const rows: Row[] = [];
    const clock = make("chase-clock", root);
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
    let lostFor = 0;
    /** Seconds since the last step. */
    let passed = 0;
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
    //  For whoever has not driven yet in this round.
    const driveTool = makeTool("WASD or arrows", "Drive");
    let hasDriven = false;
    const slamTool = makeTool("Q  E", "Slam");
    const slideTool = makeTool("Space", "Slide");
    for (const { tool, fill } of [driveTool, slideTool]) {
        setClass(tool, "is-ready", true);
        fill.parentElement?.remove();
    }
    const boostTool = makeTool("Shift", "Boost");
    for (const each of [root, board, foot, clock, mineRun]) places.observe(each);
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
    const placed: { left: number; top: number; tall: number; half: number }[] = [];
    let momentUntil = 0;
    /** Where the words of the last call stand on the page. */
    const words = { left: 0, right: 0, top: 0, foot: 0 };
    let lastLeader = -1;
    let overFor = -1;

    const nameOf = (seat: number) => {
        const car = shown.cars.find((each) => each.seat === seat);
        return car?.isMine ? "You" : (car?.name ?? "Someone");
    };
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
        small.textContent = line2;
        moment.dataset["tone"] = tone;
        moment.classList.remove("is-in");
        //  Laid out here once, so the call's own motion starts again: its words are measured with it.
        const page = root.getBoundingClientRect();
        const boxes = [...big.children].map((part) => part.getBoundingClientRect());
        words.left = Math.min(...boxes.map((box) => box.left)) - page.left;
        words.right = Math.max(...boxes.map((box) => box.right)) - page.left;
        words.top = Math.min(...boxes.map((box) => box.top)) - page.top;
        words.foot = Math.max(...boxes.map((box) => box.bottom)) - page.top;
        moment.classList.add("is-in");
        momentUntil = shown.clock + seconds;
    };
    /** Each word lands as its sound does: once, when it changes. */
    let called = "";
    /** Whether the loading screen was up at the last step, and the seconds that
     *  were left as it went from a storm under way. */
    let wasCovered = true;
    let came = Infinity;
    const stepCame = (left: number) => {
        const { covered } = useLoading.getState();
        if (wasCovered && !covered) came = shown.phase === RoundPhase.Storm && shown.stormClock > 3 ? left : Infinity;
        else if (shown.phase !== RoundPhase.Storm) came = Infinity;
        wasCovered = covered;
    };
    const stepCall = (now: Call | undefined) => {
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
        call.classList.add("is-new");
        emit({ kind: ChaseEvent.Called, seat: -1, by: -1, tone: now.tone });
    };
    const stop = hear((note: ChaseNote) => {
        const mine = shown.mine?.seat ?? -2;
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

    /** Whether dark letters read better on a paint than light ones. */
    function isPale(paint: string) {
        const [r, g, b] = [1, 3, 5].map((at) => parseInt(paint.slice(at, at + 2), 16));
        return r * 0.3 + g * 0.59 + b * 0.11 > 120;
    }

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

    function stepBoard() {
        const order = stepOrder();
        while (rows.length < order.length) {
            const row = make("chase-row", board);
            const fill = make("chase-row-fill", row);
            const chip = make("chase-chip", row);
            const name = make("chase-row-name", row);
            makeMark(row);
            const rate = make("chase-row-rate", row);
            rows.push({ root: row, fill, chip, name, rate, time: make("chase-row-time", row) });
        }
        rows.forEach((row, index) => {
            const car = order[index];
            //  Everybody, or the first eight and me. My row is lit whole, so I
            //  find it at once. The closest car's carries a small funnel.
            const isScoring = !!car && car.seat === shown.leader;
            const isListed = car && (index < boardRows || car.isMine);
            setStyle(row.root, "display", isListed ? "" : "none");
            if (!car) return;
            setClass(row.root, "is-mine", car.isMine);
            setClass(row.root, "is-lead", isScoring);
            setClass(row.root, "is-speaking", speaking.has(car.entity));
            const paint = readPaint(car.paint);
            setStyle(row.chip, "background", paint);
            setStyle(row.fill, "background", paint);
            setClass(row.root, "is-pale", isPale(paint));
            setText(row.name, car.isMine ? "You" : car.name);
            setText(row.time, String(Math.floor(car.points)));
        });
    }

    function stepLine(leader: ShownCar | undefined) {
        for (const car of shown.cars) {
            let pip = pips.get(car.entity);
            if (!pip) {
                const pipRoot = make("chase-pip", line);
                pip = { root: pipRoot, label: make("chase-pip-label", pipRoot) };
                pips.set(car.entity, pip);
            }
            setClass(pip.root, "is-mine", car.isMine);
            setClass(pip.root, "is-lead", car === leader);
            //  Up in the wind, or just hit: it cannot score, however near it is.
            setClass(pip.root, "is-up", car.mode === CarMode.Lifted || (car.shovedAge >= 0 && car.shovedAge < hitLoses));
            setStyle(pip.root, "--paint", readPaint(car.paint));
            //  The lead takes a second to change hands: until it has, a car a
            //  hair nearer stands level with the closest and not before it.
            const far = leader && car !== leader && car.mode !== CarMode.Lifted ? Math.max(car.distance, leader.distance + 0.8) : car.distance;
            setStyle(pip.root, "left", `${(Math.min(1, far / lineReach) * 100).toFixed(2)}%`);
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

    /** On the start line everybody has a name over their truck, mine too, but on a phone: the choice of the truck
     *  stands there, and the list says who wears which paint. */
    function showOnLine(tag: Tag, car: ShownCar, away: number) {
        const scale = Math.max(isTouch ? 1 : 0.85, Math.min(1.3, 11 / away));
        setStyle(tag.root, "display", place.z < 1 && !(isTouch && (size.width < size.height || size.height <= 600)) ? "" : "none");
        setStyle(tag.root, "transform", `translate(${(((place.x + 1) / 2) * size.width).toFixed(1)}px, ${(((1 - place.y) / 2) * size.height).toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(3)})`);
        setStyle(tag.root, "--paint", readPaint(car.paint));
        setText(tag.name, car.name);
        setText(tag.rest, "");
        setClass(tag.root, "is-lead", false);
        setClass(tag.root, "is-speaking", speaking.has(car.entity));
        setClass(tag.root, "is-winding", false);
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
        for (const car of order) {
            if (car.isMine && !shown.isLined) {
                const own = tagOf.get(car.entity);
                if (own) setStyle(own.root, "display", "none");
                continue;
            }
            let tag = tagOf.get(car.entity);
            if (!tag) {
                const tagRoot = make("chase-tag", tags);
                makeMark(tagRoot);
                const line = make("chase-tag-name", tagRoot);
                tag = { root: tagRoot, name: make("chase-name", line, "span"), rest: make("chase-tag-rest", line, "span"), wide: 0, isShown: false, settledAt: shown.clock, cameAt: 0, x: Number.NaN, pace: 0 };
                tagOf.set(car.entity, tag);
                tagWides.set(line, tag);
                wides.observe(line, { box: "border-box" });
            }
            place.copy(car.position);
            place.y += 2.7;
            const away = place.distanceTo(camera.position);
            place.project(camera);
            if (shown.isLined) {
                showOnLine(tag, car, away);
                continue;
            }
            const isSpeaking = speaking.has(car.entity);
            const isOn = place.z < 1 && Math.abs(place.x) < 0.97 && place.y > -0.62 && place.y < 0.97 && away < (isSpeaking ? speaksWithin : car === leader ? 130 : 62);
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
            setClass(tag.root, "is-speaking", isSpeaking);
            setClass(tag.root, "is-winding", car === foe || car.slamAge < slam.windUp + 0.15);
        }
        for (const [entity, tag] of tagOf)
            if (!shown.cars.some((car) => car.entity === entity)) {
                wides.unobserve(tag.name.parentElement as Element);
                tag.root.remove();
                tagOf.delete(entity);
            }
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
        if (isTouch) placed.push({ left: taken.boardLeft, top: taken.boardFoot, tall: taken.boardFoot, half: taken.boardHalf });
        else placed.push({ left: unit * 10, top: head + unit * rows.length * 2.4, tall: head + unit * rows.length * 2.4, half: unit * 8.2 });
        setStyle(mineRun, "display", isOn ? "" : "none");
        if (!isOn || !mine) return;
        place.copy(mine.position);
        //  Clear of the instrument on the roof.
        place.y += 4.5;
        place.project(camera);
        const gone = 1 - runLeft / runLinger;
        const isSaid = shown.clock < momentUntil + 0.5;
        const isLast = shown.stormClock > stormSeconds - 10.5;
        let left = ((place.x + 1) / 2) * size.width;
        let top = ((1 - place.y) / 2 - gone * 0.06) * size.height;
        if (isTall) {
            //  Under the clock and that line, beside the board where they
            //  would meet, and whole at the edge while it lands (--pop).
            top = Math.max(top, head + unit * ((isLast ? 16 : 10.5) + (isSaid ? 6 : 0)));
            const half = mineRun.offsetWidth * 0.65 + unit;
            const board = placed[0];
            if (board && top - unit * 5 < board.top) left = Math.max(left, board.left + board.half + half);
            left = Math.min(left, size.width - half);
        }
        //  Under the clock and that line, never on them.
        //  On a low screen the words are held at 12 px, and a share of its height is too little.
        else top = Math.max(top, (isSaid ? 0.36 : isLast ? 0.33 : 0.2) * size.height, taken.clockFoot + taken.runTall + 2);
        //  Rivals' names give way to it.
        placed.push({ left, top, tall: size.height * 0.1, half: size.height * 0.12 });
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
        setText(mineRunTimes, rank === 1 ? "Closest" : rank === 2 ? "2nd" : "3rd");
        setData(mineRun, "times", rank === 1 ? String(times) : "place");
        setData(mineRun, "rank", String(rank));
    }

    function stepFind(camera: PerspectiveCamera) {
        place.set(shown.storm.x, 12, shown.storm.z).applyMatrix4(camera.matrixWorldInverse);
        const wide = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
        const isLost = place.z > -1 || Math.abs(place.x) - 14 > -place.z * wide;
        lostFor = isLost && shown.phase === RoundPhase.Storm && shown.mine?.mode !== CarMode.Lifted ? lostFor + passed : 0;
        setClass(find, "is-in", lostFor > 0.5);
        if (isLost) setData(find, "side", place.x < 0 ? "left" : "right");
    }

    return {
        step(camera: PerspectiveCamera, round: { line: string; startedAt: number } | undefined, isByFinger: boolean, since: number, isSteered: boolean) {
            isTouch = isByFinger;
            passed = since;
            setClass(root, "is-touch", isTouch);
            setText(wayKey, isTouch ? "Boost" : "Shift");
            const leader = shown.closest;
            const mine = shown.mine;
            stepBoard();
            stepLine(leader);
            const lit = leader ? String(readPaceStep(leader.distance)) : "";
            setData(line, "lit", lit);
            setStyle(line, "--lead", leader ? readPaint(leader.paint) : "transparent");
            const isMine = !!mine && leader === mine;
            stepMine(camera, isMine);
            stepTags(camera, leader);
            stepFind(camera);
            const isStorm = shown.phase === RoundPhase.Storm;
            const left = Math.max(0, stormSeconds - Math.max(0, shown.stormClock));
            setText(clock, readClock(left));
            stepCame(left);
            //  The last seconds are called out in the clock's own place (round/calls.ts).
            const isLast = isStorm && left <= lastSeconds;
            setClass(clock, "is-last", isLast);
            setClass(root, "is-ending", isLast);
            setClass(clock, "is-near", isStorm && !isLast && left <= 30);
            setClass(root, "is-over", shown.phase === RoundPhase.Over);
            if (leader && isStorm && leader.seat !== lastLeader) {
                lastLeader = leader.seat;
                emit({ kind: ChaseEvent.Lead, seat: leader.seat, by: -1 });
            }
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
                (car) => car !== mine && car.mode !== CarMode.Lifted && !car.isTumbling && mine && car.distance < mine.distance,
            ).length;
            //  Thrown clear and still falling, it is as high as it is, and nobody's rival.
            const high = mine ? mine.position.y - readHeight(mine.position.x, mine.position.z) : 0;
            //  Once up it stays so until it is down: the last metres count as well.
            const isAloft = !!mine && (mine.mode === CarMode.Lifted || (mine.mode === CarMode.Air && (wasAloft || (!isMine && high > 5))));
            wasAloft = isAloft;
            setText(
                stateName,
                //  A paid place is the room's word, so the line and my car agree.
                !mine || isAloft ? "" : isMine ? "Closest" : mine.share >= 0.5 ? rankOf(1) : mine.share > 0 ? rankOf(2) : rankOf(Math.max(shown.phase === RoundPhase.Storm ? 3 : 1, ahead)),
            );
            setText(stateFar, mine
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
            const isLined = !!round && round.line !== Line.Off;
            setClass(root, "is-lined", isLined);
            hasDriven = !isLined && shown.phase !== RoundPhase.Over && (hasDriven || isSteered);
            setStyle(driveTool.tool, "display", hasDriven ? "none" : "");
            stepCall(round && !isLined ? readCall(shown.phase, round.startedAt - shown.clock, came) : undefined);
            if (shown.clock > momentUntil || momentUntil > shown.clock + 10) setClass(moment, "is-in", false);
            if (shown.phase === RoundPhase.Over && overFor !== shown.seed) {
                overFor = shown.seed;
                const order = [...shown.cars].sort((a, b) => b.told - a.told);
                const first = order[0];
                overHead.replaceChildren(first ? strong(first.seat) : "", first?.isMine ? " win" : " wins");
                overBoard.replaceChildren();
                overBoard.style.setProperty("--rows", String(order.length));
                for (const car of order) {
                    const row = make("chase-over-row", overBoard);
                    make("chase-over-rank", row).textContent = String(overBoard.children.length);
                    make("chase-over-name", row).textContent = car.isMine ? "You" : car.name;
                    const bar = make("chase-over-bar", row);
                    bar.style.background = readPaint(car.paint);
                    bar.style.setProperty("--share", String(car.told / Math.max(1, first?.told ?? 1)));
                    make("chase-over-time", row).textContent = String(Math.floor(car.told));
                    row.classList.toggle("is-mine", car.isMine);
                }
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
