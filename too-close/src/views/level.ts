import { QualityLevel } from "@spawnite/engine";
import type { CarsLevel } from "./car/carsView";

//  What the player's graphics setting changes in this game's own drawing. The
//  engine changes the rest: its passes after the picture and its resolution.

export interface Level {
    /** Steps the sky's picture walks through the funnel, and through the cloud. */
    storm: readonly [number, number];
    /** The sky picture's side, as a share of the screen's. */
    sky: number;
    /** Whether it is all drawn with its plainest shaders: no shadow of the sun's, a ground of
     *  one coat, thin tufts on it, a storm of a few looks. For a phone or a very old card. */
    isBare: boolean;
    /** Metres to which what stands on the land is drawn. */
    view: number;
    /** The most dots to a pixel of the page the sky's picture is counted from:
     *  the storm is soft, and is not drawn finer on a finer screen. */
    skyRatio: number;
    /** Whether that picture has too few steps to be laid over the screen as it is (setSoftness). */
    isCoarse: boolean;
    /** Texels of the sun's shadow, a side. */
    sunMap: number;
    /** The share of the plants that stand. */
    plants: number;
    /** The share of the way out to which trees and buildings are drawn whole
     *  and throw their shade. Past it each is its plainer shape. */
    whole: number;
    /** The share of the splinters, straw and dust of what breaks. */
    bits: number;
    /** Whether the ground by the car shows its stones, cracks and clods. */
    hasFineGround: boolean;
    /** The share of the lumps and stalks that lie on torn ground. Under all of
     *  them they throw no shade, which costs as much again. */
    clods: number;
    /** How many hanging puffs of dust one stands for, as thick as they were: each lies over the
     *  picture whole, and a phone pays for every dot of every one. */
    thick: number;
    /** Whether a car far off keeps its cabin, its shadow and its tires' lugs, and all that flies up flies (car/carsView.ts). */
    cars: CarsLevel;
}

/** What a film is drawn at: past what a card holds at 60 pictures a second. */
export const film: Level = { storm: [260, 90], sky: 0.75, skyRatio: 4, isCoarse: false, sunMap: 8192, plants: 1, whole: 8, bits: 1, hasFineGround: true, clods: 1, thick: 1, cars: "film", isBare: false, view: Infinity };
const high: Level = { storm: [60, 20], sky: 0.5, skyRatio: 1.5, isCoarse: false, sunMap: 2048, plants: 1, whole: 1, bits: 1, hasFineGround: true, clods: 1, thick: 1, cars: "whole", isBare: false, view: Infinity };
const levels: Partial<Record<QualityLevel, Level>> = {
    [QualityLevel.Minimum]: { storm: [15, 6], sky: 0.3, skyRatio: 1.25, isCoarse: true, sunMap: 1024, plants: 1, whole: 0.2, bits: 0.2, hasFineGround: false, clods: 0, thick: 1.8, cars: "bare", isBare: true, view: 620 },
    [QualityLevel.Low]: { storm: [32, 11], sky: 0.32, skyRatio: 1.25, isCoarse: true, sunMap: 1024, plants: 0.55, whole: 0.6, bits: 0.6, hasFineGround: true, clods: 0.3, thick: 1, cars: "plain", isBare: false, view: Infinity },
    [QualityLevel.Medium]: { storm: [40, 15], sky: 0.36, skyRatio: 1.25, isCoarse: false, sunMap: 1536, plants: 0.8, whole: 0.8, bits: 0.8, hasFineGround: true, clods: 1, thick: 1, cars: "whole", isBare: false, view: Infinity },
};

/** Minimum for a phone that could not keep 30 a second in its last round (pace.ts): the same
 *  shaders and the same sharp picture, with less far off, thinner grass, half the dust and a storm of fewer looks. */
export const thinned = (level: Level): Level => ({ ...level, storm: [12, 5], sky: level.sky * 0.85, view: 440, plants: 0.55, whole: 0.14, bits: 0.12, thick: 3 });

/** Low for a computer that could not keep up in its last round (pace.ts), with the programs and shapes the page
 *  has. Its next visit begins on Minimum itself. */
export const slowed = (level: Level): Level => ({ ...level, storm: [20, 8], sky: 0.26, plants: 0.3, whole: 0.25, bits: 0.25, clods: 0 });

/** Minimum with a finer storm and sky, for a phone whose player asked for it (src/hud/SmootherRow.tsx). */
export const finer = (level: Level): Level => ({ ...level, storm: [22, 9], sky: 0.45 });
/** Samples of each dot on the edge of a shape that such a phone draws. WebGPU knows one or four. */
export const smoothEdges = 4;

export const readLevel = (level: QualityLevel): Level => levels[level] ?? high;

/** What the picture is drawn with now, for what stands over it. */
export const drawing = { isBare: false };

/** The levels from the plainest to the finest. */
export const rungs = [QualityLevel.Minimum, QualityLevel.Low, QualityLevel.Medium, QualityLevel.High] as const;

/** Cards of a laptop, and the smallest of their kind: a third of a desktop's. */
const small = /Laptop|Max-Q|RTX \d0[1-5]0|RX \d[3-5]\d\d|RX \d{4}[MS]|\bA3\d0|\bA\d{3}M/;
/** Intel's graphics inside a processor, which carry the name of its cards. */
const inside = /\bArc\b(?!.*\b(A[3-7]\d0|B5\d0))/;
/** The rung a computer begins on: the picture is always whole, so a card with
 *  a screen of more dots than it can fill, and any computer without one, takes the plainer level.
 *  The plainest is a phone's. In millions of dots: 1080p has 2.1, 1440p 3.7, 3440x1440 5, 4K 8.3. */
export const pickStart = (dots: number, isGraphicsCard: boolean, name = "") =>
    isGraphicsCard && !inside.test(name) && dots <= (small.test(name) ? 3 : 5.5) ? 2 : 1;
/** The engine's way of drawing the picture less sharp while it comes too slowly, and sharp again once there is
 *  room: a computer's only under Automatic and on Low, so a level chosen by hand is always every dot of the screen.
 *  It lets go of sharpness under 85% of what it aims at, which is 28 a second: a browser that
 *  saves the battery holds an even 30, and fewer dots bring it nothing. The words over the picture stay sharp. */
export const readSharpening = ({ rung, isAutomatic, isTouch }: { rung: number; isAutomatic: boolean; isTouch: boolean }) =>
    isAutomatic && !isTouch && rung <= 1
        ? { enabled: true, minimumScale: leastSharp, targetFrameRate: 28 / 0.85 }
        : { enabled: false, minimumScale: 0.9, targetFrameRate: undefined };
/** The least of the screen's lines, a side, it draws. */
export const leastSharp = 0.7;
/** The dots of this screen, in millions: a small window may fill it later. */
export const readDots = () => (screen.width * screen.height * window.devicePixelRatio ** 2) / 1e6;

/** The rung a page begins on: what it was found to hold, or the one the engine
 *  was given to start at. A phone begins on the plainest: a round that stutters is lost. */
export const readFirst = ({ held, active, isTouch }: { held: number | undefined; active: QualityLevel; isTouch: boolean }) =>
    held ?? Math.max(0, Math.min(isTouch ? 0 : 2, rungs.findIndex((level) => level === active)));

/** Lines of the picture at the lowest levels on a small screen, whose own dots
 *  to a pixel say nothing of what its card holds. Minimum's are the sharpest of `sharpness`. */
const lines = { [QualityLevel.Minimum]: 900, [QualityLevel.Low]: 680, [QualityLevel.Medium]: 780 } as const;
/** Lines of Minimum's picture on a phone, from what a good one holds down to what any must (pace.ts). */
export const sharpness = [lines[QualityLevel.Minimum], 756, 600, 540] as const;
/** Dots to a pixel of the page that give so many lines on a screen `short` pixels high. */
export const readDense = (many: number, short: number) => Math.round((many / Math.max(1, short)) * 100) / 100;
export const readRatio = (level: keyof typeof lines, short: number) => readDense(lines[level], short);
/** The page's pixels on the short side of the whole screen, which no bar of the browser's changes. */
export const readShort = () => Math.min(screen.width, screen.height) || Math.min(window.innerWidth, window.innerHeight);
/** The step a screen of so many lines begins at: past the ones it cannot show the difference of. */
export const readFull = (own: number) => Math.max(0, sharpness.filter((many) => many >= own - 1).length - 1);

const sharpAt = "too-close.sharp";
/** The step a phone's visit begins at: one sharper than it came to last time, which may have been a hot day. */
export function readSharp() {
    try {
        const held = Number(localStorage.getItem(sharpAt) ?? 0);
        return held in sharpness ? Math.max(0, held - 1) : 0;
    } catch {
        return 0;
    }
}
export function keepSharp(step: number) {
    try {
        localStorage.setItem(sharpAt, String(step));
    } catch {
        //  Found again on the next visit.
    }
}

//  "too-close.lean" was judged by a beat that could itself be too slow (beat.ts).
const leanAt = "too-close.leaner";
/** Whether this phone was drawn leaner on its last visit. */
export function readLean() {
    try {
        return localStorage.getItem(leanAt) === "1";
    } catch {
        return false;
    }
}
export function keepLean() {
    try {
        localStorage.setItem(leanAt, "1");
    } catch {
        //  Found again after its first round.
    }
}

//  The rung this computer was found to hold, for its next visit.
const heldAt = "too-close.held";
export function readHeld(): number | undefined {
    try {
        //  A recording and the speed test hold their own level, and a phone's is found by its sharpness.
        const query = new URLSearchParams(location.search);
        if (query.has("steady") || query.has("probe") || matchMedia("(pointer: coarse)").matches) return;
        const held = localStorage.getItem(heldAt);
        return held !== null && Number(held) in rungs ? Number(held) : undefined;
    } catch {
        return undefined;
    }
}
export function keepHeld(rung: number) {
    try {
        localStorage.setItem(heldAt, String(rung));
    } catch {
        //  A window that keeps nothing finds it again next time.
    }
}
