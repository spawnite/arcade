//  Which of the game's own levels this machine can hold, found once a visit,
//  on the start line and never in a round, from the card's own time for real pictures. Never
//  from the card's name, and never from how fast pictures come: the first
//  seconds of a page are slow on any machine.

/** One picture. */
export interface PaceMoment {
    /** Milliseconds since the last one. */
    took: number;
    /** Milliseconds the card worked on it, or 0 where it does not say. */
    card: number;
    /** The share of its full sharpness it was drawn at, 1 for all. */
    sharp: number;
    /** Whether the page was looked at. */
    isSeen: boolean;
}

/** Card milliseconds a level may take before the first round. Beside the
 *  funnel it takes about a third more, and 60 a second leave 16.7. */
export const holds = 10;
/** The next level up takes about a third more than the one below it. */
export const climbs = holds / 1.35;
/** Pictures left out after a change, then timed, and how often in a row a
 *  level must come out too dear before it goes. */
const skipped = 8;
const timed = 12;
const sure = 3;
/** Under this share of the stretch before, the times are still falling: the
 *  page is not done starting, and nothing is too dear yet. */
const falling = 0.93;

/** The rung to try next, or the same one to stay. `came` is the way of the
 *  last change: having come down it does not go up again. */
export function pickRung(rung: number, cost: number, came: number, top: number) {
    if (cost > holds) return Math.max(0, rung - 1);
    if (cost < climbs && came >= 0) return Math.min(top, rung + 1);
    return rung;
}

export function createPace(start: number, top = 3) {
    let rung = start;
    let isSettled = false;
    let left = skipped;
    let came = 0;
    let dear = 0;
    let before = 0;
    const costs: number[] = [];
    const go = (to: number) => {
        came = Math.sign(to - rung);
        rung = to;
        left = skipped;
        dear = before = 0;
    };
    return {
        get rung() {
            return rung;
        },
        /** Whether it is done for this visit. */
        get isSettled() {
            return isSettled;
        },
        /** A round is on: whatever stands now stays, and what was timed is let go. */
        rest() {
            left = skipped;
            dear = before = costs.length = 0;
        },
        step({ took, card, sharp, isSeen }: PaceMoment) {
            if (isSettled) return;
            //  Away, or stuck on something else: what was timed so far is let go.
            if (!isSeen || took > 250) {
                left = skipped;
                costs.length = 0;
                return;
            }
            if (!(card > 0)) return;
            if (left > 0) return void left--;
            costs.push(card / (sharp * sharp));
            if (costs.length < timed) return;
            //  What else the card does in between only ever adds to a time,
            //  so the quicker ones tell the truth.
            const cost = costs.sort((a, b) => a - b)[timed >> 2] ?? 0;
            costs.length = 0;
            const next = pickRung(rung, cost, came, top);
            const isFalling = cost < before * falling;
            before = cost;
            if (next < rung) {
                dear = isFalling ? 1 : dear + 1;
                if (dear < sure) return;
            }
            if (next === rung) isSettled = true;
            else go(next);
        },
    };
}

/** Milliseconds a picture took over a round for the next to be drawn leaner: a phone
 *  held to 30 a second that has room to spare takes 33.3. */
const late = 36.5;
/** Pictures timed together, how many are let go after a change, and how often in a row
 *  they must come late. Past `lost` they need not come twice: a screen that turns 60 times a
 *  second shows a picture a little late after 50. Past `far` it goes down two. */
const stretch = 45;
const settling = 20;
const lost = 48;
const far = 60;
/** Milliseconds of the page's own work past which fewer dots do not help. */
const worked = 27;

/** How sharp a phone's picture is drawn, as a step of `most` (0 the sharpest). It goes down
 *  while pictures keep coming late, in a round too, and never up again in a visit: a phone
 *  that grew hot stays hot. Two steps that bring nothing are taken back. */
export function createSharp(start: number, most: number) {
    let step = Math.min(start, most);
    let left = settling;
    let sum = 0;
    let work = 0;
    let count = 0;
    let slow = 0;
    let isWork = false;
    let isDone = false;
    /** The time before the last change, and where it stood before what brought nothing. */
    let before = 0;
    let idle = 0;
    let home = step;
    const restart = (skip = 0) => {
        left = skip;
        sum = work = count = 0;
    };
    return {
        get step() {
            return step;
        },
        /** Whether fewer dots have nothing (left) to give. */
        get isSpent() {
            return isDone || isWork || step >= most;
        },
        /** `took` and `busy` are the milliseconds since the last picture and of the page's own work. */
        next(took: number, busy: number, isSeen: boolean) {
            if (isDone || (step >= most && !before)) return;
            if (!isSeen || took > 250) return restart(settling);
            if (left > 0) return void left--;
            sum += took;
            work += busy;
            if (++count < stretch) return;
            const mean = sum / count;
            isWork = work / count > worked;
            restart();
            if (before) {
                idle = mean > before * 0.95 ? idle + 1 : 0;
                if (!idle) home = step;
                before = 0;
                if (idle > 1 && mean > late) {
                    step = home;
                    isDone = true;
                    return;
                }
            }
            slow = mean > late && !isWork && step < most ? slow + 1 : 0;
            if (!slow || (slow < 2 && mean <= lost)) return;
            before = mean;
            slow = 0;
            step = Math.min(most, step + (mean > far ? 2 : 1));
            restart(settling);
        },
    };
}

/** Pictures of a round that say something of it. */
const enough = 240;

/** Whether a phone's next round is drawn leaner: it could not keep 30 a second
 *  in the last one. It is found in a round and changes only between two. */
export function createLean(isLean: boolean) {
    let sum = 0;
    let count = 0;
    return {
        get isLean() {
            return isLean;
        },
        step(took: number, isRound: boolean, isSeen: boolean) {
            if (isRound) {
                //  Away, or stuck on something else, is not the picture's doing.
                if (!isSeen || took > 250) return;
                sum += took;
                count++;
                return;
            }
            if (count >= enough && sum / count > late) isLean = true;
            sum = count = 0;
        },
    };
}

/** Milliseconds a picture may take on a computer, by rung, before a lower one is worth its looks:
 *  under 46 a second in the middle, under 38 on Low, whose next is the plainest. */
const slack = [Infinity, 26, 21.4, 21.4] as const;
/** Milliseconds of a storm timed together, and how many of these must be late in one round. */
const spell = 5000;
const spells = 3;
/** The share of a spell's pictures, the slowest, that are hitches and not its pace. */
const hitches = 0.05;
/** What a browser that saves the battery, or a screen of 30 turns, gives: even, and no fault of the picture's. */
const isHeldTo30 = (mean: number, quick: number) => Math.abs(mean - 1000 / 30) < 1 && quick < 0.05;

/** What one picture of a computer is judged by. */
export interface SlowMoment {
    /** Whether the storm runs, and whether everybody waits for the next one. */
    isStorm: boolean;
    isWait: boolean;
    isSeen: boolean;
    /** Pictures a second the player set as the most, or null. */
    cap: number | null;
}

/** The rung a computer draws at: one lower after a round whose pictures came late, from the wait before
 *  the next one on. It needs no clock of the card's, which many do not have.
 *  ponytail: it never goes up again by itself, the player's own setting does. Try a rung higher after a week if players ask. */
export function createSlow(start: number) {
    let rung = start;
    let held = start;
    let sum = 0;
    let late = 0;
    const tooks: number[] = [];
    const restart = () => {
        sum = tooks.length = 0;
    };
    return {
        get rung() {
            return rung;
        },
        /** The rung for the next visit. It is known in the round itself: many leave before its end. */
        get held() {
            return held;
        },
        step(took: number, { isStorm, isWait, isSeen, cap }: SlowMoment) {
            if (isWait) rung = held;
            if (!isStorm) late = 0;
            if (!isStorm || !isSeen) return restart();
            //  Stuck on something else is not the picture's doing.
            if (took > 250) return;
            sum += took;
            tooks.push(took);
            if (sum < spell) return;
            const told = tooks.sort((a, b) => a - b).slice(0, Math.ceil(tooks.length * (1 - hitches)));
            const mean = told.reduce((all, each) => all + each, 0) / told.length;
            const most = Math.max(slack[rung] ?? Infinity, cap ? 1250 / cap : 0);
            if (mean > most && !isHeldTo30(mean, told.filter((each) => each < 25).length / told.length)) late++;
            restart();
            if (late >= spells) held = Math.max(0, rung - 1);
        },
    };
}
