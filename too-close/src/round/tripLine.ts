import { boolean, defineCommand, definePlugin, defineSystem, integer, Phase, MatchFoundEvent, readCommands, readEvents, readPlayerId, type AuthoritativeStep, type World } from "@spawnite/engine/core";

//  How the pages of a game come in, for its makers: each page tells its room in numbers how far it got, and how far the
//  page before it on the same device got, which may have died on the way. The room prints a line of it into its own log.
//  It holds no name, no address and no id.

/** What a page can be on the way to. */
export const tripWays = ["first", "royale", "chase", "lobby"] as const;
/** How far a page got: it began, its own code ran, its player stood in the room, its programs were built, its picture
 *  showed, it was about to go on to another room. */
export const tripSteps = ["none", "page", "game", "place", "built", "shown", "next"] as const;
/** How the browser says it came to the page. */
export const tripNavigations = ["unknown", "navigate", "reload", "back_forward", "prerender"] as const;
export const tripBrowsers = ["other", "chrome", "safari", "firefox"] as const;

/** What a page waits for on its way in, in no fixed order: all files it knows of are in, it asked for a line to the room,
 *  the line opened, the room's first word came. Pages note "files" alone so far, so a line without the other three says
 *  nothing of them. */
export const tripMarks = ["files", "asked", "opened", "heard"] as const;
export type TripMark = (typeof tripMarks)[number];

const mostTenths = 36_000;
/** Seconds after the page began, in tenths, 0 for never. */
const mark = () => integer(0, mostTenths);
const fields = {
    way: integer(0, tripWays.length - 1),
    step: integer(0, tripSteps.length - 1),
    /** Tenths of a second since the page began. */
    tenths: integer(0, mostTenths),
    files: mark(),
    asked: mark(),
    opened: mark(),
    heard: mark(),
    navigation: integer(0, tripNavigations.length - 1),
    browser: integer(0, tripBrowsers.length - 1),
    isPhone: boolean(),
    /** The page before this one on the device: none where `lastStep` is 0. */
    lastWay: integer(0, tripWays.length - 1),
    lastStep: integer(0, tripSteps.length - 1),
    lastTenths: integer(0, mostTenths),
    lastFiles: mark(),
    lastAsked: mark(),
    lastOpened: mark(),
    lastHeard: mark(),
    /** It said that it closed, which a page that dies cannot. */
    hasClosed: boolean(),
    /** Whether it was hidden before that, as behind a locked phone. */
    wasHidden: boolean(),
    /** Whether it was in this page's tab: one in another may still be open. */
    isSameTab: boolean(),
    /** Tenths of a second from its last word to this page's beginning. */
    gapTenths: integer(0, mostTenths),
};
export type Trip = { [Key in keyof typeof fields]: (typeof fields)[Key] extends ReturnType<typeof boolean> ? boolean : number };

/** Any number of seconds as the command takes it. */
export const toTenths = (seconds: number) => (seconds > 0 ? Math.min(mostTenths, Math.round(seconds * 10)) : 0);

const writeMarks = (at: Record<TripMark, number>) => Object.fromEntries(tripMarks.filter((each) => at[each] > 0).map((each) => [each, at[each] / 10]));

/** The words of one line. */
export function writeTrip({ way, step, tenths, files, asked, opened, heard, navigation, browser, isPhone, lastWay, lastStep, lastTenths, lastFiles, lastAsked, lastOpened, lastHeard, hasClosed, wasHidden, isSameTab, gapTenths }: Trip) {
    return {
        kind: "tooclose-arrival",
        way: tripWays[way],
        step: tripSteps[step],
        seconds: tenths / 10,
        ...writeMarks({ files, asked, opened, heard }),
        navigation: tripNavigations[navigation],
        browser: tripBrowsers[browser],
        device: isPhone ? "phone" : "computer",
        ...(lastStep > 0 && { last: { way: tripWays[lastWay], step: tripSteps[lastStep], seconds: lastTenths / 10, ...writeMarks({ files: lastFiles, asked: lastAsked, opened: lastOpened, heard: lastHeard }), closed: hasClosed, hidden: wasHidden, sameTab: isSameTab, gap: gapTenths / 10 } }),
    };
}

/** Of one player in one room. A page says it twice, in its place and once its picture shows, and the page after a refresh
 *  or on a later visit does so again. */
const mostLines = 40;
const said = new WeakMap<World, Map<string, number>>();

function hear(step: AuthoritativeStep) {
    //  About how many this room sends on, to hold against how many the match's room hears of: a match that never starts is
    //  found again, and counted again.
    for (const { record } of readEvents(step, MatchFoundEvent)) console.log(JSON.stringify({ kind: "tooclose-sent", people: record.playerIds.length }));
    for (const command of readCommands(step, trip.commands.say)) {
        const lines = said.get(step.world) ?? new Map<string, number>();
        const id = readPlayerId(command.player);
        const count = lines.get(id) ?? 0;
        said.set(step.world, lines.set(id, count + 1));
        if (count < mostLines) console.log(JSON.stringify(writeTrip(command.payload)));
        command.accept();
    }
}

export const trip = definePlugin(() => ({
    name: "trip",
    commands: { say: defineCommand(fields, { perSecond: 1, burst: 4 }) },
    systems: [defineSystem({ name: "hear", phase: Phase.Rules, answers: ["say"], run: hear })],
}));
