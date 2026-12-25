// @vitest-environment node
//  Where a person goes next: the two decisions alone.
import { QueueJoinRefusal, TicketEndReason } from "@spawnite/engine/core";
import { expect, it } from "vitest";
import { After } from "../src/round/roundRecord";
import { decideGroup, decideWay } from "../src/round/way";

const base = { after: After.Searching, since: 1, hasTicket: true, isListed: true, isWilling: true, isFound: false, isHomeRefused: false };
it.each<[string, Parameters<typeof decideWay>[0], After]>([
    ["asks until the list shows the search", { ...base, after: After.Asking, hasTicket: false }, After.Asking],
    ["searches once the list has it", { ...base, after: After.Asking }, After.Searching],
    ["takes a search already under way as its own", { ...base, after: After.Asking, hasTicket: false, joined: QueueJoinRefusal.AlreadyQueued }, After.Searching],
    ["says so when the queue refuses", { ...base, after: After.Asking, hasTicket: false, joined: QueueJoinRefusal.Unavailable }, After.Failed],
    ["says so when no answer comes", { ...base, after: After.Asking, hasTicket: false, since: 31 }, After.Failed],
    ["finds a match by its event", { ...base, isFound: true }, After.Found],
    ["finds a match by the search gone from the list", { ...base, hasTicket: false }, After.Found],
    ["holds on while the list lags behind the queue's yes", { ...base, hasTicket: false, isListed: false }, After.Searching],
    ["says so when the list never holds the search", { ...base, hasTicket: false, isListed: false, since: 31 }, After.Failed],
    ["begins no search again that this person took back", { ...base, after: After.Found, isWilling: false, ended: TicketEndReason.Left }, After.Failed],
    ["says the match that has them, though they chose the lobby", { ...base, after: After.Home, isWilling: false, isFound: true }, After.Found],
    ["says the match that has them, though they took it back", { ...base, after: After.None, isWilling: false, isFound: true }, After.Found],
    ["waits again when a friend ended the search", { ...base, hasTicket: false, ended: TicketEndReason.Left }, After.Waits],
    ["waits again when a friend left the room", { ...base, after: After.Found, hasTicket: false, ended: TicketEndReason.GroupChanged }, After.Waits],
    ["says so when the search ended without a match", { ...base, ended: TicketEndReason.TimedOut }, After.Failed],
    ["gives a match as long as the platform does", { ...base, after: After.Found, hasTicket: false, since: 74 }, After.Found],
    ["takes the search back that a match nobody reached gave up", { ...base, after: After.Found, since: 76 }, After.Searching],
    ["holds no one for a move that never came", { ...base, after: After.Found, hasTicket: false, since: 76 }, After.Failed],
    ["stays on the way home whatever the search says", { ...base, after: After.Home, ended: TicketEndReason.Left }, After.Home],
    ["says so when the way home did not open", { ...base, after: After.Home, isHomeRefused: true }, After.Refused],
    ["gives the lobby time to open", { ...base, after: After.Home, since: 19 }, After.Home],
    ["holds no one for a way home that does not come", { ...base, after: After.Home, since: 21 }, After.Refused],
    ["leaves who has not chosen alone", { ...base, after: After.None, hasTicket: false, since: 99 }, After.None],
    ["leaves who waits for a friend alone", { ...base, after: After.Waits, hasTicket: false, since: 99 }, After.Waits],
])("%s", (_, given, next) => {
    expect(decideWay(given)).toBe(next);
});

const [waits, none, home] = [After.Waits, After.None, After.Home].map((after) => ({ after, isHeld: false, isEnding: false }));
it.each<[string, Parameters<typeof decideGroup>[0], boolean, ReturnType<typeof decideGroup>]>([
    ["goes at once alone", [waits!], false, { goes: [0], waitsFor: [] }],
    ["waits for a friend who has not chosen", [waits!, none!], false, { goes: [], waitsFor: [1] }],
    ["goes together once both have pressed", [waits!, waits!], false, { goes: [0, 1], waitsFor: [] }],
    ["goes without the one who chose the lobby", [waits!, home!, waits!], false, { goes: [0, 2], waitsFor: [] }],
    ["waits for a friend whose connection dropped", [waits!, { ...waits!, isHeld: true }], false, { goes: [], waitsFor: [1] }],
    ["begins nothing while the search one took back still ends", [{ ...waits!, isEnding: true }, { after: After.Searching, isHeld: false, isEnding: true }], false, { goes: [], waitsFor: [] }],
    ["goes nowhere apart from a friend whose search is still on", [waits!, { after: After.Searching, isHeld: false, isEnding: false }], false, { goes: [], waitsFor: [] }],
    ["nor for the friend of one who chose the lobby", [waits!, { ...home!, isEnding: true }], true, { goes: [], waitsFor: [] }],
    ["waits for nobody past the board", [waits!, none!, { ...waits!, isHeld: true }], true, { goes: [0], waitsFor: [] }],
    ["takes nobody who did not press", [none!, none!], true, { goes: [], waitsFor: [] }],
    ["waits for one whose search failed", [waits!, { after: After.Failed, isHeld: false, isEnding: false }], false, { goes: [], waitsFor: [1] }],
])("%s", (_, members, isLastCall, next) => {
    expect(decideGroup(members, isLastCall)).toEqual(next);
});
