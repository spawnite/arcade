import {
    createQuery,
    defineCommand,
    definePlugin,
    defineSystem,
    integer,
    Phase,
    readCommands,
    readControlled,
    readEach,
    readGameSeconds,
    readInput,
    setTrait,
    type AuthoritativeStep,
    type Entity,
    type PredictedStep,
    type World,
} from "@spawnite/engine/core";
import { findRound, Line, RoundTrait, StandingTrait } from "../round/roundRecord";
import { CarTrait, HornTrait, tapHorn } from "./car";
import { LateTrait } from "./cars";
import { driving } from "./inputs";
import { bodyItems, paintItems } from "./items";

/** Seconds between two sounds of one horn. */
const hornRest = 0.33;
/** The most seconds one press sounds. */
export const hornMost = 6;
/** Seconds until a computer driver's horn answers a person's. */
const answersAfter = 0.7;

interface Truck {
    car: Entity;
    seat: number;
    paint: number;
    honkedAt: number;
    isPerson: boolean;
}

const horns = createQuery(HornTrait, StandingTrait);

/** Whether two starts of one horn are one press, which the room heard a moment
 *  after the driver's page did: two presses are never this close. */
export const isSamePress = (one: number, other: number) => Math.abs(one - other) < hornRest - 0.01;

const isLinedUp = (world: World) => (findRound(world)?.get(RoundTrait)?.line ?? Line.Off) !== Line.Off;

/** A person's horn, on the room and at once on the driver's own page. A key
 *  that goes down sounds it, as soon as it has rested, until the key is up. */
function runHorns(step: PredictedStep) {
    const now = readGameSeconds(step);
    const sounding = isLinedUp(step.world) ? 3 : 1;
    step.updateEachPredicted(horns, ([horn, { isPerson }], car) => {
        if (!isPerson) return;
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
    const worn = new Set(all.map(({ paint }) => paint));
    const wear = (truck: Truck, paint: number) => {
        worn.delete(truck.paint);
        worn.add(paint);
        truck.paint = paint;
        setTrait(step, truck.car, StandingTrait, { paint });
    };
    const readTruck = (player: Entity) => {
        const [car] = readControlled(step.world, player, CarTrait);
        return all.find((each) => each.car === car);
    };

    //  Until the count, or as a page comes into a running match and has not driven yet.
    const mayChoose = (truck: Truck | undefined): truck is Truck => !!truck && (isLined || truck.car.has(LateTrait));
    for (const command of readCommands(step, trucks.commands.chooseBody)) {
        const truck = readTruck(command.player);
        const { body } = command.payload;
        if (!mayChoose(truck)) command.refuse("round-running");
        else {
            setTrait(step, truck.car, StandingTrait, { body });
            command.accept();
        }
    }
    for (const command of readCommands(step, trucks.commands.choosePaint)) {
        const truck = readTruck(command.player);
        const { paint } = command.payload;
        if (!mayChoose(truck)) command.refuse("round-running");
        else if (paint !== truck.paint && worn.has(paint)) command.refuse("taken");
        else {
            wear(truck, paint);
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

const asFast = { perSecond: 12, burst: 12 };

/** Each driver's truck, chosen on the line, and its horn. */
export const trucks = definePlugin(() => ({
    name: "trucks",
    commands: {
        /** Both by their places in items.ts: any body in any paint nobody else has. As fast as keys are tapped:
         *  a press the page may not send is a step lost. */
        chooseBody: defineCommand({ body: integer(0, bodyItems.length - 1) }, { refusals: ["round-running"], ...asFast }),
        choosePaint: defineCommand({ paint: integer(0, paintItems.length - 1) }, { refusals: ["round-running", "taken"], ...asFast }),
    },
    systems: [
        defineSystem({ name: "horns", phase: Phase.Rules, predicted: true, run: runHorns }),
        defineSystem({ name: "run", phase: Phase.Rules, answers: ["chooseBody", "choosePaint"], run: runTrucks }),
    ],
}));
