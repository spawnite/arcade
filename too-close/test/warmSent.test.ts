// @vitest-environment node
import { readGameSeconds, requireRoomId, setTrait } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom } from "@spawnite/room/testing";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { game } from "../src/game";
import { findRound, RoundPhase } from "../src/round/roundRecord";
import { WarmTrait } from "../src/round/warm";
import { warmWait } from "../src/round/warmWait";
import { putBack, roundOf } from "./royaleRoom";

//  The test queue names nobody for a match (#23950). This says whom the platform sends.
const platform = vi.hoisted(() => ({ sent: [] as string[] }));
vi.mock("@spawnite/engine/core", async (original) => ({
    ...(await original<typeof import("@spawnite/engine/core")>()),
    readMatch: () => ({ assembled: null, groups: [{ members: platform.sent.map((playerId) => ({ playerId, isBackfill: false })) }] }),
}));
afterEach(putBack);

it("waits for whom the platform sends and who is not here yet, and for the page after that", async () => {
    platform.sent = ["Ada", "Bea"];
    const room = await startTestRoom({ game, queue: createTestQueue(), kind: "royale", roomId: requireRoomId("match") });
    onTestFinished(() => room.close());
    await room.joinPage({ name: "Ada" });
    await room.play(0.5);
    const waitOf = () => findRound(room.world)!.get(WarmTrait)!;
    await room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, WarmTrait, { endsAt: readGameSeconds(step) + 1 }));
    const { endsAt } = waitOf();
    await room.play(3);
    expect(waitOf().missing).toBe(1);
    platform.sent = ["Ada", "Bea", "Eve"];
    const bea = await room.joinPage({ name: "Bea", loaded: false });
    await room.play(3);
    expect(waitOf().missing).toBe(1);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Warm);
    bea.sendLoaded();
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Ready, { maxSeconds: 1 });
    expect(readGameSeconds(room.world) - endsAt).toBeLessThan(warmWait.loadSeconds);
}, 120_000);
