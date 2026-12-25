import { opensAhead } from "../storm/path";
import { readHeight } from "../world/land";
import { props, visitProps } from "../world/props";
import { royale } from "./numbers";
import { readRows } from "./rules";
import { startKey, starts } from "./starts";

//  Where the trucks of a match wait for its start: all of them loosely together in the middle of the land, each turned
//  roughly to its own storm, and every way as long as the next. Pure, and the same for every match of one size.

export interface Start {
    x: number;
    z: number;
    yaw: number;
}

export const start = {
    /** The least metres between two trucks, and from a truck to a thing that stands there. */
    apart: 9,
    offProps: 3.5,
    /** The most metres by which one truck's way is longer or shorter than the middle one's. */
    evenWithin: 13,
    /** Metres ahead and behind that are kept free, this far to each side: the way off, and the camera's place. */
    ahead: 13,
    /** Kept free too where it can be: behind a truck that stays where it is, a driver loses two seconds. */
    farAhead: 22,
    behind: 9,
    beside: 3.4,
    /** The most the ground under a truck rises on a metre, whichever way the truck stands: about 4 degrees. */
    leans: 0.07,
    /** The most metres the middle of it stands off the line between two of its ends: over a road's bank it is more. */
    bends: 0.06,
    /** The most a truck is turned off its storm, radians. */
    turnedBy: 0.24,
};

const looks = 12000;

/** Where the trucks of each storm wait, by their places there: the first places are next to each other. */
export function findStarts(onAStorm = royale.onAStorm): Start[][] {
    const feet = readRows().map(({ x, z }) => ({ x, z: z + opensAhead }));
    const longest = feet.reduce((sum, { x, z }) => sum + Math.hypot(x, z), 0) / feet.length;
    let state = 77;
    const random = () => ((state = (state * 16807) % 2147483647) - 1) / 2147483646;
    const wide = Math.sqrt(feet.length * onAStorm) * 9;
    const places = Array.from({ length: looks }, () => ({ x: (random() * 2 - 1) * wide, z: (random() * 2 - 1) * wide, luck: random(), turned: (random() * 2 - 1) * start.turnedBy })).filter(({ x, z }) => isLevel(x, z) && isFree(x, z));
    //  A quarter round from the way it goes: so no two storms' trucks drive off across each other.
    const middles = feet.map(({ x, z }) => {
        const far = Math.hypot(x, z) || 1;
        const out = feet.length > 1 ? wide * 0.42 : 0;
        return { x: (-z / far) * out, z: (x / far) * out };
    });
    const taken: Start[] = [];
    const starts = feet.map((): Start[] => []);
    for (let place = 0; place < onAStorm; place++)
        for (const [storm, foot] of feet.entries()) {
            let best: Start | undefined;
            let least = Infinity;
            for (const { x, z, luck, turned } of places) {
                const uneven = Math.abs(Math.hypot(foot.x - x, foot.z - z) - longest);
                const near = Math.hypot(x - middles[storm]!.x, z - middles[storm]!.z);
                //  Nobody sees a pattern in it, and a match of a hundred still finds a place for each.
                let cost = near + luck * 9 + Math.max(0, uneven - start.evenWithin) * 40;
                if (cost >= least) continue;
                const here = { x, z, yaw: Math.atan2(x - foot.x, z - foot.z) + turned };
                for (const other of taken) {
                    const apart = Math.hypot(other.x - x, other.z - z);
                    if (apart < start.apart) cost += 1000 * (1 + start.apart - apart);
                    else if (isBefore(here, other) || isBefore(other, here)) cost += 1000;
                    else if (isBefore(here, other, start.farAhead) || isBefore(other, here, start.farAhead)) cost += 12;
                }
                if (cost >= least) continue;
                least = cost;
                best = here;
            }
            starts[storm]!.push(best!);
            taken.push(best!);
        }
    return starts;
}

/** Whether one truck stands on another's way off, or where its camera is. */
export function isBefore(one: Start, other: Start, ahead = start.ahead) {
    const [dx, dz] = [other.x - one.x, other.z - one.z];
    const [fx, fz] = [-Math.sin(one.yaw), -Math.cos(one.yaw)];
    const along = dx * fx + dz * fz;
    return along > -start.behind && along < ahead && Math.abs(dx * -fz + dz * fx) < start.beside;
}

/** Metres from the middle of a truck to its bumpers. */
const reaches = 2.3;
/** Whether a truck stands level there, whichever way it is turned: off the bank of a road and its ditch. */
export function isLevel(x: number, z: number) {
    const middle = readHeight(x, z);
    for (let turn = 0; turn < 8; turn++) {
        const [dx, dz] = [Math.cos((turn * Math.PI) / 8) * reaches, Math.sin((turn * Math.PI) / 8) * reaches];
        const [one, other] = [readHeight(x + dx, z + dz), readHeight(x - dx, z - dz)];
        if (Math.abs(one - other) > start.leans * reaches * 2 || Math.abs((one + other) / 2 - middle) > start.bends) return false;
    }
    return true;
}

function isFree(x: number, z: number) {
    let isOpen = true;
    visitProps(x, z, (index) => {
        const prop = props[index]!;
        if (Math.hypot(prop.x - x, prop.z - z) < prop.reach + start.offProps) isOpen = false;
    });
    return isOpen;
}

export const readStartKey = () => `${royale.storms[0]} ${royale.onAStorm}`;
const found = new Map<string, Start[][]>([[startKey, starts.map((storm) => storm.map(([x, z, yaw]) => ({ x: x!, z: z!, yaw: yaw! })))]]);
/** Where that truck of that storm waits. The places of the match we play are in a table: to find them takes a room longer
 *  than a step lasts, at the start of its match. */
export function readStart(storm: number, place: number): Start {
    const key = readStartKey();
    let known = found.get(key);
    if (!known) found.set(key, (known = findStarts()));
    return known[storm]![place]!;
}
