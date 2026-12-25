// @vitest-environment node
import assert from "node:assert/strict";
import { it, onTestFinished, vi } from "vitest";
import { Vector3 } from "three";
import { RoundPhase } from "../src/round/roundRecord";
import { makeNews, readNews, type StormNews } from "../src/storm/news";
import { loneStorm, readJoin, readStorms, type StormMoment } from "../src/storm/path";
import { pickLand, readMatchEnd } from "../src/royale/rules";
import { shown, type ShownCar } from "../src/views/scene";
import { Weather } from "../src/views/sound/weather";
import type { Mix } from "../src/views/sound/mix";
import { readStormCue, readWindMix } from "../src/views/sound/stormSound";

const first = { x: 0, z: 20, age: 57, share: 1 };
const second = { x: 300, z: 50, age: 0, share: 0 };
const single: StormNews = { storms: [first], announced: null, joinedAge: null };

it("leaves one storm alone and plays no cue when a truck changes its pay", () => {
    assert.equal(readStormCue(single), undefined);
    const storms = [first, { ...second, age: 18, share: 1 }];
    assert.equal(readStormCue({ ...single, storms }), undefined);
    assert.equal(readStormCue({ ...single, storms: [{ ...first, share: 0 }, storms[1]] }), undefined);
});

it("plays each event once, even over repeated pictures and clock corrections", () => {
    const warning = { ...single, announced: { x: -1, z: 0, age: 0.1 } };
    const landed = { ...warning, storms: [first, second] };
    const joined = { ...single, joinedAge: 0.05 };
    assert.equal(readStormCue(warning), "rift");
    assert.equal(readStormCue(warning, "rift"), undefined);
    assert.equal(readStormCue(landed, "rift"), "touchdown");
    assert.equal(readStormCue(landed, "touchdown"), undefined);
    assert.equal(readStormCue(warning, "touchdown"), undefined);
    assert.equal(readStormCue(joined, "touchdown"), "confluence");
    assert.equal(readStormCue(joined, "confluence"), undefined);
    assert.equal(readStormCue(landed, "confluence"), undefined);
});

it("ignores old events after a late join and future events before their clock", () => {
    for (const age of [-0.01, 2, 16]) {
        assert.equal(readStormCue({ ...single, announced: { x: 1, z: 0, age } }), undefined);
        assert.equal(readStormCue({ ...single, storms: [first, { ...second, age }] }), undefined);
        assert.equal(readStormCue({ ...single, joinedAge: age }), undefined);
    }
});

it("shares one wind budget and turns toward whichever funnel is closer", () => {
    const weights = { first: 0, second: 0 };
    assert.deepEqual(readWindMix(0.5, 0.5, 0, 1, weights), { first: 1, second: 0 });
    assert.deepEqual(readWindMix(0.5, 0.5, 50, 0, weights), { first: 1, second: 0 });
    const middle = readWindMix(0.5, 0.5, 2, 1, weights);
    assert.equal(middle.first, middle.second);
    assert.ok(readWindMix(1, 0.3, 2, 1, weights).second < 0.1);
    assert.ok(readWindMix(0.3, 1, 2, 1, weights).first < 0.1);
    for (const a of [0.1, 0.5, 1]) for (const b of [0.1, 0.5, 1]) {
        for (const age of [0, 0.25, 1, 12]) {
            const { first, second } = readWindMix(a, b, age, 1, weights);
            assert.ok(Math.abs(first ** 2 + second ** 2 - 1) < 1e-12);
        }
    }
});

it("places the warning from the round's news and follows it with one touchdown and one join", () => {
    const plan = { seed: 77, storms: [loneStorm, { x: 360, z: 360, reach: 300, from: 60, into: 0, joinsAt: 100 }] };
    const mine = { position: new Vector3(0, 0, 320), velocity: new Vector3(), yaw: 0, distance: 100 } as ShownCar;
    const once = vi.fn((_kind: string, _options: { pan: number }) => ({}));
    const mix = { running: true, once, loop: () => ({ follow() {} }), findTake: () => undefined } as unknown as Mix;
    const weather = new Weather(mix);
    const { phase, news, mine: previous } = shown;
    Object.assign(shown, { phase: RoundPhase.Storm, mine, news: makeNews() });
    try {
        const joined = readJoin(plan, 1);
        for (const clock of [54, 56, 56.1, 60, 60.1, 80, joined, joined + 0.1]) {
            readNews(plan, readStorms(plan, clock, []), clock, shown.news);
            weather.step(mine, clock, 0);
        }
        assert.deepEqual(once.mock.calls.map(([kind]) => kind), ["rift", "touchdown", "confluence"]);
        assert.ok(once.mock.calls[0][1].pan > 0.8);
    } finally {
        Object.assign(shown, { phase, news, mine: previous });
    }
});

it("repeats only the opening of a warning covered by a hard local impact", () => {
    const { phase, news, mine: previous } = shown;
    const mine = { position: new Vector3(), velocity: new Vector3(), yaw: 0, distance: 100 } as ShownCar;
    Object.assign(shown, { phase: RoundPhase.Storm, mine, news: makeNews() });
    try {
        for (const hit of [-2, -0.12, 0, 0.18, 0.8, Infinity]) {
            const warnings: { at: number; duration?: number }[] = [];
            let at = 0;
            const mix = {
                running: true,
                loop: () => ({ follow() {} }),
                once: (_kind: string, { duration }: { duration?: number }) => {
                    warnings.push({ at, duration });
                    return {};
                },
            } as unknown as Mix;
            const weather = new Weather(mix);
            for (let i = 0; i < 180; i++) {
                at = i / 60;
                shown.news.announced = { x: 0, z: 10, age: at };
                mine.blowAge = at >= hit ? at - hit : 99;
                mine.struckAge = mine.landedAge = 99;
                weather.step(mine, at, 0);
            }
            const masked = hit >= -0.12 && hit <= 0.18;
            assert.equal(warnings.length, masked ? 2 : 1);
            if (masked) {
                assert.ok(Math.abs(warnings[1].at - 1) < 0.1);
                assert.equal(warnings[1].duration, 0.815);
            }
        }
    } finally {
        Object.assign(shown, { phase, news, mine: previous });
    }
});

/** The weather of a page whose truck stands `off` a storm of a whole match, stepped from the match's first second to `until`. */
function hearMatch(until: number, stand: (moments: readonly StormMoment[]) => { x: number; z: number }, land = 0) {
    const plan = pickLand((below) => land % below);
    const cues: { kind: string; clock: number; pan: number }[] = [];
    const levels: Record<string, number> = {};
    let clock = 0;
    const loop = (kind: string) => ({ follow: (level: number) => void (levels[kind] = level) });
    const mix = { running: true, once: (kind: string, { pan }: { pan: number }) => (cues.push({ kind, clock, pan }), {}), loop, findTake: () => undefined } as unknown as Mix;
    const weather = new Weather(mix);
    Object.assign(weather, { satellite: { ...loop("satellite"), level: { setTargetAtTime() {} }, source: { stop() {} } } });
    const mine = { position: new Vector3(), velocity: new Vector3(), yaw: 0, distance: 40 } as ShownCar;
    const kept = { ...shown };
    onTestFinished(() => void Object.assign(shown, kept));
    Object.assign(shown, { phase: RoundPhase.Storm, mine, news: makeNews() });
    for (; clock < until; clock += 1 / 30) {
        const moments = readStorms(plan, clock, []);
        const { x, z } = stand(moments);
        mine.position.set(x, 0, z);
        readNews(plan, moments, clock, shown.news);
        weather.step(mine, clock, 0);
    }
    return { plan, cues, levels };
}

it("tells of every joining of a match, also of two that are close to each other", () => {
    const apart: number[] = [];
    for (let land = 0; land < 12; land++) {
        const { plan, cues } = hearMatch(readMatchEnd(), () => ({ x: 0, z: 0 }), land);
        const joins = plan.storms.flatMap(({ into }, index) => (into >= 0 ? [readJoin(plan, index)] : [])).sort((a, b) => a - b);
        apart.push(joins[1]! - joins[0]!);
        //  Two in one picture are one sound.
        const told = joins.filter((at, index) => index === 0 || at - joins[index - 1]! > 1 / 15);
        assert.deepEqual(cues.map(({ kind }) => kind), told.map(() => "confluence"), `land ${land}: ${joins}`);
        for (const [index, at] of told.entries()) assert.ok(Math.abs(cues[index]!.clock - at) < 0.1);
    }
    assert.ok(apart.some((each) => each > 0.07 && each < 2), `${apart}`);
});

it("gives the wind of the storm a truck stands at, whichever of the four", () => {
    for (const index of [0, 1, 2, 3]) {
        const { levels } = hearMatch(20, (moments) => ({ x: moments[index]!.x + 40, z: moments[index]!.z }));
        assert.ok(Math.max(levels["funnel"]!, levels["satellite"]!) > 0.25, `storm ${index}: ${JSON.stringify(levels)}`);
    }
});

it("lets a truck of a match hear the two storms nearest to it, no landing at the start, and every join", () => {
    const { phase, news, seed, mine: previous } = shown;
    const mine = { position: new Vector3(900, 0, 40), velocity: new Vector3(), yaw: 0, distance: 40 } as ShownCar;
    const once = vi.fn((_kind: string, _options: object) => ({}));
    const weather = new Weather({ running: true, once, loop: () => ({ follow() {} }), findTake: () => undefined } as unknown as Mix);
    const storms = [0, 300, 600, 900].map((x) => ({ x, z: 0, age: 0, share: 1 }));
    Object.assign(shown, { phase: RoundPhase.Storm, mine, news: { storms, announced: null, joinedAge: null } });
    try {
        weather.step(mine, 0, 0);
        assert.equal(once.mock.calls.length, 0);
        assert.deepEqual((weather as unknown as { near: { own: number }[] }).near.map(({ own }) => own).sort(), [2, 3]);
        for (const [joinedAge, gone] of [[0.1, 1], [3, 1], [11, 1], [0.1, 2], [0.6, 2], [0.1, 3]] as const) {
            shown.news.joinedAge = joinedAge;
            storms[gone]!.share = 0.9;
            weather.step(mine, 1, 0);
        }
        assert.deepEqual(once.mock.calls.map(([kind]) => kind), ["confluence", "confluence", "confluence"]);
        //  The page was hidden until the next match's first joining.
        for (const storm of storms.slice(2)) storm.share = 1;
        Object.assign(shown, { seed: seed + 1 });
        weather.step(mine, 1, 0);
        assert.equal(once.mock.calls.length, 4);
    } finally {
        Object.assign(shown, { phase, news, seed, mine: previous });
    }
});
