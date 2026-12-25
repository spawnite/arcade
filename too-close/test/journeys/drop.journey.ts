import { inOf, journey, Mode, must, mustPress, open, pageOf, peopleOf, pick, toBoard, go, arrive, together, truckOf, untilStorm, wearOwn } from "./kit";

const both = ["Ada", "Bea"];
const three = ["Ada", "Bea", "Cal"];
/** Seconds the room holds the seat of a lost connection. */
const hold = 30;
const drive = (names: string[]) => Object.fromEntries(names.map((name) => [name, "drives"]));

journey("The host's line drops in the lobby, back within the limit", "A friend can start meanwhile; back, the host has the same truck and the choice", async ({ step, saw }) => {
    const { lobby } = await open(both);
    step("Ada drops");
    await pageOf(lobby, "Ada").drop();
    await together(lobby, both, { ways: { Bea: "may press Play" } });
    saw("Bea may press Play");
    step("Ada back after 10 s");
    await lobby.play(10);
    await pageOf(lobby, "Ada").rejoin();
    await together(lobby, both, { trucks: 2, ways: { Ada: "may press Play", Bea: "waits for Ada" } });
    wearOwn(lobby, both);
    saw("Ada is the host again, in the same truck");
});

journey("The host's line drops in the lobby, back after the limit", "The friend is alone and can start; the host comes in anew and has the choice", async ({ step, saw }) => {
    const { lobby } = await open(both);
    step("Ada drops for good");
    await pageOf(lobby, "Ada").drop();
    await lobby.play(hold + 2);
    await together(lobby, ["Bea"], { trucks: 1, ways: { Bea: "may press Play" } });
    saw("Bea alone, may press Play");
    step("Ada opens the page again");
    await lobby.joinPage({ name: "Ada" });
    await lobby.play(0.5);
    await pick(lobby, "Ada", 0);
    await together(lobby, both, { trucks: 2, ways: { Ada: "may press Play", Bea: "waits for Ada" } });
    saw("both in the lobby, Ada its host");
});

journey("A friend's line drops during the search, back within the limit", "The friend is in the same match as the others", async ({ step, saw }) => {
    const { lobby, move, asked } = await open(three);
    await mustPress(lobby, "Ada", "royale");
    await mustPress(lobby, "Ada", "search");
    await lobby.play(1);
    step("Bea drops for 5 s");
    await pageOf(lobby, "Bea").drop();
    await lobby.play(5);
    await together(lobby, three, { ways: { Ada: /search|Play/, Cal: /search|waits/ } });
    await pageOf(lobby, "Bea").rejoin();
    await lobby.play(0.5);
    await together(lobby, three, { ways: { Ada: "may cancel the search", Bea: "searches with Ada", Cal: "searches with Ada" } });
    saw("the search went on");
    step("the match");
    const match = await move(lobby, "royale");
    await untilStorm(match);
    const left = peopleOf(lobby);
    must(left.length === 0, `${left.join(", ")} is left in the lobby (the queue was asked ${asked.join("; ")})`);
    await together(match, three, { trucks: 32, ways: drive(three) });
    saw("all three in one match");
});

journey("A friend's line drops during the search, for good", "The others go on searching without a new press, and the friend finds the lobby later", async ({ step, saw }) => {
    const { lobby, move } = await open(three);
    await mustPress(lobby, "Ada", "royale");
    await mustPress(lobby, "Ada", "search");
    await lobby.play(1);
    step("Bea drops");
    await pageOf(lobby, "Bea").drop();
    await lobby.play(hold + 2);
    const rest = ["Ada", "Cal"];
    await lobby.play(2);
    await together(lobby, rest, { ways: { Ada: "may cancel the search", Cal: "searches with Ada" } });
    const match = await move(lobby, "royale");
    await untilStorm(match);
    await together(match, rest, { trucks: 32, ways: drive(rest) });
    saw("the search goes on for Ada and Cal, who land in one match");
    step("Bea opens the page again");
    await lobby.joinPage({ name: "Bea" });
    await together(lobby, ["Bea"], { trucks: 1, ways: { Bea: "may press Play" } });
    saw("Bea in the lobby, may press Play");
});

journey("A friend's line drops in a public match, back within the limit", "The same truck and name, and both go on together", async ({ step, saw }) => {
    const { lobby, move } = await open(both);
    await mustPress(lobby, "Ada", "royale");
    await mustPress(lobby, "Ada", "search");
    await lobby.play(0.5);
    const match = await move(lobby, "royale");
    await untilStorm(match);
    const { seat } = truckOf(match, "Bea")!;
    step("Bea drops for 10 s");
    await pageOf(match, "Bea").drop();
    await match.play(10);
    await together(match, both, { trucks: 32, ways: { Ada: "drives" } });
    await pageOf(match, "Bea").rejoin();
    await together(match, both, { trucks: 32, ways: drive(both) });
    must(truckOf(match, "Bea")!.seat === seat, "Bea has another truck");
    wearOwn(match, both);
    saw("Bea in the same truck");
    step("both to the lobby");
    await toBoard(match);
    for (const name of both) await go(match, name, "lobby");
    await arrive(match, lobby, both);
    await together(lobby, both, { trucks: 2, ways: { Ada: "may press Play", Bea: "waits for Ada" } });
    saw("both in the lobby");
});

journey("A friend's line drops in a public match, for good", "A computer driver takes the truck, the other waits for nobody, and both meet in the lobby", async ({ step, saw }) => {
    const { lobby, move } = await open(both);
    await mustPress(lobby, "Ada", "royale");
    await mustPress(lobby, "Ada", "search");
    await lobby.play(0.5);
    const match = await move(lobby, "royale");
    await untilStorm(match);
    const { seat } = truckOf(match, "Bea")!;
    step("Bea drops");
    await pageOf(match, "Bea").drop();
    await match.play(hold + 2);
    await together(match, ["Ada"], { trucks: 32, ways: { Ada: "drives" } });
    must(inOf(match).find((truck) => truck.seat === seat)?.isPerson === false, "Bea's truck has no computer driver");
    saw("32 trucks, Ada drives on");
    step("Bea opens the lobby again, and Ada goes there");
    await lobby.joinPage({ name: "Bea" });
    await toBoard(match);
    await go(match, "Ada", "lobby");
    await arrive(match, lobby, ["Ada"]);
    await together(lobby, both, { trucks: 2, ways: { Ada: "may press Play", Bea: "waits for Ada" } });
    saw("both in the lobby");
});

for (const [when, seconds] of [["back within the limit", 10], ["back after the limit", hold + 2]] as const)
    journey(`The host's line drops in a private chase, ${when}`, "The friend drives on, and the host drives again and leads at the board", async ({ step, saw }) => {
        const { lobby } = await open(both);
        await mustPress(lobby, "Ada", "chase");
        await mustPress(lobby, "Ada", "private");
        await mustPress(lobby, "Ada", "start");
        await untilStorm(lobby);
        step("Ada drops");
        await pageOf(lobby, "Ada").drop();
        await lobby.play(seconds);
        const isHeld = seconds < hold;
        await together(lobby, isHeld ? both : ["Bea"], { trucks: 8, mode: Mode.Chase, ways: { Bea: "drives" } });
        saw(isHeld ? "the truck stays, 8 in all" : "a computer driver in the place, 8 in all");
        step("Ada is back");
        if (isHeld) await pageOf(lobby, "Ada").rejoin();
        else await lobby.joinPage({ name: "Ada" });
        await together(lobby, both, { ways: drive(both) });
        if (isHeld) wearOwn(lobby, both);
        step("the board");
        await toBoard(lobby);
        await go(lobby, "Ada", "again");
        await untilStorm(lobby);
        await together(lobby, both, { trucks: 8, ways: drive(both) });
        saw("both drive, and Ada's Play again takes both along");
    });
