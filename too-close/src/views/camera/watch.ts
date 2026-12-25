import { readGameSeconds, type World } from "@spawnite/engine/core";
import { isInLobby } from "../../round/entry";
import { findRound, isFilling, isRoyale, Line, readMyStanding, readRound, RoundPhase, StandingTrait, standings } from "../../round/roundRecord";
import { drawnCars } from "../../car/car";
import { readWatchable } from "../../royale/page";
import { hasAllTrucks } from "../load/matchTrucks";
import { shown } from "../scene";
import { isBuildingMany } from "../storm/storms";
import { makeMoments, Moment, readCover, isLeaving, isUnderWords, stepMoments, turnWatched, type Now } from "./moment";

//  What the picture shows now, read from the world once a picture (moment.ts decides it): the camera, the dust and every
//  word of who is out take it from here.

let state = makeMoments();
let stateOf: World | undefined;
let watchable: readonly number[] = [];
const names = new Map<number, string>();
let told: Now = { isLined: true, isWarm: false, isOver: false, isMatch: false, isOut: false, hasPack: true, watchable, hasWatched: false, hasOwn: false };

function readNow(world: World): Now {
    const round = readRound(findRound(world));
    if (!round) return told;
    const isMatch = isRoyale(round);
    const mine = readMyStanding(world);
    const isOut = isMatch && !!mine?.isOut;
    if (isOut || state.watched >= 0) {
        const trucks = world.query(standings).map((entity) => entity.get(StandingTrait)!);
        names.clear();
        for (const { seat, name } of trucks) names.set(seat, name);
        watchable = readWatchable(round, trucks, mine?.seat ?? -1, readGameSeconds(world) - round.startedAt);
    }
    const drawn = isOut ? world.query(drawnCars).map((entity) => entity.get(StandingTrait)!.seat) : [];
    return {
        isLined: round.line !== Line.Off,
        isWarm: isFilling(round),
        isOver: round.phase === RoundPhase.Over,
        isMatch,
        isOut,
        //  A match's trucks are dealt in the step that starts it, and come in the next few.
        hasPack: !isMatch || round.line !== Line.Off || (round.leg >= 0 && (round.phase !== RoundPhase.Ready || (hasAllTrucks(world) && !isBuildingMany()))),
        watchable,
        hasWatched: drawn.includes(state.watched),
        hasOwn: drawn.includes(mine?.seat ?? -1),
    };
}

/** Once a picture, before the cars are read. Whether the picture stands still for it. */
export function stepWatch(world: World, seconds: number) {
    if (world !== stateOf) {
        stateOf = world;
        state = makeMoments();
    }
    told = readNow(world);
    stepMoments(state, told, seconds);
    //  From the end on nobody is watched: the board is mine, whoever I was with.
    shown.watched = told.isOver && told.isMatch ? -1 : state.watched;
    shown.isBesideMenu = isInLobby(world);
    return state.isHeld;
}

/** The seat the camera is on, or -1 at my own truck. */
export const readSeat = () => (state.moment === Moment.Winner || state.moment === Moment.Board ? shown.winner : state.watched);
export const readMoment = () => state.moment;
/** The picture is still of what the room has left, the first with the dust closed over it too. */
export const readIsHeld = () => state.isHeld;
export const readCuts = () => state.cuts;
export const readDust = () => ({ cover: readCover(state.dust), isLeaving: isLeaving(state.dust), isUnder: isUnderWords(state) });

/** What the words say: where the camera is, and on whom. */
export function readWatching(): { moment: Moment; seat: number; name: string } {
    const seat = readSeat();
    return { moment: state.moment, seat, name: seat < 0 ? "" : (shown.cars.find((car) => car.seat === seat)?.name ?? names.get(seat) ?? "") };
}

/** The next one to watch, or the one before, at once. */
export const turnWatching = (by: 1 | -1) => turnWatched(state, by, watchable);

