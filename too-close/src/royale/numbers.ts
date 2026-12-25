//  The match of four storms that become one: every number of it, here alone. Trucks, rounds and seconds follow from
//  these, so another size of match is another table. A match of more than 300 s with its board wants a longer path too
//  (storm/path.ts, pathSeconds): the storm stands still at its end.

/** A recording or a bench names another size for its room. */
const named = Number((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env["TAKE_ON_A_STORM"] ?? 0);

export const royale = {
    /** The storms of each round: every storm joins its neighbor, so each number is half of the one before. */
    storms: [4, 2, 1] as readonly number[],
    /** Trucks that start at each storm, the one number for the size of a match: 8 make 32, 16 make 64, 25 make 100. Past 16
     *  there are more of them than paints, and two at one storm look alike. */
    onAStorm: named || 8,
    /** Which storms pay a truck: its "own", the one it was given at the start and what that becomes, or "any" it is at.
     *  By their own, the best of each storm go on. By any, all trucks are one list. */
    pays: "own" as "own" | "any",
    /** The part of the trucks that goes on. */
    goOn: 0.5,
    /** Metres from every storm past which a truck that goes on is set back beside one, this long before a round. */
    farthest: 200,
    setsBack: 3,
    /** Seconds the storms stand where they are at the start, and pay nobody, while the trucks drive out to them: the first
     *  is there after 10.6 s and the last after 12.2 (tools/drive.ts). */
    rests: 11,
    /** Seconds before a cut that the joining of the storms is told of. */
    toldBefore: 10,
    /** Seconds of each round, and of the cut after one. The first has the drive out to the storms in it. */
    roundSeconds: [90, 75, 90] as readonly number[],
    cutSeconds: 12,
    /** A round's last seconds, and how many times over each round's pay. */
    doubleSeconds: 15,
    lastTimes: [2, 2, 3] as readonly number[],
    /** Seconds after the final's last one that everybody still drives, with the places of that second, and sees their own
     *  (views/camera/finish.ts). Then the match is over. */
    endSeconds: 3.4,
    /** How often a second a computer driver's truck is sent, of the room's 60: a page carries every truck on between two words. */
    sendsPerSecond: 30,
    /** The storm's clock until which somebody new takes a computer driver's truck. */
    takesUntil: 60,
    /** Seconds before a cut that two storms turn for each other. */
    turnsBefore: 5,
    /** Seconds after a cut that a truck which did not go on is seen, thrown toward its storm. Then it is gone. */
    goneAfter: 3.2,
    /** Seconds after a cut that what the trucks have lost is back on them. Not before the others are gone. */
    wholeAfter: 3.5,
    /** Seconds the last person out of a private match has to see it, and to press for the next one. */
    outSeconds: 9,
    /** They are one this many seconds after the cut, at the earliest and the latest, */
    joinsWithin: [5, 12] as readonly [number, number],
    /** in one of this many ways that are looked at. */
    waysTried: 6,
    /** People start at as many storms as have this many of them each: a few all meet at one. */
    peopleAtAStorm: 4,
};

/** The most people in a room of this mode's own. A lobby has its own number. */
export const mostInRoyale = 32;
