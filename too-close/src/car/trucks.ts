import {
    addTrait,
    createQuery,
    defineCommand,
    definePlugin,
    defineSystem,
    defineTrait,
    equipProduct,
    integer,
    ownsProduct,
    Phase,
    readCommands,
    Reach,
    readControlled,
    readEach,
    readEquippedProduct,
    readGameSeconds,
    readInput,
    readPlayers,
    readTrait,
    setTrait,
    unequipProductSlot,
    type AuthoritativeStep,
    type Entity,
    type PredictedStep,
    type World,
} from "@spawnite/engine/core";
import { roof, whole, type Look, type Shell } from "../products";
import { findRound, isFilling, Line, StandingTrait, readRound, RoundPhase } from "../round/roundRecord";
import { CarTrait, HornTrait, tapHorn } from "./car";
import { isAtWheel, LateTrait, readWheels } from "./cars";
import { readRealPeople, readTruck } from "../royale/seats";
import { driving } from "./inputs";
import { bodyItems, paintItems } from "./items";
import { rowLength, shellAt } from "./row";

/** Seconds between two sounds of one horn. */
const hornRest = 0.33;
/** The most seconds one press sounds. */
export const hornMost = 6;
/** Seconds until a computer driver's horn answers a person's. */
const answersAfter = 0.7;

/** On a player: the paint they asked for last and got. Any other on their truck was only given by the room, and goes to
 *  whoever asks for it. */
const AskedPaintTrait = defineTrait("askedPaint", { paint: -1 }, { reach: Reach.Authority });

interface Truck {
    car: Entity;
    seat: number;
    paint: number;
    honkedAt: number;
    isPerson: boolean;
}

const stood = createQuery(StandingTrait);
const horns = createQuery(HornTrait, StandingTrait);
/** A pass copies and compares every record it is handed, in every step: this one has no use for the standing. */
const ownHorns = createQuery(HornTrait);

/** Whether two starts of one horn are one press, which the room heard a moment
 *  after the driver's page did: two presses are never this close. */
export const isSamePress = (one: number, other: number) => Math.abs(one - other) < hornRest - 0.01;

const isLinedUp = (world: World) => (readRound(findRound(world))?.line ?? Line.Off) !== Line.Off;

/** A person's horn, on the room and at once on the driver's own page. A key
 *  that goes down sounds it, as soon as it has rested, until the key is up. */
function runHorns(step: PredictedStep) {
    const now = readGameSeconds(step);
    const sounding = isLinedUp(step.world) ? 3 : 1;
    const wheels = readWheels(step.world);
    step.updateEachPredicted(ownHorns, ([horn], car) => {
        //  A computer driver has no horn key: its horn answers (runTrucks).
        if (isAtWheel(wheels.get(car), now)) return;
        const held = (readInput(car, driving.inputs.horn) ? 1 : 0) | (readInput(car, driving.inputs.drift) ? 2 : 0);
        const isLong = now - horn.honkedAt >= hornMost;
        if (horn.hornOffAt < horn.honkedAt && (!(held & sounding) || isLong)) horn.hornOffAt = now;
        const pressed = held & sounding & ~horn.down;
        const isRested = now - horn.honkedAt >= hornRest;
        if (pressed && isRested) horn.honkedAt = now;
        horn.down = isRested ? held : held & ~pressed;
    });
}

/** On the line a driver chooses a body and a paint, and a computer driver's horn answers a
 *  person's. Neither moves a car: the round knows nothing of paint or horns. */
function runTrucks(step: AuthoritativeStep) {
    const now = readGameSeconds(step);
    const isLined = isLinedUp(step.world);
    const all: Truck[] = [];
    readEach(step.world, horns, ([{ honkedAt }, { seat, paint, isPerson }], car) => {
        all.push({ car, seat, paint, honkedAt, isPerson });
    });
    //  People's paints differ. A computer driver's gives way to a person's.
    const round = readRound(findRound(step.world));
    /** The other person in that paint. */
    const findWearer = (truck: Truck, paint: number) => all.find((each) => each !== truck && each.paint === paint && each.isPerson);
    const hasAsked = (truck: Truck) => readPlayers(step.world).some((player) => readTruck(player) === truck && readTrait(player, AskedPaintTrait)?.paint === truck.paint);
    const wear = (truck: Truck, paint: number) => {
        truck.paint = paint;
        setTrait(step, truck.car, StandingTrait, { paint });
    };
    const readTruck = (player: Entity) => {
        const [car] = readControlled(step.world, player, CarTrait);
        return all.find((each) => each.car === car);
    };

    //  Until the count, while a match fills, or as a page comes into a running one and has not driven yet.
    const mayChoose = (truck: Truck | undefined): truck is Truck => !!truck && (isLined || isFilling(round) || truck.car.has(LateTrait));
    for (const command of readCommands(step, trucks.commands.chooseBody)) {
        const truck = readTruck(command.player);
        const { body } = command.payload;
        const shell = shellAt(body);
        if (!mayChoose(truck)) command.refuse("round-running");
        else if (!shell) {
            unequipProductSlot(step, command.player, whole);
            setTrait(step, truck.car, StandingTrait, { body });
            command.accept();
        } else if (equipProduct(step, command.player, shell)) command.refuse("not-owned");
        else command.accept();
    }
    for (const command of readCommands(step, trucks.commands.keepBody)) {
        const truck = readTruck(command.player);
        if (!mayChoose(truck)) command.refuse("round-running");
        else {
            setTrait(step, truck.car, StandingTrait, { body: command.payload.body });
            command.accept();
        }
    }
    for (const command of readCommands(step, trucks.commands.choosePaint)) {
        const truck = readTruck(command.player);
        const { paint } = command.payload;
        if (!mayChoose(truck)) {
            command.refuse("round-running");
            continue;
        }
        const wearer = paint === truck.paint ? undefined : findWearer(truck, paint);
        //  Nobody's truck changes its paint under them once they drive in the round.
        if (wearer && (hasAsked(wearer) || !mayChoose(wearer))) command.refuse("taken");
        else {
            //  A computer driver that wore it takes the one that is free now, and so does a person who was only given it.
            const was = truck.paint;
            for (const each of all) if (each === wearer || (!each.isPerson && each.paint === paint)) wear(each, was);
            wear(truck, paint);
            if (command.player.has(AskedPaintTrait)) setTrait(step, command.player, AskedPaintTrait, { paint });
            else addTrait(step, command.player, AskedPaintTrait, { paint });
            command.accept();
        }
    }
    if (!isLined) return;
    for (const { isPerson, honkedAt, seat } of all) {
        const late = now - honkedAt - answersAfter;
        if (!isPerson || late < 0 || late >= step.deltaSeconds) continue;
        const [nearest] = all.filter((each) => !each.isPerson).sort((a, b) => Math.abs(a.seat - seat) - Math.abs(b.seat - seat));
        if (nearest && now - nearest.honkedAt >= hornRest) tapHorn(step, nearest.car);
    }
}

/** What a truck has in one place next: what its driver wears there while they may choose, and what it has while a round
 *  runs, but for what is no longer theirs. */
export const pickLook = (has: string, wears: string, mayChoose: boolean, isTheirs: (look: string) => boolean) => (mayChoose ? wears : has && isTheirs(has) ? has : "");

function runLooks(step: AuthoritativeStep) {
    const { world } = step;
    //  The count too: whoever goes on from the board to the next round never stands on the line.
    const round = readRound(findRound(world));
    const mayAll = round?.phase === RoundPhase.Ready || isFilling(round);
    const drivers = new Map(readRealPeople(world).map((player) => [readTruck(world, player), player]));
    const changed: [Entity, { look: string; shell: string }][] = [];
    readEach(world, stood, ([{ look, shell }], truck) => {
        const player = drivers.get(truck);
        const pick = (has: string, slot: typeof roof | typeof whole) =>
            player ? pickLook(has, readEquippedProduct(world, player, slot) ?? "", mayAll || truck.has(LateTrait), (key) => ownsProduct(world, player, key as Look | Shell)) : "";
        const next = { look: pick(look, roof), shell: pick(shell, whole) };
        if (next.look !== look || next.shell !== shell) changed.push([truck, next]);
    });
    for (const [truck, next] of changed) setTrait(step, truck, StandingTrait, next);
}

const asFast = { perSecond: 12, burst: 12 };

/** Each driver's truck, chosen on the line, and its horn. */
export const trucks = definePlugin(() => ({
    name: "trucks",
    commands: {
        /** By its place in row.ts: any free body, or a truck of the shop that is theirs. The room wears it, for a page may
         *  ask the engine only four times a second. As fast as keys are tapped: a press the page may not send is a step lost. */
        chooseBody: defineCommand({ body: integer(0, rowLength - 1) }, { refusals: ["round-running", "not-owned"], ...asFast }),
        /** The free body alone: a truck of the shop that is worn over it stays. */
        keepBody: defineCommand({ body: integer(0, bodyItems.length - 1) }, { refusals: ["round-running"] }),
        /** By its place in items.ts, and one nobody else has. */
        choosePaint: defineCommand({ paint: integer(0, paintItems.length - 1) }, { refusals: ["round-running", "taken"], ...asFast }),
    },
    systems: [
        defineSystem({ name: "horns", phase: Phase.Rules, predicted: true, run: runHorns }),
        defineSystem({ name: "run", phase: Phase.Rules, answers: ["chooseBody", "keepBody", "choosePaint"], run: runTrucks }),
        defineSystem({ name: "looks", phase: Phase.Rules, run: runLooks }),
    ],
}));
