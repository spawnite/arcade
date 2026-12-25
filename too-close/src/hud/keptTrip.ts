import { toTenths, tripBrowsers, tripNavigations, tripSteps, tripWays, type Trip, type TripMark } from "../round/tripLine";
import { isPhone } from "../views/phone";
import { readSaid, readTripWay } from "./arrival";

//  How far this page got, kept on the device, since a page that dies can tell nobody: the next one tells its room (round/tripLine.ts).

type Step = (typeof tripSteps)[number];
interface Kept extends Partial<Record<TripMark, number>> {
    way: number;
    step: number;
    /** On the clock of the device, in milliseconds: the page's beginning, and its last word. */
    began: number;
    saidAt: number;
    hasClosed: boolean;
    wasHidden: boolean;
}

const at = "too-close-trip";
/** In the tab alone: when its last page began. */
const inTab = "too-close-trip-tab";
const isWhole = (value: unknown, most: number): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= most;

/** The page before this one, and the beginning of the last one in this tab: public/arrival.js took both out before it wrote
 *  of this page in their place. */
function readBefore(): { kept: string | null; tab: string | null } {
    const taken = document.documentElement.dataset["trip"];
    if (taken !== undefined) return JSON.parse(taken) ?? { kept: null, tab: null };
    try {
        return { kept: localStorage.getItem(at), tab: sessionStorage.getItem(inTab) };
    } catch {
        return { kept: null, tab: null };
    }
}

function readKept(text: string | null): Kept | undefined {
    try {
        const kept = JSON.parse(text ?? "null") as Kept | null;
        return kept && isWhole(kept.way, tripWays.length - 1) && isWhole(kept.step, tripSteps.length - 1) && Number.isFinite(kept.began) && Number.isFinite(kept.saidAt) ? kept : undefined;
    } catch {
        return undefined;
    }
}

/** The family, by its engine: every browser of an iPhone is Safari's. */
export function readBrowser(agent: string) {
    const name = /iP(hone|ad|od)/.test(agent) ? "safari" : /Firefox\//.test(agent) ? "firefox" : /Chrom(e|ium)\//.test(agent) ? "chrome" : /Safari\//.test(agent) ? "safari" : "other";
    return tripBrowsers.indexOf(name);
}

/** This page's own trip, from the game's first line on. Before it public/arrival.js alone keeps that the page began. */
export function beginTrip() {
    const before = readBefore();
    const last = readKept(before.kept);
    const isSameTab = !!last && Number(before.tab) === last.began;
    const now: Kept = { way: readTripWay(readSaid()), step: 0, began: Date.now() - performance.now(), saidAt: Date.now(), hasClosed: false, wasHidden: document.hidden };
    const keep = (change: Partial<Kept>) => {
        Object.assign(now, change, { saidAt: Date.now() });
        try {
            localStorage.setItem(at, JSON.stringify(now));
            sessionStorage.setItem(inTab, String(now.began));
        } catch {
            //  The next page tells of itself alone.
        }
    };
    const mark = (step: Step) => keep({ step: tripSteps.indexOf(step) });
    mark("game");
    delete document.documentElement.dataset["trip"];
    /** Now, as tenths of a second since the page began: 0 is for never. */
    const readTenths = () => Math.max(1, toTenths((Date.now() - now.began) / 1000));
    const lastAt = (each: TripMark) => toTenths((last?.[each] ?? 0) / 10);
    //  A page that closes is hidden after its goodbye too, which says nothing.
    document.addEventListener("visibilitychange", () => now.hasClosed || keep({ wasHidden: document.hidden }));
    window.addEventListener("pagehide", () => keep({ hasClosed: true }));
    window.addEventListener("pageshow", ({ persisted }) => persisted && keep({ hasClosed: false, wasHidden: document.hidden }));
    const navigation = (performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
    return {
        mark,
        /** One of the things a page waits for has come: only its first time counts. */
        note: (each: TripMark) => now[each] || keep({ [each]: readTenths() }),
        /** What this page tells its room now. */
        read: (): Trip => ({
            way: now.way,
            step: now.step,
            tenths: toTenths((Date.now() - now.began) / 1000),
            files: now.files ?? 0,
            asked: now.asked ?? 0,
            opened: now.opened ?? 0,
            heard: now.heard ?? 0,
            navigation: Math.max(0, tripNavigations.indexOf(navigation as (typeof tripNavigations)[number])),
            browser: readBrowser(navigator.userAgent),
            isPhone,
            lastWay: last?.way ?? 0,
            lastStep: last?.step ?? 0,
            lastTenths: last ? toTenths((last.saidAt - last.began) / 1000) : 0,
            lastFiles: lastAt("files"),
            lastAsked: lastAt("asked"),
            lastOpened: lastAt("opened"),
            lastHeard: lastAt("heard"),
            hasClosed: !!last?.hasClosed,
            wasHidden: !!last?.wasHidden,
            isSameTab,
            gapTenths: last ? toTenths((now.began - last.saidAt) / 1000) : 0,
        }),
    };
}

let own: ReturnType<typeof beginTrip> | undefined;
/** The one trip of this page. */
export const readTrip = () => (own ??= beginTrip());
