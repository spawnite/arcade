// @vitest-environment node
import { setTrait } from "@spawnite/engine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { Finish } from "../src/hud/Finish";
import { ordinal } from "../src/hud/matchWords";
import { OutCard } from "../src/hud/OutCard";
import { RoundPhase, StandingTrait } from "../src/round/roundRecord";
import { royale } from "../src/royale/numbers";
import { readMatchEnd } from "../src/royale/rules";
import { comesAt, finish, stepFinish } from "../src/views/camera/finish";
import { Moment } from "../src/views/camera/moment";
import { stepTopThree } from "../src/views/camera/topThree";
import { readMoment, stepWatch } from "../src/views/camera/watch";
import { clearStage } from "../src/views/camera/winner";
import { stepShown } from "../src/views/scene";
import { putBack, reach, roundOf, skipTo, trucksOf } from "./royaleRoom";

//  Each case plays the end of a match in a real room, which a busy machine does slowly.
vi.setConfig({ testTimeout: 120_000 });
const page = vi.hoisted(() => ({ world: undefined as unknown }));
vi.mock("@spawnite/engine", async (load) => ({ ...(await load<object>()), useWorld: () => page.world, useAction: () => {}, useWorldRead: (read: (world: unknown) => unknown) => read(page.world) }));
afterEach(() => (clearStage(), Object.assign(finish, { age: -1, winner: -1, place: 0, trucks: 0 }), putBack()));

const Words = () => (
    <>
        <Finish isTouch={false} />
        <OutCard isTouch={false} />
    </>
);

it.each([1, 2, 8, 30])("has place %i of 32 on the picture once and large, from the last second to the last picture", async (place) => {
    const isOut = place > 8;
    const { room, pages } = await reach(230, ["Ada", "Bea"], !isOut);
    const mine = pages[1]!;
    page.world = mine.world;
    await skipTo(room, readMatchEnd() - 0.3);
    await room.runAuthoritativeSystem((step) => {
        let ahead = place - 1;
        for (const car of step.world.query(StandingTrait)) {
            const each = car.get(StandingTrait)!;
            if (each.name === "Bea") setTrait(step, car, StandingTrait, isOut ? { overall: place } : { points: 100_000 });
            else if (!each.isOut) setTrait(step, car, StandingTrait, { points: ahead-- > 0 ? 200_000 + ahead * 1000 : 50_000 + ahead * 1000 });
        }
    });
    let told = 0;
    let last = "";
    const seen = new Set<string>();
    for (let tenth = 0; tenth < 90; tenth++) {
        await room.play(0.1);
        for (let picture = 0; picture < 6; picture++) if (!stepWatch(mine.world, 1 / 60)) (stepTopThree(mine.world, 1 / 60), stepFinish(mine.world, 1 / 60), stepShown(mine.world, 1 / 60));
        last = renderToStaticMarkup(<Words />);
        const large = last.split('class="finish-place"').slice(1).map((each) => /<b>(.*?)<\/b><span>(.*?)<\/span>/.exec(each)!.slice(1).join(" "));
        const isOn = finish.age >= 0 || readMoment() === Moment.Winner || readMoment() === Moment.Board;
        if (!isOn) {
            expect([large.length, seen.size]).toEqual([0, 0]);
            continue;
        }
        expect(large).toEqual([`${ordinal(place)} of 32`]);
        told++;
        //  And nothing beside it tells it again.
        expect(last).not.toContain("You finished");
        seen.add(`${roundOf(room.world).phase === RoundPhase.Over} ${readMoment()} ${/class="finish[^"]* is-held/.test(last)}`);
    }
    expect(told).toBeGreaterThan((royale.endSeconds - comesAt) * 10 + 30);
    const drives = isOut ? Moment.Watching : Moment.None;
    expect(seen).toContain(`false ${drives} false`);
    expect(seen).toContain(`true ${Moment.Winner} true`);
    expect(seen).toContain(`true ${Moment.Board} true`);
    expect(last.includes("finish is-first")).toBe(place === 1);
    if (!isOut) expect(trucksOf(room.world).find(({ name }) => name === "Bea")!.place).toBe(place);
});
