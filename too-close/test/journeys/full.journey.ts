import { inOf, journey, Mode, must, mustPress, mustShareStorm, open, openMatch, pageOf, peopleOf, pick, readOthers, together, untilStorm, wearOwn } from "./kit";
import type { TestRoom } from "@spawnite/room/testing";

const twelve = ["Ada", "Bea", "Cal", "Dan", "Eve", "Fay", "Guy", "Hal", "Ivy", "Jon", "Kim", "Lou"];
/** What the room says to one more. */
const knock = async (room: TestRoom, name: string) => {
    try {
        await room.joinPage({ name });
    } catch (error) {
        const said = String((error as Error).message);
        return /is full/.test(said) ? "turned away: the room is full" : said.split("\n")[0]!;
    }
    return peopleOf(room).includes(name) ? "let in" : "not let in, and nothing said";
};

journey("A full party of 12 and a 13th", "The 13th is turned away with a reason and gets in once a place is free; Play searches for all 12 at once", async ({ step, saw }) => {
    const { lobby, asked } = await open(twelve);
    await mustPress(lobby, "Ada", "royale");
    await together(lobby, twelve, { trucks: 12, ways: { Ada: "may press Play", Lou: "waits for Ada" } });
    wearOwn(lobby, twelve);
    saw("12 in the lobby, 12 paints");
    step("a 13th comes");
    const answer = await knock(lobby, "Max");
    must(/full/i.test(answer), `the 13th is ${answer}`);
    await together(lobby, twelve, { trucks: 12 });
    saw(`the 13th is ${answer}`);
    step("Lou leaves, the 13th comes again");
    await pageOf(lobby, "Lou").leave();
    await lobby.play(0.5);
    const again = await knock(lobby, "Max");
    must(again === "let in", `with a place free the 13th is ${again}`);
    await lobby.play(0.5);
    const party = [...twelve.slice(0, 11), "Max"];
    await pick(lobby, "Max", 11);
    await together(lobby, party, { trucks: 12, ways: { Max: "waits for Ada" } });
    saw("in once Lou left");
    step("Play");
    await mustPress(lobby, "Ada", "search");
    await lobby.play(0.5);
    await together(lobby, party, { ways: { Ada: "may cancel the search", Max: "searches with Ada" } });
    must(asked.join("; ") === `royale: ${[...party].sort().join(" ")}`, `the queue was asked ${asked.join("; ")}`);
    saw("one search for all 12");
});

journey("A full party of 12, private chase, and a 13th in the middle of it", "12 trucks and no computer driver; the 13th is turned away; a leaver's place is free again", async ({ step, saw }) => {
    const { lobby } = await open(twelve);
    await mustPress(lobby, "Ada", "chase");
    await mustPress(lobby, "Ada", "private");
    await mustPress(lobby, "Ada", "start");
    await untilStorm(lobby);
    await together(lobby, twelve, { trucks: 12, mode: Mode.Chase, ways: Object.fromEntries(twelve.map((name) => [name, "drives"])) });
    wearOwn(lobby, twelve);
    must(inOf(lobby).every(({ isPerson }) => isPerson), "a computer driver is among 12 people");
    saw("12 people, no computer driver");
    step("a 13th comes");
    const answer = await knock(lobby, "Max");
    must(/full/i.test(answer), `the 13th is ${answer}`);
    saw("the 13th is turned away");
    step("Lou leaves, the 13th comes again");
    await pageOf(lobby, "Lou").leave();
    await lobby.play(0.5);
    const again = await knock(lobby, "Max");
    must(again === "let in", `with a place free the 13th is ${again}`);
    await together(lobby, [...twelve.slice(0, 11), "Max"], { trucks: 12, ways: { Max: "drives", Ada: "drives" } });
    saw("in once Lou left, and drives");
});

journey("A full party of 12, private battle royale", "All 12 in one match with 20 computer drivers", async ({ saw }) => {
    const { lobby } = await open(twelve);
    await mustPress(lobby, "Ada", "royale");
    await mustPress(lobby, "Ada", "private");
    await mustPress(lobby, "Ada", "start");
    await untilStorm(lobby);
    await together(lobby, twelve, { trucks: 32, mode: Mode.Royale, ways: Object.fromEntries(twelve.map((name) => [name, "drives"])) });
    mustShareStorm(lobby, twelve);
    wearOwn(lobby, twelve);
    saw("12 people and 20 computer drivers, own trucks");
});

journey("A full party of 12 arrives in a public match", "All 12 in it with 20 computer drivers, each in the body and the color of the lobby", async ({ step, saw }) => {
    const match = await openMatch(twelve);
    await untilStorm(match);
    await together(match, twelve, { trucks: 32, mode: Mode.Royale, ways: Object.fromEntries(twelve.map((name) => [name, "drives"])) });
    saw("12 people and 20 computer drivers");
    step("their trucks");
    const [bodies, paints] = [readOthers(match, twelve, "body"), readOthers(match, twelve, "paint")];
    must(bodies.length === 0, `${bodies.join(", ")} drive another body than in the lobby`);
    saw("every body is right");
    must(paints.length === 0, `${paints.length} of 12 drive another color than in the lobby: ${paints.join(", ")}`);
    saw("every color too");
});
