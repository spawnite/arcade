// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OutCard } from "../src/hud/OutCard";
import { seenFor, stands } from "../src/hud/outWords";
import { Moment, takenFor } from "../src/views/camera/moment";

const card = vi.hoisted(() => ({ now: null as object | null, ways: null as object | null }));
vi.mock("@spawnite/engine", async (load) => ({
    ...(await load<object>()),
    useWorld: () => ({}),
    useAction: () => {},
    useWorldRead: (read: { name: string }) => (read.name === "readCard" ? card.now : read.name === "readWays" ? card.ways : null),
}));
const at = (moment: Moment) => (card.now = { moment, head: { big: "You finished 19th", small: "out of 32 trucks" }, line: "You finished 19th of 32", reason: "", name: "Mabel", paint: 0, place: 4, of: 0, isWatchedOut: false, isOut: true, isTold: false, first: [], rows: [] });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
    cleanup();
    card.ways = null;
    vi.useRealTimers();
});

it("leaves the first two seconds after a cut to my own truck, then the large card stands, then the small one", () => {
    const { container, rerender } = render(<OutCard isTouch={false} />);
    const wait = (seconds: number) => act(() => void vi.advanceTimersByTime(seconds * 1000));
    const seen = () => [container.querySelector("h2")?.textContent, document.documentElement.dataset["card"], !!container.querySelector(".is-small")];
    //  The storm still has my truck as the card comes.
    expect(seenFor).toBe(2);
    expect(seenFor).toBeLessThan(takenFor);
    at(Moment.Out);
    rerender(<OutCard isTouch={false} />);
    wait(seenFor - 0.1);
    expect(seen()).toEqual([undefined, undefined, false]);
    wait(0.2);
    expect(seen()).toEqual(["You finished 19th", "large", false]);
    //  The picture goes to somebody else under it, and its time runs on.
    at(Moment.Watching);
    rerender(<OutCard isTouch={false} />);
    wait(stands - 0.2);
    expect(seen()).toEqual(["You finished 19th", "large", false]);
    wait(0.2);
    expect(seen()).toEqual(["You finished 19th", undefined, true]);
});

it("tells who watches the place no more once it stands large", () => {
    const { container, rerender } = render(<OutCard isTouch={false} />);
    at(Moment.Watching);
    rerender(<OutCard isTouch={false} />);
    act(() => void vi.advanceTimersByTime((seenFor + stands + 0.1) * 1000));
    const says = () => [container.querySelector("h2")?.textContent, container.querySelector(".moment-head")?.textContent, container.querySelector(".moment-name b")?.textContent];
    expect(says()).toEqual(["You finished 19th", "You finished 19th of 32", "Mabel"]);
    Object.assign(card.now!, { isTold: true });
    rerender(<OutCard isTouch={false} />);
    expect(says()).toEqual([undefined, undefined, "Mabel"]);
});

const ways = { after: "none", waitsFor: [], driving: 0, pressed: [], isHost: true, inLobby: null, isPrivate: true, seconds: 19, friends: [] };
const rows = [{ seat: 4, place: 1, name: "Maximiliana the Great of Saskatoon", points: 412, paint: 1, isMine: false }, { seat: 9, place: 2, name: "Noor", points: 390, paint: 2, isMine: true }];
const first = [{ seat: 4, name: "Maximiliana the Great of Saskatoon", place: 1, paint: 1, isMine: false }, { seat: 9, name: "Noor", place: 2, paint: 2, isMine: true }, { seat: 2, name: "Odette", place: 3, paint: 3, isMine: false }];

it.each([
    ["one of the final", { isOut: false }],
    ["one who went out before it", { isOut: true }],
])("shows %s the first three with place and name, and the two ways when they always came", (_, who) => {
    card.ways = ways;
    const { container, rerender } = render(<OutCard isTouch={false} />);
    const words = () => [...container.querySelectorAll(".moment-first")].map((each) => each.textContent);
    const buttons = () => container.querySelectorAll("button").length;
    const list = () => [...container.querySelectorAll(".moment-rows li")].map((each) => [each.textContent, each.classList.contains("is-mine")]);
    const told = ["1stMaximiliana the Great of Saskatoon", "2ndNoor", "3rdOdette"];
    at(Moment.Winner);
    Object.assign(card.now!, who, { first, rows });
    rerender(<OutCard isTouch={false} />);
    //  Who was out had them all the time; in the final a key still held would press them.
    expect([words(), buttons()]).toEqual([told, who.isOut ? 2 : 0]);
    //  Every truck has its driver's own name, mine too, and mine is marked.
    expect([...container.querySelectorAll(".moment-first.is-mine b")].map((each) => each.textContent)).toEqual(["Noor"]);
    expect(list()).toEqual([["1Maximiliana the Great of Saskatoon412", false], ["2Noor390", true]]);
    at(Moment.Board);
    Object.assign(card.now!, who, { first, rows });
    rerender(<OutCard isTouch={false} />);
    expect([words(), buttons()]).toEqual([told, 2]);
});
