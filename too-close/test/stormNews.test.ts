// @vitest-environment node
import { describe, expect, it } from "vitest";
import { makeNews, readNews } from "../src/storm/news";
import { loneStorm, readJoin, readStorms, type StormPlan, type StormRow } from "../src/storm/path";

const comer: StormRow = { x: 360, z: 360, reach: 300, from: 60, into: 0, joinsAt: 100 };
const plan: StormPlan = { seed: 77, storms: [loneStorm, comer] };
const at = (clock: number, of = plan) => structuredClone(readNews(of, readStorms(of, clock, []), clock, makeNews()));

describe("what a page tells of its storms", () => {
    it("says nothing beside the round's own storm, which is whole from the start", () => {
        const lone = { seed: 77, storms: [loneStorm] };
        for (const clock of [0, 30, 179]) {
            const { storms, announced, joinedAge } = at(clock, lone);
            expect(storms).toMatchObject([{ age: clock, share: 1 }]);
            expect([announced, joinedAge]).toEqual([null, null]);
        }
    });
    it("tells of one that comes four seconds before it is down, and it grows until then", () => {
        expect(at(55.9)).toMatchObject({ announced: null, storms: [{ share: 1 }, { share: 0 }] });
        const told = at(57);
        expect(told.announced!.age).toBeCloseTo(1);
        expect(told.announced).toMatchObject({ x: 360, z: 320 });
        expect(told.storms[1]!.share).toBeCloseTo(0.25);
        expect(told.storms[1]!.age).toBeCloseTo(-3);
        expect(at(60).storms[1]!.share).toBe(1);
        //  Down, it is no news any more.
        expect(at(68).announced).toBeNull();
    });
    it("tells how long ago two became one, and what is left of the one goes in two seconds", () => {
        const joins = readJoin(plan, 1);
        expect(at(joins - 0.1)).toMatchObject({ joinedAge: null, storms: [{ share: 1 }, { share: 1 }] });
        const after = at(joins + 1);
        expect(after.joinedAge).toBeCloseTo(1);
        expect(after.storms[0]!.share).toBe(1);
        expect(after.storms[1]!.share).toBeCloseTo(0.5);
        expect(at(joins + 2.1).storms[1]!.share).toBe(0);
    });
    it("fills the same record again, one storm fewer in the next round", () => {
        const news = makeNews();
        readNews(plan, readStorms(plan, 70, []), 70, news);
        const lone = { seed: 5, storms: [loneStorm] };
        expect(readNews(lone, readStorms(lone, 3, []), 3, news)).toBe(news);
        expect(news.storms).toHaveLength(1);
        expect(news.joinedAge).toBeNull();
    });
});
