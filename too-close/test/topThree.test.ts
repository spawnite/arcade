// @vitest-environment node
import { ProductOwnership, setTrait } from "@spawnite/engine/core";
import type { TestPage, TestRoom } from "@spawnite/room/testing";
import { setOwnedProductsForTest } from "@spawnite/engine/testing";
import { afterEach, expect, it, vi } from "vitest";
import { CarMode } from "../src/car/drive";
import { RoundPhase, StandingTrait } from "../src/round/roundRecord";
import { royale } from "../src/royale/numbers";
import { readMatchEnd } from "../src/royale/rules";
import { Moment } from "../src/views/camera/moment";
import { readFirst, stepTopThree } from "../src/views/camera/topThree";
import { readMoment, stepWatch } from "../src/views/camera/watch";
import { clearStage, winnerStage } from "../src/views/camera/winner";
import { isTornNear } from "../src/views/land/scar";
import { shown, stepShown } from "../src/views/scene";
import { putBack, reach, roundOf, skipTo, trucksOf } from "./royaleRoom";

//  Each case plays the end of a match in a real room, which a busy machine does slowly.
vi.setConfig({ testTimeout: 120_000 });
afterEach(() => (clearStage(), putBack()));

/** Pictures of one page, sixty a second, with nothing of the room's time in them. */
const look = (page: TestPage, pictures = 6) => {
    for (let picture = 0; picture < pictures; picture++) {
        if (stepWatch(page.world, 1 / 60)) continue;
        stepTopThree(page.world, 1 / 60);
        stepShown(page.world, 1 / 60);
    }
    return {
        moment: readMoment(),
        until: winnerStage.until,
        first: readFirst(page.world).map(({ name, place }) => `${place} ${name}`),
        stands: [...winnerStage.stands].map(([seat, stand]) => ({ seat, ...stand })),
        cars: [...winnerStage.stands.keys()].map((seat) => shown.cars.find((car) => car.seat === seat)!),
        storm: { x: shown.storm.x, z: shown.storm.z, clock: shown.stormClock },
        cleared: winnerStage.cleared.size,
    };
};
/** One page after another looks at the same moment: the picture is each page's own. */
const lookAnew = (page: TestPage) => (clearStage(), look(page));
/** Ada and Bea in the final, `lost` of its eight trucks gone from it, a moment after the match ended. */
const end = async ({ lost = 0, isBeaOut = false, before }: { lost?: number; isBeaOut?: boolean; before?: (room: TestRoom, pages: TestPage[]) => Promise<void> } = {}) => {
    const { room, pages } = await reach(230, ["Ada", "Bea"], !isBeaOut);
    await before?.(room, pages);
    await room.runAuthoritativeSystem((step) => {
        const last = step.world.query(StandingTrait).filter((car) => !car.get(StandingTrait)!.isOut);
        last.sort((a, b) => Number(b.get(StandingTrait)!.name === "Ada") - Number(a.get(StandingTrait)!.name === "Ada"));
        for (const car of last.slice(last.length - lost)) setTrait(step, car, StandingTrait, { isOut: true });
    });
    await skipTo(room, readMatchEnd() + royale.endSeconds - 0.2);
    await room.play(0.5);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Over);
    return { room, pages };
};

it("stands the first three where the match ended, the same on every page, and there they stay", async () => {
    const { room, pages } = await end();
    const [ada, bea] = [lookAnew(pages[0]!), lookAnew(pages[1]!)];
    expect(ada.moment).not.toBe(Moment.None);
    const best = trucksOf(room.world).filter(({ isOut, place }) => !isOut && place <= 3).sort((a, b) => a.place - b.place);
    expect(ada.first).toEqual(best.map(({ name, place }) => `${place} ${name}`));
    expect(ada.stands.map(({ seat }) => seat)).toEqual(best.map(({ seat }) => seat));
    expect(bea.stands).toEqual(ada.stands);
    expect(bea.until).toBe(ada.until);
    expect(ada.cleared).toBe(trucksOf(room.world).length - 3);
    //  The storm of the last second stands behind them.
    expect(ada.storm.clock).toBe(ada.until);
    const far = Math.hypot(winnerStage.middle.x - ada.storm.x, winnerStage.middle.z - ada.storm.z);
    //  Nothing grows under them.
    expect(isTornNear(winnerStage.middle.x, winnerStage.middle.z, 3)).toBe(true);
    expect([far > 45, far < 85]).toEqual([true, true]);
    for (const [index, car] of bea.cars.entries()) {
        expect([car.position.x, car.position.z, car.yaw]).toEqual([bea.stands[index]!.x, bea.stands[index]!.z, bea.stands[index]!.yaw]);
        expect([car.mode, car.isTumbling, car.velocity.length()]).toEqual([CarMode.Ground, false, 0]);
    }
    //  The room goes on and its trucks with it: the picture does not.
    const was = { clock: bea.storm, stands: bea.stands };
    await room.play(8);
    const later = look(pages[1]!);
    expect({ clock: later.storm, stands: later.stands }).toEqual(was);
    expect(later.cars.map(({ position }) => position.x)).toEqual(was.stands.map(({ x }) => x));
});

it("shows the same three to one who went out in the first round and stayed", async () => {
    const { room, pages } = await end({ isBeaOut: true });
    const mine = trucksOf(room.world).find(({ name }) => name === "Bea")!;
    const [ada, bea] = [lookAnew(pages[0]!), lookAnew(pages[1]!)];
    expect(mine.isOut).toBe(true);
    expect([bea.first.length, bea.stands]).toEqual([3, ada.stands]);
});

it("keeps the truck of one of the first who left, with its name", async () => {
    const { room, pages } = await end({
        before: async (room, [, bea]) => {
            await room.runAuthoritativeSystem((step) => {
                for (const car of step.world.query(StandingTrait)) if (!car.get(StandingTrait)!.isOut) setTrait(step, car, StandingTrait, { points: { Ada: 90_000, Bea: 80_000 }[car.get(StandingTrait)!.name] ?? 100 });
            });
            await room.play(0.1);
            await bea!.leave();
        },
    });
    const seen = lookAnew(pages[0]!);
    expect(seen.first.slice(0, 1)).toEqual(["1 Ada"]);
    expect([seen.first.length, seen.cars.every(Boolean)]).toEqual([3, true]);
    expect(trucksOf(room.world).filter(({ isOut }) => !isOut)).toHaveLength(8);
});

it.each([[6, 2], [7, 1]])("stands as many as there are, with %i of the final's eight gone", async (lost, left) => {
    const { pages } = await end({ lost });
    const seen = lookAnew(pages[0]!);
    expect([seen.first.length, seen.stands.length, seen.cars.filter(Boolean).length]).toEqual([left, left, left]);
    expect(seen.moment).not.toBe(Moment.None);
});

it("leaves each truck what it wears, a bought one too, on every page", async () => {
    const { pages } = await end({
        before: (room, [ada]) => {
            setOwnedProductsForTest(room.world as never, ada!.player, { schoolBus: ProductOwnership.Bought });
            return room.runAuthoritativeSystem((step) => {
                for (const car of step.world.query(StandingTrait)) if (car.get(StandingTrait)!.name === "Ada") setTrait(step, car, StandingTrait, { points: 90_000, shell: "schoolBus" });
            });
        },
    });
    for (const page of pages) {
        lookAnew(page);
        const first = readFirst(page.world);
        expect(first.map(({ name, shell }) => [name, shell])[0]).toEqual(["Ada", "schoolBus"]);
        const wears = ({ paint, body, name, shell }: { paint: number; body: number; name: string; shell?: string | undefined }) => ({ paint, body, name, shell: shell || undefined });
        expect(first.map(({ seat }) => wears(shown.cars.find((car) => car.seat === seat)!))).toEqual(first.map(wears));
    }
});
