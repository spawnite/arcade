import { hitLoses, pickPaid, score } from "./leader";
import {
    boolean,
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
    type Entity,
} from "@spawnite/engine/core";
import { allCars, CarTrait, resetCar, setCarFromRoom } from "../car/car";
import { isUnattended } from "../car/cars";
import { car, CarMode, slam } from "../car/drive";
import { makeStormMoment, readStorm, storms } from "../storm/path";
import { quick } from "../room";
import { decideStart, readGathered } from "./gather";
import { readMaker, readSeat, rehearsal } from "./maker";
import {
    findRound,
    isQueued,
    Line,
    lineSeconds,
    readPace,
    readPaid,
    overSeconds,
    readySeconds,
    readSlot,
    RoundPhase,
    RoundTrait,
    StandingTrait,
    stormSeconds,
} from "./roundRecord";

const storm = makeStormMoment();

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
    distance: number;
    modeAt: number;
    isPerson: boolean;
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
            distance: standing.distance,
            modeAt: car.modeAt,
            isPerson: standing.isPerson,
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
            if (to === from || to.mode !== CarMode.Ground) continue;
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
const drawStorm = (step: AuthoritativeStep) => Number(rehearsal["TAKE_SEED"] ?? randomInt(step, 0, storms - 1));

function beginRound(step: AuthoritativeStep, round: Entity, now: number, line: Line) {
    setTrait(step, round, RoundTrait, {
        seed: drawStorm(step),
        phase: RoundPhase.Ready,
        phaseAt: now,
        line,
        startedAt: now + (line === Line.Off ? readySeconds : lineSeconds),
        leader: -1,
        second: -1,
        third: -1,
        leaderDistance: 0,
        winner: -1,
    });
    //  People stand together in the middle of the line.
    const order = look(step).sort((a, b) => Number(b.isPerson) - Number(a.isPerson) || a.seat - b.seat);
    for (const [seat, car] of order.entries()) {
        resetCar(step, car.entity, readSlot(seat));
        setTrait(step, car.entity, StandingTrait, {
            seat,
            points: 0,
            throws: 0,
            distance: 999,
        });
    }
}

/** The group waits on the line until its maker starts, or anybody while the
 *  maker is away. */
function standOnLine(step: AuthoritativeStep, round: Entity, now: number) {
    const starter = readMaker(step);
    setTrait(step, round, RoundTrait, { starter });
    for (const command of readCommands(step, rounds.commands.start)) {
        const { line, quick, phase, isQuick } = round.get(RoundTrait)!;
        //  On the final board the same press is another round at once.
        const isAgain = phase === RoundPhase.Over && !isQuick;
        if (line !== Line.Waiting && !isAgain) command.refuse("already-started");
        else if (isQueued(quick)) command.refuse("searching");
        else if (starter >= 0 && readSeat(step, command.player) !== starter) command.refuse("not-the-maker");
        else {
            if (isAgain) beginRound(step, round, now, Line.Off);
            else setTrait(step, round, RoundTrait, { line: Line.Off, phaseAt: now, startedAt: now + readySeconds });
            command.accept();
        }
    }
}

/** Computer drivers or none, as the lobby's maker says before the start. */
function chooseDrivers(step: AuthoritativeStep, round: Entity) {
    for (const command of readCommands(step, rounds.commands.drivers)) {
        const { line, starter } = round.get(RoundTrait)!;
        if (line !== Line.Waiting || isRoomKind(step.world, quick)) command.refuse("already-started");
        else if (starter >= 0 && readSeat(step, command.player) !== starter) command.refuse("not-the-maker");
        else {
            setTrait(step, round, RoundTrait, { hasDrivers: command.payload.isOn });
            command.accept();
        }
    }
}

function runRound(step: AuthoritativeStep) {
    const now = readGameSeconds(step);
    const round = findRound(step.world);
    if (!round) {
        spawn(step, {
            traits: [
                RoundTrait({
                    seed: drawStorm(step),
                    phaseAt: now,
                    //  A recording goes straight into its round.
                    line: rehearsal["TAKE_WAIT"] ? Line.Off : Line.Waiting,
                    startedAt: now + Number(rehearsal["TAKE_WAIT"] ?? 0),
                }),
            ],
        });
        return;
    }
    standOnLine(step, round, now);
    chooseDrivers(step, round);
    const record = round.get(RoundTrait);
    if (!record) return;
    const hasPeople = look(step).some((car) => car.isPerson);
    if (record.line === Line.Waiting) {
        //  Nobody presses Start in a quick match: it waits for whoever the match
        //  began with, and until their pages show the road, then counts.
        if (!isRoomKind(step.world, quick)) return;
        const { isAssembled, isShown, isAllShown } = readGathered(step);
        const searchedAt = hasPeople ? record.searchedAt || now : 0;
        //  It stands though that person goes, or comes back with a page that loads: the others wait no longer for it.
        const shownAt = hasPeople ? record.shownAt || (isShown ? now : 0) : 0;
        if (hasPeople && decideStart({ since: readSecondsSince(step, searchedAt), sinceShown: shownAt > 0 ? readSecondsSince(step, shownAt) : 0, isAssembled, isAllShown }))
            setTrait(step, round, RoundTrait, { line: Line.Off, phaseAt: now, startedAt: now + readySeconds });
        else if (searchedAt !== record.searchedAt || shownAt !== record.shownAt) setTrait(step, round, RoundTrait, { searchedAt, shownAt });
        return;
    }
    if (!hasPeople && !rehearsal["TAKE_WAIT"]) {
        beginRound(step, round, now, Line.Waiting);
        //  Whoever is still on the way is waited for as the first one was.
        setTrait(step, round, RoundTrait, { searchedAt: 0, shownAt: 0 });
        return;
    }
    if (record.phase === RoundPhase.Ready) {
        if (record.line === Line.Next && now >= record.startedAt - readySeconds)
            setTrait(step, round, RoundTrait, { line: Line.Off });
        if (now >= record.startedAt)
            setTrait(step, round, RoundTrait, {
                phase: RoundPhase.Storm,
                phaseAt: now,
            });
        return;
    }
    if (record.phase === RoundPhase.Over) {
        //  A group stands in its lobby again until somebody presses start. Out
        //  of a quick match everybody leaves (round/quick.ts).
        if (now - record.phaseAt >= overSeconds && !isRoomKind(step.world, quick)) beginRound(step, round, now, Line.Waiting);
        return;
    }
    const seen = look(step);
    landSlams(step, seen, now);
    const clock = now - record.startedAt;
    readStorm(record.seed, clock, storm);
    for (const car of seen) car.distance = Math.hypot(car.x - storm.x, car.z - storm.z);
    const was = readPaid(record);
    const paid = pickPaid(
        seen.map(({ entity, seat, distance, mode, isFalling, shovedAt }) => ({
            seat,
            distance,
            canHold: mode !== CarMode.Lifted && !isFalling && now - shovedAt > hitLoses && !isUnattended(entity, record.startedAt),
        })),
        was,
        [record.leaderAt, record.secondAt, record.thirdAt].map((at) => now - at),
    );
    const [holder = -1, second = -1, third = -1] = paid;
    const leader = seen.find((car) => car.seat === holder);
    for (const car of seen) {
        const share = score.shares[paid.indexOf(car.seat)] ?? 0;
        const wasThrown = car.mode === CarMode.Lifted && car.modeAt >= now - step.deltaSeconds * 0.5;
        setTrait(step, car.entity, StandingTrait, {
            distance: Math.round(car.distance * 10) / 10,
            ...(share > 0 ? { points: car.points + readPace(car.distance) * share * step.deltaSeconds } : {}),
            ...(wasThrown ? { throws: car.throws + 1 } : {}),
        });
    }
    setTrait(step, round, RoundTrait, {
        leader: holder,
        ...(holder === record.leader ? {} : { leaderAt: now }),
        second,
        ...(second === record.second ? {} : { secondAt: now }),
        third,
        ...(third === record.third ? {} : { thirdAt: now }),
        leaderDistance: Math.round((leader?.distance ?? 0) * 10) / 10,
    });
    if (clock >= Number(rehearsal["TAKE_STORM"] ?? stormSeconds)) {
        const first = seen.sort((a, b) => b.points - a.points)[0];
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
        start: defineCommand({}, { refusals: ["already-started", "not-the-maker", "searching"] }),
        drivers: defineCommand({ isOn: boolean() }, { refusals: ["already-started", "not-the-maker"] }),
    },
    systems: [
        defineSystem({ name: "run", phase: Phase.Rules, answers: ["start", "drivers"], run: runRound }),
    ],
}));
