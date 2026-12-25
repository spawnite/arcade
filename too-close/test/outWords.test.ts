// @vitest-environment node
import { expect, it } from "vitest";
import { readAgain, readEndRows, readOutHead, readOutLine, readReason, stands } from "../src/hud/outWords";

it("says out, my place among all, and one reason", () => {
    const ended = { overall: 19, trucks: 32, place: 5, goOn: 4 };
    expect(readOutHead(ended)).toEqual({ big: "You finished 19th", small: "out of 32 trucks" });
    expect(readOutLine(ended)).toBe("You finished 19th of 32");
    expect([0, 1].map((round) => readReason(ended, { round, rounds: 3 }))).toEqual(["5th at your tornado. The top 4 made round 2.", "5th at your tornado. The top 4 made the final."]);
});

it("tells nobody who came too late that they are out", () => {
    expect(readOutHead()).toEqual({ big: "Next match", small: "" });
    expect(readOutLine()).toBe("You drive in the next match");
    expect(readReason(undefined, { round: -1, rounds: 3 })).toBe("This one is under way. You drive in the next.");
});

it("says what a press of the button does, and whom it waits for", () => {
    const base = { after: "none" as const, waitsFor: [], isHost: true, isPrivate: false, pressed: [], driving: 0 };
    expect(readAgain(base)).toEqual({ button: "Play again", says: "Finds a new match", isOn: false });
    expect(readAgain({ ...base, isPrivate: true })).toEqual({ button: "Play again", says: "Starts the next match", isOn: false });
    expect(readAgain({ ...base, isPrivate: true, waitsFor: ["Nell"] })).toEqual({ button: "Play again", says: "Once Nell is out", isOn: false });
    expect(readAgain({ ...base, after: "waits" as const, waitsFor: ["Nell", "Bo"] })).toEqual({ button: "You're ready", says: "Waiting for Nell and Bo", isOn: true });
    expect(readAgain({ ...base, after: "waits" as const, waitsFor: ["Nell"], driving: 1 }).says).toBe("Waiting for 1 friend still driving");
    expect(readAgain({ ...base, after: "waits" as const, waitsFor: ["Nell", "Bo", "Cal"], driving: 3 }).says).toBe("Waiting for 3 friends still driving");
    //  In a public match the wait for a friend who says nothing has an end, told once it comes near.
    expect(readAgain({ ...base, after: "waits" as const, waitsFor: ["Nell"], seconds: 9 }).says).toBe("Without Nell in 9");
    expect(readAgain({ ...base, after: "waits" as const, waitsFor: ["Nell"], driving: 1, seconds: 9 }).says).toBe("Waiting for 1 friend still driving");
    expect(readAgain({ ...base, isPrivate: true, after: "waits" as const, waitsFor: ["Nell"], seconds: 9 }).says).toBe("Waiting for Nell");
    expect(readAgain({ ...base, after: "searching" as const })).toEqual({ button: "Cancel", says: "Finding players", isOn: false });
    expect(readAgain({ ...base, after: "found" as const })).toEqual({ button: "", says: "Starting", isOn: false });
    expect(readAgain({ ...base, after: "home" as const })).toEqual({ button: "", says: "Going to the lobby", isOn: false });
    //  A friend who still drives holds nobody back from it.
    expect(readAgain({ ...base, after: "home" as const, waitsFor: ["Nell"] })).toEqual({ button: "", says: "Going to the lobby", isOn: false });
    expect(readAgain({ ...base, isPrivate: true, pressed: ["Nell"] }).says).toBe("Nell is ready");
    expect(readAgain({ ...base, isPrivate: true, pressed: ["Nell", "Bo"] }).says).toBe("Nell and Bo are ready");
    expect(readAgain({ ...base, pressed: ["Nell"] }).says).toBe("Nell is ready");
    expect(readAgain({ ...base, after: "failed" as const }).says).toBe("No match was found. Try again");
    expect(readAgain({ ...base, after: "refused" as const }).says).toBe("The lobby did not open");
});

it("asks a guest of a private match only whether they are ready", () => {
    const guest = { after: "none" as const, waitsFor: [], isHost: false, isPrivate: true, pressed: [], driving: 0 };
    expect(readAgain(guest)).toEqual({ button: "Ready for next match", says: "Starts when all are ready", isOn: false });
    expect(readAgain({ ...guest, pressed: ["Kim"] })).toEqual({ button: "Ready for next match", says: "Kim is waiting", isOn: false });
    expect(readAgain({ ...guest, after: "waits" as const })).toEqual({ button: "You're ready", says: "Starting", isOn: true });
    expect(readAgain({ ...guest, after: "waits" as const, waitsFor: ["Wren"] }).says).toBe("Waiting for Wren");
});

it("lets the large card stand three seconds", () => {
    expect(stands).toBe(3);
});

it("offers no next match once the host is back in the lobby, whatever I pressed and whoever still drives", () => {
    const guest = { after: "none" as const, waitsFor: [], isHost: false, inLobby: "Ada", isPrivate: true, pressed: [], driving: 0 };
    const told = { button: "", says: "Ada is in the lobby", isOn: false };
    expect(readAgain(guest)).toEqual(told);
    expect(readAgain({ ...guest, after: "waits" as const, pressed: ["Bea"] })).toEqual(told);
    expect(readAgain({ ...guest, waitsFor: ["Cal"], driving: 1 })).toEqual(told);
});

it("lists the final with my row marked, and one who went out before it under it with the place alone", () => {
    const board = [{ seat: 4, name: "Mabel", paint: 1, points: 412.7 }, { seat: 9, name: "Ada", paint: 2, points: 390.2 }];
    expect(readEndRows(board, { seat: 9, name: "Ada", paint: 2, place: 0 }).map(({ place, name, points, isMine }) => [place, name, points, isMine])).toEqual([[1, "Mabel", 412, false], [2, "Ada", 390, true]]);
    expect(readEndRows(board, { seat: 3, name: "Bea", paint: 5, place: 19 }).map(({ place, name, points, isMine }) => [place, name, points, isMine])).toEqual([[1, "Mabel", 412, false], [2, "Ada", 390, false], [19, "Bea", -1, true]]);
    //  Who came too late for the match has no row.
    expect(readEndRows(board, { seat: 3, name: "Bea", paint: 5, place: 0 })).toHaveLength(2);
});
