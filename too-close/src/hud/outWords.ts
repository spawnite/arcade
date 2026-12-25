import type { After } from "../round/roundRecord";
import { ordinal } from "./matchWords";
import { readNext, says, type Says } from "./says";

//  The words of who is out, and of what the two buttons there do, pure.

/** What the words need of the ways on (round/ways.ts). */
interface Ways {
    after: `${After}`;
    /** Friends who still drive or have not pressed, by name, */
    waitsFor: readonly string[];
    /** and how many of them drive. */
    driving: number;
    /** Who pressed already, me among them. */
    pressed: readonly string[];
    /** My press starts the next match. */
    isHost: boolean;
    /** The host, once they are back in the lobby and everybody meets there: no press here starts a match. */
    inLobby?: string | null;
    /** The next match is played here, by whoever is here, and not looked for. */
    isPrivate: boolean;
    /** The seconds that are told, 0 while none are. */
    seconds?: number;
}

/** Seconds that the storm has my truck before the card comes: it is seen, and not read past. Under `takenFor` (views/camera/moment.ts). */
export const seenFor = 2;
/** Seconds the large card stands before it goes up under the clock. */
export const stands = 3;

/** The names where the button has room for them, else how many, each with its verb. */
function tell(names: readonly string[], many: string) {
    const list = names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
    if (names.length === 1 || (names.length === 2 && list.length <= 18)) return { who: list, are: names.length > 1 ? "are" : "is" };
    return { who: many, are: "are" };
}

/** Where I ended: among all, and at my own tornado. */
export interface Ended {
    overall: number;
    trucks: number;
    place: number;
    goOn: number;
}
/** The round after which I went out, from 0, of how many. */
interface At {
    round: number;
    rounds: number;
}

/** Nothing of a place for one who came too late for the match. */
export const readOutHead = (ended?: Ended): Says => (ended ? says.out(ordinal(ended.overall), ended.trucks) : { big: "Next match", small: "" });
/** The same once the card is small: a line of its own, with nothing beside it that explains it. */
export const readOutLine = (ended?: Ended) => (ended ? says.outLine(ordinal(ended.overall), ended.trucks) : "You drive in the next match");
export const readReason = (ended: Ended | undefined, { round, rounds }: At) => (ended ? says.outWhy(ordinal(ended.place), ended.goOn, readNext(round, rounds)) : "This one is under way. You drive in the next.");

/** By a place: the first three have one each. */
export const metals = ["", "gold", "silver", "bronze"] as const;

/** The final's list, the winner first, my own row marked. Who went out before it stands under it, with the place among all who
 *  began and no points: those were another round's. */
export function readEndRows(board: readonly { seat: number; name: string; paint: number; points: number }[], mine: { seat: number; name: string; paint: number; place: number }) {
    const rows = board.map(({ seat, name, paint, points }, index) => ({ seat, place: index + 1, name, paint, points: Math.floor(points), isMine: seat === mine.seat }));
    return rows.some(({ isMine }) => isMine) || mine.place <= 0 ? rows : [...rows, { seat: mine.seat, place: mine.place, name: mine.name, paint: mine.paint, points: -1, isMine: true }];
}

/** The large button, nothing where a press would change nothing, and the line under its word. */
export function readAgain({ after, waitsFor, driving, pressed, isHost, inLobby = null, isPrivate, seconds = 0 }: Ways): { button: string; says: string; isOn: boolean } {
    if (after === "asking" || after === "searching") return { button: "Cancel", says: "Finding players", isOn: false };
    if (after === "found") return { button: "", says: "Starting", isOn: false };
    const isWaiting = waitsFor.length > 0;
    const out = tell(waitsFor, `all ${waitsFor.length} friends`);
    //  The room sends whoever pressed Lobby at once, and whom I leave behind drives on: nothing to wait for or to take back.
    if (after === "home") return { button: "", says: "Going to the lobby", isOn: false };
    if (isPrivate && inLobby) return { button: "", says: `${inLobby} is in the lobby`, isOn: false };
    const isOn = after === "waits";
    const ready = tell(pressed, `${pressed.length} friends`);
    //  Once somebody pressed, a guest is asked: whoever says nothing then sends everybody to the lobby. No line tells them to do nothing.
    if (isPrivate && !isHost && !isOn) return { button: "Ready for next match", says: pressed.length > 0 ? `${ready.who} ${ready.are} waiting` : "Starts when all are ready", isOn };
    //  Among strangers a friend who says nothing holds me up only so long.
    if (isOn && !isPrivate && isWaiting && driving === 0 && seconds > 0) return { button: "You're ready", says: `Without ${out.who} in ${seconds}`, isOn };
    if (isOn) return { button: "You're ready", says: driving > 0 ? `Waiting for ${driving} friend${driving > 1 ? "s" : ""} still driving` : isWaiting ? `Waiting for ${out.who}` : "Starting", isOn };
    if (after === "failed") return { button: "Play again", says: "No match was found. Try again", isOn };
    if (after === "refused") return { button: "Play again", says: "The lobby did not open", isOn };
    if (isPrivate && isWaiting) return { button: "Play again", says: `Once ${out.who} ${out.are} out`, isOn };
    return { button: "Play again", says: pressed.length > 0 ? `${ready.who} ${ready.are} ready` : isPrivate ? "Starts the next match" : "Finds a new match", isOn };
}
