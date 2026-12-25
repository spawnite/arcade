// @vitest-environment jsdom
import { PerspectiveCamera, Vector3 } from "three";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { CarMode } from "../src/car/drive";
import { buildHud } from "../src/hud/buildHud";
import { Line, RoundPhase } from "../src/round/roundRecord";
import { ChaseEvent, emit } from "../src/views/events";
import { shown } from "../src/views/scene";

beforeEach(() => {
    const was = { ...shown };
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1600);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(900);
    onTestFinished(() => void Object.assign(shown, was));
});

/** A truck in the picture: `x` metres to the right, `far` metres on. */
const truck = (name: string, seat: number, x: number, far: number) =>
    ({
        entity: seat + 1, seat, name, paint: seat, isMine: false, mode: CarMode.Ground, position: new Vector3(x, 0, -far),
        distance: 50, points: 0, told: 0, share: 0, run: 0, slamAge: 9, slamSide: 0, shovedAge: 9, shovedBy: -1, blowAge: 9, struckAge: 9, contactAge: 9, isTumbling: false,
    }) as unknown as (typeof shown.cars)[number];

/** The names over the trucks, as pictures of a sixtieth go by, and how long each stayed up. */
const open = (cars: (typeof shown.cars)[number][]) => {
    const host = document.body.appendChild(document.createElement("div"));
    const hud = buildHud(host);
    onTestFinished(() => (hud.dispose(), host.remove()));
    const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 500);
    camera.position.y = 4;
    camera.updateMatrixWorld();
    Object.assign(shown, { cars, phase: RoundPhase.Storm, isLined: false, clock: 0, stormClock: 40, mine: undefined, closest: undefined });
    const up = () => [...host.querySelectorAll<HTMLElement>(".chase-tag")].filter((tag) => tag.style.display !== "none").map((tag) => tag.textContent);
    const step = (seconds: number, move: (since: number) => void = () => {}) => {
        const stays: Record<string, number> = {};
        for (let frame = 0; frame < seconds * 60; frame++) {
            move(1 / 60);
            shown.clock += 1 / 60;
            hud.step(camera, { line: Line.Off, startedAt: 0 }, false, 1 / 60, true);
            for (const name of up()) stays[name!] = (stays[name!] ?? 0) + 1 / 60;
        }
        return stays;
    };
    return { step, up, host };
};

it("keeps a name that just came up over one nearer that drives before it", () => {
    const [ash, bo] = [truck("Ash", 0, 0, 30), truck("Bo", 1, 30, 20)];
    const { step, up } = open([ash, bo]);
    step(0.3);
    expect(up()).toEqual(["Ash"]);
    bo.position.x = 0.5;
    const { Ash } = step(3);
    expect(Ash).toBeGreaterThan(0.45);
    expect(up()).toEqual(["Bo"]);
});

it("shows no name of a truck that is on its way out of the picture", () => {
    const ash = truck("Ash", 0, 14, 20);
    const { step } = open([ash]);
    const { Ash = 0 } = step(3, (since) => void (ash.position.x += 8 * since));
    expect(Ash === 0 || Ash > 0.7).toBe(true);
});

it("says on the final board what the room gave each driver", () => {
    const cars = [truck("Ash", 0, 0, 30), truck("Bo", 1, 5, 30), truck("Cy", 2, 9, 30)];
    const { step, host } = open(cars);
    step(0.1);
    //  Drawn a moment behind the room, as a page is when the storm ends.
    for (const [index, told] of [812.4, 2950.9, 0].entries()) Object.assign(cars[index]!, { told, points: Math.max(0, told - 9) });
    shown.phase = RoundPhase.Over;
    step(0.1);
    expect([...host.querySelectorAll(".chase-over-row")].map((row) => [".chase-over-name", ".chase-over-time"].map((part) => row.querySelector(part)!.textContent))).toEqual([["Bo", "2950"], ["Ash", "812"], ["Cy", "0"]]);
});

it("keeps a long name whole for a screen reader, in a box of its own that its own words stand beside", () => {
    const long = "FearlessPelican88";
    const [pelican, me] = [truck(long, 0, 0, 30), Object.assign(truck("Me", 1, 40, 20), { isMine: true, boost: 1 })];
    const { step, up, host } = open([pelican, me]);
    Object.assign(shown, { closest: pelican, mine: me });
    step(0.5);
    expect(up()).toEqual([`${long} is closest`]);
    expect(host.querySelector(".chase-tag .chase-name")!.textContent).toBe(long);
    emit({ kind: ChaseEvent.Slammed, seat: 1, by: 0 });
    expect(host.querySelector(".chase-big")!.textContent).toBe(`${long} slammed you`);
    expect(host.querySelector(".chase-big .chase-name")!.textContent).toBe(long);
});
