// @vitest-environment node
import { expect, it, onTestFinished } from "vitest";
import { RoundPhase } from "../src/round/roundRecord";
import { royale } from "../src/royale/numbers";
import { shown } from "../src/views/scene";
import type { Mix } from "../src/views/sound/mix";
import { Receiver } from "../src/views/sound/receiver";

it.each([
    ["at the final's last second", true, 0],
    ["as the chase is over", false, 1],
])("sounds the end once, %s", (_, isMatch, later) => {
    const was = { ...shown };
    onTestFinished(() => void Object.assign(shown, was));
    const heard: number[] = [];
    const mix = { context: { currentTime: 0 }, once: (name: string) => (name === "finish" && heard.push(shown.stormClock), true) } as unknown as Mix;
    const receiver = new Receiver(mix, false);
    const ends = 100, last = ends - (isMatch ? royale.endSeconds : 0);
    for (let frame = 0; frame < (royale.endSeconds + 4) * 60; frame++) {
        const stormClock = last - 2 + frame / 60;
        Object.assign(shown, { isMatch, ends, stormClock, phase: stormClock >= ends + later ? RoundPhase.Over : RoundPhase.Storm });
        receiver.step();
    }
    expect(heard).toHaveLength(1);
    expect(heard[0]).toBeCloseTo(last + later, 1);
});
