import { describe, expect, it, onTestFinished } from "vitest";
import { pickLand } from "../src/royale/rules";
import { makeNews, readNews } from "../src/storm/news";
import { readJoin, readStorms } from "../src/storm/path";
import { drawing } from "../src/views/level";
import { shown } from "../src/views/scene";
import { across } from "../src/views/storm/across";
import { isGoneAt, isOneAt, readAlike, readFoot, readGone, readJoint, readRun, readSwell, pairs, stepJoin, taken, type Joint } from "../src/views/storm/join";

const every = 1 / 60;
const from = -3;
const times = Array.from({ length: Math.round((isOneAt + 3 - from) / every) }, (_, n) => from + n * every);
const readFar = (since: number) => 30 + Math.max(0, -since) * 44;
const make = (): Joint => ({ bend: [0, 0, 0, 0], wrap: [0, 0, 0, 0], late: [0, 0, 0, 0] });

describe("two storms that become one, for the eye", () => {
    it("never jumps: neither the foot that goes round nor the trunks", () => {
        let last: number[] | undefined;
        for (const since of times) {
            const foot = readFoot(since, readFar(since), 0.4);
            const [joins, other] = [make(), make()];
            readJoint(since, foot.far, foot.angle, joins, other);
            const now = [Math.cos(foot.angle) * foot.far, Math.sin(foot.angle) * foot.far, joins.bend[2], joins.wrap[0] * 20, joins.wrap[1] * 10, readSwell(since) * 10, readAlike(since) * 10, readGone(since) * 10];
            last?.forEach((was, n) => expect(Math.abs(now[n]! - was), `${n} at ${since.toFixed(2)}`).toBeLessThan(1.2));
            last = now;
        }
    });
    it("leaves both feet where the round has them until they join", () => {
        expect(readFoot(-1, 74, 0.4)).toEqual({ far: 74, angle: 0.4 });
    });
    it("comes together at one pace that eases to rest: no leap, no stall, no corner", () => {
        //  How far apart the two trunks are where they are wholly wound, as the picture has them.
        const readApart = (since: number) => {
            const foot = readFoot(since, readFar(since), 0.4);
            const [joins, other] = [make(), make()];
            readJoint(since, foot.far, foot.angle, joins, other);
            return foot.far * (1 - joins.wrap[0]) + 2 * joins.bend[2] * joins.wrap[0];
        };
        const paces = times.slice(1).map((since) => (readApart(since - every) - readApart(since)) / every);
        for (const [n, pace] of paces.entries()) {
            expect(pace, `at ${times[n + 1]!.toFixed(2)}`).toBeLessThan(44 * 1.15);
            expect(pace).toBeGreaterThan(-0.01);
            if (n > 0) expect(Math.abs(pace - paces[n - 1]!), `at ${times[n + 1]!.toFixed(2)}`).toBeLessThan(1.6);
        }
    });
    it("walks into the other whole: nothing of it goes until both stand on one middle", () => {
        for (const since of times.filter((since) => since <= isOneAt)) expect(readGone(since)).toBe(0);
        expect(readFoot(isOneAt, 30, 0).far).toBe(0);
        expect(readAlike(isOneAt)).toBe(1);
        expect(readSwell(20)).toBe(1);
        expect(readGone(20)).toBe(1);
    });
});

describe("the one that joined, once both stand on one middle", () => {
    it("leaves the time since in the ring of the one that stays, which its light goes by", () => {
        const runs = times.map((since) => {
            const [joins, other] = [make(), make()];
            readJoint(since, 0, 0, joins, other);
            return { since, run: other.late[0], own: joins.late[0] };
        });
        for (const { since, run, own } of runs) {
            expect(own).toBe(0);
            if (since >= isOneAt) expect(run, `at ${since.toFixed(2)}`).toBeGreaterThanOrEqual(readRun(isOneAt));
            else expect(run, `at ${since.toFixed(2)}`).toBeLessThan(readRun(isOneAt));
        }
        expect(readRun(isGoneAt)).toBeGreaterThan(readRun(isOneAt) + 0.3);
        //  One that is not joined yet has none.
        expect(readRun(-5)).toBe(0);
    });
    const at = (since: number, isBare: boolean) => {
        const { seed, storms } = pickLand(() => 2);
        const plan = { seed, storms };
        const own = storms.findIndex(({ into }) => into >= 0);
        const clock = readJoin(plan, own) + since;
        const was = { ...shown, isBare: drawing.isBare };
        onTestFinished(() => {
            drawing.isBare = was.isBare;
            Object.assign(shown, was);
        });
        drawing.isBare = isBare;
        const moments = readStorms(plan, clock, []);
        Object.assign(shown, { plan, isMatch: true, stormClock: clock, storms: moments, news: readNews(plan, moments, clock, makeNews()) });
        const put: number[] = [];
        stepJoin([], (which) => put.push(which));
        return { isPair: pairs.some((pair) => pair.own === own), isPut: put.includes(own), isTaken: taken.has(own) };
    };
    it("is drawn on until nothing is left of it, and on a phone no more", () => {
        for (const isBare of [false, true]) expect(at(isOneAt - 0.1, isBare)).toEqual({ isPair: true, isPut: true, isTaken: false });
        expect(at(isOneAt + 0.1, false)).toEqual({ isPair: true, isPut: true, isTaken: false });
        expect(at(isOneAt + 0.1, true)).toEqual({ isPair: false, isPut: false, isTaken: true });
        //  And it stays away while the round's own news of it still fades.
        expect(at(isOneAt + 0.4, true).isTaken).toBe(true);
    });
});
