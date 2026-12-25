// @vitest-environment node
import { CommandStatus, requireRoomId, sendCommand } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom } from "@spawnite/room/testing";
import { expect, it, onTestFinished, vi } from "vitest";
import { game } from "../src/game";
import { quickMatch, readSearch } from "../src/round/quick";
import { trip, type Trip } from "../src/round/tripLine";

const line: Trip = { way: 1, step: 3, tenths: 63, files: 58, asked: 31, opened: 33, heard: 34, navigation: 1, browser: 3, isPhone: false, lastWay: 0, lastStep: 6, lastTenths: 480, lastFiles: 41, lastAsked: 25, lastOpened: 0, lastHeard: 0, hasClosed: false, wasHidden: true, isSameTab: true, gapTenths: 12 };

it("prints a page's word into the room's log, and how many it sends on", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    onTestFinished(() => log.mockRestore());
    const queue = createTestQueue();
    const room = await startTestRoom({ game, queue, kind: "lobby", roomId: requireRoomId("lobby") });
    onTestFinished(() => room.close());
    const storm = await startTestRoom({ game, queue, kind: "quick", matchRoom: true, roomId: requireRoomId("storm") });
    onTestFinished(() => storm.close());
    const [page] = await room.joinPages([{ name: "Ada" }]);
    const lines = () => log.mock.calls.map(([said]) => String(said)).filter((said) => said.includes("tooclose-")).map((said) => JSON.parse(said));
    const say = async (times: number, each = page!) => {
        for (let k = 0; k < times; k++) {
            const answer = await room.playUntil(sendCommand(each.world, trip.commands.say, line));
            expect(answer).toMatchObject({ status: CommandStatus.Accepted });
        }
    };
    await say(2);
    const said = { kind: "tooclose-arrival", way: "royale", step: "place", seconds: 6.3, files: 5.8, asked: 3.1, opened: 3.3, heard: 3.4, navigation: "navigate", browser: "firefox", device: "computer", last: { way: "first", step: "next", seconds: 48, files: 4.1, asked: 2.5, closed: false, hidden: true, sameTab: true, gap: 1.2 } };
    expect(lines()).toEqual([said, said]);
    //  The page after a refresh stands in the same room: what it says of the one before is what we ask.
    await page!.drop();
    await room.play(1);
    const [again] = [await page!.rejoin()].map((each) => each ?? page!);
    await room.play(4);
    await say(2, again);
    expect(lines()).toHaveLength(4);
    await room.playUntil(sendCommand(again!.world, quickMatch.commands.search, {}));
    await room.play(1);
    const [ticket] = await room.runAuthoritativeSystem(readSearch);
    queue.assignMatch({ room: storm, ticketIds: [ticket!.id] });
    await room.play(3);
    expect(lines().slice(4)).toEqual([{ kind: "tooclose-sent", people: 1 }]);
    expect(JSON.stringify(lines())).not.toContain("Ada");
});

it("prints no flood of a page that says it over and over", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    onTestFinished(() => log.mockRestore());
    const room = await startTestRoom({ game, queue: createTestQueue(), kind: "lobby", roomId: requireRoomId("lobby") });
    onTestFinished(() => room.close());
    const [page] = await room.joinPages([{ name: "Ada" }]);
    const answers = await Promise.all(Array.from({ length: 12 }, () => sendCommand(page!.world, trip.commands.say, line)).concat(room.play(1) as never));
    expect(answers.filter((answer) => answer?.status === CommandStatus.Refused).length).toBeGreaterThanOrEqual(7);
    expect(log.mock.calls.length).toBeLessThanOrEqual(5);
});
