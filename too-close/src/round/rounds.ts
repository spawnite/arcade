import { hitLoses, leadMargin, pickPaid, score } from "./leader";
import {
    boolean,
    number,
    defineCommand,
    definePlugin,
    defineSystem,
    isRoomKind,
    Phase,
    randomInt,
    readCommands,
    readControlled,
    readEach,
    readGameSeconds,
    readSecondsSince,
    setTrait,
    spawn,
    type AuthoritativeStep,
    type PlayerEntity,
    type World,
    type Entity,
} from "@spawnite/engine/core";
import { allCars, CarTrait, resetCar, setCarFromRoom } from "../car/car";
import { isUnattended, markLoading } from "../car/cars";
import { car, CarMode, slam } from "../car/drive";
import { askSecond, comesFrom, drawSecond, planSecond, SecondTrait, stepSecond } from "./second";
import { findNearest, joined, loneStorm, readStorms, seeds, type StormMoment } from "../storm/path";
import { readTimes as readTaken } from "../world/solids";
import { isQueueRoom, mostPlayers, royaleMatch } from "../room";
import { dealMatch, goOn, pickNextLand, setBack } from "../royale/match";
import { makeTrail, readBurn, readTrail } from "../royale/fire";
import { royale } from "../royale/numbers";
import { compare, LegKind, neverScored, readLegAt, readLegs, readOwnAt, readTimes } from "../royale/rules";
import { hearDevice } from "../royale/device";
import { clearTrucks, makeTrucks, readRealPeople } from "../royale/seats";
import { decideStart, readGathered } from "./gather";
import { stepLoading } from "./loading";
import { isPhoneKeptOut } from "./phones";
import { readWay, setWay } from "./way";
import { isHeld, isMakerAway, readMaker, readSeat, rehearsal } from "./maker";
import { readWarmStart, runWarm } from "./warm";
import {
    After,
    BroughtBack,
    findRound,
    isFilling,
    isMatchOn,
    isQueued,
    isRoyale,
    Line,
    lineSeconds,
    Mode,
    paysNobody,
    readPace,
    readPayer,
    Next,
    readOverSeconds,
    readySeconds,
    readSlot,
    readStormEnd,
    RoundPhase,
    RoundTrait,
    StandingTrait,
    standings,
    readRound,
} from "./roundRecord";

const storms: StormMoment[] = [];

interface Seen {
    entity: Entity;
    seat: number;
    x: number;
    z: number;
    yaw: number;
    mode: number;
    /** Let go of by the funnel and still falling. */
    isFalling: boolean;
    slamAt: number;
    slamSide: number;
    slamLanded: boolean;
    shovedAt: number;
    vx: number;
    vz: number;
    points: number;
    throws: number;
    storm: number;
    own: number;
    distance: number;
    modeAt: number;
    isPerson: boolean;
    isOut: boolean;
    scoredAt: number;
    isReady: boolean;
}

function look(step: AuthoritativeStep) {
    const seen: Seen[] = [];
    readEach(step.world, allCars, ([car, standing], entity) => {
        seen.push({
            entity,
            seat: standing.seat,
            x: car.position.x,
            z: car.position.z,
            yaw: car.yaw,
            mode: car.mode,
            isFalling: car.mode === CarMode.Air && car.tumbleTurns !== 0,
            slamAt: car.slamAt,
            slamSide: car.slamSide,
            slamLanded: car.slamLanded,
            shovedAt: car.shovedAt,
            vx: car.velocity.x,
            vz: car.velocity.z,
            points: standing.points,
            throws: standing.throws,
            storm: standing.storm,
            own: standing.own,
            distance: standing.distance,
            modeAt: car.modeAt,
            isPerson: standing.isPerson,
            isOut: standing.isOut,
            scoredAt: standing.scoredAt,
            isReady: standing.isReady,
        });
    });
    return seen;
}

/** The room alone says whether a lunge met a car: once, on the attacker's
 *  side, and the car it met is thrown the way the lunge went. */
function landSlams(step: AuthoritativeStep, seen: Seen[], now: number) {
    for (const from of seen) {
        const age = now - from.slamAt;
        if (
            from.slamAt < 0 ||
            from.slamLanded ||
            from.mode !== CarMode.Ground ||
            age < slam.windUp + slam.closing ||
            age > slam.windUp + slam.lunge
        )
            continue;
        const fx = -Math.sin(from.yaw);
        const fz = -Math.cos(from.yaw);
        const rx = -fz;
        const rz = fx;
        let best: Seen | undefined;
        let bestAcross: number = slam.across;
        for (const to of seen) {
            //  Who is out goes through who is in.
            if (to === from || to.mode !== CarMode.Ground || to.isOut !== from.isOut) continue;
            const dx = to.x - from.x;
            const dz = to.z - from.z;
            const along = dx * fx + dz * fz;
            const across = (dx * rx + dz * rz) * from.slamSide;
            const passing = (to.vx - from.vx) * fx + (to.vz - from.vz) * fz;
            if (Math.abs(passing) > slam.pass) continue;
            if (Math.abs(along) > slam.along || across < 0.2 || across > bestAcross)
                continue;
            best = to;
            bestAcross = across;
        }
        if (!best) continue;
        const { velocity } = readCar(best.entity);
        const back = now - best.slamAt;
        const isMet =
            best.slamAt >= 0 &&
            !best.slamLanded &&
            back <= slam.windUp + slam.lunge &&
            ((from.x - best.x) * Math.cos(best.yaw) - (from.z - best.z) * Math.sin(best.yaw)) * best.slamSide > 0;
        if (isMet) {
            //  It leaned into the blow in time. The later lean is the answer:
            //  that car keeps its ground, and the other goes right over.
            const isAnswer = best.slamAt >= from.slamAt;
            const won = isAnswer ? best : from;
            const lost = isAnswer ? from : best;
            const way = slam.counterShove * (isAnswer ? -from.slamSide : from.slamSide);
            setCarFromRoom(step, won.entity, { slamAt: -1, slamLanded: true });
            setCarFromRoom(step, lost.entity, {
                velocity: velocity.clone().set(lost.vx + rx * way, slam.counterHop, lost.vz + rz * way),
                mode: CarMode.Air,
                modeAt: now,
                tumbleTurns: 0,
                rolls: -Math.sign(way),
                flightSeconds: (2 * slam.counterHop) / car.gravity,
                yawRate: 0,
                loose: slam.shoveLoose,
                shovedAt: now,
                shovedBy: won.seat,
                slamAt: -1,
                slamLanded: true,
            });
            continue;
        }
        const shove = slam.shove * from.slamSide;
        setCarFromRoom(step, best.entity, {
            velocity: velocity
                .clone()
                .set(best.vx + rx * shove, slam.hop, best.vz + rz * shove),
            mode: CarMode.Air,
            modeAt: now,
            tumbleTurns: 0,
            yawRate: -slam.spin * from.slamSide,
            loose: slam.shoveLoose,
            shovedAt: now,
            shovedBy: from.seat,
            slamAt: -1,
        });
        setCarFromRoom(step, from.entity, {
            slamLanded: true,
            velocity: velocity
                .clone()
                .set(from.vx - rx * shove * 0.35, 0, from.vz - rz * shove * 0.35),
        });
    }
}

function readCar(entity: Entity) {
    const car = entity.get(CarTrait);
    if (!car) throw new Error("A car in the round has no state.");
    return car;
}

/** Which storm a round gets: a room's own, or the one a recording names. */
const drawStorm = (step: AuthoritativeStep) => Number(rehearsal["TAKE_SEED"] ?? randomInt(step, 0, seeds - 1));

function beginRound(step: AuthoritativeStep, round: Entity, now: number, asked: Line) {
    const isAfterMatch = isRoyale(readRound(round));
    //  Said on the old truck: the new one that somebody gets here takes over what stood on it.
    tellCauses(step, isAfterMatch && asked === Line.Waiting ? readCauses(step, round) : new Map());
    //  With a phone here the next match waits in the lobby, which turns to the chase and says why.
    const line = isAfterMatch && isPhoneKeptOut(step.world) ? Line.Waiting : asked;
    if (isAfterMatch) clearTrucks(step);
    setTrait(step, round, RoundTrait, {
        seed: drawStorm(step),
        phase: RoundPhase.Ready,
        phaseAt: now,
        line,
        startedAt: now + (line === Line.Off ? readySeconds : lineSeconds),
        storms: [loneStorm],
        paid: [paysNobody()],
        winner: -1,
        leg: -1,
        next: Next.None,
        nextBy: -1,
    });
    planSecond(step, round);
    //  People stand together in the middle of the line.
    const order = look(step)
        .filter((car) => car.isPerson || !isRoyale(readRound(round)))
        .sort((a, b) => Number(b.isPerson) - Number(a.isPerson) || a.seat - b.seat);
    for (const [seat, car] of order.entries()) {
        resetCar(step, car.entity, readSlot(seat));
        setTrait(step, car.entity, StandingTrait, {
            seat,
            points: 0,
            throws: 0,
            storm: 0,
            own: -1,
            distance: 999,
            isReady: false,
            ...(isRoyale(readRound(round)) ? inNoMatch : {}),
        });
    }
}

function tellCauses(step: AuthoritativeStep, causes: ReadonlyMap<PlayerEntity, BroughtBack>) {
    for (const player of readRealPeople(step.world))
        for (const truck of readControlled(step.world, player, StandingTrait)) setTrait(step, truck, StandingTrait, { broughtBack: causes.get(player) ?? BroughtBack.No });
}

/** Who is why a group goes to its lobby and to no next match. Nobody where that is no one's doing. */
function readCauses(step: AuthoritativeStep, round: Entity): ReadonlyMap<PlayerEntity, BroughtBack> {
    const people = readRealPeople(step.world);
    if (isQueueRoom(step.world) || people.length < 2) return new Map();
    const { next, nextBy } = readRound(round)!;
    if (next === Next.Lobby) return new Map(people.filter((player) => readSeat(step, player) === nextBy).map((player) => [player, BroughtBack.Chose]));
    if (!people.some((player) => hasPressed(step, player))) return new Map();
    return new Map(people.filter((player) => !isIn(step, player)).map((player) => [player, BroughtBack.Late]));
}

const inNoMatch = { isOut: false, place: 0, overall: 0, party: -1, outAfter: -1, scoredAt: neverScored };

/** The storm a car is on: the one it was on, until another is clearly nearer. */
function findOn(car: Seen) {
    const nearest = findNearest(storms, car.x, car.z);
    const was = storms[car.storm];
    const { x, z } = storms[nearest]!;
    const isNearer = !was?.isUp || Math.hypot(car.x - was.x, car.z - was.z) - Math.hypot(car.x - x, car.z - z) > leadMargin;
    return isNearer ? nearest : car.storm;
}

/** The game second of the host's last word on what comes next. */
const hostPressedAt = new WeakMap<World, number>();

/** The group waits on the line until its maker starts, or anybody while the
 *  maker is away. */
function standOnLine(step: AuthoritativeStep, round: Entity, now: number) {
    const starter = readMaker(step);
    const isHeldUp = stepLoading(step, round, starter);
    const was = readRound(round);
    if (was?.starter !== starter || was.isHeldUp !== isHeldUp) setTrait(step, round, RoundTrait, { starter, isHeldUp });
    for (const command of readCommands(step, rounds.commands.start)) {
        const { line, quick, phase, isQuick } = readRound(round)!;
        //  On the final board the same press is the host's word for another round.
        const isAgain = phase === RoundPhase.Over && !isQuick;
        //  A match of the queue starts by itself.
        if (isQueueRoom(step.world) || (line !== Line.Waiting && !isAgain)) command.refuse("already-started");
        else if (isQueued(quick)) command.refuse("searching");
        else if (starter >= 0 && readSeat(step, command.player) !== starter) command.refuse("not-the-maker");
        //  The final board's press is for whoever played.
        else if (isHeldUp && !isAgain) command.refuse("still-loading");
        else {
            markLoading(step);
            if (isAgain) {
                for (const truck of readControlled(step.world, command.player, StandingTrait)) setTrait(step, truck, StandingTrait, { isReady: true });
                if (starter >= 0 || !holdsLobby(step, readRound(round)!)) setTrait(step, round, RoundTrait, { next: Next.Match, nextBy: -1 });
                hostPressedAt.set(step.world, now);
            }
            else setTrait(step, round, RoundTrait, { line: Line.Off, phaseAt: now, startedAt: now + readySeconds });
            command.accept();
        }
    }
}

/** Computer drivers or none, as the lobby's maker says before the start. */
function chooseDrivers(step: AuthoritativeStep, round: Entity) {
    for (const command of readCommands(step, rounds.commands.drivers)) {
        const { line, starter } = readRound(round)!;
        if (line !== Line.Waiting || isQueueRoom(step.world)) command.refuse("already-started");
        else if (starter >= 0 && readSeat(step, command.player) !== starter) command.refuse("not-the-maker");
        else {
            setTrait(step, round, RoundTrait, { hasDrivers: command.payload.isOn });
            command.accept();
        }
    }
}

/** The chase or the royale, as the lobby's maker says before the start. With a phone in the lobby it is the chase. */
function chooseMode(step: AuthoritativeStep, round: Entity) {
    for (const command of readCommands(step, rounds.commands.device)) {
        hearDevice(step, command.player, command.payload.isPhone);
        command.accept();
    }
    for (const command of readCommands(step, rounds.commands.mode)) {
        const { line, quick, starter } = readRound(round)!;
        //  A search under way is for the mode it began with.
        if (line !== Line.Waiting || isQueued(quick) || isQueueRoom(step.world)) command.refuse("already-started");
        else if (starter >= 0 && readSeat(step, command.player) !== starter) command.refuse("not-the-maker");
        else if (command.payload.isRoyale && isPhoneKeptOut(step.world)) command.refuse("a-phone-is-here");
        else {
            setTrait(step, round, RoundTrait, { mode: command.payload.isRoyale ? Mode.Royale : Mode.Chase });
            command.accept();
        }
    }
    const { line, mode, quick } = readRound(round)!;
    if (line === Line.Waiting && !isQueued(quick) && mode === Mode.Royale && isPhoneKeptOut(step.world)) setTrait(step, round, RoundTrait, { mode: Mode.Chase });
}

/** Nobody is put into a next match who did not press for it or wait in the lobby: with one friend who said nothing, all
 *  of them meet there, for the host's Start. */
const isEverybodyIn = (step: AuthoritativeStep) => readRealPeople(step.world).every((player) => isIn(step, player));
const isIn = (step: AuthoritativeStep, player: PlayerEntity) => isHeld(player) || readWay(player) === After.Home || hasPressed(step, player);
const hasPressed = (step: AuthoritativeStep, player: PlayerEntity) => !!readControlled(step.world, player, StandingTrait)[0]?.get(StandingTrait)?.isReady;
/** In the chase the host's press alone, since its board gives nobody else one. In the royale it is read off each one's own
 *  press, so it holds when the host who pressed, or did not, is gone. */
const goesToNext = (step: AuthoritativeStep, { mode, next }: { readonly mode: string; readonly next: string }) =>
    !isRoyale({ mode }) ? next === Next.Match : next !== Next.Lobby && isEverybodyIn(step) && readRealPeople(step.world).some((player) => hasPressed(step, player));

/** The word for the lobby is its giver's: it holds while they are in it, also with a lost connection or while their page
 *  loads, when nobody else leads in their place. */
const holdsLobby = (step: AuthoritativeStep, { next, nextBy }: { readonly next: string; readonly nextBy: number }) =>
    next === Next.Lobby && readRealPeople(step.world).some((player) => readWay(player) === After.Home && readSeat(step, player) === nextBy);

/** A driver who is out, or anybody at the board, says it is ready for the next match. That starts nothing, but for the
 *  one who may press Start, who may also ask for the lobby. */
function hearReady(step: AuthoritativeStep, round: Entity) {
    for (const command of readCommands(step, rounds.commands.ready)) {
        const { phase, starter } = readRound(round)!;
        const truck = readControlled(step.world, command.player, StandingTrait)[0];
        const standing = truck?.get(StandingTrait);
        const isOver = phase === RoundPhase.Over;
        const { isOn, isLobby } = command.payload;
        const isDone = isOver || (isMatchOn(readRound(round)) && standing?.isOut);
        if (!truck || !isDone || isQueueRoom(step.world)) {
            command.refuse("round-running");
            continue;
        }
        const leads = standing!.seat === starter || (starter < 0 && !isMakerAway(step) && (!holdsLobby(step, readRound(round)!) || readRound(round)!.nextBy === standing!.seat));
        setTrait(step, truck, StandingTrait, { isReady: isOn && !isLobby });
        //  The lobby is this same room: whoever chose it sees it at once, and the others play on.
        setWay(step, command.player, isOn && isLobby ? After.Home : After.None, readGameSeconds(step));
        if (leads) hostPressedAt.set(step.world, readGameSeconds(step));
        if (leads) setTrait(step, round, RoundTrait, { next: isOn ? (isLobby ? Next.Lobby : Next.Match) : Next.None, nextBy: isOn && isLobby ? standing!.seat : -1 });
        //  From the board the lobby comes at the press, not at the end of its seconds.
        if (leads && isOver && isOn && isLobby) setTrait(step, round, RoundTrait, { phaseAt: readGameSeconds(step) - readOverSeconds(readRound(round)) });
        command.accept();
    }
}

/** A play link can ask for a second storm, in a room that was started for looking at one. */
function hearAsks(step: AuthoritativeStep, round: Entity, now: number) {
    for (const command of readCommands(step, rounds.commands.askSecond)) {
        const { from } = command.payload;
        if (!rehearsal["TAKE_ASKS"] || isRoyale(readRound(round))) {
            command.refuse("not-here");
            continue;
        }
        const { phase, startedAt } = readRound(round)!;
        askSecond(step, round, Math.round(from), phase === RoundPhase.Storm ? now - startedAt : 0);
        command.accept();
    }
}

const trail = makeTrail();

/** Seconds a new match room has for the first who comes, before it deals: both at once made it fall behind its clock,
 *  and a room that is a tenth of a second behind slows its whole game down. */
const settles = 0.2;
/** The game second the first of them came. */
const firstCameAt = new WeakMap<World, number>();

function runRound(step: AuthoritativeStep) {
    const now = readGameSeconds(step);
    const round = findRound(step.world);
    if (!round) {
        spawn(step, {
            traits: [
                RoundTrait({
                    seed: drawStorm(step),
                    storms: [loneStorm],
                    mode: isRoomKind(step.world, royaleMatch) || rehearsal["TAKE_MODE"] === Mode.Royale ? Mode.Royale : Mode.Chase,
                    phaseAt: now,
                    //  A recording goes straight into its round.
                    line: rehearsal["TAKE_WAIT"] ? Line.Off : Line.Waiting,
                    startedAt: now + Number(rehearsal["TAKE_WAIT"] ?? 0),
                    //  And a look at a match that fills, without the platform that makes its room.
                    ...(rehearsal["TAKE_WARM"] ? { ...readWarmStart(now), mode: Mode.Royale } : {}),
                }),
                SecondTrait({ from: drawSecond(step) }),
            ],
        });
        return;
    }
    const before = readRound(round)!;
    //  Dealt in the count's first step, whatever began it.
    if (isMatchOn(before) && before.leg < 0) {
        dealMatch(step, round);
        return;
    }
    makeTrucks(step, isMatchOn(before));
    //  Before the start is heard, so a press beside a phone that just came starts the chase.
    chooseMode(step, round);
    standOnLine(step, round, now);
    hearReady(step, round);
    //  Once they left, or a host is back who did not ask for it, each one's own press counts again.
    const { next, nextBy, starter } = readRound(round)!;
    if (next === Next.Lobby && (!holdsLobby(step, { next, nextBy }) || (starter >= 0 && nextBy !== starter))) setTrait(step, round, RoundTrait, { next: Next.None, nextBy: -1 });
    chooseDrivers(step, round);
    hearAsks(step, round, now);
    const record = readRound(round);
    if (!record) return;
    //  The press that starts a match deals it in the same step: no page has a picture of the count anywhere else.
    if (isMatchOn(record) && record.leg < 0) return dealMatch(step, round);
    if (isRoyale(record) && (record.line === Line.Waiting || record.phase === RoundPhase.Over)) pickNextLand(step);
    //  Whoever is out of a match has no truck on the land, and is here all the same.
    const people: { isOut: boolean }[] = [];
    readEach(step.world, standings, ([{ isPerson, isOut }]) => void (isPerson && people.push({ isOut })));
    const hasPeople = people.length > 0;
    if (record.line === Line.Waiting) {
        //  Nobody presses Start in a quick match: it waits for whoever the match
        //  began with, and until their pages show the road, then counts.
        if (!isQueueRoom(step.world)) return;
        //  A match of the royale fills while its people drive about.
        if (isRoyale(record)) {
            const cameAt = hasPeople ? (firstCameAt.get(step.world) ?? now) : now;
            firstCameAt.set(step.world, cameAt);
            if (hasPeople && readSecondsSince(step, cameAt) >= settles) setTrait(step, round, RoundTrait, readWarmStart(now));
            return;
        }
        const { isAssembled, isShown, isAllShown } = readGathered(step);
        const searchedAt = hasPeople ? record.searchedAt || now : 0;
        //  It stands though that person goes, or comes back with a page that loads: the others wait no longer for it.
        const shownAt = hasPeople ? record.shownAt || (isShown ? now : 0) : 0;
        if (hasPeople && decideStart({ since: readSecondsSince(step, searchedAt), sinceShown: shownAt > 0 ? readSecondsSince(step, shownAt) : 0, isAssembled, isAllShown }))
            setTrait(step, round, RoundTrait, { line: Line.Off, phaseAt: now, startedAt: now + readySeconds });
        else if (searchedAt !== record.searchedAt || shownAt !== record.shownAt) setTrait(step, round, RoundTrait, { searchedAt, shownAt });
        return;
    }
    //  A match goes on while a dropped connection's seat is held, and ends with the last person: nobody pays for 31
    //  computer drivers who drive for no one.
    if (!rehearsal["TAKE_WAIT"] && (isRoyale(record) ? readRealPeople(step.world).length === 0 : !hasPeople)) {
        beginRound(step, round, now, Line.Waiting);
        //  Whoever is still on the way is waited for as the first one was.
        setTrait(step, round, RoundTrait, { searchedAt: 0, shownAt: 0 });
        return;
    }
    if (isFilling(record)) {
        landSlams(step, look(step), now);
        if (runWarm(step, round, now)) dealMatch(step, round);
        return;
    }
    if (record.phase === RoundPhase.Ready) {
        if (record.line === Line.Next && now >= record.startedAt - readySeconds)
            setTrait(step, round, RoundTrait, { line: Line.Off });
        //  What the storms take is worked out while everybody stands: at the go the first step has all the trucks to drive.
        if (record.line === Line.Off && now >= record.startedAt - 1) readTaken(record, readStormEnd(record));
        if (now >= record.startedAt) {
            //  A page can have loaded anew since the press.
            markLoading(step);
            setTrait(step, round, RoundTrait, {
                phase: RoundPhase.Storm,
                phaseAt: now,
            });
        }
        return;
    }
    if (record.phase === RoundPhase.Over) {
        //  A group stands in its lobby again until somebody presses start. Out
        //  of a quick match everybody leaves (round/quick.ts).
        const goesOn = hasPeople && goesToNext(step, record);
        const isLobbyNow = isRoyale(record) && record.next === Next.Lobby && isEverybodyIn(step);
        if (!isQueueRoom(step.world) && (goesOn || isLobbyNow || now - record.phaseAt >= readOverSeconds(record))) beginRound(step, round, now, goesOn ? Line.Off : Line.Waiting);
        return;
    }
    //  Nobody waits for the rest of a match that no person is in, once something else was asked for.
    //  The host's lobby is everybody's, also a host's who became one there. Without a host anybody leads, but not
    //  while the host's seat is kept, nor in a queue's room, where each goes a way of their own and the match runs on for the others.
    const isLeft = () => {
        if (isQueueRoom(step.world)) return false;
        const isInLobby = (player: PlayerEntity) => readWay(player) === After.Home;
        const real = readRealPeople(step.world);
        return real.every(isInLobby) || real.some((player) => isInLobby(player) && (record.starter < 0 ? !isMakerAway(step) : readSeat(step, player) === record.starter));
    };
    const goesOn = hasPeople && goesToNext(step, record);
    if (hasPeople && people.every((car) => car.isOut) && (goesOn || record.next !== Next.None || isLeft())) {
        const leg = isRoyale(record) ? readLegs()[record.leg] : undefined;
        const sinceCut = leg?.kind === LegKind.Cut ? now - record.startedAt - leg.from : Infinity;
        const sinceSaid = now - (hostPressedAt.get(step.world) ?? -Infinity);
        //  Whom the last cut put out sees it first, and has the time to press too.
        const isUp = record.next === Next.Match ? Math.min(sinceCut, sinceSaid) >= royale.outSeconds : sinceSaid < sinceCut || sinceCut >= royale.outSeconds;
        if (goesOn || isEverybodyIn(step) || isUp) {
            beginRound(step, round, now, goesOn ? Line.Off : Line.Waiting);
            return;
        }
    }
    const seen = look(step);
    const clock = now - record.startedAt;
    const isMatch = isRoyale(record);
    landSlams(step, seen, now);
    if (isMatch) goOn(step, round, seen, clock);
    else stepSecond(step, round, clock);
    readStorms(record, clock, storms);
    const times = isMatch ? readTimes(clock) : 1;
    const wereOn = seen.map(({ storm }) => storm);
    for (const car of seen) {
        car.storm = isMatch && royale.pays === "own" && storms[car.own] ? readOwnAt(record, car.own, clock) : findOn(car);
        const { x, z } = storms[car.storm]!;
        car.distance = Math.hypot(car.x - x, car.z - z);
    }
    if (isMatch) {
        setBack(step, seen, clock);
        readTrail(record, clock, trail);
    }
    //  Each storm pays the closest cars at it.
    const paid = storms.map((_, storm) => {
        const { seats: was, since } = record.paid[storm] ?? paysNobody();
        const seats = pickPaid(
            seen
                .filter((car) => readPayer(car.storm) === storm && !car.isOut && times > 0 && !(isMatch && readBurn(trail, car.x, car.z) >= 0))
                .map(({ entity, seat, distance, mode, isFalling, shovedAt }) => ({
                    seat,
                    distance,
                    canHold: mode !== CarMode.Lifted && !isFalling && now - shovedAt > hitLoses && (isMatch || !isUnattended(entity, record.startedAt)),
                })),
            was,
            since.map((at) => now - at),
        );
        return { seats, since: seats.map((seat, place) => (seat === was[place] ? (since[place] ?? now) : now)), isNew: seats.some((seat, place) => seat !== was[place]) };
    });
    const turn = Math.round(now * 60);
    const isCutNext = isMatch && readLegAt(clock + step.deltaSeconds * 2) !== readLegAt(clock);
    for (const [index, car] of seen.entries()) {
        const share = score.shares[paid[readPayer(car.storm)]!.seats.indexOf(car.seat)] ?? 0;
        //  Taken in the last step's physics, which ran after this rule.
        const wasThrown = car.mode === CarMode.Lifted && car.modeAt >= now - step.deltaSeconds * 1.5;
        //  How far off a computer driver is that takes nothing, a page reads often enough from every third step. A cut ranks
        //  equal points by it, so right before one everybody's is new.
        if (seen.length > mostPlayers && !isCutNext && !car.isPerson && share === 0 && !wasThrown && car.storm === wereOn[index] && (turn + car.seat) % 3 !== 0) continue;
        setTrait(step, car.entity, StandingTrait, {
            storm: car.storm,
            distance: Math.round(car.distance * 10) / 10,
            ...(share > 0 ? { points: car.points + readPace(car.distance) * (storms[car.storm]!.isJoined ? joined.pay : 1) * share * times * step.deltaSeconds, ...(isMatch && car.scoredAt === neverScored ? { scoredAt: now } : {}) } : {}),
            ...(wasThrown ? { throws: car.throws + 1 } : {}),
        });
    }
    if (paid.length !== record.paid.length || paid.some(({ isNew }) => isNew)) setTrait(step, round, RoundTrait, { paid: paid.map(({ seats, since }) => ({ seats, since })) });
    const ends = Number(rehearsal["TAKE_STORM"] ?? readStormEnd(record));
    const readPlace = (car: Seen) => car.entity.get(StandingTrait)!.place;
    //  A final's places are those of its last second, once: nobody moves up or down in the seconds after it.
    if (isMatch && clock >= ends - royale.endSeconds) {
        const last = seen.filter((car) => !car.isOut).sort(compare);
        if (last.every((car) => readPlace(car) === 0)) for (const [index, car] of last.entries()) setTrait(step, car.entity, StandingTrait, { place: index + 1 });
    }
    if (clock >= ends) {
        const first = isMatch ? seen.find((car) => !car.isOut && readPlace(car) === 1) : seen.sort((a, b) => b.points - a.points)[0];
        setTrait(step, round, RoundTrait, {
            phase: RoundPhase.Over,
            phaseAt: now,
            winner: first?.seat ?? -1,
        });
    }
}

/** The round: the storm's clock, who is closest, and whose slam landed. */
export const rounds = definePlugin(() => ({
    name: "rounds",
    commands: {
        start: defineCommand({}, { refusals: ["already-started", "not-the-maker", "searching", "still-loading"] }),
        drivers: defineCommand({ isOn: boolean() }, { refusals: ["already-started", "not-the-maker"] }),
        mode: defineCommand({ isRoyale: boolean() }, { refusals: ["already-started", "not-the-maker", "a-phone-is-here"] }),
        /** A page says what it runs on as its player comes: the room has no other way to know. */
        device: defineCommand({ isPhone: boolean() }),
        ready: defineCommand({ isOn: boolean(), isLobby: boolean() }, { refusals: ["round-running"] }),
        askSecond: defineCommand({ from: number(0, comesFrom[1]) }, { refusals: ["not-here"] }),
    },
    systems: [
        defineSystem({ name: "run", phase: Phase.Rules, answers: ["start", "mode", "device", "ready", "drivers", "askSecond"], run: runRound }),
    ],
}));
