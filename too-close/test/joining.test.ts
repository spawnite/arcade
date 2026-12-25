import { HemisphereLight } from "three/webgpu";
import { expect, it, onTestFinished } from "vitest";
import { readBump, readJolt } from "../src/views/camera/chase";
import { shown } from "../src/views/scene";
import { stormUniforms } from "../src/views/storm/atmosphere";
import { stepLightning } from "../src/views/storm/lightning";
import { makeStormMoment } from "../src/storm/path";

it("lights the one storm a little from within as two become one, and leaves every other second's light as it was", () => {
    const was = { ...shown };
    onTestFinished(() => void Object.assign(shown, was));
    const sky = new HemisphereLight();
    Object.assign(shown, { storm: { ...makeStormMoment(), x: 70, z: -30 }, seed: 3 });
    const read = (clock: number, joinedAge: number | null) => {
        Object.assign(shown, { stormClock: clock, news: { storms: [], announced: null, joinedAge } });
        stepLightning(sky, 3.5);
        return [...stormUniforms.flash.value.toArray(), sky.intensity];
    };
    const clocks = Array.from({ length: 400 }, (_, index) => index / 10);
    const plain = clocks.map((clock) => read(clock, null));
    expect(clocks.map((clock) => read(clock, 5))).toEqual(plain);
    const dark = clocks[plain.findIndex(([, , light]) => light === 0)]!;
    const [x, z, light, , lit] = read(dark, 0.02);
    expect([x, z]).toEqual([70, -30]);
    expect(light).toBeGreaterThan(0.1);
    expect(light).toBeLessThan(0.5);
    expect(lit).toBeGreaterThan(3.5);
});

it("shakes the view of who is near as they meet, for less than a second", () => {
    expect([readJolt(null, 30), readJolt(-0.1, 30)]).toEqual([0, 0]);
    expect(readJolt(0, 30)).toBeGreaterThan(0.2);
    expect(readJolt(0, 200)).toBeLessThan(0.1);
    expect([readJolt(0, 400), readJolt(0.8, 30)]).toEqual([0, 0]);
});

it("shakes the view at a hit by the speed it cost, a wall harder than boards, for a third of a second", () => {
    const hit = (wallSpeed: number, isWall = true, wallAge = 0) => readBump({ wallAge, wallSpeed, isWall });
    expect([hit(2), hit(30, true, 0.4), hit(0, false, 99)]).toEqual([0, 0, 0]);
    expect(hit(12)).toBeGreaterThan(hit(12, false));
    expect(hit(24)).toBeGreaterThan(hit(8));
    expect(hit(24, true, 0.2)).toBeLessThan(hit(24) / 2);
    //  Never as hard as another truck's shove.
    expect(hit(90)).toBeLessThan(0.3);
});
