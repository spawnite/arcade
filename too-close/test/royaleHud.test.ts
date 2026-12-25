// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { PerspectiveCamera, Vector3 } from "three";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { CarMode } from "../src/car/drive";
import { buildHud } from "../src/hud/chaseHud";
import type { Match, MatchTruck } from "../src/hud/match";
import { CallTone, readClock } from "../src/round/calls";
import { Line, RoundPhase } from "../src/round/roundRecord";
import { royale } from "../src/royale/numbers";
import { Stage, type MatchView } from "../src/royale/page";
import { neverScored } from "../src/royale/rules";
import { makeStormMoment } from "../src/storm/path";
import { ChaseEvent, emit, hear } from "../src/views/events";
import { shown } from "../src/views/scene";
import { readWatchedPlace } from "../src/hud/matchWords";
import { isDark, isPale } from "../src/hud/tornadoFlag";
import { readPaint } from "../src/views/car/paints";

beforeEach(() => {
    const was = { ...shown };
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1600);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(900);
    onTestFinished(() => void Object.assign(shown, was));
});

/** A match at a clock: eight trucks at my storm, mine the sixth of them, and twelve at the next. My storm stands 100 m before me, another 300 m to its
 *  right, and two behind me. */
const open = (clock = 40, isTouch = false) => {
    const trucks = Array.from({ length: 20 }, (_, seat): MatchTruck => ({ entity: (seat + 1) as never, seat, name: `T${seat}`, paint: seat, storm: seat < 8 ? 0 : 1, own: seat < 8 ? 0 : 1, points: 2000 - seat * 100, distance: 40, scoredAt: neverScored, isOut: false, place: 0, outAfter: -1, isPerson: seat === 5, isReady: false }));
    const cars = trucks.map(({ entity, seat, name, paint, points }) => ({
        entity, seat, name, paint, points, told: points, storm: seat < 8 ? 0 : 1, distance: 40 + seat, isMine: seat === 5, mode: CarMode.Ground, position: new Vector3(0, 0, -20 - seat), yaw: 0, velocity: new Vector3(),
        share: 0, run: 0, boost: 1, slamAge: 9, slamSide: 0, shovedAge: 9, shovedBy: -1, blowAge: 9, struckAge: 9, contactAge: 9, isTumbling: false,
    })) as unknown as typeof shown.cars;
    const at = [{ x: 0, z: -100 }, { x: 300, z: -100 }, { x: 0, z: 900 }, { x: 300, z: 900 }];
    const storms = at.map((each) => ({ ...makeStormMoment(), ...each, isUp: true }));
    const view: MatchView<MatchTruck> = { stage: Stage.Round, round: 0, rounds: 3, isFinal: false, left: royale.roundSeconds[0]! - clock, isDouble: false, times: 1, goOn: 4, running: 20, board: trucks.slice(0, 8), tornado: { storm: 0, place: 6, of: 8, goOn: 4, isThrough: false, closest: 1, seats: [] }, storms: [8, 12, 0, 0].map((count) => ({ trucks: count, into: -1 })) };
    Object.assign(shown, {
        cars, storms, mine: cars[5], on: 0, storm: storms[0], leaders: [1, 8, -1, -1], leader: 1, closests: [cars[1], cars[8]], closest: cars[1], phase: RoundPhase.Storm, isLined: false, clock: 100, stormClock: clock, seed: 5,
        news: { storms: at.map((each) => ({ ...each, age: clock, share: 1 })), announced: null, joinedAge: null },
    });
    const host = document.body.appendChild(document.createElement("div"));
    const hud = buildHud(host);
    onTestFinished(() => (hud.dispose(), host.remove()));
    const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 900);
    camera.position.y = 4;
    camera.updateMatrixWorld();
    /** Whose seat the screen is of, who came with me, and the match as it was last told. */
    const asks: { seat: number; friends: number[]; told?: Match } = { seat: 5, friends: [] };
    const sizes = { trucks: 32 };
    const read = (): Match => {
        //  As the page has it (scene.ts): while I watch, the seat is the watched one's, until the final's board.
        const seen = asks.seat !== 5 || view.stage === Stage.Board ? asks.seat : (shown.mine?.seat ?? 5);
        const board = view.stage === Stage.Round ? trucks.filter(({ isOut, own }) => !isOut && own === 0).sort((a, b) => b.points - a.points) : view.board;
        const at = board.findIndex(({ seat }) => seat === asks.seat);
        const me = trucks[asks.seat]!;
        return { view: { ...view, board, mine: { isOut: me.isOut, place: me.isOut ? me.place : at + 1, isThrough: !me.isOut && at < view.goOn, gap: 0 } }, out: new Set(trucks.filter(({ isOut }) => isOut).map(({ seat }) => seat)), outAfter: me.outAfter, seat: seen, own: trucks[seen]!, trucks: sizes.trucks, friends: new Set(asks.friends) };
    };
    const hand = { isSteered: true, isSliding: false };
    const step = (seconds = 0.1) => {
        for (let frame = 0; frame < Math.round(seconds * 60); frame++) {
            shown.clock += 1 / 60;
            shown.stormClock += 1 / 60;
            view.left = Math.max(0, view.left - 1 / 60);
            if (view.joinsIn !== undefined) view.joinsIn = view.joinsIn > 1 / 60 ? view.joinsIn - 1 / 60 : undefined;
            hud.step(camera, { line: Line.Off, startedAt: shown.clock - shown.stormClock }, isTouch, 1 / 60, hand.isSteered, (asks.told = read()), hand.isSliding);
        }
    };
    /** The next frame is the lobby's, with no match. */
    const leave = () => hud.step(camera, { line: Line.Waiting, startedAt: 0 }, isTouch, 1 / 60, true, undefined);
    const find = (name: string) => host.querySelector<HTMLElement>(`.${name}`)!;
    const say = (name: string) => find(name).textContent;
    const marks = () => [...host.querySelectorAll<HTMLElement>(".chase-flag")].map((mark) => (mark.classList.contains("is-in") ? [mark.dataset["side"], mark.textContent, mark.classList.contains("is-mine")] : undefined));
    return { asks, sizes, camera, trucks, cars, storms, view, host, hand, step, leave, find, say, marks };
};

it("lists all eight at my storm under its name at every second, with a line after the last that goes on, and in the final after the first", () => {
    const { trucks, view, host, step, find } = open();
    const read = () => [...host.querySelectorAll<HTMLElement>(".chase-row")].filter((row) => row.style.display !== "none").map((row) => `${row.querySelector(".chase-row-place")!.textContent} ${row.querySelector(".chase-row-name")!.textContent}${row.classList.contains("is-gone") ? " gone" : ""}`);
    step();
    //  While the round runs nobody under the line is out yet.
    expect(read()).toEqual(["1 T0", "2 T1", "3 T2", "4 T3", "5 T4", "6 You", "7 T6", "8 T7"]);
    expect([find("chase-head").textContent, find("chase-cut").style.order]).toEqual(["Your tornadoRound 1 of 3", "7"]);
    trucks[5]!.points = 1950;
    step();
    expect(read().slice(0, 3)).toEqual(["1 T0", "2 You", "3 T1"]);
    Object.assign(view, { stage: Stage.Cut, left: 10 });
    step();
    expect(read()).toHaveLength(8);
    expect(read().slice(3, 5)).toEqual(["4 T3", "5 T4 gone"]);
    Object.assign(view, { stage: Stage.Round, round: 2, isFinal: true, goOn: 0, left: 40 });
    step();
    expect([read().length, read().some((row) => row.endsWith("gone")), find("chase-cut").style.display, find("chase-cut").style.order]).toEqual([8, false, "", "1"]);
});

it("tells one place at every change of the points, under the clock and on my row, also while a truck has not come yet", () => {
    const { trucks, cars, step, find, say } = open(50);
    const own = () => [parseInt(say("chase-plate")!), Number(find("chase-row.is-mine").querySelector(".chase-row-place")!.textContent)];
    const seen = new Set<number>();
    step(3);
    for (let turn = 0; turn < 40; turn++) {
        for (const truck of trucks.slice(0, 8)) truck.points = 100 + ((truck.seat * 37 + turn * 53) % 97) * 10;
        if (turn === 30) shown.cars = cars.filter(({ seat }) => seat !== trucks.slice(0, 8).sort((a, b) => b.points - a.points)[0]!.seat || seat === 5);
        step(1 / 60);
        const [plate, row] = own();
        expect([turn, row]).toEqual([turn, plate]);
        seen.add(plate!);
    }
    expect(seen.size).toBeGreaterThan(4);
});

it("says at every second of a round how long, my place, and how many go on", () => {
    const { trucks, view, step, find, say } = open(39.95);
    step();
    expect([say("chase-call"), find("chase-call").classList.contains("is-in")]).toEqual(["You take over 6th place", true]);
    step(3);
    expect([say("chase-clock"), say("chase-plate"), find("chase-plate").dataset["state"]]).toEqual([readClock(royale.roundSeconds[0]! - 43), "6th of 8Top 4 make round 2", "short"]);
    trucks[5]!.points = 9000;
    step();
    expect([say("chase-plate"), find("chase-plate").dataset["state"]]).toEqual(["1st of 8Top 4 make round 2", "in"]);
    Object.assign(view, { left: 14.5, isDouble: true, times: 2 });
    step();
    expect([say("chase-call"), find("chase-clock").classList.contains("is-near")]).toEqual(["Points count double for 15 seconds", true]);
    //  Told once, over the points: what the line says of the places stays as it is.
    expect(say("chase-head")).toBe("Your tornadoPoints ×2");
    expect([...find("chase-line").querySelectorAll(".chase-line-times")].map((each) => each.textContent)).toEqual(["×3", "×2", "×1"]);
});

it("flags my storm in my paint wherever it is, and says of another only that it is not mine", () => {
    const { trucks, cars, storms, view, camera, marks, step, host, say } = open();
    cars[5]!.position.set(0, 0, 0);
    Object.assign(storms[1]!, { x: 90, z: -150 });
    step();
    const mine = host.querySelector<HTMLElement>(".chase-flag.is-mine")!;
    //  Those behind me are not shown at all.
    expect(marks()).toEqual([["in", "100 m", true], ["in", "Not yours", false], undefined, undefined]);
    expect(mine.style.getPropertyValue("--paint")).toBe(readPaint(5));
    //  I turn round: it stands at the edge with the way to it.
    camera.rotation.y = Math.PI * 0.8;
    camera.updateMatrixWorld();
    step();
    expect(marks()[0]).toEqual(["right", "100 m", true]);
    camera.rotation.y = 0;
    camera.updateMatrixWorld();
    //  At it none is needed, wherever I look.
    cars[5]!.position.set(0, 0, -40);
    step();
    expect(marks()[0]).toBeUndefined();
    camera.rotation.y = Math.PI * 0.8;
    camera.updateMatrixWorld();
    step();
    expect(marks()[0]).toBeUndefined();
    camera.rotation.y = 0;
    camera.updateMatrixWorld();
    cars[5]!.position.set(0, 0, 0);
    //  Two become one: the flag goes to what is mine by then, and until then the other is not.
    view.storms[0]!.into = 1;
    step();
    expect(marks()[1]).toEqual(["in", "Not yours", false]);
    storms[0]!.isUp = false;
    view.storms[0]!.into = -1;
    view.tornado!.storm = 1;
    step();
    expect(marks().map((mark) => mark?.[2])).toEqual([undefined, true, undefined, undefined]);
    //  Out of the match none is mine.
    trucks[5]!.isOut = true;
    step();
    expect(marks()).toEqual([undefined, undefined, undefined, undefined]);
});

it("tells nothing in the seconds after the final's last one, and then my place", () => {
    const { cars, view, marks, step, find, say } = open(royale.roundSeconds[2]! - 4);
    cars[5]!.position.set(0, 0, 0);
    Object.assign(view, { round: 2, isFinal: true, goOn: 1, left: 4, isDouble: true, times: 3 });
    //  What is said to one who comes has gone by then.
    step(3.5);
    const called: unknown[] = [];
    onTestFinished(hear(({ kind, tone }) => void (kind === ChaseEvent.Called && called.push(tone))));
    const has = (name: string, state: string) => find(name).classList.contains(state);
    expect([marks()[0], say("chase-call"), has("chase", "is-done")]).toEqual([["in", "100 m", true], "1", false]);
    step(0.6);
    for (let tenth = 0; tenth < royale.endSeconds * 10; tenth++) {
        step(0.1);
        expect([has("chase", "is-done"), has("chase-call", "is-in"), has("chase-moment", "is-in"), has("chase-clock", "is-last"), marks(), say("chase-head")]).toEqual([true, false, false, false, [undefined, undefined, undefined, undefined], "Your tornadoFinal"]);
    }
    expect(called).toEqual([]);
    Object.assign(view, { stage: Stage.Board, left: 0 });
    Object.assign(shown, { phase: RoundPhase.Over });
    step();
    expect([has("chase", "is-over"), has("chase", "is-done")]).toEqual([true, false]);
});

it("has nothing of the play in the picture from the final's last second until the last picture is up", () => {
    const { view, step, find } = open(royale.roundSeconds[2]! - 4);
    const sheet = document.head.appendChild(document.createElement("style"));
    sheet.textContent = readFileSync("src/hud/finish.css", "utf8");
    onTestFinished(() => sheet.remove());
    const seen = () => [...find("chase").children].filter((each) => getComputedStyle(each).visibility !== "hidden").length;
    Object.assign(view, { round: 2, isFinal: true, goOn: 1, left: 4 });
    step(3.5);
    expect(seen()).toBeGreaterThan(5);
    step(0.6);
    expect(seen()).toBe(0);
    //  The match is over, and the dust not yet closed.
    Object.assign(view, { stage: Stage.Board, left: 0 });
    Object.assign(shown, { phase: RoundPhase.Over });
    step();
    expect(seen()).toBe(0);
});

it("keeps the mark on my storm itself as I turn, and lets it glide to the edge and back", () => {
    const { cars, camera, step, host } = open();
    cars[5]!.position.set(0, 0, 0);
    const read = () => {
        const mark = host.querySelector<HTMLElement>(".chase-flag.is-mine")!;
        const [, x, y] = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(mark.style.transform)!.map(Number);
        return { x: x!, y: y!, side: mark.dataset["side"] };
    };
    const at = new Vector3();
    step();
    let last = read();
    const seen = new Set<string | undefined>();
    //  A quick turn away and back, at 60 pictures a second.
    for (let frame = 0; frame < 240; frame++) {
        camera.rotation.y = Math.sin((frame / 240) * Math.PI) * 1.4;
        camera.updateMatrixWorld();
        step(1 / 60);
        const now = read();
        seen.add(now.side);
        expect(Math.hypot(now.x - last.x, now.y - last.y), `picture ${frame}`).toBeLessThan(90);
        last = now;
    }
    expect([...seen]).toEqual(["in", "right"]);
    step(1);
    at.set(0, 46, -100).project(camera);
    expect(read().x).toBeCloseTo(((at.x + 1) / 2) * 1600, 0);
});

it("counts who is left in one place, in every stage, down one by one as they go", () => {
    const { view, trucks, step, find } = open();
    const read = () => [find("chase-left").textContent, find("chase-left").style.display];
    Object.assign(view, { running: 32 });
    step();
    expect(read()).toEqual(["32of 32 trucks left", ""]);
    Object.assign(view, { stage: Stage.Cut, left: 10, running: 16 });
    step(0.3);
    const [on] = read();
    expect(parseInt(on!)).toBeGreaterThan(16);
    expect(parseInt(on!)).toBeLessThan(32);
    step(2);
    expect(read()).toEqual(["16of 32 trucks left", ""]);
    trucks[5]!.isOut = true;
    step();
    expect(read()).toEqual(["16of 32 trucks left", ""]);
    Object.assign(view, { stage: Stage.Round, round: 2, isFinal: true, goOn: 0, left: 60, running: 8 });
    step(2);
    expect(read()).toEqual(["8of 32 trucks left", ""]);
    //  It never counts up from a match before.
    Object.assign(view, { stage: Stage.Count, round: 0, left: 5, running: 32 });
    step(1 / 60);
    expect(read()).toEqual(["32of 32 trucks left", ""]);
});

it("says the match's own size beside who is left, in fewer words by finger", () => {
    const read = (isTouch: boolean, trucks: number) => {
        const { view, step, find, sizes } = open(40, isTouch);
        Object.assign(view, { running: 8 });
        sizes.trucks = trucks;
        step(3);
        return find("chase-left-words").textContent;
    };
    expect([read(false, 32), read(true, 32), read(false, 16), read(true, 16)]).toEqual(["of 32 trucks left", "of 32 left", "of 16 trucks left", "of 16 left"]);
});

it("tells of the driver I watch as theirs, once I am out", () => {
    const { cars, marks, step, host, find } = open();
    cars[5]!.isMine = false;
    cars[5]!.position.set(0, 0, 0);
    step();
    expect([marks()[0], marks()[1], find("chase-head-name").textContent]).toEqual([["in", "100 m", true], undefined, "Their tornado"]);
    expect(host.querySelector(".chase-row.is-mine .chase-row-name")!.textContent).toBe("T5");
});

/** The names over trucks that stand in the picture, by their truck's seat. */
const namedIn = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>(".chase-tag")].filter((tag) => tag.style.display !== "none").map((tag) => tag.querySelector(".chase-name")!.textContent).sort();

it("names the trucks near mine, a friend however far, and nobody else, the closest to the storm neither", () => {
    const { cars, step, host, asks } = open();
    cars[5]!.position.set(0, 0, -12);
    asks.friends = [12];
    const spots: Record<number, [number, number]> = { 0: [-14, -40], 2: [16, -45], 3: [-30, -50], 1: [20, -90], 8: [-60, -120], 12: [60, -260] };
    for (const [index, car] of cars.entries()) if (index !== 5) car.position.set(spots[index]?.[0] ?? 0, 0, spots[index]?.[1] ?? 400);
    step(1);
    expect(namedIn(host)).toEqual(["T0", "T12", "T2", "T3"]);
    expect([...host.querySelectorAll(".chase-tag.is-friend .chase-name")].map((name) => name.textContent)).toEqual(["T12"]);
    //  The letters over a wind-up lie on the truck's own paint: light ones wherever that is no pale paint.
    for (const tag of host.querySelectorAll<HTMLElement>(".chase-tag")) if (tag.style.display !== "none") expect(tag.classList.contains("is-dim")).toBe(!isPale(readPaint(Number(tag.querySelector(".chase-name")!.textContent!.slice(1)))));
});

it("changes no name for a hit, a slam or a truck in the air", () => {
    const { cars, step, host } = open();
    cars[5]!.position.set(0, 0, -12);
    for (const [index, car] of cars.entries()) if (index !== 5) car.position.set(index < 3 ? -16 + index * 16 : 0, 0, index < 3 ? -40 : index === 3 ? -95 : 400);
    step(1);
    const was = namedIn(host);
    expect(was).toEqual(["T0", "T1", "T2"]);
    Object.assign(cars[0]!, { shovedBy: 5, shovedAge: 0.1, blowAge: 0.1 });
    Object.assign(cars[3]!, { slamAge: 0.1, slamSide: 1 });
    for (let frame = 0; frame < 30; frame++) {
        step(1 / 60);
        expect(namedIn(host)).toEqual(was);
    }
});

it("names whom I watch, also once they are out", () => {
    const { cars, trucks, step, host } = open();
    cars[5]!.isMine = false;
    trucks[5]!.isOut = trucks[1]!.isOut = true;
    for (const [index, car] of cars.entries()) car.position.set(index * 9, 0, index < 6 && index !== 5 ? -40 : 400);
    cars[5]!.position.set(0, 0, -20);
    step(1);
    expect(namedIn(host)).toEqual(["T0", "T2", "T3", "T4", "T5"]);
});

it("keeps to four names on a phone", () => {
    const { cars, step, host } = open(40, true);
    cars[5]!.position.set(0, 0, -12);
    for (const [index, car] of cars.entries()) if (index !== 5) car.position.set((index - 4) * 9, 0, index < 9 ? -45 : 400);
    step(1);
    expect(namedIn(host)).toHaveLength(4);
});

it("says once, as I come to another storm, that it pays me nothing", () => {
    const { cars, storms, step, find, say } = open();
    Object.assign(storms[1]!, { x: 0, z: -500 });
    cars[5]!.position.set(0, 0, -420);
    step();
    expect([say("chase-big"), say("chase-small"), say("chase-state-name")]).toEqual(["No points from this tornado", "", ""]);
    step(4.5);
    expect([find("chase-moment").classList.contains("is-in"), say("chase-state-name")]).toEqual([false, "No points here"]);
    cars[5]!.position.set(0, 0, -300);
    step(4.5);
    expect(say("chase-state-name")).toBe("6th closest");
});

it("says it as soon as the call that stood is gone, and nothing beside a word in the middle", () => {
    const { cars, storms, view, step, find, say } = open();
    Object.assign(storms[1]!, { x: 0, z: -500 });
    Object.assign(view, { left: 14.6, isDouble: true, times: 2 });
    step();
    cars[5]!.position.set(0, 0, -420);
    step();
    expect([find("chase-call").classList.contains("is-in"), say("chase-state-name"), say("chase-big")]).toEqual([true, "", ""]);
    step(3);
    expect(say("chase-big")).toBe("No points from this tornado");
});

it("has no head over the board while I have no truck and watch nobody", () => {
    const { step, find } = open();
    step();
    expect(find("chase-head").style.display).toBe("");
    shown.mine = undefined;
    step();
    expect(find("chase-head").style.display).toBe("none");
});

it("shows nothing of the round while the match fills, and its start the same as ever after", () => {
    const { view, step, find, say, marks } = open(-600);
    shown.phase = "warm" as RoundPhase;
    Object.assign(view, { stage: Stage.Count, left: 600, isWarm: true });
    step(0.5);
    const root = find("chase");
    expect([root.classList.contains("is-warm"), root.dataset["now"], say("chase-big"), marks().filter(Boolean)]).toEqual([true, "fills", "", []]);
    expect(root.textContent).not.toContain("is closest");
    shown.phase = RoundPhase.Ready;
    Object.assign(view, { left: 4, isWarm: undefined });
    step();
    expect([root.classList.contains("is-warm"), root.dataset["now"], say("chase-big")]).toEqual([false, "count", "Drive to your tornado"]);
});

it("tells one sentence in the count and none at the go, and names my mark for five seconds after it", () => {
    const { cars, view, step, find, say, marks } = open(-4);
    cars[5]!.position.set(0, 0, 0);
    shown.phase = RoundPhase.Ready;
    Object.assign(view, { stage: Stage.Count, left: 3 });
    step(1);
    expect([say("chase-big"), say("chase-small"), find("chase-moment").classList.contains("is-in")]).toEqual(["Drive to your tornado", "", true]);
    expect([say("chase-clock"), say("chase-plate"), Number(say("chase-call"))]).toEqual([readClock(royale.roundSeconds[0]!), "\u00a0", Math.ceil(view.left)]);
    expect(marks()[0]).toEqual(["in", "100 m", true]);
    shown.phase = RoundPhase.Storm;
    Object.assign(view, { stage: Stage.Round, left: royale.roundSeconds[0]! });
    step(0.8);
    expect([find("chase-moment").classList.contains("is-in"), say("chase-call")]).toEqual([false, "Go"]);
    expect([marks()[0], find("chase-plate-words").style.visibility]).toEqual([["in", "100 m", true], "hidden"]);
    //  The go is gone: the rule comes, and my mark has its name.
    step(0.3);
    expect([find("chase-moment").classList.contains("is-in"), say("chase-big"), say("chase-small"), find("chase-call").classList.contains("is-in")]).toEqual([false, "Drive to your tornado", "", false]);
    expect([marks()[0], say("chase-plate-words"), find("chase-plate-words").style.visibility]).toEqual([["in", "Your tornado100 m", true], "Top 4 make round 2", ""]);
    step(5);
    expect(marks()[0]).toEqual(["in", "100 m", true]);
});

it("keeps my mark under the words also where they moved and kept their size", () => {
    const { cars, view, step, find, host } = open(-4);
    cars[5]!.position.set(0, 0, 0);
    shown.phase = RoundPhase.Ready;
    Object.assign(view, { stage: Stage.Count, left: 3 });
    const high = () => Number(/, ([-\d.]+)px\)/.exec(host.querySelector<HTMLElement>(".chase-flag.is-mine")!.style.transform)![1]);
    const words = vi.spyOn(find("chase-moment"), "getBoundingClientRect");
    const line = vi.spyOn(find("chase-big"), "getBoundingClientRect").mockReturnValue({ left: 0, right: 1600 } as DOMRect);
    onTestFinished(() => (words.mockRestore(), line.mockRestore()));
    words.mockReturnValue({ left: 0, right: 0, top: 0, bottom: 600, width: 0 } as DOMRect);
    step(1.5);
    const was = high();
    words.mockReturnValue({ left: 0, right: 0, top: 0, bottom: 700, width: 0 } as DOMRect);
    step(1.2);
    expect(high() - was).toBeCloseTo(100, 0);
});

it("keeps my mark under the words until they have faded", () => {
    const { cars, view, step, find, host } = open();
    cars[5]!.position.set(0, 0, 0);
    const high = () => Number(/, ([-\d.]+)px\)/.exec(host.querySelector<HTMLElement>(".chase-flag.is-mine")!.style.transform)![1]);
    const words = vi.spyOn(find("chase-moment"), "getBoundingClientRect").mockReturnValue({ left: 0, right: 0, top: 0, bottom: 600, width: 0 } as DOMRect);
    const line = vi.spyOn(find("chase-big"), "getBoundingClientRect").mockReturnValue({ left: 0, right: 1600 } as DOMRect);
    onTestFinished(() => (words.mockRestore(), line.mockRestore()));
    step();
    Object.assign(view, { stage: Stage.Cut, left: 12 });
    step(0.1);
    let was = 0;
    for (; find("chase-moment").classList.contains("is-in"); step(1 / 60)) was = high();
    expect(was).toBeGreaterThan(500);
    //  They go out in a quarter of a second.
    step(0.25);
    expect(high()).toBeCloseTo(was, 0);
    step(1);
    expect(high()).toBeLessThan(was - 100);
});

it("never lays the marks of two storms on each other", () => {
    const watched: (() => void)[] = [];
    vi.stubGlobal("ResizeObserver", class {
        constructor(read: (entries: unknown[]) => void) { watched.push(() => read([])); }
        observe() {}
        disconnect() {}
    });
    onTestFinished(() => void vi.unstubAllGlobals());
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(170);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(80);
    const { cars, storms, step, host } = open();
    cars[5]!.position.set(0, 0, 0);
    for (const read of watched) read();
    const far = [490, -600] as const;
    const readBoxes = () =>
        [...host.querySelectorAll<HTMLElement>(".chase-flag.is-in")].map((mark) => {
            const [, x, y] = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(mark.style.transform)!.map(Number);
            return { left: x!, top: mark.dataset["side"] === "in" || mark.classList.contains("is-mine") ? y! - 80 : y! };
        });
    //  Two behind each other in the picture, and one at its side with one just past its edge.
    //  Mine is always there, and another only where it has room beside its storm.
    for (const [seen, places] of [[2, [[0, -100], [3, -197], [-67, -167], [87, -140]]], [1, [far, [150, -80], [130, -90], [0, -190]]], [2, [[900, 300], [0, -150], [150, -80], [4, -197]]]] as const) {
        for (const [index, [x, z]] of places.entries()) Object.assign(storms[index]!, { x, z });
        step();
        const boxes = readBoxes();
        expect(boxes.length).toBeGreaterThanOrEqual(seen);
        for (const [index, one] of boxes.entries()) for (const other of boxes.slice(0, index)) expect(Math.abs(one.left - other.left) >= 169 || Math.abs(one.top - other.top) >= 79, JSON.stringify(boxes)).toBe(true);
    }
});

it("shows places and points of the same second", () => {
    const { cars, step, host } = open();
    //  The page has newer points of one that is ranked behind another.
    cars[14]!.points = 5000;
    step();
    const points = [...host.querySelectorAll<HTMLElement>(".chase-row")].filter((row) => row.style.display !== "none").map((row) => Number(row.querySelector(".chase-row-time")!.textContent));
    expect(points).toEqual([...points].sort((a, b) => b - a));
});

it("wears my paint on every mark of my storm, whoever leads there", () => {
    const { cars, step, find } = open();
    cars[5]!.position.set(0, 0, 0);
    step();
    expect(["chase-line-mark", "chase-head", "chase-flag"].map((name) => find(name).style.getPropertyValue("--paint"))).toEqual([readPaint(5), readPaint(5), readPaint(5)]);
});

it("shows no place in a round until somebody has points in it", () => {
    const { view, trucks, host, step, find, say } = open(0.5);
    const kept = trucks.map((truck) => truck.points);
    for (const truck of trucks) truck.points = 0;
    step();
    const places = () => [...host.querySelectorAll<HTMLElement>(".chase-row")].filter((row) => row.style.display !== "none").map((row) => row.querySelector(".chase-row-place")!.textContent).join("");
    //  Its room is kept, so the rule under it never moves.
    expect([find("chase-plate-chip").style.visibility, say("chase-plate-words"), places()]).toEqual(["hidden", "Top 4 make round 2", ""]);
    for (const [index, truck] of trucks.entries()) truck.points = kept[index]!;
    step();
    //  Nor while the go stands where it would be, as in a final, where trucks score at once.
    expect([say("chase-call"), find("chase-plate-chip").style.visibility]).toEqual(["Go", "hidden"]);
    view.left = royale.roundSeconds[0]! - 0.95;
    step();
    expect([find("chase-plate-chip").style.visibility, say("chase-plate-chip")]).toEqual(["", "6th of 8"]);
    expect(places()).not.toBe("");
});

it.each([false, true])("lists me first and nobody above a line until somebody has points (by finger: %s)", (isTouch) => {
    const { trucks, host, step, find } = open(0.5, isTouch);
    const kept = trucks.map((truck) => truck.points);
    const read = () =>
        [...host.querySelectorAll<HTMLElement>(".chase-row")]
            .filter((row) => row.style.display !== "none")
            .sort((a, b) => Number(a.style.order) - Number(b.style.order))
            .map((row) => row.querySelector(".chase-row-name")!.textContent);
    const isShown = (name: string) => find(name).style.display !== "none";
    for (const truck of trucks) truck.points = 0;
    step();
    expect([read(), isShown("chase-cut")]).toEqual([["You", "T0", "T1", "T2", "T3", "T4", "T6", "T7"], false]);
    for (const [index, truck] of trucks.entries()) truck.points = kept[index]!;
    step();
    expect([read()[0], isShown("chase-cut")]).toEqual(["T0", true]);
});

it("lists nobody while a match's trucks still come, and in round two those that are left, me first", () => {
    const { trucks, cars, view, host, step } = open(0.5);
    const read = () => [...host.querySelectorAll<HTMLElement>(".chase-row")].filter((row) => row.style.display !== "none").sort((a, b) => Number(a.style.order) - Number(b.style.order)).map((row) => row.querySelector(".chase-row-name")!.textContent);
    for (const truck of trucks) truck.points = 0;
    Object.assign(view, { stage: Stage.Count, left: 6 });
    step();
    expect(read()).toEqual([]);
    //  Sixteen are left, and nobody has points in this round yet.
    trucks.splice(16);
    cars.splice(16);
    Object.assign(view, { stage: Stage.Round, round: 1, left: 60 });
    step();
    expect(read()[0]).toBe("You");
    expect(read()).toHaveLength(8);
});

it("shows the keys to drive with until I have driven some metres in a match", () => {
    const { cars, hand, view, host, step } = open(0.5);
    const read = () => [...host.querySelectorAll<HTMLElement>(".chase-tool")].filter((tool) => tool.style.display !== "none").map((tool) => tool.querySelector(".chase-key")!.textContent);
    const others = ["Q  E", "Space", "Shift"];
    //  Pushed about is not driven, and a key held in the count drives nowhere.
    hand.isSteered = false;
    cars[5]!.velocity.set(0, 0, -20);
    step(1);
    expect(read()).toEqual(["W A S D", ...others]);
    hand.isSteered = true;
    cars[5]!.velocity.set(0, 0, 0);
    step(1);
    expect(read()).toEqual(["W A S D", ...others]);
    cars[5]!.velocity.set(0, 0, -20);
    step(1);
    expect(read()).toEqual(others);
    //  Once is enough, in later rounds too.
    hand.isSteered = false;
    Object.assign(view, { stage: Stage.Count, left: 3 });
    step();
    expect(read()).toEqual(others);
});

it("names a key until I have used it in a match, and then only how ready its tool is", () => {
    const { cars, hand, view, host, step } = open(20);
    const read = () => ["Slam", "Slide", "Boost"].map((label) => {
        const tool = [...host.querySelectorAll<HTMLElement>(".chase-tool")].find((each) => each.querySelector(".chase-tool-label")!.textContent === label)!;
        return tool.style.display === "none" ? "gone" : tool.classList.contains("is-known") ? "known" : "told";
    });
    const mine = cars[5]!;
    mine.slamAge = 99;
    mine.isBoosting = false;
    step();
    expect(read()).toEqual(["told", "told", "told"]);
    mine.slamAge = 0.1;
    step();
    mine.slamAge = 99;
    mine.isBoosting = true;
    step();
    mine.isBoosting = false;
    hand.isSliding = true;
    step();
    hand.isSliding = false;
    //  Once is enough, in later rounds too.
    Object.assign(view, { stage: Stage.Count, left: 3 });
    step();
    expect(read()).toEqual(["known", "gone", "known"]);
});

it("counts to the storms' joining, and says it five seconds after the cut", () => {
    const { cars, storms, view, marks, step, find, say } = open(65);
    cars[5]!.position.set(0, 0, 0);
    Object.assign(view, { left: 10, joinsIn: 16.5 });
    view.storms[1]!.into = 0;
    view.storms[3]!.into = 2;
    step();
    expect(find("chase-map").classList.contains("is-joining")).toBe(false);
    Object.assign(view, { stage: Stage.Cut, left: 7.5, joinsIn: 0.05, running: 16 });
    step(0.02);
    view.left = 6.9;
    storms[1]!.isUp = storms[3]!.isUp = false;
    view.storms[1]!.into = view.storms[3]!.into = -1;
    step();
    expect([say("chase-big"), say("chase-small")]).toEqual(["Tornadoes are merging", ""]);
    expect(marks().map((mark) => !!mark)).toEqual([true, false, false, false]);
});

it.each<[boolean, string, string | undefined, string]>([
    [true, "You made round 2", "through", "\u00a0"],
    [false, "", undefined, "OutYou were 6th"],
])("tells me at the cut, and a hit's word does not take it off (in: %s)", (isIn, big, tone, plate) => {
    const { trucks, view, step, find, say } = open(74.9);
    step(0.05);
    if (!isIn) Object.assign(trucks[5]!, { isOut: true, place: 6, outAfter: 0 });
    Object.assign(view, { stage: Stage.Cut, left: 12 });
    const called: unknown[] = [];
    onTestFinished(hear(({ kind, tone }) => void (kind === ChaseEvent.Called && called.push(tone))));
    step(0.5);
    emit({ kind: ChaseEvent.Slammed, seat: 5, by: 2 });
    step(0.2);
    expect([say("chase-big"), find("chase-moment").dataset["tone"], say("chase-plate")]).toEqual([big, tone, plate]);
    expect(called).toEqual([CallTone.Left]);
    view.left = 7;
    step(5);
    expect(find("chase-moment").classList.contains("is-in")).toBe(false);
    //  Counted into the next round only where I drive in it.
    expect([find("chase-call").classList.contains("is-in"), find("chase").classList.contains("is-out")]).toEqual([isIn, !isIn]);
});

it("has one message at a time from the last seconds of a round to the next one, for who goes on", () => {
    const { trucks, view, step, find, say } = open(64);
    //  The bar has told who scores by then.
    step(8);
    const isUp = (name: string) => find(name).classList.contains("is-in");
    /** What the middle says, or else the line under the clock. The big digits of the clock are no message. */
    const told = () => {
        const isCalling = find("chase").classList.contains("is-calling");
        const middle = [isCalling ? say("chase-call") : "", isUp("chase-moment") && !isCalling ? [say("chase-big"), say("chase-small")].filter(Boolean).join(", ") : ""].filter(Boolean);
        return [...middle, find("chase-plate-words").style.visibility === "hidden" ? "" : say("chase-plate-words")!].filter(Boolean);
    };
    const at = (other: Partial<typeof view>, seconds: number) => (Object.assign(view, other), step(seconds), told());
    const place = "Top 4 make round 2";
    expect(at({ left: 14.5, isDouble: true, times: 2 }, 0.1)).toEqual(["Points count double for 15 seconds"]);
    emit({ kind: ChaseEvent.Slammed, seat: 5, by: 2 });
    expect(at({ left: 13.5 }, 0.1)).toEqual(["Points count double for 15 seconds"]);
    expect(at({ left: 9.5 }, 2)).toEqual([place]);
    emit({ kind: ChaseEvent.Slammed, seat: 5, by: 2 });
    expect(at({ left: 7 }, 0.1)).toEqual([place]);
    expect(at({ stage: Stage.Cut, left: 11.9, isDouble: false, times: 1 }, 0.1)).toEqual(["You made round 2"]);
    expect(at({ left: 11.8 }, 2.5)).toEqual(["You made round 2"]);
    expect(at({ left: 9.2 }, 1.9)).toEqual([]);
    expect(at({ left: 7.1 }, 0.2)).toEqual(["Tornadoes are merging"]);
    expect(at({ left: 6.9 }, 2.5)).toEqual(["Tornadoes are merging"]);
    //  Nothing beside the count, whoever hits me.
    emit({ kind: ChaseEvent.Slammed, seat: 5, by: 2 });
    expect(at({ left: 4 }, 1.5)).toEqual([]);
    for (const truck of trucks) truck.points = 0;
    expect(at({ stage: Stage.Round, round: 1, left: royale.roundSeconds[1]! - 0.1 }, 0.1)).toEqual([]);
    expect(at({ left: royale.roundSeconds[1]! - 1 }, 0.2)).toEqual(["Top 4 make the final"]);
    //  Nobody has points yet: the bar has its turn.
    expect(at({ left: royale.roundSeconds[1]! - 5 }, 0.2)).toEqual([]);
});

it("leaves the trucks of the other storms and those who are out off the line at the foot", () => {
    const { trucks, step, find } = open();
    trucks[7]!.isOut = true;
    step();
    expect([...find("chase-line").querySelectorAll<HTMLElement>(".chase-pip")].filter((pip) => pip.style.display !== "none")).toHaveLength(7);
});

it("has no list of points on a match's last picture: the first three trucks stand there", () => {
    const { trucks, view, step, find } = open(250);
    shown.phase = RoundPhase.Over;
    Object.assign(view, { stage: Stage.Board, left: 0, round: 2, isFinal: true, goOn: 0, board: trucks.slice(0, 8) });
    step();
    expect([find("chase-over-board").children.length, find("chase-over-head").textContent]).toEqual([0, ""]);
});

it("holds my marker at the end of the distance line until I am in its range, and tells my metres once while I am not at it", () => {
    const { cars, step, find, marks } = open();
    const own = cars[5]!;
    const read = () => {
        const mark = find("chase-line").querySelector<HTMLElement>(".chase-pip.is-mine")!;
        const isOnFlag = marks().some((each) => each?.[2] && String(each[1]).includes(" m"));
        const isByLine = find("chase-state-far").textContent !== "";
        return [mark.classList.contains("is-far"), mark.textContent, parseFloat(mark.style.left), Number(isOnFlag) + Number(isByLine)];
    };
    const home = own.position.clone();
    for (const [distance, isFar, left, told] of [[860, true, 100, 1], [130, true, 100, 1], [90, true, 100, 1], [76, true, 100, 1], [54, false, 75, 0], [45, false, 62.5, 0], [90, true, 100, 0], [95, true, 100, 1]] as const) {
        own.distance = distance;
        own.position.set(shown.storm.x, home.y, shown.storm.z + distance);
        step();
        expect([distance, ...read()]).toEqual([distance, isFar, "", left, told]);
    }
});

it("tells me to get closer once I have been out of reach for five seconds, whoever has points, and at the bar's scale how near I am", () => {
    const { trucks, cars, step, find, say } = open();
    const own = cars[5]!;
    const at = (distance: number, seconds = 0.1) => {
        own.distance = distance;
        own.position.set(0, 0, distance - 100);
        step(seconds);
        const words = find("chase-plate-words");
        return [say("chase-state-name"), words.style.visibility === "hidden" ? "" : words.textContent];
    };
    for (const truck of trucks) truck.points = 0;
    //  The word that I came in is gone by then.
    expect([at(340, 4.8), at(340, 0.4), at(73)]).toEqual([["", ""], ["", "Get closer to score"], ["", "Get closer to score"]]);
    //  Near enough for its scale it tells who scores, once.
    expect(at(45)).toEqual(["The 3 closest score", ""]);
    //  Five stand nearer, and three of them score. It would score by its distance, and does not yet.
    expect([at(45, 4.1), at(30)]).toEqual([["6th closest", ""], ["", ""]]);
    trucks[0]!.points = 9;
    expect([at(45), at(90), at(90, 5), at(45)].map(([, words]) => words)).toEqual(["Top 4 make round 2", "Top 4 make round 2", "Get closer to score", "Top 4 make round 2"]);
});

it("counts the five seconds on through the hops of rolling ground, and from the start after a flight", () => {
    const { trucks, cars, step, find } = open();
    const own = cars[5]!;
    const isTold = () => find("chase-plate-words").textContent === "Get closer to score";
    for (const truck of trucks) truck.points = 0;
    own.distance = 340;
    const ride = (mode: CarMode, seconds: number) => {
        for (let at = 0; at < seconds; at += 0.1) step((Object.assign(own, { mode, modeAge: at }), 0.1));
    };
    //  A hop in every second.
    for (let second = 0; second < 6; second++) (ride(CarMode.Ground, 0.65), ride(CarMode.Air, 0.35));
    expect(isTold()).toBe(true);
    //  Thrown far, it has no wheels to get closer with.
    ride(CarMode.Air, 1);
    expect(isTold()).toBe(false);
    ride(CarMode.Ground, 4);
    expect(isTold()).toBe(false);
    ride(CarMode.Ground, 1.5);
    expect(isTold()).toBe(true);
});

it("marks nobody's row alone as the one that scores, since three do", () => {
    const { host, step } = open();
    step();
    expect(host.querySelectorAll(".chase-row.is-lead")).toHaveLength(0);
});

it("gives whoever I watch one place: on their row, under the clock and in the box that names them", () => {
    const { trucks, cars, view, step, say, find, asks } = open(50);
    shown.watched = 2;
    onTestFinished(() => void (shown.watched = -1));
    shown.mine = cars[2]!;
    cars[5]!.isMine = false;
    asks.seat = 2;
    const read = () => [Number(find("chase-row.is-mine").querySelector(".chase-row-place")!.textContent), parseInt(say("chase-plate")!) || 0, readWatchedPlace(asks.told!.view)];
    for (let turn = 0; turn < 30; turn++) {
        for (const truck of trucks.slice(0, 8)) truck.points = 100 + ((truck.seat * 37 + turn * 53) % 97) * 10;
        step(1 / 60);
        const [row, ...others] = read();
        expect([turn, ...others]).toEqual([turn, row, row]);
    }
    //  As a round starts from 0 their row stands first with no number, and nothing else tells one.
    for (const truck of trucks) truck.points = 0;
    view.round = 1;
    step(1 / 60);
    expect(read()).toEqual([0, 0, 0]);
});

it("marks the rows of my friends, and nobody else's", () => {
    const { host, step, asks } = open();
    asks.friends = [3, 12];
    step();
    expect([...host.querySelectorAll(".chase-row.is-friend .chase-row-name")].map((name) => name.textContent)).toEqual(["T3"]);
});

it("keeps every truck's name off the words of the count and off the map's, by finger too", () => {
    const boxes = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        const [left, top, width, height] = this.classList.contains("chase-map") ? [1300, 20, 280, 480] : this.closest(".chase-big") ? [500, 100, 600, 380] : this.classList.contains("chase") ? [0, 0, 1600, 900] : [0, 0, 0, 0];
        return { left, right: left + width, top, bottom: top + height, width, height } as DOMRect;
    });
    onTestFinished(() => boxes.mockRestore());
    const watched: (() => void)[] = [];
    vi.stubGlobal("ResizeObserver", class {
        constructor(read: (entries: unknown[]) => void) { watched.push(() => read([])); }
        observe() {}
        disconnect() {}
        unobserve() {}
    });
    onTestFinished(() => void vi.unstubAllGlobals());
    const { cars, view, step, host } = open(40, true);
    const named = () => [...host.querySelectorAll<HTMLElement>(".chase-tag")].filter((tag) => tag.style.display !== "none").map((tag) => tag.querySelector(".chase-name")!.textContent).sort();
    //  One where the words will stand, one under the map, one clear of both.
    for (const [index, car] of cars.entries()) car.position.set([3, 17, -14][index] ?? 0, 2, index < 3 ? -20 : 400);
    cars[5]!.position.set(0, 0, -6);
    step(4);
    expect(named()).toEqual(["T0", "T1", "T2"]);
    //  Before its last three seconds: the digits have a box of their own.
    Object.assign(view, { stage: Stage.Count, left: 8 });
    for (const read of watched) read();
    step(1);
    expect(named()).toEqual(["T2"]);
});

it("says nothing over the page of who is out", () => {
    const { view, trucks, step, find } = open();
    const isSaid = () => find("chase-moment").classList.contains("is-in");
    step();
    trucks[5]!.isOut = true;
    Object.assign(view, { stage: Stage.Cut, left: 10 });
    step();
    emit({ kind: ChaseEvent.Slammed, seat: 5, by: 2 });
    step();
    expect(isSaid()).toBe(false);
});

it("tells nothing in the lobby of two storms that became one", () => {
    const { step, find, leave } = open();
    step();
    shown.news.joinedAge = 0.5;
    leave();
    expect([shown.phase, find("chase-moment").classList.contains("is-in")]).toEqual([RoundPhase.Storm, false]);
});

it("takes no words of the match along to the lobby", () => {
    const { view, step, find, leave } = open();
    const isSaid = () => find("chase-moment").classList.contains("is-in");
    step();
    Object.assign(view, { stage: Stage.Cut, left: 10 });
    step();
    expect(isSaid()).toBe(true);
    leave();
    expect(isSaid()).toBe(false);
});

it("takes the words of the count away at the go", () => {
    const { view, step, find, say } = open(0);
    const isSaid = () => find("chase-moment").classList.contains("is-in");
    Object.assign(view, { stage: Stage.Count, left: 0 });
    step();
    expect([isSaid(), say("chase-big"), say("chase-call")]).toEqual([true, "Drive to your tornado", "1"]);
    Object.assign(view, { stage: Stage.Round, left: royale.roundSeconds[0]! });
    step(0.05);
    expect([isSaid(), say("chase-call")]).toEqual([false, "Go"]);
});

it("heads the board in a cut as the result it is", () => {
    const { view, step, say } = open();
    step();
    expect(say("chase-head")).toContain("Round 1");
    Object.assign(view, { stage: Stage.Cut, left: 10 });
    step();
    expect(say("chase-head")).toBe("Your tornadoResult");
});

it("keeps the points of a run under what the match tells", () => {
    const watched: (() => void)[] = [];
    vi.stubGlobal("ResizeObserver", class {
        constructor(read: (entries: unknown[]) => void) { watched.push(() => read([])); }
        observe() {}
        disconnect() {}
    });
    onTestFinished(() => void vi.unstubAllGlobals());
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(80);
    const { cars, storms, step, find, say } = open();
    vi.spyOn(find("chase-moment"), "getBoundingClientRect").mockReturnValue({ left: 0, right: 1600, top: 250, bottom: 330, width: 1600 } as DOMRect);
    for (const read of watched) read();
    Object.assign(cars[5]!, { share: 1, run: 96 });
    //  High in the picture.
    cars[5]!.position.set(0, 14, -40);
    Object.assign(storms[0]!, { z: -900 });
    Object.assign(storms[1]!, { x: 0, z: -80 });
    step(0.3);
    expect(say("chase-big")).toBe("No points from this tornado");
    const foot = Number(/, ([-\d.]+)px\)/.exec(find("chase-run").style.transform)![1]);
    //  Its place is its lower edge.
    expect(foot - 80).toBeGreaterThan(330);
});

it("counts into a later round on the clock alone, with the ticks still heard", () => {
    const { view, step, find } = open(royale.roundSeconds[0]! - 0.1);
    const called: unknown[] = [];
    onTestFinished(hear(({ kind, tone }) => void (kind === ChaseEvent.Called && called.push(tone))));
    const read = () => [find("chase").classList.contains("is-later"), find("chase-clock").classList.contains("is-near")];
    step(0.05);
    expect(read()).toEqual([false, false]);
    Object.assign(view, { stage: Stage.Cut, left: royale.rests });
    step(1);
    expect(read()).toEqual([true, false]);
    step(royale.rests - 1.5);
    expect(read()).toEqual([true, true]);
    expect(find("chase-clock").textContent).toBe("0:01");
    Object.assign(view, { stage: Stage.Round, round: 1, goOn: 4, left: royale.roundSeconds[1]! });
    step(0.2);
    expect(read()).toEqual([true, false]);
    expect(called.slice(-3)).toEqual([CallTone.Count, CallTone.Count, CallTone.Go]);
});

it.each([
    [844, 390],
    [667, 375],
    [390, 844],
])("keeps every mark off a phone's stick and buttons, and on its side: %s by %s", (wide, tall) => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(wide);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(tall);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(90);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(36);
    const watched: (() => void)[] = [];
    vi.stubGlobal("ResizeObserver", class {
        constructor(read: (entries: unknown[]) => void) { watched.push(() => read([])); }
        observe() {}
        disconnect() {}
    });
    onTestFinished(() => void vi.unstubAllGlobals());
    const { cars, storms, step, host } = open(40, true);
    cars[5]!.position.set(0, 0, 0);
    for (const read of watched) read();
    //  In the picture at both of its sides, and mine past each of its edges.
    for (const [places, count] of [[[[380, -450], [-380, -450], [0, -300], [60, -600]], undefined], [[[900, 300], [0, 300], [90, 300], [-90, 300]], 1], [[[-900, 300], [0, 300], [90, 300], [-90, 300]], 1]] as const) {
        for (const [index, [x, z]] of places.entries()) Object.assign(storms[index]!, { x, z });
        step();
        const seen = [...host.querySelectorAll<HTMLElement>(".chase-flag.is-in")];
        //  Another in the picture is told off only where it finds room beside its storm.
        expect(seen.filter((mark) => mark.classList.contains("is-mine"))).toHaveLength(1);
        if (count) expect(seen).toHaveLength(count);
        for (const mark of seen) {
            const [, x, y] = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(mark.style.transform)!.map(Number);
            const foot = mark.dataset["side"] === "in" || mark.classList.contains("is-mine") ? y! : y! + 36;
            const { side } = mark.dataset;
            //  Mine is on its storm, or at the very edge: a small arrow there lies beside the buttons, which stand in from it.
            if (side !== "in") expect(side === "left" ? x! - 45 : wide - x! - 45).toBeLessThan(14);
            if (mark.classList.contains("is-mine")) continue;
            //  The slam's button starts 226 px from the side. The smallest phones have no room for that and for both sides.
            const clear = wide < 700 ? 200 : 240;
            //  One in the picture that finds no room there goes under it, unseen.
            if (foot > tall - 230 && foot - 36 < tall && wide > tall) expect(Math.min(x! - 45, wide - x! - 45)).toBeGreaterThanOrEqual(clear);
        }
    }
});

it("never has two sentences on the screen, at any moment of a match", () => {
    const { trucks, cars, storms, view, host, hand, step, find } = open(0);
    hand.isSteered = true;
    const isSeen = (each: HTMLElement) => each.style.visibility !== "hidden" && each.style.display !== "none" && !!each.textContent;
    const isIn = (name: string) => find(name).classList.contains("is-in");
    //  A place, a digit and the go are no sentence, and neither is the name of a mark.
    const read = () => [
        ...(isIn("chase-moment") && !host.querySelector(".is-calling") ? [find("chase-big"), find("chase-small")] : []),
        ...(isIn("chase-call") && !["count", "last", "go"].includes(find("chase-call").dataset["tone"]!) ? [find("chase-call")] : []),
        find("chase-plate").querySelector<HTMLElement>(".chase-plate-words")!,
        find("chase-state-name"),
    ].filter(isSeen).map(({ textContent }) => textContent!).filter((words) => !/^(\d+(st|nd|rd|th) c|C)losest$/.test(words));
    const told: string[] = [];
    const run = (seconds: number) => {
        for (let at = 0; at < seconds; at += 0.1) {
            step(0.1);
            const now = read();
            expect(now.length, `${view.stage} ${view.round} ${view.left.toFixed(1)}: ${now.join(" | ")}`).toBeLessThanOrEqual(1);
            const words = now[0] ?? (isIn("chase-call") && find("chase-call").dataset["tone"] === "go" ? "Go" : "");
            if (words && words !== told.at(-1)) told.push(words);
        }
    };
    const pays = (points: number) => trucks.forEach((truck) => (truck.points = points && points - truck.seat * 10));
    for (const round of [0, 1, 2]) {
        pays(0);
        for (const car of cars) car.distance = 380;
        Object.assign(view, { round, isFinal: round === 2, goOn: round === 2 ? 1 : 4, isDouble: false, times: 1, joinsIn: undefined });
        if (round === 0) {
            Object.assign(view, { stage: Stage.Count, left: 3 });
            Object.assign(shown, { phase: RoundPhase.Ready });
            run(2.9);
        }
        Object.assign(view, { stage: Stage.Round, left: royale.roundSeconds[round]! });
        Object.assign(shown, { phase: RoundPhase.Storm });
        run(7);
        cars[5]!.distance = 60;
        run(3);
        pays(500);
        run(6);
        cars[5]!.distance = 380;
        run(4);
        Object.assign(view, { left: royale.doubleSeconds, isDouble: true, times: 2 });
        run(royale.doubleSeconds - 2);
        //  The closest are in the air: from as far off as I am I score, and nobody tells me to get closer for it.
        if (round === 2) cars[5]!.share = 0.25;
        run(1.9);
        if (round === 2) {
            //  What stands after the final's last second, too.
            Object.assign(view, { isDouble: false, times: 1 });
            run(1);
            break;
        }
        Object.assign(view, { stage: Stage.Cut, left: royale.cutSeconds, isDouble: false, times: 1, joinsIn: royale.cutSeconds });
        view.storms[1]!.into = 0;
        Object.assign(storms[1]!, { x: 60, z: -160 });
        run(royale.cutSeconds - 0.1);
        view.storms[1]!.into = -1;
    }
    expect(told).toMatchInlineSnapshot(`
      [
        "Drive to your tornado",
        "Go",
        "Top 4 make round 2",
        "Get closer to score",
        "The 3 closest score",
        "Top 4 make round 2",
        "Points count double for 15 seconds",
        "Get closer to score",
        "You made round 2",
        "Tornadoes are merging",
        "Go",
        "Top 4 make the final",
        "Get closer to score",
        "Top 4 make the final",
        "Points count double for 15 seconds",
        "Get closer to score",
        "You made the final",
        "Tornadoes are merging",
        "Go",
        "Get closer to score",
        "Points count double for 15 seconds",
        "Get closer to score",
      ]
    `);
});
