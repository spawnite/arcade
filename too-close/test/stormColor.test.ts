import { afterEach, expect, it } from "vitest";
import { CarMode } from "../src/car/drive";
import { RoundPhase } from "../src/round/roundRecord";
import { shown, type ShownCar } from "../src/views/scene";
import { stepOthers } from "../src/views/storm/others";
import { readStormPaint, stepRings } from "../src/views/storm/ring";
import { storms } from "../src/views/storm/storms";

const kept = { news: shown.news, storms: shown.storms, closests: shown.closests, phase: shown.phase, delta: shown.delta };
afterEach(() => void Object.assign(shown, kept));

const eye = { x: 0, z: 0 };
const run = (shares: number[], leaders: number[], joinedAge: number | null) => {
    Object.assign(shown, {
        phase: RoundPhase.Storm,
        delta: 1 / 60,
        news: { ...kept.news, joinedAge, storms: shares.map((share, at) => ({ x: at * 300, z: 0, share, age: 9 })) },
        storms: shares.map((_, at) => ({ ...kept.storms[0]!, x: at * 300, z: 0, leanX: 0, leanZ: 0, isUp: true })),
        closests: leaders.map((paint, seat) => ({ seat, paint, mode: CarMode.Ground }) as unknown as ShownCar),
    });
    for (let picture = 0; picture < 240; picture++) {
        stepRings(eye);
        stepOthers();
    }
};
const dustOf = (own: number) => (own ? storms.others.find((storm) => storm.own === own)!.dust : storms.dust);
const hex = ([r, g, b]: readonly number[]) => [r, g, b].map((each) => each!.toFixed(3));

it("tells one color of each storm, also of one that is not among the two nearest", () => {
    run([1, 1, 1, 1], [1, 2, 3, 4], null);
    const all = [0, 1, 2, 3].map(readStormPaint);
    expect(new Set(all).size).toBe(4);
    expect(all.every((each) => /^#[0-9a-f]{6}$/.test(each))).toBe(true);
    expect(readStormPaint(9)).toBe("#ff8a1c");
});

it("paints the dust of each that stands after a joining too, and of the last one none", () => {
    run([0, 1, 0, 1], [1, 2, 3, 4], 40);
    expect(dustOf(1)[3]).toBeGreaterThan(0.25);
    expect(dustOf(3)[3]).toBeGreaterThan(0.25);
    expect(hex(dustOf(1))).not.toEqual(hex(dustOf(3)));
    run([0, 0, 0, 1], [1, 2, 3, 4], 40);
    expect(dustOf(3)[3]).toBe(0);
});
