// @vitest-environment node
import { expect, it } from "vitest";
import { Again, askRestSeconds, decideAgain } from "../src/round/searchAgain";

const runs = { isHostHere: true, hasLeft: false, hasCome: false, isAwaited: false, isBack: false, isEnded: false, isListed: true, endings: 0, sinceAsk: 10, sinceBack: 0 };
const back = { ...runs, isBack: true, sinceBack: 0.2 };
it.each<[string, Partial<typeof runs>, Again]>([
    ["leaves a search alone that has everybody", runs, Again.No],
    ["takes it back for a friend who came", { hasCome: true }, Again.TakeBack],
    ["takes it back for one who left", { hasLeft: true }, Again.TakeBack],
    ["keeps it for one whose connection dropped, whoever comes", { hasCome: true, isAwaited: true }, Again.No],
    ["takes it back once one left, though another's connection dropped", { hasLeft: true, isAwaited: true }, Again.TakeBack],
    ["ends it with its host", { isHostHere: false, hasLeft: true }, Again.End],
    ["ends it with its host between two asks", { ...back, isHostHere: false, isEnded: true }, Again.End],
    ["waits for the platform's word that it ended", back, Again.No],
    ["asks again at that word", { ...back, isEnded: true }, Again.Ask],
    ["asks again then though whoever came is gone again", { ...back, isEnded: true, hasCome: false }, Again.Ask],
    ["never asks twice within the rest", { ...back, isEnded: true, sinceAsk: askRestSeconds - 0.1 }, Again.No],
    ["asks as the rest is over", { ...back, isEnded: true, sinceAsk: askRestSeconds }, Again.Ask],
    ["asks without a word that never comes", { ...back, isListed: false, sinceBack: 8 }, Again.Ask],
    ["waits a moment for the friend who ended it to go", { ...back, isEnded: true, endings: 1, sinceBack: 1.9 }, Again.No],
    ["asks as soon as that friend is gone", { ...back, isEnded: true, endings: 1, sinceBack: 0, hasLeft: true }, Again.Ask],
    ["asks with that friend who stays", { ...back, isEnded: true, endings: 1, sinceBack: 2 }, Again.Ask],
    ["waits longer each time it ends so", { ...back, isEnded: true, endings: 3, sinceBack: 7.9 }, Again.No],
    ["asks a third time", { ...back, isEnded: true, endings: 3, sinceBack: 8 }, Again.Ask],
    ["gives up after that", { ...back, isEnded: true, endings: 4 }, Again.GiveUp],
    ["asks once more all the same when somebody goes", { ...back, isEnded: true, endings: 4, hasLeft: true }, Again.Ask],
    ["goes on with a search that would not end", { ...back, sinceBack: 8 }, Again.Resume],
])("%s", (_, given, next) => {
    expect(decideAgain({ ...runs, ...given })).toBe(next);
});
