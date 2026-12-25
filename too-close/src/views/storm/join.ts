import { readJoin, readStorm, makeStormMoment } from "../../storm/path";
import { drawing } from "../level";
import { shown } from "../scene";
import { across } from "./across";

//  How two storms become one, for the eye alone: they lean for each other, the one that joins goes round the other's foot,
//  their trunks wind up into one rope with cloud drawn across between them, and what they are swells up from the ground.
//  All of it follows from the storm's clock and the clock they join at. Where a storm pays and pulls is the rule's (path.ts).

/** What a joining does to one storm, as the sky's program takes it. */
export interface Joint {
    /** From its foot to the middle between the two, xz, metres to each side of that at which their trunks wind, and which side is its. */
    bend: [x: number, z: number, wide: number, angle: number];
    /** How far its trunk goes over to that, 0 to 1; radians that they are wound by up to 100 m; how far it leans and sways as the other; and how far it has drawn back inside it. */
    wrap: [bend: number, wound: number, alike: number, gone: number];
    /** How far the ring of dust has run out, 0 to 1; seconds that the other's streaks are ahead; how much cloud is drawn across; and how much more dust it tears up. */
    late: [ring: number, ahead: number, ropes: number, dust: number];
}
const makeJoint = (): Joint => ({ bend: [0, 0, 0, 0], wrap: [0, 0, 0, 0], late: [0, 0, 0, 0] });

const smooth = (from: number, to: number, value: number) => {
    const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
    return share * share * (3 - 2 * share);
};

/** Seconds from the join: when they begin to lean, when both stand on one middle, and when nothing is left of the one that went. */
const leansFrom = -2.8;
export const isOneAt = 1.5;
export const isGoneAt = 2.8;
/** And when they meet: their trunks fill one place and still go at each other fast. All that the blow throws goes out from here,
 *  and the join's sound, which starts with the join, is at its loudest (0.69 s into confluence.ogg). */
export const meetsAt = 0.7;
/** When the last of the dust that they threw up has settled. */
const settlesAt = 4.6;
/** From when the two are drawn as one cloud, well before their walls touch. */
const drawnAsOneFrom = -1.2;
/** Metres a second that the two feet come together at, and radians a second that they turn about each other, as they join. */
export interface Pace { comes: number; turns: number }
const plainPace: Pace = { comes: 44, turns: 0 };
/** Radians a second that the one that joins goes round the other by the end. */
const turns = 0.6;
/** Metres apart from which the trunks go over to each other. By the distance and not by the clock, or they would snap together. */
const bendsWithin = 70;
/** Metres apart from which the one that joins comes to lean as the other: each leans the way it goes, so their tops would pass through each other. */
const leansWithin = 150;
/** Metres to each side that the trunks wind at. */
const winds = 15;

/** Where the foot of the one that joins is from the other's, for the eye. `far` metres and `angle` are where it was as they joined. */
export function readFoot(since: number, far: number, angle: number, pace: Pace = plainPace) {
    if (since <= 0) return { far, angle };
    //  It comes in as fast as it came and slows evenly till it stands in the other. One that came slowly is helped on its way.
    const comes = Math.max(pace.comes, 1);
    const takes = Math.min(isOneAt, (2 * far) / comes);
    const s = Math.min(1, since / takes);
    const own = comes * takes * (s - s * s * s + (s * s * s * s) / 2);
    const helped = (far - (comes * takes) / 2) * s * s * s * (10 - 15 * s + 6 * s * s);
    const settles = 0.5 * (1 - Math.exp(-since / 0.5));
    return { far: s < 1 ? Math.max(0, far - own - helped) : 0, angle: angle + pace.turns * settles + turns * (since - settles) };
}
/** How far it has come to lean and sway as the other does, 0 to 1. */
export const readAlike = (since: number) => smooth(-0.4, isOneAt - 0.2, since);
/** How many times wider it is by a join, 0 to 1: as much while the two close in as keeps the whole of them from growing thin, and
 *  slowly on from there. */
export const readSwell = (since: number) => 0.72 * smooth(0.3, 2.1, since) + 0.28 * smooth(isOneAt, isOneAt + 3, since);
/** How far the one that joined has drawn back inside the other, 0 to 1. */
export const readGone = (since: number) => smooth(isOneAt, isGoneAt, since);

/** How far the ring of dust has run out, 0 to 1: thrown by the blow, fast at first, and it dies away. */
export const readRun = (since: number) => 1 - (1 - Math.min(1, Math.max(0, (since - meetsAt) / 2.6))) ** 2;

/** Writes what a join does to the two of them: `far` and `angle` are from the other's foot to its own. */
export function readJoint(since: number, far: number, angle: number, joins: Joint, other: Joint) {
    const near = Math.max(0, 1 - far / bendsWithin);
    const bent = near * near * smooth(leansFrom, leansFrom + 1, since);
    const wide = winds * (1 - Math.exp(-far / (2 * winds)));
    const wound = -1.2 * smooth(-1.5, 1.5, since);
    const [x, z] = [(Math.cos(angle) * far) / 2, (Math.sin(angle) * far) / 2];
    const ropes = 0.75 * smooth(-2, -0.6, since) * (1 - smooth(-0.3, 0.9, since));
    for (const [joint, side] of [[joins, -1], [other, 1]] as const) {
        joint.bend = [x * side, z * side, wide, angle + (side > 0 ? Math.PI : 0)];
        joint.wrap = [bent, wound, 0, 0];
        joint.late[2] = ropes;
        joint.late[3] = smooth(-1, 0.6, since) * (1 - smooth(2, 4.5, since));
    }
    other.late[0] = readRun(since);
    [joins.wrap[2], joins.wrap[3]] = [readAlike(since), readGone(since)];
}

/** Seconds that a storm's lean looks ahead on its path (path.ts): from so long before it joins it would lean for where the round puts it after. */
const looksAhead = 1.5;

/** Those that this picture draws as one cloud: the one that goes, and the one it goes into. */
export const pairs: { own: number; into: number }[] = [];
/** Those a phone draws no more: from when both stand on one middle, as wide and as bent, the one that stays is all there is to see. */
export const taken = new Set<number>();
/** What the joins of this picture do, by the storm's number, and the growth of each. */
export const joints: Joint[] = [];
const [mine, its] = [makeStormMoment(), makeStormMoment()];
/** In development a join can be set by hand: `window.joinDev`. */
interface ByHand { since: number; x: number; z: number }

/** How far the one that joins has come to lean as the other, 0 to 1. */
export const readLeans = (since: number, far: number) => {
    const near = Math.max(0, 1 - far / leansWithin);
    return near * near * smooth(leansFrom, leansFrom + 1.2, since);
};

/** How the two came together in the last moment before they joined. */
export function readPace(plan: Parameters<typeof readStorm>[0], own: number, into: number): Pace {
    const at = readJoin(plan, own) - 0.25;
    readStorm(plan, own, at, mine);
    readStorm(plan, into, at, its);
    const [x, z, vx, vz] = [mine.x - its.x, mine.z - its.z, mine.vx - its.vx, mine.vz - its.vz];
    const squared = Math.max(1, x * x + z * z);
    return { comes: -(x * vx + z * vz) / Math.sqrt(squared), turns: (x * vz - z * vx) / squared };
}

/** Once a picture. It moves the ones that join (`put`), and writes how grown each is into `growth`. */
export function stepJoin(growth: number[], put: (own: number, x: number, z: number, into: number, alike: number, lean: { x: number; z: number; share: number }) => void) {
    const { plan, stormClock, news, storms } = shown;
    const byHand = import.meta.env?.DEV ? (globalThis as { joinDev?: ByHand }).joinDev : undefined;
    const rows = byHand ? [{ into: -1 }, { into: 0 }] : shown.isMatch ? plan.storms : [];
    across.much.value = 0;
    pairs.length = 0;
    taken.clear();
    let isTold = false;
    for (let own = 0; own < Math.max(news.storms.length, plan.storms.length); own++) [joints[own], growth[own]] = [makeJoint(), 0];
    for (const [own, { into }] of rows.entries()) {
        const [joins, other, at] = [joints[own], joints[into], storms[into]];
        if (!joins || !other) continue;
        const joinsAt = byHand ? 0 : readJoin(plan, own);
        const since = byHand ? byHand.since : stormClock - joinsAt;
        if (since < leansFrom || !Number.isFinite(since)) continue;
        growth[into]! += readSwell(since);
        const isTaken = drawing.isBare && since >= isOneAt;
        if (isTaken) taken.add(own);
        if (since >= settlesAt || !at || !storms[own]) continue;
        let pace: Pace | undefined;
        let [x, z] = byHand ? [byHand.x, byHand.z] : [storms[own]!.x - at.x, storms[own]!.z - at.z];
        if (!byHand && since > 0) {
            pace = readPace(plan, own, into);
            readStorm(plan, own, joinsAt, mine);
            readStorm(plan, into, joinsAt, its);
            [x, z] = [mine.x - its.x, mine.z - its.z];
        }
        const foot = readFoot(since, Math.hypot(x, z), Math.atan2(z, x), pace);
        joins.late[1] = into * 7.3;
        if (since >= drawnAsOneFrom && since < isGoneAt && !isTaken) pairs.push({ own, into });
        readJoint(since, foot.far, foot.angle, joins, other);
        const [toX, toZ] = [(Math.cos(foot.angle) * foot.far) / 2, (Math.sin(foot.angle) * foot.far) / 2];
        //  Two pairs can join at once, and what flies follows one: the pair that my own storm is of.
        const isMine = own === shown.on || into === shown.on;
        if (isMine || !isTold) {
            across.pair.value.set(at.x + toX, at.z + toZ, toX, toZ);
            across.much.value = smooth(-2, -0.4, since) * (1 - smooth(1.2, isOneAt, since));
            isTold = isMine;
        }
        if ((since > 0 || !byHand) && since < isGoneAt && !isTaken) {
            const leans = byHand || since <= -looksAhead ? storms[own]! : (readStorm(plan, own, joinsAt - looksAhead, mine), mine);
            put(own, at.x + Math.cos(foot.angle) * foot.far, at.z + Math.sin(foot.angle) * foot.far, into, readAlike(since), { x: leans.leanX, z: leans.leanZ, share: readLeans(since, foot.far) });
        }
    }
}
