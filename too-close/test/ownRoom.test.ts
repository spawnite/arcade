// @vitest-environment node
//  The battle royale with no search for strangers (royaleSearches off): the match in the lobby's own room, and the ways
//  out of it.
import { readGameSeconds, readPlayerName, requirePlayerId, requireRoomId, sendCommand, setTrait } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom, type TestRoom } from "@spawnite/room/testing";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { game } from "../src/game";
import { isInLobby, readEntry } from "../src/round/entry";
import { quickMatch, readSearch } from "../src/round/quick";
import { After, findRound, Line, Mode, Next, privateBoardSeconds, RoundPhase, RoundTrait, StandingTrait } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";
import { warmWait } from "../src/round/warmWait";
import { goNext, readWays } from "../src/round/ways";
import { royale } from "../src/royale/numbers";
import { readMatchEnd } from "../src/royale/rules";
import { clockOf, putBack, roundOf, skipTo, storm, truckOf, trucksOf } from "./royaleRoom";

vi.mock("../src/room", async (original) => ({ ...(await original<typeof import("../src/room")>()), royaleSearches: false }));
//  The match fills for two seconds here; warm.test.ts has the real ones.
Object.assign(warmWait, { waitSeconds: 2, loadSeconds: 2, manySeconds: 2 });
afterEach(putBack);

const open = async (names: string[]) => {
    const room = await startTestRoom({ game, queue: createTestQueue(), kind: "lobby", roomId: requireRoomId("lobby"), privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    const pages = await room.joinPages(names.map((name) => ({ name })));
    await room.play(0.5);
    await room.playUntil(sendCommand(pages[0]!.world, rounds.commands.mode, { isRoyale: true }));
    return { room, pages, ada: pages[0]!, bea: pages[1]! };
};
const play = async (room: TestRoom) => {
    const ada = room.pages.find((page) => readPlayerName(page.player) === "Ada")!;
    expect(await room.playUntil(sendCommand(ada.world, quickMatch.commands.search, {}))).toMatchObject({ status: "accepted" });
    await storm(room);
};
const putOut = async (room: TestRoom, ...names: string[]) => {
    await room.runAuthoritativeSystem((step) => {
        for (const name of names) setTrait(step, step.world.query(StandingTrait).find((each) => each.get(StandingTrait)!.name === name)!, StandingTrait, { isOut: true });
    });
    await room.play(0.3);
};
const toBoard = async (room: TestRoom) => {
    await room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { phase: RoundPhase.Over, phaseAt: readGameSeconds(step) }));
    await room.play(0.3);
};
const peopleOf = (room: TestRoom) => trucksOf(room.world).filter(({ isPerson }) => isPerson).map(({ name }) => name).sort();

it("starts at the press in the lobby's own room, friends in it, every other truck a computer's", async () => {
    const { room, bea } = await open(["Ada", "Bea"]);
    expect(await room.playUntil(sendCommand(bea.world, quickMatch.commands.search, {}))).toMatchObject({ status: "refused", reason: "not-the-maker" });
    await play(room);
    expect(roundOf(room.world)).toMatchObject({ mode: Mode.Royale, line: Line.Off });
    expect(await room.runAuthoritativeSystem(readSearch)).toHaveLength(0);
    expect(trucksOf(room.world)).toHaveLength(32);
    expect(peopleOf(room)).toEqual(["Ada", "Bea"]);
}, 60_000);

it("still searches for the chase", async () => {
    const { room, ada } = await open(["Ada"]);
    await room.playUntil(sendCommand(ada.world, rounds.commands.mode, { isRoyale: false }));
    await room.playUntil(sendCommand(ada.world, quickMatch.commands.search, {}));
    await room.play(0.5);
    expect(await room.runAuthoritativeSystem(readSearch)).toHaveLength(1);
}, 60_000);

it("leads one who is out to the next match at the press, and to the lobby at the press", async () => {
    const { room, ada } = await open(["Ada"]);
    await play(room);
    await putOut(room, "Ada");
    expect(readWays(ada.world)).toMatchObject({ after: After.None, waitsFor: [], isHost: true, isPrivate: true, seconds: 0 });
    await room.playUntil(goNext(ada.world, "again"));
    await room.play(0.3);
    expect(roundOf(room.world)).toMatchObject({ line: Line.Off, phase: RoundPhase.Ready });
    expect(readWays(ada.world)).toBeNull();
    await storm(room);
    await putOut(room, "Ada");
    await room.playUntil(goNext(ada.world, "lobby"));
    await room.play(0.3);
    expect(roundOf(room.world)).toMatchObject({ line: Line.Waiting, mode: Mode.Royale });
}, 90_000);

it("says whom a friend waits for, and gives the press back", async () => {
    const { room, bea } = await open(["Ada", "Bea"]);
    await play(room);
    await putOut(room, "Bea");
    await room.playUntil(goNext(bea.world, "again"));
    await room.play(0.3);
    expect(readWays(bea.world)).toMatchObject({ after: After.Waits, waitsFor: ["Ada"], pressed: ["Bea"], isHost: false });
    expect(readWays(bea.world)!.friends[0]).toMatchObject({ isDriving: true, of: 31 });
    await room.playUntil(goNext(bea.world, "stay"));
    await room.play(0.3);
    expect(readWays(bea.world)).toMatchObject({ after: After.None, pressed: [] });
}, 60_000);

it("shows a friend who is out the lobby within a second of the press, and the match goes on for the others", async () => {
    const { room, ada, bea } = await open(["Ada", "Bea"]);
    await play(room);
    await putOut(room, "Bea");
    expect(await room.playUntil(goNext(bea.world, "lobby"))).toBe(true);
    await room.play(1);
    expect(readWays(bea.world)).toBeNull();
    expect(readEntry(bea.world)).toMatchObject({ mayChoose: false, whyNot: "match-on", host: "Ada", search: null });
    expect(isInLobby(bea.world)).toBe(true);
    expect(roundOf(room.world)).toMatchObject({ phase: RoundPhase.Storm, line: Line.Off });
    expect(truckOf(ada, room.world)!.isOut).toBe(false);
    expect(readEntry(ada.world)).toBeUndefined();
    //  The host's next match has everybody of the lobby in it.
    await putOut(room, "Ada");
    await room.playUntil(goNext(ada.world, "again"));
    await room.play(0.5);
    expect(readEntry(bea.world)).toBeUndefined();
    expect(truckOf(bea, room.world)!.isOut).toBe(false);
}, 60_000);

it("shows the host the lobby while a friend drives on, and has it whole once that friend is out", async () => {
    const { room, ada, bea } = await open(["Ada", "Bea"]);
    await play(room);
    await putOut(room, "Ada");
    await room.playUntil(goNext(ada.world, "lobby"));
    await room.play(1);
    expect(readEntry(ada.world)).toMatchObject({ mayChoose: false, whyNot: "match-on", host: "Bea" });
    expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
    await putOut(room, "Bea");
    await room.play(0.5);
    expect(roundOf(room.world).line).toBe(Line.Waiting);
    expect(readEntry(ada.world)).toMatchObject({ mayChoose: true, whyNot: null });
    expect(readEntry(bea.world)).toMatchObject({ mayChoose: false, whyNot: "not-host", host: "Ada" });
}, 60_000);

it("says that the host is in the lobby, and takes all there from the board as soon as everybody pressed", async () => {
    const { room, ada, bea } = await open(["Ada", "Bea", "Cal"]);
    const cal = room.pages.find((page) => readPlayerName(page.player) === "Cal")!;
    await play(room);
    await putOut(room, "Bea");
    await room.playUntil(goNext(bea.world, "again"));
    await room.play(0.3);
    expect(readWays(bea.world)).toMatchObject({ after: After.Waits, inLobby: null });
    await putOut(room, "Ada");
    await room.playUntil(goNext(ada.world, "lobby"));
    await room.play(0.5);
    //  Cal drives on, and no next match comes of Bea's press.
    expect(readWays(bea.world)).toMatchObject({ inLobby: "Ada", waitsFor: ["Cal"] });
    await toBoard(room);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Over);
    expect(readWays(cal.world)).toMatchObject({ after: After.None, inLobby: "Ada" });
    expect(readWays(bea.world)).toMatchObject({ after: After.Waits, inLobby: "Ada", waitsFor: ["Cal"] });
    await room.playUntil(goNext(cal.world, "again"));
    await room.play(0.3);
    expect(roundOf(room.world)).toMatchObject({ line: Line.Waiting, phase: RoundPhase.Ready });
    expect(peopleOf(room)).toEqual(["Ada", "Bea", "Cal"]);
}, 90_000);

it("holds the host's word for the lobby while their page loads anew, whatever a friend presses meanwhile", async () => {
    const { room, ada, bea } = await open(["Ada", "Bea", "Cal"]);
    const cal = room.pages.find((page) => readPlayerName(page.player) === "Cal")!;
    await play(room);
    await putOut(room, "Ada", "Bea");
    await room.playUntil(goNext(ada.world, "lobby"));
    await ada.drop();
    await room.play(0.5);
    await room.playUntil(goNext(bea.world, "again"));
    await room.play(0.5);
    expect(readWays(bea.world)).toMatchObject({ after: After.Waits, inLobby: "Ada" });
    await ada.rejoin();
    await toBoard(room);
    await room.playUntil(goNext(cal.world, "again"));
    await room.play(0.5);
    expect(roundOf(room.world)).toMatchObject({ line: Line.Waiting, phase: RoundPhase.Ready });
}, 90_000);

it("lets no guest take the friends to the lobby while the host's page loads anew: only the guest goes", async () => {
    const { room, ada, bea } = await open(["Ada", "Bea", "Cal"]);
    await play(room);
    await putOut(room, "Bea");
    await ada.drop();
    await room.play(0.5);
    await room.playUntil(goNext(bea.world, "lobby"));
    await room.play(0.3);
    expect(roundOf(room.world)).toMatchObject({ phase: RoundPhase.Storm, next: Next.None });
    expect(isInLobby(bea.world)).toBe(true);
    await ada.rejoin();
    await room.play(1);
    expect(roundOf(room.world)).toMatchObject({ phase: RoundPhase.Storm, next: Next.None });
    expect(isInLobby(bea.world)).toBe(true);
}, 90_000);

it("forgets the host's word for the lobby once the host has left", async () => {
    const { room, ada, bea } = await open(["Ada", "Bea", "Cal"]);
    const cal = room.pages.find((page) => readPlayerName(page.player) === "Cal")!;
    await play(room);
    await putOut(room, "Ada", "Bea");
    await room.playUntil(goNext(bea.world, "again"));
    await room.playUntil(goNext(ada.world, "lobby"));
    await room.play(0.5);
    await ada.leave();
    await room.play(0.5);
    expect(readWays(bea.world)).toMatchObject({ after: After.Waits, inLobby: null, waitsFor: ["Cal"] });
    await putOut(room, "Cal");
    expect(readWays(bea.world)).toMatchObject({ waitsFor: ["Cal"] });
    await room.playUntil(goNext(cal.world, "again"));
    await room.play(0.5);
    expect(roundOf(room.world)).toMatchObject({ line: Line.Off, phase: RoundPhase.Ready });
    expect(trucksOf(room.world).filter(({ isPerson, isOut }) => isPerson && !isOut)).toHaveLength(2);
}, 90_000);

it("ends the match nobody plays any more when only somebody in the lobby is left", async () => {
    const { room, ada, bea } = await open(["Ada", "Bea"]);
    await play(room);
    await putOut(room, "Bea");
    await room.playUntil(goNext(bea.world, "lobby"));
    await ada.leave();
    await room.play(1);
    expect(roundOf(room.world).line).toBe(Line.Waiting);
}, 60_000);

it("begins the next match as the last friend presses for it, the host's press taken before", async () => {
    const { room, ada, bea } = await open(["Ada", "Bea"]);
    await play(room);
    await putOut(room, "Ada");
    expect(await room.playUntil(goNext(ada.world, "again"))).toBe(true);
    await room.play(1);
    const ways = readWays(ada.world)!;
    expect(ways).toMatchObject({ after: After.Waits, isPrivate: true, pressed: ["Ada"], waitsFor: ["Bea"] });
    expect(ways.friends.filter(({ isDriving }) => isDriving)).toHaveLength(1);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
    //  Within the seconds of the host's own press.
    await putOut(room, "Bea");
    await room.playUntil(goNext(bea.world, "again"));
    await room.play(0.5);
    expect(roundOf(room.world)).toMatchObject({ line: Line.Off, phase: RoundPhase.Ready });
    expect(readWays(ada.world)).toBeNull();
}, 60_000);

it("puts nobody into the next match who did not press: with one friend silent all of them meet in the lobby", async () => {
    const { room, ada, bea } = await open(["Ada", "Bea", "Cal"]);
    await room.playUntil(sendCommand(ada.world, quickMatch.commands.private, { isOpen: true }));
    await room.playUntil(sendCommand(ada.world, rounds.commands.start, {}));
    await storm(room);
    await putOut(room, "Ada", "Bea", "Cal");
    expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
    await room.playUntil(goNext(ada.world, "again"));
    await room.playUntil(goNext(bea.world, "again"));
    await room.play(1);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
    expect(readWays(ada.world)).toMatchObject({ after: After.Waits, waitsFor: ["Cal"], pressed: ["Ada", "Bea"] });
    await room.play(royale.outSeconds);
    expect(roundOf(room.world)).toMatchObject({ line: Line.Waiting, phase: RoundPhase.Ready });
    expect(peopleOf(room)).toEqual(["Ada", "Bea", "Cal"]);
    //  As they left it, so the host's Start is the one press, and it has everybody of the lobby in it.
    expect(readEntry(ada.world)).toMatchObject({ mode: Mode.Royale, mayChoose: true, isPrivate: true, search: null });
    await room.playUntil(sendCommand(ada.world, rounds.commands.start, {}));
    await storm(room);
    expect(trucksOf(room.world).filter(({ isPerson, isOut }) => isPerson && !isOut)).toHaveLength(3);
}, 60_000);

it("leaves the match to the others when the host goes, and the next press to them", async () => {
    const { room, ada, bea } = await open(["Ada", "Bea"]);
    await play(room);
    await putOut(room, "Bea");
    await ada.leave();
    await room.play(1);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
    await room.playUntil(() => readWays(bea.world)?.isHost === true, { maxSeconds: 45 });
    await room.playUntil(goNext(bea.world, "again"));
    await room.play(0.5);
    expect(roundOf(room.world)).toMatchObject({ line: Line.Off, phase: RoundPhase.Ready });
}, 90_000);

it.each([
    ["in round one takes a computer's truck", 20, false],
    ["later watches at once", 100, true],
])("a friend who opens the invite %s", async (_, clock, isOut) => {
    const { room } = await open(["Ada"]);
    await play(room);
    //  Past round one the first cut has gone by.
    if (clock > royale.takesUntil) {
        await skipTo(room, royale.roundSeconds[0]! - 0.2);
        await room.play(0.5);
    }
    await skipTo(room, clock);
    await room.play(0.3);
    const cal = await room.joinPage({ name: "Cal" });
    await room.play(0.5);
    expect(truckOf(cal, room.world)).toMatchObject({ name: "Cal", isOut });
    const ways = readWays(cal.world);
    if (isOut) expect(ways).toMatchObject({ after: After.None, isHost: false, waitsFor: ["Ada"] });
    else expect(ways).toBeNull();
}, 90_000);

it("has a page that comes ten seconds late at its tornado, in the match, with its round before it", async () => {
    const { room, ada } = await open(["Ada"]);
    await room.playUntil(sendCommand(ada.world, quickMatch.commands.search, {}));
    const bea = await room.joinPage({ name: "Bea", loaded: false });
    await storm(room);
    await room.play(10);
    bea.sendLoaded();
    await room.play(0.5);
    const truck = truckOf(bea, room.world)!;
    expect(truck.isOut).toBe(false);
    //  Its tornado went on without it: 250 m away, on the road in front, with most of the round left.
    expect(truck.distance).toBeLessThan(300);
    expect(royale.roundSeconds[0]! - clockOf(room.world)).toBeGreaterThan(45);
}, 60_000);

it.each([Mode.Royale, Mode.Chase])("goes to the lobby from the board at the press, everybody still there, after %s", async (mode) => {
    const { room, ada } = await open(["Ada", "Bea"]);
    await room.playUntil(sendCommand(ada.world, rounds.commands.mode, { isRoyale: mode === Mode.Royale }));
    await room.playUntil(sendCommand(ada.world, rounds.commands.start, {}));
    await storm(room);
    await skipTo(room, (mode === Mode.Royale ? readMatchEnd() : 180) - 1);
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Over, { maxSeconds: 10 });
    await room.play(1);
    expect(readWays(ada.world)).toMatchObject({ after: After.None, isHost: true });
    expect(readWays(ada.world)!.seconds).toBeGreaterThan(8);
    await room.playUntil(goNext(ada.world, "lobby"));
    await room.play(0.3);
    expect(roundOf(room.world).line).toBe(Line.Waiting);
    expect(peopleOf(room)).toEqual(["Ada", "Bea"]);
}, 90_000);

it("goes on from the board of the royale as soon as everybody pressed, and else to the lobby", async () => {
    const { room, ada, bea } = await open(["Ada", "Bea"]);
    const toBoard = async () => {
        await room.playUntil(sendCommand(ada.world, rounds.commands.start, {}));
        await storm(room);
        await skipTo(room, readMatchEnd() - 1);
        await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Over, { maxSeconds: 10 });
        await room.play(1);
        await room.playUntil(goNext(ada.world, "again"));
        await room.play(1);
        expect(roundOf(room.world).phase).toBe(RoundPhase.Over);
        expect(readWays(ada.world)).toMatchObject({ after: After.Waits, waitsFor: ["Bea"] });
    };
    await room.playUntil(sendCommand(ada.world, rounds.commands.mode, { isRoyale: true }));
    await toBoard();
    await room.playUntil(() => roundOf(room.world).phase !== RoundPhase.Over, { maxSeconds: privateBoardSeconds + 1 });
    expect(roundOf(room.world)).toMatchObject({ line: Line.Waiting, mode: Mode.Royale });
    await toBoard();
    await room.playUntil(goNext(bea.world, "again"));
    await room.play(0.3);
    expect(roundOf(room.world)).toMatchObject({ line: Line.Off, mode: Mode.Royale });
}, 120_000);

it("ends the match, computers and all, once nobody is in the room, and not for a connection that dropped", async () => {
    const { room, ada } = await open(["Ada"]);
    await play(room);
    await ada.drop();
    await room.play(5);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
    //  Past the hold of the seat nobody is left.
    await room.playUntil(() => roundOf(room.world).line === Line.Waiting, { maxSeconds: 35 });
    await room.play(0.5);
    expect(trucksOf(room.world)).toHaveLength(0);
}, 90_000);

it("ends it at once when its last person leaves", async () => {
    const { room, ada } = await open(["Ada"]);
    await play(room);
    await ada.leave();
    await room.play(0.5);
    expect(roundOf(room.world).line).toBe(Line.Waiting);
    expect(trucksOf(room.world)).toHaveLength(0);
}, 60_000);

it("opens the lobby to one who chose it as a guest and became the host there, once nobody drives any more", async () => {
    const { room, ada, bea } = await open(["Ada", "Bea", "Cal"]);
    await play(room);
    await putOut(room, "Bea");
    await room.playUntil(goNext(bea.world, "lobby"));
    await ada.leave();
    await room.play(0.5);
    expect(readEntry(bea.world)).toMatchObject({ mayChoose: false, whyNot: "match-on", host: "Cal" });
    await putOut(room, "Cal");
    await room.play(0.5);
    expect(roundOf(room.world).line).toBe(Line.Waiting);
    expect(readEntry(bea.world)).toMatchObject({ mayChoose: true, whyNot: null });
}, 60_000);

it("gives the last one out the time to see it and to press, and then takes both to the lobby", async () => {
    const { room, ada, bea } = await open(["Ada", "Bea"]);
    const outAtTheCut = async () => {
        await play(room);
        await putOut(room, "Ada");
        await room.playUntil(goNext(ada.world, "again"));
        await skipTo(room, royale.roundSeconds[0]! + 0.5);
        await room.play(0.3);
        await putOut(room, "Bea");
        await room.play(1);
        expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
        expect(readWays(bea.world)).toMatchObject({ after: After.None });
    };
    await outAtTheCut();
    await room.play(royale.outSeconds);
    expect(roundOf(room.world).line).toBe(Line.Waiting);
    await outAtTheCut();
    await room.playUntil(goNext(bea.world, "again"));
    await room.play(0.3);
    expect(roundOf(room.world)).toMatchObject({ line: Line.Off, phase: RoundPhase.Ready });
}, 90_000);

it("waits for no friend whose connection is gone, and for a silent one up to the last second", async () => {
    const { room, ada, bea, pages } = await open(["Ada", "Bea", "Cal", "Dan"]);
    await play(room);
    await skipTo(room, readMatchEnd() - 1);
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Over, { maxSeconds: 10 });
    await pages[2]!.drop();
    await pages[3]!.leave();
    await room.playUntil(goNext(ada.world, "again"));
    await room.play(0.5);
    expect(readWays(ada.world)).toMatchObject({ after: After.Waits, waitsFor: ["Bea"] });
    await room.playUntil(() => readWays(bea.world)!.seconds <= 1, { maxSeconds: privateBoardSeconds + 1 });
    expect(roundOf(room.world).phase).toBe(RoundPhase.Over);
    await room.playUntil(goNext(bea.world, "again"));
    await room.play(0.2);
    expect(roundOf(room.world)).toMatchObject({ line: Line.Off, phase: RoundPhase.Ready });
}, 90_000);

it("begins with everybody who pressed when the host goes without a word", async () => {
    const { room, ada, bea, pages } = await open(["Ada", "Bea", "Cal"]);
    await play(room);
    await putOut(room, "Ada", "Bea", "Cal");
    for (const page of [bea, pages[2]!]) await room.playUntil(goNext(page.world, "again"));
    await room.play(1);
    expect(readWays(bea.world)).toMatchObject({ after: After.Waits, waitsFor: ["Ada"] });
    expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
    await ada.leave();
    await room.play(0.5);
    expect(roundOf(room.world)).toMatchObject({ line: Line.Off, phase: RoundPhase.Ready });
}, 60_000);

it("takes the word of a host who went for nobody else's", async () => {
    const { room, ada, bea, pages } = await open(["Ada", "Bea", "Cal"]);
    await play(room);
    await putOut(room, "Ada", "Bea");
    await room.playUntil(goNext(ada.world, "again"));
    await ada.leave();
    await room.play(0.5);
    //  Bea leads now, and pressed nothing.
    expect(readWays(bea.world)).toMatchObject({ after: After.None, pressed: [], isHost: true });
    await room.playUntil(goNext(bea.world, "again"));
    await room.play(0.3);
    expect(readWays(bea.world)).toMatchObject({ after: After.Waits, pressed: ["Bea"] });
    await putOut(room, "Cal");
    await room.playUntil(goNext(pages[2]!.world, "again"));
    await room.play(0.3);
    expect(roundOf(room.world)).toMatchObject({ line: Line.Off, phase: RoundPhase.Ready });
}, 60_000);
