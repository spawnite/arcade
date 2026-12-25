import { readLit } from "../../royale/fire";
import { readJoin } from "../../storm/path";
import { readHeight } from "../../world/land";
import type { createDebris } from "../land/debris";
import { shown } from "../scene";
import { meetsAt } from "../storm/join";
import { canBeMany } from "../storm/storms";
import { stormUniforms } from "../storm/atmosphere";
import { puff, spark } from "./particles";

//  Two storms that meet hit each other: the ground between them bursts out to the sides, and the last two strike fire.

/** Metres from the eye past which nobody would see it. */
const seenWithin = 320;
/** How many sparks the last blow strikes, and the seconds they come in: most of them at once. */
const [struck, strikes] = [320, 0.42];
let was = -Infinity;
/** When the last two met, by the storm's clock, and how many of its sparks have flown. */
let [litAt, flown] = [Infinity, 0];

const any = (much: number) => (Math.random() - 0.5) * 2 * much;

/** Once a picture, before what the foot tears up is sent. */
export function stepMeeting(debris: ReturnType<typeof createDebris>) {
    const { plan, stormClock, storms, isMatch } = shown;
    const before = was;
    was = stormClock;
    //  A page that comes in later, or a clock that is set, has missed it.
    if (!isMatch || !canBeMany || stormClock <= before || stormClock - before > 0.25) {
        litAt = Infinity;
        return;
    }
    for (const [own, { into }] of plan.storms.entries()) {
        if (into < 0) continue;
        const at = readJoin(plan, own) + meetsAt;
        const [one, other] = [storms[into], storms[own]];
        if (!(before < at && at <= stormClock) || !one || !other) continue;
        const { x, z } = one;
        const eye = stormUniforms.eye.value;
        if (Math.hypot(eye.x - x, eye.z - z) > seenWithin) continue;
        burst(debris, x, z, one.vx, one.vz, Math.atan2(other.z - z, other.x - x), Math.atan2(eye.z - z, eye.x - x));
        if (at >= readLit(plan)) [litAt, flown] = [at, 0];
    }
    if (stormClock < litAt) return;
    const goal = struck * (1 - (1 - Math.min(1, (stormClock - litAt) / strikes)) ** 2);
    const last = storms[plan.storms.findIndex(({ into }) => into < 0)];
    if (last) for (; flown < goal; flown++) strike(last);
    if (flown >= struck) litAt = Infinity;
}

/** `line` is the way they came at each other, `toEye` the way to who looks. */
function burst(debris: ReturnType<typeof createDebris>, x: number, z: number, vx: number, vz: number, line: number, toEye: number) {
    //  What is caught between two that meet goes out to both sides of their line, in a few gouts and no even ring.
    const gouts = Array.from({ length: 7 }, (_, at) => line + (at % 2 ? 1 : -1) * (Math.PI / 2) + any(1.25));
    const pick = () => gouts[Math.floor(Math.random() * gouts.length)]! + any(0.2);
    for (let each = 0; each < 130; each++) {
        const angle = pick();
        //  None toward who looks: it would hang before the fire.
        if (Math.cos(angle - toEye) > 0.55) continue;
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        const out = 12 + Math.random() * 5;
        const pace = 16 + Math.random() ** 2 * 44;
        const [px, pz] = [x + c * out + any(1.5), z + s * out + any(1.5)];
        puff(px, readHeight(px, pz) + 0.4 + Math.random() * 1.2, pz, vx + c * pace, 1 + Math.random() * 6, vz + s * pace, 0.7 + Math.random() * 0.9, 2.5 + Math.random() * 3.5, 0.42, 0, 0.3 + Math.random() * 0.14);
    }
    for (let each = 0; each < 150; each++) {
        const angle = pick();
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        const out = 9 + Math.random() * 6;
        const pace = 12 + Math.random() * 26;
        const [px, pz] = [x + c * out, z + s * out];
        const size = 0.25 + Math.random() ** 2 * 0.95;
        const shade = 0.5 + Math.random() * 0.7;
        debris.tear(px, readHeight(px, pz) + 0.3, pz, vx + c * pace, 6 + Math.random() * 19, vz + s * pace, size, size * (0.45 + Math.random() * 0.4), size * (0.8 + Math.random() * 0.7), 0.085 * shade, 0.056 * shade, 0.034 * shade, false);
    }
}

/** A spark out of the foot, on the side that is seen: they are drawn over the storm. */
function strike({ x, z, vx, vz }: { x: number; z: number; vx: number; vz: number }) {
    const eye = stormUniforms.eye.value;
    const angle = Math.atan2(eye.z - z, eye.x - x) + any(1.5) * Math.random();
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const out = 6 + Math.random() * 6;
    const [px, pz] = [x + c * out, z + s * out];
    const goes = angle + any(1.7);
    const pace = 2 + Math.random() ** 2 * 34;
    const [sx, sy, sz] = [vx + Math.cos(goes) * pace, 2 + Math.random() ** 1.7 * 42, vz + Math.sin(goes) * pace];
    //  Each has been on its way for a moment of its own, or the first of them would stand in a row.
    const gone = Math.random() ** 1.5 * 0.2;
    const heat = 0.65 + Math.random() ** 2 * 1.1;
    spark(px + sx * gone, readHeight(px, pz) + Math.random() * 3 + sy * gone, pz + sz * gone, sx, sy, sz, 0.35 + Math.random() ** 2 * 2, 0.4 + Math.random() ** 3 * 3.6, 4.6 * heat, 1.15 * heat * heat, 0.05 * heat);
}
