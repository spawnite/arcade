import { describe, expect, it } from "vitest";
import { readRows, pickLand } from "../src/royale/rules";
import { makeCowPlace, placeCow, readCowFlights, rideSeconds, type CowFlight } from "../src/storm/cow";
import { loneStorm, makeStormMoment, readJoin, readStorm, type StormPlan } from "../src/storm/path";
import { readHeight } from "../src/world/land";

const chase: StormPlan = { seed: 3, storms: [loneStorm] };
const match = pickLand(() => 5);
const [ends, long] = [150, 280];
const storm = makeStormMoment();
const seconds = (plan: StormPlan, flight: CowFlight, every = 1 / 30) => {
    const said = [];
    for (let clock = flight.from; clock < flight.thrownAt + 12; clock += every) {
        const place = placeCow(plan, flight, clock, makeCowPlace());
        if (!place.isUp) break;
        said.push({ ...place, clock, age: clock - flight.from });
    }
    return said;
};

describe("when a cow comes", () => {
    it("is the same for whoever asks, now and then, in the chase and in a match", () => {
        for (const [plan, until] of [[chase, ends], [match, long]] as const) {
            const flights = readCowFlights(plan, until);
            expect(readCowFlights({ seed: plan.seed, storms: plan.storms.map((row) => ({ ...row })) }, until)).toEqual(flights);
            for (const own of plan.storms.keys()) {
                const from = flights.filter((flight) => flight.storm === own).map((flight) => flight.from);
                expect(from.length).toBeGreaterThan(0);
                for (const [index, at] of from.slice(1).entries()) {
                    expect(at - from[index]!).toBeGreaterThan(rideSeconds + 5);
                    expect(at - from[index]!).toBeLessThan(62);
                }
            }
        }
    });
    it("is never on a storm that joins or is joined, and one follows each join", () => {
        const flights = readCowFlights(match, long);
        for (const [own, { into }] of readRows().entries()) {
            if (into < 0) continue;
            const joined = readJoin(match, own);
            for (const { storm: on, from, thrownAt } of flights) if (on === own || on === into) expect(thrownAt < joined - 3 || (on === into && from > joined + 3)).toBe(true);
            expect(flights.some((flight) => flight.storm === into && Math.abs(flight.from - joined - 4.6) < 0.01)).toBe(true);
        }
    });
    it("changes none that has begun when a storm is added", () => {
        const more: StormPlan = { seed: 3, storms: [loneStorm, { x: 300, z: 40, reach: 160, from: 60, into: 0, joinsAt: 110 }] };
        const begun = (plan: StormPlan) => readCowFlights(plan, ends).filter(({ storm: on, from }) => on === 0 && from < 60);
        expect(begun(more)).toEqual(begun(chase));
    });
});

describe("how she goes", () => {
    const all = ([[chase, ends], [match, long]] as const).flatMap(([plan, until]) => readCowFlights(plan, until).map((flight) => [plan, flight] as const));
    it("sets out hidden in the storm, goes round about twice outside of it, and is thrown far", () => {
        for (const [plan, flight] of all) {
            const way = seconds(plan, flight);
            const [first, last] = [way[0]!, way.at(-1)!];
            expect(Math.hypot(first.x - first.middleX, first.z - first.middleZ)).toBeLessThan(first.radius * 0.5);
            const riding = way.filter(({ age, isThrown }) => age > 3.6 && !isThrown);
            for (const { x, z, y, middleX, middleZ, radius } of riding) {
                expect(Math.hypot(x - middleX, z - middleZ)).toBeGreaterThan(radius + 7);
                expect(y - readHeight(x, z)).toBeGreaterThan(4);
            }
            let round = 0;
            for (const [index, place] of riding.slice(1).entries()) {
                const was = riding[index]!;
                const by = Math.atan2(place.z - place.middleZ, place.x - place.middleX) - Math.atan2(was.z - was.middleZ, was.x - was.middleX);
                round += Math.atan2(Math.sin(by), Math.cos(by));
            }
            expect(round / Math.PI / 2).toBeGreaterThan(1.5);
            expect(round / Math.PI / 2).toBeLessThan(2.3);
            readStorm(plan, flight.storm, last.clock, storm);
            expect(Math.hypot(last.x - storm.x, last.z - storm.z)).toBeGreaterThan(75);
            //  What hides her is where the storm is by then.
            expect(Math.hypot(last.middleX - storm.x, last.middleZ - storm.z)).toBeLessThan(12);
            expect(last.clock - flight.thrownAt).toBeLessThan(8);
        }
    });
    it("is heavy: no step in her way, and never a hard pull", () => {
        const every = 0.2;
        for (const [plan, flight] of all) {
            const way = seconds(plan, flight, every);
            for (let at = 2; at < way.length; at++) {
                const [a, b, c] = [way[at - 2]!, way[at - 1]!, way[at]!];
                const pull = Math.hypot(a.x - 2 * b.x + c.x, a.y - 2 * b.y + c.y, a.z - 2 * b.z + c.z) / every ** 2;
                //  A storm that turns hard takes her along, which is some 15 of it.
                expect(pull, `storm ${flight.storm} at ${b.age.toFixed(1)}`).toBeLessThan(56);
                for (const angle of ["yaw", "pitch", "roll"] as const) {
                    const by = c[angle] - b[angle];
                    expect(Math.abs(Math.atan2(Math.sin(by), Math.cos(by)))).toBeLessThan(4.4 * every);
                }
            }
        }
    });
});
