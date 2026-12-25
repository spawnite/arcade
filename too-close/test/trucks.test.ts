// @vitest-environment node
import { holdInput, readControlled, readGameSeconds, requirePlayerId, requireRoomId, sendCommand, setTrait, type World } from "@spawnite/engine/core";
import { createTestQueue, startTestRoom, type TestPage, type TestRoom } from "@spawnite/room/testing";
import { expect, it, onTestFinished } from "vitest";
import { CarTrait, HornTrait } from "../src/car/car";
import { driving } from "../src/car/inputs";
import { bodyItems, paintItems } from "../src/car/items";
import { hornMost, trucks } from "../src/car/trucks";
import { game } from "../src/game";
import { findRound, Line, lineSeconds, readMyStanding, readySeconds, RoundPhase, RoundTrait, StandingTrait } from "../src/round/roundRecord";
import { rounds } from "../src/round/rounds";

const open = async () => {
    const room = await startTestRoom({ game, privateRoom: { leaderPlayerId: requirePlayerId("Ada") } });
    onTestFinished(() => room.close());
    return room;
};
const { throttle, drift, horn } = driving.inputs;
const roundOf = (world: World) => findRound(world)!.get(RoundTrait)!;
const paintsOf = (world: World) => world.query(StandingTrait).map((car) => car.get(StandingTrait)!.paint);
const carOf = (room: TestRoom, page: TestPage) => readControlled(room.world, page.player, CarTrait)[0]!;
const standingOf = (room: TestRoom, page: TestPage) => carOf(room, page).get(StandingTrait)!;
const hornOf = (room: TestRoom, page: TestPage) => carOf(room, page).get(HornTrait)!;
/** Every car there, as one page has it. */
const carsOf = (world: World) => world.query(StandingTrait, HornTrait).map((car) => ({ ...car.get(StandingTrait)!, ...car.get(HornTrait)! }));
const placeOf = (room: TestRoom, page: TestPage) => {
    const { position, yaw } = carOf(room, page).get(CarTrait)!;
    return [position.x, position.z, yaw];
};
const wearPaint = async (room: TestRoom, page: TestPage, paint: number) => await room.playUntil(sendCommand(page.world, trucks.commands.choosePaint, { paint }));
const takeBody = async (room: TestRoom, page: TestPage, body: number) => await room.playUntil(sendCommand(page.world, trucks.commands.chooseBody, { body }));
const start = async (room: TestRoom, page: TestPage) => {
    await room.playUntil(sendCommand(page.world, rounds.commands.start, {}));
    await room.play(0.3);
};
const tap = async (room: TestRoom, page: TestPage, input: typeof horn) => {
    holdInput(page, input, true);
    await room.play(0.05);
    holdInput(page, input, false);
    await room.play(0.05);
};

it("wears any body in any paint nobody else has, until the count", async () => {
    const room = await open();
    const [ada, bea] = await room.joinPages([{ name: "Ada" }, { name: "Bea" }]);
    await room.play(0.5);
    const stood = placeOf(room, ada);
    expect(await wearPaint(room, bea, 6)).toMatchObject({ status: "accepted" });
    for (const body of bodyItems.keys())
        for (const paint of [5, 11]) {
            expect(await takeBody(room, ada, body)).toMatchObject({ status: "accepted" });
            expect(await wearPaint(room, ada, paint)).toMatchObject({ status: "accepted" });
            await room.play(0.2);
            expect(readMyStanding(ada.world)).toMatchObject({ body, paint });
        }
    //  Bea's stays hers, and Ada keeps both of her own.
    expect(await wearPaint(room, ada, 6)).toMatchObject({ status: "refused", reason: "taken" });
    expect(standingOf(room, ada)).toMatchObject({ body: 2, paint: 11 });
    expect(await takeBody(room, bea, 2)).toMatchObject({ status: "accepted" });
    expect(placeOf(room, ada)).toEqual(stood);

    await start(room, ada);
    await room.play(1);
    const worn = paintsOf(room.world);
    expect(new Set(worn).size).toBe(8);
    expect([standingOf(room, ada), standingOf(room, bea)]).toMatchObject([{ body: 2, paint: 11 }, { body: 2, paint: 6 }]);
    //  The count has begun: no more of it.
    expect(await wearPaint(room, ada, 1)).toMatchObject({ status: "refused", reason: "round-running" });
    expect(await takeBody(room, ada, 0)).toMatchObject({ status: "refused", reason: "round-running" });
    await room.play(readySeconds);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
    expect(paintsOf(room.world)).toEqual(worn);
    //  Computer drivers come in a mix.
    const driven = room.world.query(StandingTrait).map((car) => car.get(StandingTrait)!).filter((each) => !each.isPerson);
    expect(new Set(driven.map(({ body }) => body)).size).toBe(bodyItems.length);
});

it("lets who comes into a running storm choose until they drive, a computer driver's paint too", async () => {
    const storm = await startTestRoom({ game, queue: createTestQueue(), kind: "quick", roomId: requireRoomId("storm") });
    onTestFinished(() => storm.close());
    await storm.joinPage({ name: "Ada" });
    await storm.playUntil(() => roundOf(storm.world).phase === RoundPhase.Storm, { maxSeconds: 12 });
    const bea = await storm.joinPage({ name: "Bea" });
    await storm.play(0.5);
    const { paint: driven } = storm.world.query(StandingTrait).map((car) => car.get(StandingTrait)!).find((each) => !each.isPerson)!;
    const free = [...paintItems.keys()].find((paint) => !paintsOf(storm.world).includes(paint))!;
    expect(await wearPaint(storm, bea, driven)).toMatchObject({ status: "accepted" });
    //  The computer driver took hers.
    expect(new Set(paintsOf(storm.world)).size).toBe(paintsOf(storm.world).length);
    expect(await wearPaint(storm, bea, free)).toMatchObject({ status: "accepted" });
    expect(await takeBody(storm, bea, 2)).toMatchObject({ status: "accepted" });
    expect(standingOf(storm, bea)).toMatchObject({ body: 2, paint: free });
    holdInput(bea, throttle, 1);
    await storm.play(1);
    expect(await takeBody(storm, bea, 0)).toMatchObject({ status: "refused", reason: "round-running" });
});

it("gives a paint two ask for at once to one of them", async () => {
    const room = await open();
    const [ada, bea] = await room.joinPages([{ name: "Ada" }, { name: "Bea" }]);
    await room.play(0.5);
    const asked = [ada, bea].map((page) => sendCommand(page.world, trucks.commands.choosePaint, { paint: 7 }));
    const said = await room.playUntil(Promise.all(asked));
    expect(said.map(({ status }) => status).sort()).toEqual(["accepted", "refused"]);
    expect(new Set(paintsOf(room.world)).size).toBe(2);
});

it("gives a paint that somebody was only given to whoever asks for it, and one they asked for to nobody", async () => {
    const room = await open();
    const [ada, bea] = await room.joinPages([{ name: "Ada" }, { name: "Bea" }]);
    await room.play(0.5);
    const [adas, beas] = [ada, bea].map((page) => standingOf(room, page).paint);
    expect(await wearPaint(room, ada, beas!)).toMatchObject({ status: "accepted" });
    expect([ada, bea].map((page) => standingOf(room, page).paint)).toEqual([beas, adas]);
    //  Ada asked for hers. Bea has yet to, and does so without a change.
    expect(await wearPaint(room, bea, beas!)).toMatchObject({ status: "refused", reason: "taken" });
    expect(await wearPaint(room, bea, adas!)).toMatchObject({ status: "accepted" });
    expect(await wearPaint(room, ada, adas!)).toMatchObject({ status: "refused", reason: "taken" });
    //  One who comes into the running round takes no paint from a truck that drives.
    const [cal] = await room.joinPages([{ name: "Cal" }]);
    await room.play(0.3);
    await start(room, ada);
    await room.playUntil(() => roundOf(room.world).phase === RoundPhase.Storm, { maxSeconds: readySeconds + 1 });
    holdInput(cal, throttle, 1);
    await room.play(1);
    const [dan] = await room.joinPages([{ name: "Dan" }]);
    await room.play(0.3);
    expect(await wearPaint(room, dan, standingOf(room, cal).paint)).toMatchObject({ status: "refused", reason: "taken" });
}, 60_000);

it("has twelve friends in the paints they ask for, whoever was given them", async () => {
    const room = await open();
    const pages = await room.joinPages(Array.from({ length: 12 }, (_, index) => ({ name: index === 0 ? "Ada" : `P${index}` })));
    await room.play(0.5);
    const wanted = pages.map((_, index) => (index * 5 + 3) % 12);
    await room.playUntil(Promise.all(pages.map((page, index) => sendCommand(page.world, trucks.commands.choosePaint, { paint: wanted[index]! }))));
    expect(pages.map((page) => standingOf(room, page).paint)).toEqual(wanted);
}, 60_000);

it("sounds a horn on the line with Space, anywhere with H, three times a second at most", async () => {
    const room = await open();
    const [ada, bea] = await room.joinPages([{ name: "Ada" }, { name: "Bea" }]);
    await room.play(0.5);
    const heard = () => carsOf(bea.world).find((car) => car.name === "Ada")!.honkedAt;
    expect(heard()).toBeLessThan(0);
    await tap(room, ada, drift);
    await room.play(0.3);
    const first = heard();
    expect(readGameSeconds(room.world) - first).toBeLessThan(0.6);

    //  As fast as fingers go for two seconds.
    const sounded = new Set<number>();
    for (let press = 0; press < 20; press++) {
        await tap(room, ada, horn);
        sounded.add(hornOf(room, ada).honkedAt);
    }
    expect(sounded.size).toBeGreaterThan(4);
    expect(sounded.size).toBeLessThan(8);

    await start(room, ada);
    await room.play(readySeconds + 0.5);
    expect(roundOf(room.world).phase).toBe(RoundPhase.Storm);
    const before = hornOf(room, ada).honkedAt;
    holdInput(ada, throttle, 1);
    await tap(room, ada, drift);
    await room.play(0.3);
    expect(hornOf(room, ada).honkedAt).toBe(before);
    await tap(room, ada, horn);
    await room.play(0.3);
    expect(hornOf(room, ada).honkedAt).toBeGreaterThan(before);
});

/** Whether a horn sounds on, as another page has it. */
const soundsOn = (page: TestPage, name: string) => {
    const { honkedAt, hornOffAt } = carsOf(page.world).find((car) => car.name === name)!;
    return hornOffAt < honkedAt;
};

it("sounds a horn while its key is down, six seconds at most, and then waits for another press", async () => {
    const room = await open();
    const [ada, bea] = await room.joinPages([{ name: "Ada" }, { name: "Bea" }]);
    await start(room, ada);
    await room.play(readySeconds);
    await tap(room, ada, horn);
    await room.play(0.4);
    const { honkedAt, hornOffAt } = hornOf(room, ada);
    expect(honkedAt).toBeGreaterThan(0);
    expect(hornOffAt).toBeGreaterThanOrEqual(honkedAt);
    expect(hornOffAt - honkedAt).toBeLessThan(0.15);

    holdInput(ada, horn, true);
    await room.play(2);
    expect(soundsOn(bea, "Ada")).toBe(true);
    holdInput(ada, horn, false);
    await room.play(0.3);
    expect(soundsOn(bea, "Ada")).toBe(false);
    const held = hornOf(room, ada);
    expect(held.hornOffAt - held.honkedAt).toBeCloseTo(2, 0);

    holdInput(ada, horn, true);
    await room.play(hornMost + 2);
    const longest = hornOf(room, ada);
    expect(longest.hornOffAt - longest.honkedAt).toBeCloseTo(hornMost, 1);
    holdInput(ada, horn, false);
    await room.play(0.1);
    expect(hornOf(room, ada).honkedAt).toBe(longest.honkedAt);
    await tap(room, ada, horn);
    await room.play(0.3);
    expect(hornOf(room, ada).honkedAt).toBeGreaterThan(longest.honkedAt);
});

it("sounds the second of two quick presses as soon as the horn has rested, if it is still down", async () => {
    const room = await open();
    const [ada] = await room.joinPages([{ name: "Ada" }]);
    await room.play(0.5);
    await tap(room, ada, drift);
    holdInput(ada, drift, true);
    await room.playUntil(() => hornOf(room, ada).honkedAt > 0, { maxSeconds: 1 });
    const first = hornOf(room, ada).honkedAt;
    await room.play(1);
    const { honkedAt } = hornOf(room, ada);
    expect(honkedAt - first).toBeGreaterThan(0.32);
    expect(honkedAt - first).toBeLessThan(0.4);
    expect(soundsOn(ada, "Ada")).toBe(true);
    //  Space slides once the count has begun: it lets go of the horn.
    await start(room, ada);
    expect(hornOf(room, ada).hornOffAt).toBeGreaterThan(honkedAt);
});

it.each(["leaves", "loses the line"])("lets a horn go when its driver %s", async (how) => {
    const room = await open();
    const [ada, bea] = await room.joinPages([{ name: "Ada" }, { name: "Bea" }]);
    await start(room, ada);
    await room.play(readySeconds);
    holdInput(bea, horn, true);
    await room.play(1);
    expect(soundsOn(ada, "Bea")).toBe(true);
    await (how === "leaves" ? bea.leave() : bea.drop());
    await room.play(1.5);
    //  A driver who left takes the car along. One who lost the line may come back, so that car stands there silent.
    const left = carsOf(ada.world);
    expect(left.some((car) => car.name === "Bea")).toBe(how !== "leaves");
    expect(left.filter(({ honkedAt, hornOffAt }) => hornOffAt < honkedAt)).toEqual([]);
});

it("does not sound a horn for a drift that is held as the cars line up again", async () => {
    const room = await open();
    const [ada] = await room.joinPages([{ name: "Ada" }]);
    await start(room, ada);
    await room.play(readySeconds);
    holdInput(ada, drift, true);
    await room.play(0.5);
    await room.runAuthoritativeSystem((step) => setTrait(step, findRound(step.world)!, RoundTrait, { line: Line.Next }));
    await room.play(0.5);
    expect(hornOf(room, ada).honkedAt).toBeLessThan(0);
    holdInput(ada, drift, false);
    await room.play(0.2);
    await tap(room, ada, drift);
    await room.play(0.2);
    expect(hornOf(room, ada).honkedAt).toBeGreaterThan(0);
});

it("answers a person's horn once between two rounds, from one computer driver", async () => {
    const room = await open();
    const [ada] = await room.joinPages([{ name: "Ada" }]);
    await start(room, ada);
    await room.play(1);
    await room.runAuthoritativeSystem((step) =>
        setTrait(step, findRound(step.world)!, RoundTrait, { line: Line.Next, startedAt: readGameSeconds(step) + lineSeconds }),
    );
    await tap(room, ada, drift);
    await room.play(2);
    const others = carsOf(room.world).filter((car) => !car.isPerson && car.honkedAt > 0);
    expect(others).toHaveLength(1);
    expect(others[0]!.honkedAt - hornOf(room, ada).honkedAt).toBeCloseTo(0.7, 1);
    expect(others[0]!.hornOffAt).toBe(others[0]!.honkedAt);
});
