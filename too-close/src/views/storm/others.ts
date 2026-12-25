import { RoundPhase } from "../../round/roundRecord";
import { shown } from "../scene";
import { stepJoin, taken } from "./join";
import { readStormColor } from "./ring";
import { scanUniforms } from "./scan";
import { canBeMany, storms, type DrawnStorm } from "./storms";

/** How much of a storm's dust is in its leader's paint while there are two, near by and far off: near by the light of the
 *  reading lies on it as well (scan.ts), and far off the paint alone says whose it is. */
const paintNear = 0.3;
const paintFar = 0.85;
/** The same near by while the reading runs up my own storm: its light has to stand out from the dust it lies on. */
export const underReading = { share: 0.08 };
if (import.meta.env?.DEV && typeof window !== "undefined") Object.assign(window, { underReadingDev: underReading });
const [nearWithin, farFrom] = [90, 260];

const kept: DrawnStorm[] = [];
const places = new Map<number, { x: number; z: number; into: number; alike: number; lean: { x: number; z: number; share: number } }>();

/** Colors a storm's dust as its line (ring.ts), by whoever is closest to it. With one storm left there is nobody to tell
 *  apart, and it is as ever. */
function stepDust(dust: DrawnStorm["dust"], storm: number, isMany: boolean) {
    const { x, z } = shown.news.storms[storm]!;
    const leader = shown.phase === RoundPhase.Storm && isMany ? shown.closests[storm] : undefined;
    const { mine } = shown;
    const away = mine ? Math.hypot(x - mine.position.x, z - mine.position.z) : farFrom;
    const share = Math.max(0, Math.min(1, (away - nearWithin) / (farFrom - nearWithin)));
    const read = storm === shown.on ? Math.min(1, scanUniforms.strength.value) : 0;
    const near = paintNear + (underReading.share - paintNear) * read;
    const goal = leader ? near + (paintFar - near) * share : 0;
    if (leader) {
        const { r, g, b } = readStormColor(storm);
        [dust[0], dust[1], dust[2]] = [r, g, b];
    }
    dust[3] += (goal - dust[3]) * (1 - Math.exp(-shown.delta * 2.5));
    if (goal === 0 && dust[3] < 0.002) dust[3] = 0;
}

/** The storms this picture draws beside the round's first: each that is told of, until nothing is left of it. */
export function stepOthers() {
    const { others } = storms;
    //  A lobby makes none of it: a public match is played on another page.
    if (canBeMany && ((shown.isMatch && (shown.isPublic || !shown.isLined)) || shown.news.storms.length > 1)) storms.mayCome = true;
    others.length = 0;
    const isMany = shown.news.storms.filter(({ share }) => share === 1).length > 1;
    places.clear();
    storms.growth.length = shown.plan.storms.length;
    stepJoin(storms.growth, (own, x, z, into, alike, lean) => places.set(own, { x, z, into, alike, lean }));
    for (const [own, news] of shown.news.storms.entries()) {
        //  One that joins another goes on for the eye after the rule has done with it.
        const place = places.get(own);
        const [x, z, share] = place ? [place.x, place.z, 1] : [news.x, news.z, news.share];
        if (own === 0 || share === 0 || taken.has(own)) continue;
        let { leanX, leanZ } = shown.storms[own]!;
        if (place) {
            const its = shown.storms[place.into]!;
            [leanX, leanZ] = [place.lean.x + (its.leanX - place.lean.x) * place.lean.share, place.lean.z + (its.leanZ - place.lean.z) * place.lean.share];
            storms.growth[own]! += Math.max(0, (storms.growth[place.into] ?? 0) - storms.growth[own]!) * place.alike;
        }
        const other = (kept[own] ??= { own, x, z, leanX, leanZ, grown: share, dust: [0, 0, 0, 0] });
        Object.assign(other, { x, z, leanX, leanZ, grown: share });
        others.push(other);
        stepDust(other.dust, own, isMany);
    }
    stepDust(storms.dust, 0, isMany);
}
