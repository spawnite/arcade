// @vitest-environment node
import { requirePlayerId, sendCommand } from "@spawnite/engine/core";
import { startTestRoom, type TestPage, type TestRoom } from "@spawnite/room/testing";
import { expect, it, onTestFinished } from "vitest";
import { game } from "../src/game";
import { rounds } from "../src/round/rounds";
import { lineZ } from "../src/views/lineUp";
import { shown, stepShown } from "../src/views/scene";
import { readHeight } from "../src/world/land";

const frame = 1 / 60;
/** The pictures a page draws in that time, and how high over the road the truck of `name` is in each. */
async function draw(room: TestRoom, page: TestPage, seconds: number, name: string) {
    const heights: number[] = [];
    for (let at = 0; at < seconds; at += frame) {
        await room.play(frame);
        stepShown(page.world, frame);
        const truck = shown.cars.find((car) => car.name === name);
        if (truck) heights.push(truck.position.y - readHeight(truck.position.x, truck.position.z));
    }
    return heights;
}
const readRow = () => Object.fromEntries(shown.cars.map(({ name, position }) => [name, [Number(position.x.toFixed(1)), Number(position.z.toFixed(1))]]));

it("shows everybody in the lobby their own truck in the middle, and drops a friend's into the place beside it", async () => {
    const room = await startTestRoom({ game, privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const ada = await room.joinPage({ name: "Ada" });
    await draw(room, ada, 2, "Ada");
    expect(readRow()).toEqual({ Ada: [0, lineZ] });

    const bea = await room.joinPage({ name: "Bea" });
    const heights = await draw(room, ada, 1.5, "Bea");
    expect(heights[0]).toBeGreaterThan(2);
    //  On its wheels within a second, and never up again but for its springs.
    expect(Math.max(...heights.slice(60))).toBeLessThan(0.1);
    expect(readRow()).toEqual({ Ada: [0, lineZ], Bea: [3, lineZ] });

    //  On the friend's page it is the other way round.
    await draw(room, bea, 1, "Ada");
    expect(readRow()).toEqual({ Bea: [0, lineZ], Ada: [3, lineZ] });

    //  A start has them roll to where the room has them, without a jump.
    await draw(room, ada, 0.5, "Ada");
    await room.playUntil(sendCommand(ada.world, rounds.commands.start, {}));
    let was = shown.cars.map(({ position }) => position.x);
    let most = 0;
    for (let at = 0; at < 2; at += frame) {
        await draw(room, ada, frame / 2, "Ada");
        const now = shown.cars.map(({ position }) => position.x);
        most = Math.max(most, ...now.map((x, index) => Math.abs(x - (was[index] ?? x))));
        was = now;
    }
    expect(most).toBeLessThan(0.5);
}, 60_000);

it("shows a full party of twelve, each in a place of their own on the road", async () => {
    const room = await startTestRoom({ game, privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const ada = await room.joinPage({ name: "Ada" });
    await draw(room, ada, 1.5, "Ada");
    for (const name of ["Bea", "Cid", "Dot", "Eve", "Fay", "Gus", "Hal", "Ivy", "Jo", "Kim", "Lou"]) await room.joinPage({ name });
    await draw(room, ada, 2, "Lou");
    expect(shown.cars).toHaveLength(12);
    expect(readRow().Ada).toEqual([0, lineZ]);
    //  And each in a paint of their own.
    expect(new Set(shown.cars.map(({ paint }) => paint)).size).toBe(12);
    for (const one of shown.cars) {
        expect(Math.abs(one.position.y - readHeight(one.position.x, one.position.z))).toBeLessThan(0.15);
        for (const other of shown.cars) if (other !== one) expect(Math.max(Math.abs(one.position.x - other.position.x) / 2.1, Math.abs(one.position.z - other.position.z) / 4.5)).toBeGreaterThan(1);
    }
}, 60_000);
