import { describe, expect, it } from "vitest";
import { countOnWay, noWait, stepSent, stepWait, warmWait, type Wait } from "../src/round/warmWait";

type Person = readonly [cameAt: number, shownAt: number, leftAt?: number];
const never = 999;
const many = (count: number, ...person: Person): Person[] => Array.from({ length: count }, () => person);

/** Plays a waiting time, one look each second, and says at which second the match starts. */
function play(people: readonly Person[]) {
    let wait: Wait = noWait;
    for (let second = 0; second < 300; second++) {
        const here = people.filter(([cameAt, , leftAt = never]) => cameAt <= second && second < leftAt);
        const next = stepWait(wait, 100 + second, here.map(([cameAt, shownAt]) => ({ isAwaited: wait.endsAt === 0 || 100 + cameAt <= wait.endsAt, isShown: shownAt <= second })));
        if (next.isOver) return second;
        wait = next.wait;
    }
    return -1;
}

describe("the wait before a public match", () => {
    it.each<[string, Person[], number]>([
        ["one person: half a minute from the first picture", [[0, 4]], 34],
        ["whoever comes in that time changes nothing", [[0, 0], [10, 12], [27, 29]], 30],
        ["one page that loads is waited for", [...many(7, 0, 0), [20, 36]], 36],
        ["for twelve seconds", [...many(7, 0, 0), [20, never]], 42],
        ["a quarter too", [...many(6, 0, 0), ...many(2, 20, never)], 42],
        ["more than a quarter for twenty", [...many(5, 0, 0), ...many(3, 20, never)], 50],
        ["until they are few, and then twelve", [...many(5, 0, 0), [20, 45], ...many(2, 20, never)], 45],
        ["at once when the last is in", [[0, 0], [20, 33], [25, 35]], 35],
        ["whoever comes after that time is not waited for", [[0, 0], [31, never]], 30],
        ["and makes no wait longer", [...many(7, 0, 0), [20, 36], [33, never], [35, never]], 36],
        ["whoever closed the page is not waited for", [[0, 0], [20, never, 34]], 34],
        ["a full field starts sooner", [[0, 0], ...many(27, 5, 5)], 15],
        ["and waits for its pages from there", [...many(20, 0, 0), ...many(8, 5, 18)], 18],
        ["a field that fills at the end does not start later", [[0, 0], ...many(27, 26, 26)], 30],
        ["no picture at all ends too", many(3, 3, never), 63],
        ["with nobody here it begins again", [[0, 0, 20], [25, 25]], 55],
    ])("%s", (_, people, over) => {
        expect(play(people)).toBe(over);
    });

    it("waits for as long as nobody is here", () => {
        expect(play([])).toBe(-1);
    });

    it("goes on while the only one here is out of touch", () => {
        const was = { ...noWait, cameAt: 100, shownAt: 100, endsAt: 130 };
        const people = [{ isAwaited: false, isShown: false }];
        expect(stepWait(was, 110, people)).toEqual({ wait: was, isOver: false });
        expect(stepWait(was, 130, people).isOver).toBe(true);
    });

    it("is never longer than the most, whatever the other numbers are", () => {
        const was = { ...noWait, cameAt: 100, shownAt: 100, endsAt: 155 };
        const people = [{ isAwaited: true, isShown: true }, { isAwaited: true, isShown: false }];
        expect(stepWait(was, 159, people).isOver).toBe(false);
        expect(stepWait(was, 160, people).isOver).toBe(true);
    });

    it("says for how many it waits, and only once the time is up", () => {
        const was = { ...noWait, cameAt: 1, shownAt: 1, endsAt: 31 };
        const people = [{ isAwaited: true, isShown: true }, { isAwaited: true, isShown: false }, { isAwaited: false, isShown: false }];
        expect(stepWait(was, 30, people).wait.missing).toBe(0);
        expect(stepWait(was, 33, people).wait.missing).toBe(1);
    });

    it.each<[string, onWay: number, over: number]>([
        ["one on the way of eight is waited for twelve seconds", 1, 42],
        ["more than a quarter on the way for twenty", 3, 50],
    ])("%s", (_, onWay, over) => {
        const was = { ...noWait, cameAt: 0.5, shownAt: 0.5, endsAt: 30 };
        const people = Array.from({ length: 7 }, () => ({ isAwaited: true, isShown: true }));
        expect(stepWait(was, over - 1, people, onWay)).toMatchObject({ isOver: false, wait: { missing: onWay } });
        expect(stepWait(was, over, people, onWay).isOver).toBe(true);
        expect(stepWait(was, 30, people, 0).isOver).toBe(true);
    });

    it("begins for nobody who is only on the way", () => {
        expect(stepWait(noWait, 100, [], 5)).toEqual({ wait: noWait, isOver: false });
    });

    it("knows whom it waits for: sent in time, not here yet, not gone again and not given up on", () => {
        const first = stepSent({ known: [], came: [] }, true, ["Ada", "Bea", "Cal"], ["Ada", "Dee"]);
        expect(countOnWay(first, ["Ada", "Bea", "Cal"])).toBe(2);
        //  Ada and Dee go again, and Cal is given up on.
        const second = stepSent(first, true, ["Ada", "Bea"], []);
        expect(countOnWay(second, ["Ada", "Bea"])).toBe(1);
        //  Eve is sent once the time is up.
        const last = stepSent(second, false, ["Ada", "Bea", "Eve"], ["Bea"]);
        expect(last.known).toEqual(["Ada", "Bea", "Cal", "Dee"]);
        expect(countOnWay(last, ["Ada", "Bea", "Eve"])).toBe(0);
    });

    it("keeps its numbers in one table", () => {
        expect(warmWait).toEqual({ waitSeconds: 30, fullFrom: 28, fullSeconds: 10, loadSeconds: 12, manySeconds: 20, manyShare: 0.25, mostSeconds: 60, countSeconds: 4 });
    });
});
