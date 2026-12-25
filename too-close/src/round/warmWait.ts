//  How long the waiting area of a public match lasts. Pure, so its table is tested alone.

export const warmWait = {
    /** From the first page that shows the road. */
    waitSeconds: 30,
    /** With this many people the match starts sooner. */
    fullFrom: 28,
    fullSeconds: 10,
    /** Then it waits for everybody who was sent in that time and whose page still loads: for so long, */
    loadSeconds: 12,
    /** and for so long while more than this share of them are missing, */
    manySeconds: 20,
    manyShare: 0.25,
    /** but never past this, from the first page that showed the road. */
    mostSeconds: 60,
    /** A second for the dust over the way to the start places, and then 3, 2, 1. */
    countSeconds: 4,
};

/** Game seconds, 0 for not yet. */
export interface Wait {
    /** The first person came. */
    cameAt: number;
    /** The first page showed the road. */
    shownAt: number;
    /** The time to come in is up. */
    endsAt: number;
    /** Enough people were here. */
    fullAt: number;
    /** That time is up, and it waits for so many pages. */
    missing: number;
}

export const noWait: Wait = { cameAt: 0, shownAt: 0, endsAt: 0, fullAt: 0, missing: 0 };

/** A person here. */
export interface Comer {
    /** Was sent before the time was up and has not closed the page, so the match waits for the page to show the road. */
    isAwaited: boolean;
    isShown: boolean;
}

/** Whom a match waits for. */
export interface Sent {
    /** Everybody the platform sent, or who came, before the time was up. */
    known: readonly string[];
    /** Those of them who were here once: who is gone since closed the page. */
    came: readonly string[];
}

/** One look at whom the platform sends and who is here. */
export function stepSent(was: Sent, isFilling: boolean, sent: readonly string[], here: readonly string[]): Sent {
    const add = (to: readonly string[], more: readonly string[]) => [...new Set([...to, ...more])];
    return { known: isFilling ? add(was.known, [...sent, ...here]) : was.known, came: add(was.came, here) };
}

/** How many are on the way: sent in time, not given up on, and not here yet. */
export const countOnWay = ({ known, came }: Sent, sent: readonly string[]) => known.filter((id) => sent.includes(id) && !came.includes(id)).length;

/** One look at who is here, and at how many are on the way and not here yet. */
export function stepWait(was: Wait, now: number, people: readonly Comer[], onWay = 0): { wait: Wait; isOver: boolean } {
    if (people.length === 0) return { wait: noWait, isOver: false };
    const wait: Wait = { ...was, cameAt: was.cameAt || now, missing: 0 };
    if (wait.shownAt === 0) {
        //  A room whose people never get a picture starts too.
        if (!people.some(({ isShown }) => isShown)) return { wait, isOver: now - wait.cameAt >= warmWait.mostSeconds };
        wait.shownAt = now;
        wait.endsAt = now + warmWait.waitSeconds;
    }
    if (wait.fullAt === 0 && people.length >= warmWait.fullFrom) {
        wait.fullAt = now;
        wait.endsAt = Math.min(wait.endsAt, now + warmWait.fullSeconds);
    }
    if (now < wait.endsAt) return { wait, isOver: false };
    //  Whoever comes later is welcome and not waited for, so nobody keeps the others here by coming one by one.
    const awaited = people.filter(({ isAwaited }) => isAwaited);
    const missing = onWay + awaited.filter(({ isShown }) => !isShown).length;
    const waits = missing > (onWay + awaited.length) * warmWait.manyShare ? warmWait.manySeconds : warmWait.loadSeconds;
    if (missing === 0 || now >= Math.min(wait.endsAt + waits, wait.shownAt + warmWait.mostSeconds)) return { wait, isOver: true };
    return { wait: { ...wait, missing }, isOver: false };
}
