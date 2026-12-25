// @vitest-environment node
import type { TestPage, TestRoom } from "@spawnite/room/testing";
import { afterEach, expect, it, vi } from "vitest";
import { readEndRows } from "../src/hud/outWords";
import { RoundPhase } from "../src/round/roundRecord";
import { royale } from "../src/royale/numbers";
import { readMatchView } from "../src/royale/page";
import { readMatchEnd } from "../src/royale/rules";
import { comesAt, finish, stepFinish } from "../src/views/camera/finish";
import { readFirst, stepTopThree } from "../src/views/camera/topThree";
import { stepWatch } from "../src/views/camera/watch";
import { clearStage, flashesAt, leap, namedAt, winnerStage } from "../src/views/camera/winner";
import { type ShownCar, shown, stepShown } from "../src/views/scene";
import { Finale } from "../src/views/sound/finale";
import type { Mix } from "../src/views/sound/mix";
import { clockOf, putBack, reach, roundOf, skipTo, trucksOf } from "./royaleRoom";

vi.setConfig({ testTimeout: 120_000 });
afterEach(() => (clearStage(), Object.assign(finish, { age: -1, winner: -1, place: 0, trucks: 0 }), putBack()));

const look = (page: TestPage, pictures = 1) => {
    for (let picture = 0; picture < pictures; picture++) {
        if (!stepWatch(page.world, 1 / 60)) (stepTopThree(page.world, 1 / 60), stepFinish(page.world, 1 / 60), stepShown(page.world, 1 / 60));
    }
    return { ...finish };
};
const lookAnew = (page: TestPage) => (Object.assign(finish, { age: -1 }), look(page));
const placeOf = (room: TestRoom, name: string) => trucksOf(room.world).find((each) => each.name === name)!;

it("tells each driver of the final their place while everybody still drives, and it never changes", async () => {
    const { room, pages } = await reach(230, ["Ada", "Bea"], true);
    await skipTo(room, readMatchEnd() - 0.5);
    expect(lookAnew(pages[0]!)).toMatchObject({ age: -1, place: 0 });
    //  A page's clock is a little before the room's.
    await room.play(0.5 + comesAt - 0.25);
    //  The end is heard alone first.
    expect(lookAnew(pages[0]!).age).toBe(-1);
    await room.play(0.4);
    const winner = trucksOf(room.world).find(({ isOut, place }) => !isOut && place === 1)!.seat;
    const seen = () => [lookAnew(pages[0]!), lookAnew(pages[1]!)].map(({ age, ...rest }) => (expect(age).toBeGreaterThanOrEqual(0), rest));
    const told = ["Ada", "Bea"].map((name) => ({ winner, place: placeOf(room, name).place, trucks: 32 }));
    expect(told.every(({ place }) => place >= 1 && place <= 8)).toBe(true);
    expect(seen()).toEqual(told);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
    //  About three seconds of it.
    expect(royale.endSeconds - comesAt).toBeGreaterThan(2.9);
    await room.play(royale.endSeconds - comesAt - 0.4);
    expect(seen()).toEqual(told);
    //  It stays until the dust has closed, and then the first three stand there.
    look(pages[0]!, 6);
    await room.play(0.5);
    expect([roundOf(room.world).phase, look(pages[0]!, 1).place]).toEqual([RoundPhase.Over, told[0]!.place]);
    expect([look(pages[0]!, 40).age, winnerStage.isUp]).toEqual([-1, true]);
});

/** The end's own list and the three beside it, as the card reads them (OutCard.tsx): place, name and points. */
const readEnd = (room: TestRoom, world: TestRoom["world"]) => {
    const { seat, name, paint, overall } = placeOf(room, "Ada");
    const trucks = trucksOf(world);
    const { board } = readMatchView(roundOf(world), trucks, seat, clockOf(world));
    const rows = readEndRows(board, { seat, name, paint, place: overall });
    return { list: rows.map(({ place, name, points }) => [place, name, points]), points: board.map((each) => each.points), first: readFirst(world).map(({ place, name, points }) => [place, name, Math.floor(points)]) };
};

it("ends a whole final with a list in the order of its points, and its first three beside it", async () => {
    const { room, pages } = await reach(readMatchEnd() - 89, ["Ada", "Bea"], true);
    //  Its whole length, nobody's points set.
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Over, { maxSeconds: 100 });
    const atEnd = readEnd(room, room.world);
    //  At once, and again after two seconds, when whatever comes late has come.
    for (const wait of [0.3, 2]) {
        await room.play(wait);
        for (const world of [room.world, ...pages.map((page) => page.world)]) {
            const { list, points, first } = readEnd(room, world);
            expect(points).toEqual([...points].sort((a, b) => b - a));
            expect(points[0]).toBeGreaterThan(0);
            expect(list.map(([place]) => place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
            expect(first).toEqual(list.slice(0, 3));
            expect(list).toEqual(atEnd.list);
        }
    }
}, 240_000);

it("shows one who went out before whose truck it is, and tells no place", async () => {
    const { room, pages } = await reach(230, ["Ada", "Bea"], false);
    await skipTo(room, readMatchEnd() - 0.2);
    await room.play(0.2 + comesAt + 0.2);
    const winner = trucksOf(room.world).find(({ isOut, place }) => !isOut && place === 1)!.seat;
    expect(placeOf(room, "Bea").isOut).toBe(true);
    expect(lookAnew(pages[1]!)).toMatchObject({ winner, place: 0 });
});

it("sounds each rank's own cue once, nothing for who watches, and the first three as the flash shows them", () => {
    const heard: string[] = [];
    const hits: [string, number][] = [];
    const mix = { context: { currentTime: 0 }, duck: () => {}, once: (name: string) => void (winnerStage.isUp && !["arrive", "win"].includes(name) ? hits.push([name, winnerStage.age]) : heard.push(name)) } as unknown as Mix;
    const play = (place: number) => {
        heard.length = 0;
        const finale = new Finale(mix);
        for (let picture = 0; picture < 120; picture++) {
            Object.assign(finish, { age: picture / 60, place, winner: 3 });
            finale.step();
        }
        return [...heard];
    };
    const cues = Array.from({ length: 33 }, (_, place) => play(place));
    expect(cues.slice(0, 4)).toEqual([[], ["win"], ["podium"], ["podium"]]);
    expect(cues.slice(4)).toEqual(cues.slice(4).map(() => ["place"]));
    //  Each is one recording: the mixer deals out any of the takes that share a name before the hyphen.
    const files = Object.keys(import.meta.glob("../src/assets/sounds/*.ogg")).map((path) => path.slice(path.lastIndexOf("/") + 1, -4));
    for (const cue of ["win", "podium", "place", "arrive"]) expect(files.filter((name) => name.split("-")[0] === cue)).toEqual([cue]);
    Object.assign(finish, { age: -1 });
    winnerStage.seat = 3;
    shown.cars = [{ seat: 3, paint: 0 } as ShownCar];
    winnerStage.stands = new Map([3, 5, 8].map((seat) => [seat, { x: 0, z: 0, yaw: 0 }]));
    //  A hit for each name as it comes, the winner's last, and that truck's horn as it lands: on a page that draws slowly too, whose
    //  pictures each count for a tenth of a second at most.
    const lands = namedAt[1] + leap.seconds;
    for (const each of [1 / 60, 0.1]) {
        heard.length = hits.length = 0;
        const finale = new Finale(mix);
        for (let age = 0; age < 2.5; age += each) {
            Object.assign(winnerStage, { isUp: true, age });
            finale.step();
            expect(heard).toEqual(age >= flashesAt ? ["arrive"] : []);
        }
        expect(hits.map(([name]) => name)).toEqual(["place", "place", "place", "hornstart", "hornend"]);
        for (const [index, at] of [namedAt[3], namedAt[2], namedAt[1], lands, lands].entries()) {
            expect(hits[index]![1]).toBeGreaterThanOrEqual(at);
            expect(hits[index]![1] - at).toBeLessThan(each + 1e-6);
        }
    }
    //  The winner's song goes on with the flash, once, and nobody else's page plays it.
    for (const [place, rest] of [[1, ["win", "arrive", "win"]], [2, ["podium", "arrive"]], [8, ["place", "arrive"]], [0, ["arrive"]]] as const) {
        heard.length = 0;
        const whole = new Finale(mix);
        Object.assign(winnerStage, { isUp: false, age: 0 });
        for (let picture = 0; picture < 60; picture++) (Object.assign(finish, { age: picture / 60, place }), whole.step());
        Object.assign(finish, { age: -1 });
        for (let picture = 0; picture < 60; picture++) (Object.assign(winnerStage, { isUp: true, age: picture / 60 }), whole.step());
        expect(heard).toEqual(rest);
    }
});

it("leaves the winner's sounds as they are, and lifts every other page's to them", () => {
    const hear = (place: number) => {
        const levels: [string, number][] = [];
        const ducks: number[] = [];
        const finale = new Finale({ context: { currentTime: 0 }, duck: (_: number, seconds: number) => void ducks.push(seconds), once: (name: string, { level }: { level: number }) => void levels.push([name, Math.round(level * 1000) / 1000]) } as unknown as Mix);
        winnerStage.seat = 3;
        shown.cars = [{ seat: 3, paint: 0 } as ShownCar];
        winnerStage.stands = new Map([3, 5, 8].map((seat) => [seat, { x: 0, z: 0, yaw: 0 }]));
        Object.assign(winnerStage, { isUp: false, age: 0 });
        Object.assign(finish, { age: 0, place });
        finale.step();
        Object.assign(finish, { age: -1 });
        for (let picture = 0; picture < 130; picture++) (Object.assign(winnerStage, { isUp: true, age: picture / 60 }), finale.step());
        return { levels, ducks };
    };
    const hits = [["place", 0.755], ["place", 0.95], ["place", 1.14], ["hornstart", 0.4], ["hornend", 0.4]] as const;
    expect(hear(1)).toEqual({ levels: [["win", 0.95], ["arrive", 0.95], ["win", 0.95], ...hits], ducks: [5.1] });
    //  By their files' own loudness these stand level with the song: 4 dB and 6.5 dB more, and 9 dB for the flash without it.
    const lifted = hits.map(([name, level]) => [name, Math.round(level * 1400) / 1000]);
    expect(hear(2)).toEqual({ levels: [["podium", 1.5], ["arrive", 2.6], ...lifted], ducks: [5.1] });
    for (const place of [4, 8, 32]) expect(hear(place)).toEqual({ levels: [["place", 2], ["arrive", 2.6], ...lifted], ducks: [3.5] });
});
