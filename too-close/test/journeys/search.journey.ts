import { leaveQueue } from "@spawnite/engine/core";
import type { TestRoom } from "@spawnite/room/testing";
import { readEntry } from "../../src/round/entry";
import { readSearch } from "../../src/round/quick";
import { arrive, clock, go, journey, Mode, must, mustPress, open, pageOf, peopleOf, pick, press, pressBoth, putOut, together, untilStorm, wearOwn } from "./kit";

const both = ["Ada", "Bea"];
const three = ["Ada", "Bea", "Cal"];
const searching = async (names: string[]) => {
    const made = await open(names);
    await mustPress(made.lobby, "Ada", "royale");
    await mustPress(made.lobby, "Ada", "search");
    await made.lobby.play(1);
    return made;
};

journey("A friend joins while we search", "The search goes on with all three, nobody presses again, and all three land in the same match", async ({ step, saw }) => {
    const { lobby, move, asked } = await searching(both);
    step("Cal joins the lobby");
    await lobby.joinPage({ name: "Cal" });
    await lobby.play(0.5);
    await pick(lobby, "Cal", 2);
    await together(lobby, three, { ways: { Ada: "may cancel the search", Bea: "searches with Ada", Cal: "searches with Ada" } });
    await lobby.play(3);
    await together(lobby, three, { ways: { Ada: "may cancel the search", Bea: "searches with Ada", Cal: "searches with Ada" } });
    saw(`the queue was asked for ${asked.join(", then ")}`);
    step("the match is found");
    const match = await move(lobby, "royale");
    await untilStorm(match);
    const left = peopleOf(lobby);
    must(left.length === 0, `${peopleOf(match).join(" and ")} are in the match, and ${left.join(", ")} is left alone in the lobby`);
    await together(match, three, { trucks: 32, ways: { Ada: "drives", Bea: "drives", Cal: "drives" } });
    saw("all three in one match");
});

journey("Friends come and go quickly while we search", "The queue is asked again at most every 2 seconds, and whoever is there at the end is in the match", async ({ step, saw }) => {
    const at: number[] = [];
    const { lobby, move, asked } = await open(both, { onJoinQueue: () => void at.push(clock(lobby)) });
    await mustPress(lobby, "Ada", "royale");
    await mustPress(lobby, "Ada", "search");
    step("four come within a second, and two of them go");
    for (const name of ["Cal", "Dan", "Eve", "Fay"]) {
        await lobby.joinPage({ name });
        await lobby.play(0.25);
    }
    await pageOf(lobby, "Dan").leave();
    await lobby.play(0.5);
    await pageOf(lobby, "Fay").leave();
    await lobby.play(5);
    const gaps = at.slice(1).map((each, index) => each - at[index]!);
    must(gaps.every((gap) => gap > 1.99), `the queue was asked again after ${gaps.map((gap) => gap.toFixed(1)).join(", ")} s`);
    must(asked.length <= 4, `the queue was asked ${asked.length} times`);
    saw(`asked ${asked.length} times, at least 2 s apart`);
    step("the match");
    const rest = ["Ada", "Bea", "Cal", "Eve"];
    for (const [index, name] of rest.entries()) await pick(lobby, name, index);
    const match = await move(lobby, "royale");
    await untilStorm(match);
    await together(match, rest, { trucks: 32, ways: Object.fromEntries(rest.map((name) => [name, "drives"])) });
    must(peopleOf(lobby).length === 0, "somebody is left in the lobby");
    saw("the four who stayed are in one match");
});

journey("A friend joins while another's line is down in the search", "The one with the dropped line keeps the place; once back, the search has all of them", async ({ step, saw }) => {
    const { lobby, move, asked } = await searching(both);
    step("Bea drops, Cal joins");
    await pageOf(lobby, "Bea").drop();
    await lobby.joinPage({ name: "Cal" });
    await lobby.play(4);
    must(asked.length === 1, `the queue was asked ${asked.join("; ")}`);
    saw("the search stands for Bea");
    step("Bea is back");
    await pageOf(lobby, "Bea").rejoin();
    await lobby.play(3);
    must(asked.at(-1) === "royale: Ada Bea Cal", `the queue was asked ${asked.join("; ")}`);
    await pick(lobby, "Cal", 2);
    const match = await move(lobby, "royale");
    await untilStorm(match);
    await together(match, three, { trucks: 32, ways: { Bea: "drives", Cal: "drives" } });
    saw("all three in one match");
});

journey("A friend joins as our match is found", "Too late for this match: the friend is told so and can play, and all three are together after it", async ({ step, saw }) => {
    const { lobby, move, asked } = await searching(both);
    step("Cal joins between the match and the move");
    const match = await move(lobby, "royale", async () => {
        await lobby.joinPage({ name: "Cal" });
    });
    await untilStorm(match);
    await together(match, both, { trucks: 32, ways: { Ada: "drives", Bea: "drives" } });
    await lobby.play(3);
    await pick(lobby, "Cal", 2);
    await together(lobby, ["Cal"], { ways: { Cal: "may press Play" } });
    must(asked.length === 1, `the queue was asked ${asked.join("; ")}`);
    must(readEntry(pageOf(lobby, "Cal").world)?.areFriendsAway, "Cal is not told that the friends are in a match");
    saw("Cal alone in the lobby, told of the friends' match, may press Play");
    step("the two come back");
    await putOut(match, ...both);
    for (const name of both) await go(match, name, "lobby");
    await arrive(match, lobby, both);
    await together(lobby, three, { trucks: 3, ways: { Ada: "may press Play", Bea: "waits for Ada", Cal: "waits for Ada" } });
    must(!readEntry(pageOf(lobby, "Cal").world)?.areFriendsAway, "Cal is still told that the friends are in a match");
    saw("all three in the lobby, Ada its host");
});

journey("A friend comes too late for a match that the host missed", "The friend is told that the others play, and waits for the host, who may press Play", async ({ step, saw }) => {
    const { lobby, move, asked } = await searching(three);
    step("Ada's line drops, and Cal leaves");
    await pageOf(lobby, "Ada").drop();
    await lobby.play(0.5);
    await pageOf(lobby, "Cal").leave();
    await lobby.play(3);
    must(asked.at(-1) === "royale: Bea", `the queue was asked ${asked.join("; ")}`);
    step("Bea's match is found, and Dan joins");
    await move(lobby, "royale", async () => void (await lobby.joinPage({ name: "Dan" })));
    await lobby.play(1);
    step("Ada is back");
    await pageOf(lobby, "Ada").rejoin();
    await lobby.play(3);
    const dan = readEntry(pageOf(lobby, "Dan").world);
    must(dan?.areFriendsAway && dan.host === "Ada" && !dan.isHostLeaving, `Dan reads ${JSON.stringify(dan)}`);
    must(readEntry(pageOf(lobby, "Ada").world)?.mayChoose, "Ada may not press Play");
    saw("Dan waits for Ada, and Ada may press Play");
});

journey("The host leaves during the search", "The search ends with its host, and the others are in the lobby and can play", async ({ step, saw }) => {
    const { lobby, move, asked } = await searching(three);
    step("Ada leaves");
    await pageOf(lobby, "Ada").leave();
    await lobby.play(3);
    const rest = ["Bea", "Cal"];
    await together(lobby, rest, { ways: { Bea: "may press Play", Cal: "may press Play" } });
    must(asked.length === 1, `the queue was asked ${asked.join("; ")}`);
    saw("the search ends, both may press Play");
    step("Bea presses Play");
    await mustPress(lobby, "Bea", "search");
    await lobby.play(0.5);
    const match = await move(lobby, "royale");
    await untilStorm(match);
    await together(match, rest, { trucks: 32, ways: { Bea: "drives", Cal: "drives" } });
    saw("both in one match");
});

journey("A friend leaves during the search", "The others go on searching without a new press, and get their match", async ({ step, saw }) => {
    const { lobby, move, asked } = await searching(three);
    step("Cal leaves");
    await pageOf(lobby, "Cal").leave();
    await lobby.play(3);
    await together(lobby, both, { ways: { Ada: "may cancel the search", Bea: "searches with Ada" } });
    must(asked.at(-1) === "royale: Ada Bea" && asked.length === 2, `the queue was asked ${asked.join("; ")}`);
    saw("the search goes on for both");
    step("the match");
    const match = await move(lobby, "royale");
    await untilStorm(match);
    await together(match, both, { trucks: 32, ways: { Ada: "drives", Bea: "drives" } });
    saw("both in one match");
});

/** What the platform does as this person accepts an invite to another lobby: the whole search ends, and the seat here goes later. */
const endBy = (lobby: TestRoom, name: string) => lobby.runAuthoritativeSystem((step) => void leaveQueue(step, [pageOf(lobby, name).player]));

for (const [seconds, words] of [[0.1, "at once"], [1, "a second later"], [5, "five seconds later"]] as const)
    journey(`A friend accepts another invite during the search, and leaves ${words}`, "The others go on searching without a new press, and get their match", async ({ step, saw }) => {
        const { lobby, move, asked } = await searching(three);
        step("the platform ends the search");
        await endBy(lobby, "Cal");
        for (let at = 0; at < seconds; at += 0.1) {
            await lobby.play(0.1);
            must(readEntry(pageOf(lobby, "Ada").world)?.search, `the search is gone ${at.toFixed(1)} s after it`);
        }
        step("Cal leaves");
        await pageOf(lobby, "Cal").leave();
        await lobby.play(4.5);
        await together(lobby, both, { ways: { Ada: "may cancel the search", Bea: "searches with Ada" } });
        must(asked.at(-1) === "royale: Ada Bea", `the queue was asked ${asked.join("; ")}`);
        saw(`the queue was asked for ${asked.join(", then ")}`);
        step("the match");
        const match = await move(lobby, "royale");
        await untilStorm(match);
        await together(match, both, { trucks: 32, ways: { Ada: "drives", Bea: "drives" } });
        saw("both in one match");
    });

journey("A search that ends again and again with nobody leaving", "The queue is asked at most three times more, and then the lobby says so and Play works", async ({ step, saw }) => {
    const { lobby, asked } = await searching(three);
    step("each search is ended");
    for (let seconds = 0; seconds < 40; seconds++) {
        await endBy(lobby, "Cal");
        await lobby.play(1);
    }
    must(asked.length === 4, `the queue was asked ${asked.length} times`);
    must(readEntry(pageOf(lobby, "Ada").world)?.hasFailed, "the lobby does not say that the search ended");
    await together(lobby, three, { ways: { Ada: "may press Play", Bea: "waits for Ada", Cal: "waits for Ada" } });
    saw("asked three times more, then told, with Play");
    step("Play");
    await mustPress(lobby, "Ada", "search");
    await lobby.play(1);
    await together(lobby, three, { ways: { Ada: "may cancel the search" } });
    saw("Play searches again");
});

journey("The host cancels while the search begins anew for a friend", "The search is over, whatever was on its way", async ({ step, saw }) => {
    const { lobby, asked } = await searching(both);
    step("Cal joins, and Ada cancels in that moment");
    await lobby.joinPage({ name: "Cal" });
    await lobby.play(0.1);
    await mustPress(lobby, "Ada", "cancel");
    await lobby.play(5);
    await together(lobby, three, { trucks: 3, ways: { Ada: "may press Play", Bea: "waits for Ada", Cal: "waits for Ada" } });
    must((await lobby.runAuthoritativeSystem(readSearch)).length === 0, "a search still runs");
    saw(`all three in the lobby, no search (the queue was asked ${asked.length} times)`);
});

journey("A friend joins while we search, the host cancels and plays again", "The next search takes all three", async ({ step, saw }) => {
    const { lobby, move } = await searching(both);
    await lobby.joinPage({ name: "Cal" });
    await lobby.play(0.5);
    await pick(lobby, "Cal", 2);
    step("cancel, then Play");
    await mustPress(lobby, "Ada", "cancel");
    await lobby.play(1);
    await together(lobby, three, { trucks: 3, ways: { Ada: "may press Play", Cal: "waits for Ada" } });
    await mustPress(lobby, "Ada", "search");
    await lobby.play(0.5);
    const match = await move(lobby, "royale");
    await untilStorm(match);
    await together(match, three, { trucks: 32, ways: { Ada: "drives", Bea: "drives", Cal: "drives" } });
    wearOwn(match, three);
    saw("all three in one match");
});

journey("The host cancels the search", "Both stay in the lobby, both games can be chosen, and Play works again", async ({ step, saw }) => {
    const { lobby, move, asked } = await searching(both);
    step("cancel");
    await mustPress(lobby, "Ada", "cancel");
    await lobby.play(1);
    await together(lobby, both, { trucks: 2, ways: { Ada: "may press Play", Bea: "waits for Ada" } });
    saw("both in the lobby");
    step("the other game, and Play");
    await mustPress(lobby, "Ada", "chase");
    await mustPress(lobby, "Ada", "search");
    await lobby.play(0.5);
    const match = await move(lobby, "quick");
    await untilStorm(match);
    await together(match, both, { trucks: 8, mode: Mode.Chase, ways: { Ada: "drives", Bea: "drives" } });
    must(asked.join("; ") === "royale: Ada Bea; quick: Ada Bea", `the queue was asked ${asked.join("; ")}`);
    saw("both in the chase chosen after it");
});

journey("A guest presses Cancel", "The guest is refused, the search goes on, and both land in the match", async ({ step, saw }) => {
    const { lobby, move } = await searching(both);
    step("Bea presses Cancel");
    const answer = await press(lobby, "Bea", "cancel");
    must(answer === "not-the-maker", `Bea hears ${answer}`);
    await together(lobby, both, { ways: { Ada: "may cancel the search", Bea: "searches with Ada" } });
    saw("refused: not the host");
    const match = await move(lobby, "royale");
    await untilStorm(match);
    await together(match, both, { trucks: 32, ways: { Ada: "drives", Bea: "drives" } });
    saw("both in one match");
});

journey("Play pressed twice, and beside Start", "One search and one match, whoever pressed what in one moment", async ({ step, saw }) => {
    const { lobby, move, asked } = await open(both);
    await mustPress(lobby, "Ada", "royale");
    step("two presses on Play in one moment");
    const answers = await pressBoth(lobby, ["Ada", "search"], ["Ada", "search"]);
    must(answers.join() === "yes,yes", `the presses hear ${answers.join(" and ")}`);
    await lobby.play(1);
    must(asked.length === 1, `the queue was asked ${asked.length} times`);
    saw("two presses, one search");
    step("Start beside the search");
    const start = await press(lobby, "Ada", "start");
    must(start === "searching", `Start hears ${start}`);
    await together(lobby, both, { ways: { Ada: "may cancel the search", Bea: "searches with Ada" } });
    const match = await move(lobby, "royale");
    await untilStorm(match);
    await together(match, both, { trucks: 32, ways: { Ada: "drives", Bea: "drives" } });
    saw("Start is refused beside it, both in one match");
});

journey("The mode changed with friends in", "Every page shows the change at once; a guest cannot make it, nobody can during a search; the match is of the mode shown last", async ({ step, saw }) => {
    const { lobby, move } = await open(three);
    step("Ada changes it to and fro");
    for (const [what, mode] of [["royale", Mode.Royale], ["chase", Mode.Chase], ["royale", Mode.Royale], ["chase", Mode.Chase]] as const) {
        await mustPress(lobby, "Ada", what);
        await together(lobby, three, { trucks: 3, mode, ways: { Ada: "may press Play", Bea: "waits for Ada", Cal: "waits for Ada" } }, 1);
        //  As fast as a hand: the room refuses presses that come faster.
        await lobby.play(0.5);
    }
    const guest = await press(lobby, "Bea", "royale");
    must(guest === "not-the-maker", `Bea hears ${guest}`);
    saw("four changes on every page, a guest's refused");
    step("in the search");
    await mustPress(lobby, "Ada", "search");
    await lobby.play(0.5);
    const late = await press(lobby, "Ada", "royale");
    must(late === "already-started", `Ada hears ${late}`);
    const match = await move(lobby, "quick");
    await untilStorm(match);
    await together(match, three, { trucks: 8, mode: Mode.Chase, ways: { Ada: "drives", Bea: "drives", Cal: "drives" } });
    saw("held during the search, all three in a chase");
});
