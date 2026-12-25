import {
    addBotPlayer,
    addTrait,
    definePlugin,
    defineSystem,
    defineTrait,
    destroy,
    kick,
    Phase,
    PlayerTrait,
    Reach,
    readControlled,
    readEach,
    readGameSeconds,
    readMatch,
    readPlayerId,
    readPlayerName,
    readPlayers,
    readTrait,
    removeTrait,
    Role,
    setTrait,
    spawn,
    createQuery,
    type AuthoritativeStep,
    type Entity,
    type PlayerEntity,
    type World,
} from "@spawnite/engine/core";
import { DriverTrait } from "../bots/bots";
import { names, readTemper, restMind } from "../bots/think";
import { CarTrait, HornTrait, spawnCar, spawnTwin, takeWheel } from "../car/car";
import { LateTrait, readArrival } from "../car/cars";
import { makeCarState } from "../car/drive";
import { bodyItems, everyPaint, paintItems } from "../car/items";
import { isQueueRoom } from "../room";
import { After, findRound, isFilling, isMatchOn, readRound, readSlot, RoundPhase, standings, StandingTrait } from "../round/roundRecord";
import { royale } from "./numbers";
import { LegKind, pickTruck, readLegs } from "./rules";

//  Who drives which truck of a match. A truck stays for the whole match, with its points, its storm and its place: only
//  its driver changes, and here alone. A join and a leave touch no truck, and the next step sees who has none.

/** What the room alone keeps of a truck. */
export const TruckTrait = defineTrait(
    "royaleTruck",
    {
        /** The player it belongs to, though that one is away, or "" for a computer driver's. */
        owner: "",
        /** Which nerve a computer driver has in it (bots/think.ts). */
        order: 0,
        /** Whether it is sent less often than a person's (royale.sendsPerSecond). */
        isSentLess: false,
    },
    { reach: Reach.Authority },
);
const trucks = createQuery(TruckTrait, StandingTrait);

/** Makes one computer driver's truck of a deal. */
export type MakeTruck = (step: AuthoritativeStep) => void;
/** How many come in one step: behind the loading screen of whoever comes, or the dust as a private match begins. */
const madeAStep = 4;
const toMake = new WeakMap<World, MakeTruck[]>();
/** Makes a deal's missing trucks: at once, or over the next steps. */
export function startMaking(step: AuthoritativeStep, all: MakeTruck[], isSpread: boolean) {
    toMake.delete(step.world);
    if (isSpread) toMake.set(step.world, all);
    else for (const make of all) make(step);
}
/** Makes the next few, while the match they belong to is on. */
export function makeTrucks(step: AuthoritativeStep, isOn: boolean) {
    const left = toMake.get(step.world);
    if (!left) return;
    if (isOn) for (const make of left.splice(0, madeAStep)) make(step);
    if (!isOn || left.length === 0) toMake.delete(step.world);
}

/** What computer drivers are called: today's eight, and as many more as the largest match needs. */
// prettier-ignore
const allNames = [...names, "Dory", "Clem", "Vesna", "Otis", "Fern", "Rudy", "Maeve", "Cole", "Ines", "Gus", "Odette", "Lyle", "Nell", "Amos", "Priya", "Boyd", "Etta", "Kip", "Sol", "Hattie", "Ravi", "Moss", "Greta", "Thad", "Abel", "Bodie", "Celia", "Dov", "Edith", "Faye", "Gil", "Hazel", "Ike", "Jonas", "Kit", "Lena", "Milo", "Nora", "Opal", "Perry", "Quinn", "Rosa", "Saul", "Tove", "Ugo", "Vera", "Walt", "Xenia", "Yara", "Zeke", "Ansel", "Birdie", "Cyrus", "Della", "Ezra", "Flora", "Hugo", "Iris", "Jude", "Lorna", "Mabel", "Ned", "Orla", "Penn", "Alma", "Boone", "Cass", "Dell", "Enid", "Fritz", "Gwen", "Hank", "Ida", "Jasper", "Kay", "Leif", "Myra", "Nash", "Otto", "Pearl", "Reed", "Stella", "Theo", "Una", "Vince", "Willa", "Yves", "Zora", "Archie", "Bea", "Cliff", "Dora", "Elmer", "Freya", "Gordon", "Hilda", "Igor", "Joan"];

const isBot = (player: PlayerEntity) => readTrait(player, PlayerTrait)?.role === Role.Bot;
export const readRealPeople = (world: World) => readPlayers(world).filter((player) => !isBot(player));
/** A player's truck: one that is out of the match and off the land too, which keeps only its standing. */
export const readTruck = (world: World, player: Entity): Entity | undefined => readControlled(world, player, StandingTrait)[0];

/** Whether a player is done with the match that runs here: the truck did not go on, or there is none. */
export function isDoneOf(world: World, player: Entity) {
    if (!isMatchOn(readRound(findRound(world)))) return false;
    return readTruck(world, player)?.get(StandingTrait)?.isOut ?? true;
}

export function pickNames(count: number, taken: readonly string[], random: () => number) {
    const free = allNames.filter((name) => !taken.includes(name));
    return Array.from({ length: count }, () => free.splice(Math.floor(random() * free.length), 1)[0] ?? "Wren");
}

/** The number of the people a player came with, a queue's group or in a lobby everybody, or -1 for who came alone. */
export function readPartyOf(step: AuthoritativeStep) {
    if (!isQueueRoom(step.world)) return () => 0;
    const groups = readMatch(step)?.groups;
    return (player: PlayerEntity) => {
        const id = readPlayerId(player);
        return groups?.findIndex(({ members }) => members.length > 1 && members.some(({ playerId }) => playerId === id)) ?? -1;
    };
}
/** Who came with whom, by a word each group has. */
export function readGroupOf(step: AuthoritativeStep) {
    const partyOf = readPartyOf(step);
    return (player: PlayerEntity) => (partyOf(player) < 0 ? readPlayerId(player) : `group ${partyOf(player)}`);
}

/** Takes a truck that is out off the land: nothing steps it, sends it or draws it any more. */
function takeOff(step: AuthoritativeStep, truck: Entity) {
    for (const trait of [CarTrait, HornTrait, LateTrait]) if (truck.has(trait)) removeTrait(step, truck, trait);
}
/** Gives a person whose truck is off the land another like it, for whoever sets it down next. A new one: the page of its
 *  driver hears nothing of a trait that comes back to the old. */
function bringBack(step: AuthoritativeStep, player: PlayerEntity) {
    const was = readTruck(step.world, player);
    if (!was || was.has(CarTrait)) return;
    const standing = { ...was.get(StandingTrait)! };
    destroy(step, was);
    takeWheel(step, player, spawnCar(step, readSlot(0), standing));
}

/** Sends a computer driver off, and leaves its truck. */
function sendOff(step: AuthoritativeStep, bot: PlayerEntity) {
    if (!readTrait(bot, DriverTrait)) return;
    removeTrait(step, bot, DriverTrait);
    kick(step, bot, { message: "A driver took the seat." });
}

/** Takes every truck away that no person drives, but for those it `keeps`, and every computer driver with them, and people have theirs on the land. */
export function clearTrucks(step: AuthoritativeStep, keeps: (truck: Entity) => boolean = () => false) {
    const people = readRealPeople(step.world);
    const driven = new Set(people.map((player) => readTruck(step.world, player)));
    const all: Entity[] = [];
    readEach(step.world, standings, (_, car) => {
        if (!driven.has(car) && !keeps(car)) all.push(car);
    });
    for (const car of all) destroy(step, car);
    for (const player of people) bringBack(step, player);
    for (const player of readPlayers(step.world)) {
        const truck = isBot(player) ? readTruck(step.world, player) : undefined;
        if (isBot(player) && !(truck && !all.includes(truck) && keeps(truck))) sendOff(step, player);
    }
}

/** Gives a computer driver the nerve of its truck. */
export const setNerve = (step: AuthoritativeStep, bot: Entity, order: number) =>
    setTrait(step, bot, DriverTrait, { ...readTemper(order % 8), nextSlamAt: readGameSeconds(step) + 6 + (order % 8) * 1.3, lane: order % 8 });

function seatDrivers(step: AuthoritativeStep) {
    const round = readRound(findRound(step.world));
    if (!round || !isMatchOn(round) || round.leg < 0) return;
    const { world } = step;
    const now = readGameSeconds(step);
    const clock = now - round.startedAt;
    const people = readRealPeople(world);
    const drivers = new Map<Entity, PlayerEntity>();
    for (const player of readPlayers(world)) {
        const truck = readTruck(world, player);
        if (truck) drivers.set(truck, player);
        else if (isBot(player)) sendOff(step, player);
    }
    const all: { entity: Entity; owner: string; order: number; seat: number; storm: number; points: number; distance: number; scoredAt: number; isOut: boolean; isPerson: boolean; name: string }[] = [];
    readEach(world, trucks, ([{ owner, order }, standing], entity) => {
        const { seat, storm, points, distance, scoredAt, isOut, isPerson, name } = standing;
        all.push({ entity, owner, order, seat, storm, points, distance, scoredAt, isOut, isPerson, name });
    });
    const groupOf = readGroupOf(step);
    const isRunning = round.phase !== RoundPhase.Over;
    const isOpen = isFilling(round) || round.phase === RoundPhase.Ready || (round.phase === RoundPhase.Storm && clock < royale.takesUntil);
    const taken = new Set<Entity>();

    /** A person's truck is sent at every step, so one that is not makes way for its twin. */
    const sendWhole = (truck: Entity) => {
        const twin = spawnTwin(step, truck);
        addTrait(step, twin, TruckTrait, { ...readTrait(truck, TruckTrait)!, isSentLess: false });
        destroy(step, truck);
        for (const each of all) if (each.entity === truck) each.entity = twin;
        return twin;
    };
    const give = (player: PlayerEntity, found: Entity, isBack = false) => {
        const was = drivers.get(found);
        if (was) sendOff(step, was);
        const truck = readTrait(found, TruckTrait)?.isSentLess ? sendWhole(found) : found;
        takeWheel(step, player, truck);
        taken.add(truck);
        const { paint } = truck.get(StandingTrait)!;
        const others = all.filter((each) => each.entity !== truck).map(({ entity }) => ({ entity, ...entity.get(StandingTrait)! }));
        const worn = others.filter((each) => each.isPerson).map((each) => each.paint);
        //  A paint that only computer drivers wear stays with them.
        const own = paint < paintItems.length && !worn.includes(paint) ? paint : pickPaint(worn, paint);
        //  And its own paint is no computer driver's.
        for (const other of others) {
            if (other.isPerson || other.isOut || other.paint !== own) continue;
            const free = everyPaint.map((_, each) => each).filter((each) => each !== own && !worn.includes(each));
            const count = (each: number) => others.filter(({ paint: has, isOut }) => has === each && !isOut).length;
            setTrait(step, other.entity, StandingTrait, { paint: free.sort((a, b) => count(a) - count(b))[0] ?? other.paint });
        }
        setTrait(step, truck, StandingTrait, { name: readPlayerName(player), paint: own, isPerson: true, party: readPartyOf(step)(player), after: After.None, isReady: false, isBack });
        setTrait(step, truck, TruckTrait, { owner: readPlayerId(player) });
        //  Its page loads: the room keeps it by its storm until the first picture.
        if (truck.has(CarTrait) && !truck.has(LateTrait)) addTrait(step, truck, LateTrait, { cameAt: now });
    };
    //  Who comes while the trucks are still being made is given one of all of them, a few steps later.
    for (const player of toMake.has(world) ? [] : people) {
        if (readTruck(world, player)) continue;
        const isFree = ({ entity }: { entity: Entity }) => !taken.has(entity) && (!drivers.has(entity) || isBot(drivers.get(entity)!));
        const own = all.find((each) => each.owner === readPlayerId(player) && isFree(each));
        const friends = people.filter((each) => each !== player).map((each) => ({ truck: readTruck(world, each), isFriend: groupOf(each) === groupOf(player) }));
        const company = friends.flatMap(({ truck, isFriend }) => all.filter(({ entity }) => entity === truck).map(({ storm }) => ({ storm, isFriend })));
        const found = own ?? (isOpen ? pickTruck(all.filter((each) => !each.isOut && isFree(each)), all, company) : undefined);
        if (found) give(player, found.entity, found === own);
        else {
            //  Too late for this match: they watch it, and are in the next one.
            const seats = new Set([...all.map(({ seat }) => seat)]);
            let seat = royale.storms[0]! * royale.onAStorm;
            while (seats.has(seat)) seat++;
            const { storm } = company.find(({ isFriend }) => isFriend) ?? company[0] ?? { storm: 0 };
            const { x, z, yaw } = readArrival(world, seat, now, storm);
            const standing = {
                seat,
                name: readPlayerName(player),
                paint: pickPaint(all.filter((each) => each.isPerson).map(({ entity }) => entity.get(StandingTrait)!.paint), seat),
                body: seat % bodyItems.length,
                isPerson: true,
                storm,
                own: storm,
                isOut: true,
            };
            const truck = spawn(step, { position: makeCarState(x, z, yaw).position, traits: [StandingTrait(standing)] });
            addTrait(step, truck, TruckTrait, { owner: readPlayerId(player), order: seat });
            all.push({ entity: truck, owner: readPlayerId(player), order: seat, seat, storm, points: 0, distance: 999, scoredAt: 0, isOut: true, isPerson: true, name: readPlayerName(player) });
            give(player, truck);
        }
    }
    if (!isRunning) return;

    //  Out is out: a moment after the cut the truck is gone, and its standing stays for the lists until the match ends.
    const leg = readLegs()[round.leg]!;
    if (leg.kind === LegKind.Round || clock - leg.from > royale.goneAfter)
        for (const { entity, isOut } of all) {
            if (!isOut || !entity.has(CarTrait)) continue;
            takeOff(step, entity);
            const driver = drivers.get(entity);
            if (driver && isBot(driver)) sendOff(step, driver);
        }
    //  A person who left while out is no person of this match any more, until they come back.
    for (const { entity, isOut, isPerson } of all) if (isOut && isPerson && !drivers.has(entity) && !taken.has(entity)) setTrait(step, entity, StandingTrait, { isPerson: false });
    //  One a step, as the seats of today's round fill.
    const empty = all.find(({ entity, isOut }) => !isOut && !drivers.has(entity) && !taken.has(entity));
    if (!empty) return;
    const name = empty.isPerson ? pickNames(1, all.map((each) => each.name), () => 0)[0]! : empty.name;
    const bot = addBotPlayer(step, { name });
    if (!bot) return;
    addTrait(step, bot, DriverTrait, { ...restMind, chases: empty.storm });
    setNerve(step, bot, empty.order);
    takeWheel(step, bot, empty.entity);
    if (empty.entity.has(LateTrait)) removeTrait(step, empty.entity, LateTrait);
    setTrait(step, empty.entity, StandingTrait, { name, isPerson: false, isReady: false, after: After.None });
}

/** A person's paint: the picker's first that is on none of those trucks, or with none left one by the seat. */
export function pickPaint(worn: readonly number[], seat: number) {
    const free = paintItems.findIndex((_, paint) => !worn.includes(paint));
    return free < 0 ? seat % paintItems.length : free;
}

export const seats = definePlugin(() => ({
    name: "royale-seats",
    systems: [defineSystem({ name: "seatDrivers", phase: Phase.Rules, run: seatDrivers })],
}));
