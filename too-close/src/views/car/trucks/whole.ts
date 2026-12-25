/** Pictures running that every part must have been in, so that a shadow's shader is there too. */
const picturesRunning = 3;
/** Seconds a truck waits for its shaders at most: what was bought is shown in the end, whatever a page says of its card. */
export const waitsAtMost = 45;

/** Says which sold trucks stand whole. The page leaves a part out of the picture, without a word, for as long as its
 *  shader is being made. So a truck whose files came is drawn as nothing at first, and stands only once `isDrawn`
 *  said of every part of it that it was in the picture. */
export function makeWhole<Name, Part>(isDrawn: (part: Part) => boolean) {
    const waiting = new Map<Name, { parts: readonly Part[]; running: number; pictures: number; waited: number }>();
    const whole = new Set<Name>();
    return {
        whole: whole as ReadonlySet<Name>,
        add(name: Name, parts: readonly Part[]) {
            waiting.set(name, { parts, running: 0, pictures: 0, waited: 0 });
        },
        /** Whether the page has begun on its shaders. */
        isUnderway: (name: Name) => whole.has(name) || (waiting.get(name)?.pictures ?? 0) > 0,
        /** Once a picture, with the seconds since the last: gives the trucks that still wait. */
        step(seconds: number) {
            for (const [name, one] of waiting) {
                one.running = one.parts.every(isDrawn) ? one.running + 1 : 0;
                one.waited += seconds;
                one.pictures++;
                if (one.running < picturesRunning && one.waited < waitsAtMost) continue;
                if (one.running < picturesRunning) console.error(`The page did not say in ${waitsAtMost} s that all of ${String(name)} is drawn.`);
                waiting.delete(name);
                whole.add(name);
            }
            return waiting.keys();
        },
    };
}
