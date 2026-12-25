// @vitest-environment node
import { requirePlayerId, sendCommand, type World } from "@spawnite/engine/core";
import { startTestRoom } from "@spawnite/room/testing";
import { afterEach, expect, it, onTestFinished } from "vitest";
import { game } from "../src/game";
import { Line, Mode } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";
import { readLegs, readTrucks } from "../src/royale/rules";
import { clockOf, expectFull, inOf, putBack, roundOf, skipTo, storm } from "./royaleRoom";

afterEach(putBack);

it.each(["Ada", "Bea"])("plays one match of the battle royale with a phone and a computer, the phone being %s's", async (phone) => {
    const room = await startTestRoom({ game, kind: "lobby", privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const pages = await room.joinPages([{ name: "Ada" }, { name: "Bea" }]);
    const [ada, bea] = pages;
    await room.play(0.3);
    expect(await room.playUntil(sendCommand((phone === "Ada" ? ada : bea)!.world, rounds.commands.device, { isPhone: true }))).toMatchObject({ status: "accepted" });
    expect(await room.playUntil(sendCommand(ada!.world, rounds.commands.mode, { isRoyale: true }))).toMatchObject({ status: "accepted" });
    expect(await room.playUntil(sendCommand(ada!.world, rounds.commands.start, {}))).toMatchObject({ status: "accepted" });
    await room.play(0.5 + readTrucks() / 60);
    expect(roundOf(room.world)).toMatchObject({ mode: Mode.Royale, line: Line.Off });
    expectFull(room, 2);
    //  On to the last round, with whoever goes on.
    await storm(room);
    const seats = (world: World) => inOf(world).map(({ seat }) => seat);
    const [first, ...rest] = readLegs();
    let left = seats(room.world).length;
    let before = first!;
    for (const leg of rest) {
        await skipTo(room, before.to - 0.1);
        await room.play(0.5);
        before = leg;
        for (const page of pages) expect(seats(page.world)).toEqual(seats(room.world));
        expect(seats(room.world).length).toBeLessThanOrEqual(left);
        left = seats(room.world).length;
    }
    expect(left).toBe(8);
    expect(roundOf(room.world).mode).toBe(Mode.Royale);
    expect(clockOf(room.world)).toBeGreaterThan(readLegs().at(-1)!.from);
}, 120_000);
