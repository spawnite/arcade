// @vitest-environment jsdom
import { PerspectiveCamera, Vector3 } from "three";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { CarMode } from "../src/car/drive";
import { buildHud } from "../src/hud/buildHud";
import { CallTone, readCall } from "../src/round/calls";
import { Line, RoundPhase } from "../src/round/roundRecord";
import { makeStormMoment } from "../src/storm/path";
import { ChaseEvent, hear } from "../src/views/events";
import { shown } from "../src/views/scene";

beforeEach(() => {
    const was = { ...shown };
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1600);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(900);
    onTestFinished(() => void Object.assign(shown, was));
});

const truck = (name: string, seat: number, storm: number, distance: number) =>
    ({
        entity: seat + 1, seat, name, paint: seat, storm, distance, isMine: name === "Me", mode: CarMode.Ground, position: new Vector3(0, 0, -20 - seat), velocity: new Vector3(),
        points: 100 - seat, told: 100 - seat, share: 0, run: 0, boost: 1, slamAge: 9, slamSide: 0, shovedAge: 9, shovedBy: -1, blowAge: 9, struckAge: 9, contactAge: 9, isTumbling: false,
    }) as unknown as (typeof shown.cars)[number];

/** Two storms: my own before me, the other `x` metres to my right and `far` on. Ash leads mine, Bo the other. */
const open = ({ x = 60, far = 300, age = 10 } = {}) => {
    const cars = [truck("Me", 0, 0, 50), truck("Ash", 1, 0, 30), truck("Bo", 2, 1, 40), truck("Cy", 3, 1, 44)];
    const storms = [{ ...makeStormMoment(), x: 0, z: -90 }, { ...makeStormMoment(), x, z: -far }];
    Object.assign(shown, {
        cars, storms, mine: cars[0], on: 0, storm: storms[0], leaders: [1, 2], leader: 1, closests: [cars[1], cars[2]], closest: cars[1], phase: RoundPhase.Storm, isLined: false, clock: 100, stormClock: 70, seed: 5,
        news: { storms: [{ x: 0, z: -90, age: 70, share: 1 }, { x, z: -far, age, share: Math.max(0, Math.min(1, 1 + age / 4)) }], announced: age < 4 ? { x, z: -far, age: age + 4 } : null, joinedAge: null },
    });
    const host = document.body.appendChild(document.createElement("div"));
    const hud = buildHud(host);
    onTestFinished(() => (hud.dispose(), host.remove()));
    const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 900);
    camera.position.y = 4;
    camera.updateMatrixWorld();
    const step = (seconds = 0.5) => {
        for (let frame = 0; frame < seconds * 60; frame++) {
            shown.clock += 1 / 60;
            shown.stormClock += 1 / 60;
            if (shown.news.joinedAge !== null) shown.news.joinedAge += 1 / 60;
            hud.step(camera, { line: Line.Off, startedAt: shown.clock - shown.stormClock }, false, 1 / 60, true);
        }
    };
    const other = host.querySelector<HTMLElement>(".chase-far")!;
    return { cars, storms, host, step, other };
};
const rowOf = (host: HTMLElement, name: string) => [...host.querySelectorAll<HTMLElement>(".chase-row")].find((row) => row.querySelector(".chase-row-name")!.textContent === name)!;

it("marks the leader of each storm on the board, and the one of the storm I am not on apart", () => {
    const { host, step } = open();
    step();
    const said = (name: string) => ["is-lead", "is-elsewhere"].map((each) => rowOf(host, name).classList.contains(each));
    expect([said("Ash"), said("Bo"), said("Cy"), said("You")]).toEqual([[true, false], [true, true], [false, false], [false, false]]);
});

it("keeps its rows where a phone counts them, with nothing new before them", () => {
    const { host, step } = open();
    step();
    const board = [...host.querySelector(".chase-board")!.children];
    expect([board.findIndex((each) => each.classList.contains("chase-row")), board.at(-1)!.classList.contains("chase-row")]).toEqual([2, true]);
});

it("counts my place and draws the line among the trucks of my own storm", () => {
    const { host, step } = open();
    step();
    //  Bo and Cy are nearer to their storm than I am to mine.
    const pips = [...host.querySelectorAll<HTMLElement>(".chase-pip")];
    expect(pips.filter((pip) => pip.style.display !== "none")).toHaveLength(2);
});

it("shows where the other storm is, who leads there and how far it is", () => {
    const { cars, step, other } = open();
    step();
    expect(other.classList.contains("is-in")).toBe(true);
    expect(other.dataset["side"]).toBe("in");
    expect(other.textContent).toBe("Bo290 m");
    shown.leaders[1] = -1;
    for (const car of cars) car.storm = 0;
    step();
    expect(other.textContent).toBe("Nobody there290 m");
});

it("stands beside my own storm where the other is behind it, and never on it", () => {
    const { step, other } = open({ x: 5, far: 400 });
    step(2);
    //  Mine is 22 m to a side there, 90 m off, in the middle of a picture 1600 wide.
    const at = Number(/translate\(([-\d.]+)px/.exec(other.style.transform)![1]);
    expect(Math.abs(at - 800)).toBeGreaterThan(180);
});

it.each([["left", -500], ["right", 500]])("points to the %s where the other storm is out of the picture", (side, x) => {
    const { step, other } = open({ x, far: 100 });
    step();
    expect(other.dataset["side"]).toBe(side);
    expect(other.classList.contains("is-in")).toBe(true);
});

it("keeps the names of the trucks off its mark at the picture's edge", () => {
    //  Ash stands before me at the left, just where the mark of a storm behind me is.
    const at = { offsetLeft: 300, offsetTop: 280, offsetWidth: 240, offsetHeight: 160 };
    for (const [key, value] of Object.entries(at)) vi.spyOn(HTMLElement.prototype, key as "offsetLeft", "get").mockReturnValue(value);
    const { cars, host, step, other } = open({ x: -400, far: -50 });
    cars[1]!.position.set(-14, 2, -30);
    const name = () => [...host.querySelectorAll<HTMLElement>(".chase-tag")].filter((tag) => tag.style.display !== "none" && tag.textContent!.startsWith("Ash"));
    step(2);
    expect(other.dataset["side"]).toBe("left");
    expect(name()).toHaveLength(0);
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockReturnValue(1300);
    storm(400);
    step(2);
    expect(name()).toHaveLength(1);
    function storm(x: number) {
        shown.storms[1]!.x = shown.news.storms[1]!.x = x;
    }
});

it("never calls me fourth of the three at my storm, nor says nobody is where a truck was just hit", () => {
    const { cars, host, step, other } = open();
    cars[3]!.storm = 0;
    Object.assign(cars[1]!, { share: 1 });
    Object.assign(cars[3]!, { share: 0.6 });
    shown.leaders[1] = -1;
    step();
    expect(host.textContent).toContain("3rd closest");
    expect(other.textContent).toBe("290 m");
    cars[2]!.storm = 0;
    step();
    expect(host.textContent).toContain("4th closest");
    expect(other.textContent).toBe("Nobody there290 m");
});

it("says which one is mine where I have it out of the picture, and nothing of that with one storm", () => {
    const { storms, cars, host, step } = open();
    storms[0]!.x = shown.news.storms[0]!.x = -900;
    cars[0]!.distance = 112;
    step(1);
    const mark = host.querySelector<HTMLElement>(".chase-find:not(.chase-far)")!;
    expect([mark.classList.contains("is-in"), mark.classList.contains("is-told"), mark.textContent]).toEqual([true, true, "Yours110 m"]);
    shown.news.storms.length = 1;
    step(1);
    expect([mark.classList.contains("is-in"), mark.classList.contains("is-told")]).toEqual([true, false]);
});

it("shows the other storm from the moment it is told of, with nothing yet of who leads there, and nothing before or with one storm", () => {
    const { step, other } = open({ age: -3 });
    shown.leaders[1] = -1;
    step();
    expect(other.classList.contains("is-in")).toBe(true);
    expect(other.classList.contains("is-coming")).toBe(true);
    expect(other.textContent).toBe("290 m");
    shown.news.storms[1]!.share = 0;
    step();
    expect(other.classList.contains("is-in")).toBe(false);
});

it("says who has the one storm as two become one, once", () => {
    const { host, step, cars } = open();
    step();
    const moment = host.querySelector<HTMLElement>(".chase-moment")!;
    Object.assign(shown.news, { joinedAge: 0 });
    shown.news.storms[1]!.share = 0;
    shown.leaders[1] = -1;
    for (const car of cars) car.storm = 0;
    step(1);
    expect(moment.classList.contains("is-in")).toBe(true);
    expect(moment.textContent).toBe("One tornadoAsh is closest");
    Object.assign(shown, { closest: cars[2], closests: [cars[2], undefined] });
    step(0.1);
    expect(moment.textContent).toBe("One tornadoBo is closest");
    step(4);
    expect(moment.classList.contains("is-in")).toBe(false);
});

it.each([
    ["I kept it", 0, "You kept the lead", "good"],
    ["I lost it", 1, "Ash took the lead", "bad"],
])("tells me whether I kept the lead at the joining: %s", (_, leader, words, tone) => {
    const { host, step, cars } = open();
    const lead = (seat: number) => Object.assign(shown, { leaders: [seat, -1], leader: seat, closest: cars[seat], closests: [cars[seat], undefined] });
    lead(0);
    step();
    lead(leader);
    Object.assign(shown.news, { joinedAge: 0 });
    step(1);
    const moment = host.querySelector<HTMLElement>(".chase-moment")!;
    expect(moment.textContent).toBe(`One tornado${words}`);
    expect(moment.dataset["tone"]).toBe(tone);
});

it("takes the leader of a storm I come to for no change of the lead", () => {
    const { step, cars, storms } = open();
    step();
    const leads: number[] = [];
    onTestFinished(hear((note) => void (note.kind === ChaseEvent.Lead && leads.push(note.seat))));
    Object.assign(shown, { on: 1, storm: storms[1], leader: 2, closest: cars[2] });
    cars[0]!.storm = 1;
    step();
    expect(leads).toEqual([]);
    Object.assign(shown, { leaders: [1, 3], leader: 3, closest: cars[3] });
    step();
    expect(leads).toEqual([3]);
});

it("calls the second storm out in one short line, but under the line for one who just came", () => {
    const call = (clock: number, told: number | undefined, came?: number) => readCall(RoundPhase.Storm, -clock, came, told);
    expect(call(56.1, 0.1)).toEqual({ tone: CallTone.Another, words: "Another tornado" });
    expect(call(58.9, 2.9)?.tone).toBe(CallTone.Another);
    expect(call(59.2, 3.2)).toBeUndefined();
    expect(call(56.1, undefined)).toBeUndefined();
    expect(call(57, 1, 180 - 56)?.tone).toBe(CallTone.Joined);
});
