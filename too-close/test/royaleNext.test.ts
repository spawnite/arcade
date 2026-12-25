// @vitest-environment node
import { destroy, readControlled, readGameSeconds, requirePlayerId, requireRoomId, sendCommand, setTrait, type World } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom, type TestPage } from "@spawnite/room/testing";
import { afterEach, expect, it, onTestFinished } from "vitest";
import { CarTrait } from "../src/car/car";
import { makeMatchReader } from "../src/hud/match";
import { readMatchCall } from "../src/hud/matchWords";
import { game } from "../src/game";
import { findRound, Line, Mode, Next, privateBoardSeconds, readySeconds, RoundPhase, RoundTrait, StandingTrait } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";
import { royale } from "../src/royale/numbers";
import { LegKind, readGoOn, readLegs, readMatchEnd, readTrucks } from "../src/royale/rules";
import { TruckTrait } from "../src/royale/seats";
import { readMatchView, Stage } from "../src/royale/page";
import { clockOf, expectFull, inOf, named, open, putBack, reach, roundOf, skipTo, storm, truckOf, trucksOf } from "./royaleRoom";

afterEach(putBack);

/** Why each person's group is in its lobby again. */
const backOf = (world: World) => Object.fromEntries(trucksOf(world).filter(({ isPerson }) => isPerson).map(({ name, broughtBack }) => [name, broughtBack]));

it("starts the next match on the host's press, once no person is in, and on nobody else's", async () => {
    const { room, pages } = await open(["Ada", "Bea"]);
    const [ada, bea] = pages;
    await storm(room);
    const ready = (page: TestPage, isOn = true) => room.playUntil(sendCommand(page.world, rounds.commands.ready, { isOn, isLobby: false }));
    expect(await ready(ada!)).toMatchObject({ status: "refused", reason: "round-running" });
    //  Bea alone is out.
    const out = (name: string) =>
        room.runAuthoritativeSystem((step) => {
            const truck = step.world.query(StandingTrait).find((each) => each.get(StandingTrait)!.name === name)!;
            setTrait(step, truck, StandingTrait, { isOut: true });
        });
    await out("Bea");
    expect(await ready(bea!)).toMatchObject({ status: "accepted" });
    await room.play(0.5);
    expect(named(room.world, "Bea")!.isReady).toBe(true);
    expect(await ready(bea!, false)).toMatchObject({ status: "accepted" });
    expect(named(room.world, "Bea")!.isReady).toBe(false);
    await ready(bea!);
    await out("Ada");
    await room.play(1);
    expect(roundOf(room.world)).toMatchObject({ phase: RoundPhase.Storm, next: Next.None });
    expect(await ready(ada!)).toMatchObject({ status: "accepted" });
    await room.play(1);
    expect(roundOf(room.world)).toMatchObject({ phase: RoundPhase.Ready, leg: 0, line: Line.Off, next: Next.None });
    expectFull(room, 2);
    expect(trucksOf(room.world).every((truck) => !truck.isOut && !truck.isReady)).toBe(true);
}, 120_000);

it("stands the board its whole time for a friend who pressed nothing, and then takes all to the lobby", async () => {
    const { room, pages } = await reach(180);
    await room.runAuthoritativeSystem((step) => {
        for (const truck of step.world.query(StandingTrait)) {
            const { name } = truck.get(StandingTrait)!;
            if (name === "Ada") setTrait(step, truck, StandingTrait, { isOut: true });
            if (name === "Bea") setTrait(step, truck, StandingTrait, { isOut: false });
        }
    });
    await room.playUntil(sendCommand(pages[0]!.world, rounds.commands.ready, { isOn: true, isLobby: false }));
    await skipTo(room, readMatchEnd() - 1);
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Over, { maxSeconds: 5 });
    await room.play(privateBoardSeconds - 0.5);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Over);
    await room.play(1);
    expect(roundOf(room.world)).toMatchObject({ phase: RoundPhase.Ready, line: Line.Waiting });
    //  And knows whose doing that was.
    expect(backOf(room.world)).toEqual({ Ada: "", Bea: "late" });
    await room.playUntil(sendCommand(pages[0]!.world, rounds.commands.start, {}));
    await storm(room);
    //  Nobody pressed: it is no one's doing.
    await skipTo(room, readMatchEnd() - 1);
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Over, { maxSeconds: 5 });
    await room.play(privateBoardSeconds + 0.5);
    expect(roundOf(room.world)).toMatchObject({ phase: RoundPhase.Ready, line: Line.Waiting });
    expect(backOf(room.world)).toEqual({ Ada: "", Bea: "" });
}, 120_000);

it("lets everybody drive on for a moment after the final's last second, with the places and the points of that second, and then ends the match", async () => {
    const { room, pages } = await reach(262);
    const standing = () => inOf(room.world).sort((a, b) => a.seat - b.seat).map(({ seat, place, points }) => ({ seat, place, points }));
    await skipTo(room, readMatchEnd() - 1);
    await room.play(0.8);
    expect(standing().every(({ place }) => place === 0)).toBe(true);
    await room.play(0.4);
    const last = standing();
    expect(roundOf(room.world)).toMatchObject({ phase: RoundPhase.Storm, winner: -1 });
    expect([...last].sort((a, b) => a.place - b.place).map(({ place }) => place)).toEqual(last.map((_, index) => index + 1));
    expect(last.find(({ place }) => place === 1)!.points).toBe(Math.max(...last.map(({ points }) => points)));
    //  A page has the same places in that moment, whoever is nearer by now.
    const page = pages[0]!.world;
    const seen = readMatchView(roundOf(page), trucksOf(page), last[0]!.seat, clockOf(page));
    expect([seen.stage, seen.left, seen.times, seen.isDouble]).toEqual([Stage.Round, 0, 1, false]);
    expect(seen.board.map(({ place }) => place)).toEqual(last.map((_, index) => index + 1));
    //  The screens, a picture at a time: no second of it is counted again, and no word stands, as at a cut whose word is late.
    for (const [index, leg] of readLegs().entries()) {
        const read = makeMatchReader(), told = { ...roundOf(page), leg: index }, counted = new Set<string>();
        for (let frame = 1; frame < royale.endSeconds * 60; frame++) {
            const { view } = read(page, told, last[0]!.seat, told.startedAt + leg.to + frame / 60)!;
            counted.add(`${view.left} ${leg.kind === LegKind.Round ? (readMatchCall(view)?.words ?? "") : ""}`);
        }
        expect([...counted]).toEqual(["0 "]);
    }
    //  The trucks still go.
    const where = () => room.world.query(StandingTrait, CarTrait).filter((car) => !car.get(StandingTrait)!.isOut).map((car) => ({ x: car.get(CarTrait)!.position.x, z: car.get(CarTrait)!.position.z }));
    const was = where();
    await room.play(royale.endSeconds - 0.4);
    expect(where().some(({ x, z }, index) => Math.hypot(x - was[index]!.x, z - was[index]!.z) > 5)).toBe(true);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
    expect(standing()).toEqual(last);
    await room.play(0.4);
    expect(roundOf(room.world)).toMatchObject({ phase: RoundPhase.Over, winner: last.find(({ place }) => place === 1)!.seat });
    expect(standing()).toEqual(last);
}, 120_000);

it("lets nobody but the host choose the match, and goes back to the chase", async () => {
    const { room, pages } = await open(["Ada", "Bea"], false);
    expect(await room.playUntil(sendCommand(pages[1]!.world, rounds.commands.mode, { isRoyale: false }))).toMatchObject({ status: "refused", reason: "not-the-maker" });
    await room.playUntil(sendCommand(pages[0]!.world, rounds.commands.mode, { isRoyale: false }));
    await room.playUntil(sendCommand(pages[0]!.world, rounds.commands.start, {}));
    await storm(room);
    await room.play(1);
    expect(roundOf(room.world)).toMatchObject({ mode: Mode.Chase, leg: -1 });
    expect(roundOf(room.world).storms).toHaveLength(1);
    expect(trucksOf(room.world)).toHaveLength(8);
    expect(await room.playUntil(sendCommand(pages[0]!.world, rounds.commands.mode, { isRoyale: true }))).toMatchObject({ status: "refused", reason: "already-started" });
}, 60_000);

it("keeps the battle royale with a phone in the lobby", async () => {
    const { room, pages } = await open(["Ada", "Bea"], false);
    expect(await room.playUntil(sendCommand(pages[1]!.world, rounds.commands.device, { isPhone: true }))).toMatchObject({ status: "accepted" });
    await room.play(0.2);
    expect(roundOf(room.world).mode).toBe(Mode.Royale);
    expect(await room.playUntil(sendCommand(pages[0]!.world, rounds.commands.mode, { isRoyale: true }))).toMatchObject({ status: "accepted" });
}, 60_000);

const outAll = (room: Awaited<ReturnType<typeof open>>["room"], names = ["Ada", "Bea"]) =>
    room.runAuthoritativeSystem((step) => {
        for (const truck of step.world.query(StandingTrait)) if (names.includes(truck.get(StandingTrait)!.name)) setTrait(step, truck, StandingTrait, { isOut: true });
    });
const ask = (page: TestPage, isLobby = false) => sendCommand(page.world, rounds.commands.ready, { isOn: true, isLobby });

it("takes everybody to the lobby on the host's word, once no person is in, and on nobody else's", async () => {
    const { room, pages } = await open(["Ada", "Bea"]);
    const [ada, bea] = pages;
    await storm(room);
    await outAll(room, ["Ada"]);
    await room.playUntil(ask(ada!, true));
    await room.play(0.5);
    expect(roundOf(room.world)).toMatchObject({ phase: RoundPhase.Storm, next: Next.Lobby });
    expect(named(room.world, "Ada")!.isReady).toBe(false);
    //  A second thought.
    await room.playUntil(sendCommand(ada!.world, rounds.commands.ready, { isOn: false, isLobby: true }));
    await outAll(room);
    await room.playUntil(ask(bea!, true));
    await room.play(0.5);
    expect(roundOf(room.world)).toMatchObject({ phase: RoundPhase.Storm, next: Next.None });
    await room.playUntil(ask(ada!, true));
    await room.play(0.5);
    expect(roundOf(room.world)).toMatchObject({ mode: Mode.Royale, line: Line.Waiting, leg: -1, next: Next.None });
    expect(trucksOf(room.world).map(({ name, isOut }) => [name, isOut]).sort()).toEqual([["Ada", false], ["Bea", false]]);
    expect(backOf(room.world)).toEqual({ Ada: "chose", Bea: "" });
}, 120_000);

it("takes nobody to the lobby on a friend's word while the host's connection is down", async () => {
    const { room, pages } = await open(["Ada", "Bea", "Cid"]);
    const [ada, bea] = pages;
    await storm(room);
    await outAll(room);
    await ada!.drop();
    await room.play(0.5);
    expect(roundOf(room.world).starter).toBe(-1);
    await room.playUntil(ask(bea!, true));
    await room.play(royale.outSeconds + 2);
    expect(roundOf(room.world)).toMatchObject({ phase: RoundPhase.Storm, next: Next.None });
    //  Nor from the board.
    await skipTo(room, readMatchEnd() - 1);
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Over, { maxSeconds: 5 });
    await room.playUntil(ask(bea!, true));
    await room.play(1);
    expect(roundOf(room.world)).toMatchObject({ phase: RoundPhase.Over, next: Next.None });
}, 120_000);

it("gives a truck in the lobby to a person who came in without one", async () => {
    const { room, pages } = await open(["Ada", "Bea"], false);
    await room.runAuthoritativeSystem((step) => destroy(step, readControlled(step.world, pages[1]!.player, StandingTrait)[0]!));
    await room.play(0.3);
    expect(trucksOf(room.world).map(({ name }) => name).sort()).toEqual(["Ada", "Bea"]);
    expect(truckOf(pages[1]!, room.world)).toMatchObject({ isPerson: true, isOut: false });
}, 60_000);
