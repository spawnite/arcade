import { arrive, go, inOf, journey, Mode, must, mustPress, open, pageOf, pick, putOut, toBoard, together, truckOf, untilStorm, wearOwn } from "./kit";

const three = ["Ada", "Bea", "Cal"];
const drive = (names: string[]) => Object.fromEntries(names.map((name) => [name, "drives"]));

journey("The host leaves in the lobby, and comes back", "The others can start without them; back in, the host has the choice again", async ({ step, saw }) => {
    const { lobby, move } = await open(three);
    await mustPress(lobby, "Ada", "royale");
    step("Ada leaves");
    await pageOf(lobby, "Ada").leave();
    const rest = ["Bea", "Cal"];
    await together(lobby, rest, { trucks: 2, ways: { Bea: "may press Play", Cal: "may press Play" } });
    saw("Bea and Cal may both press Play");
    step("Ada comes back");
    await lobby.joinPage({ name: "Ada" });
    await lobby.play(0.5);
    await pick(lobby, "Ada", 0);
    await together(lobby, three, { trucks: 3, ways: { Ada: "may press Play", Bea: "waits for Ada", Cal: "waits for Ada" } });
    saw("Ada is the host again");
    step("Ada leaves for good, Cal presses Play");
    await pageOf(lobby, "Ada").leave();
    await lobby.play(0.5);
    await mustPress(lobby, "Cal", "search");
    await lobby.play(0.5);
    const match = await move(lobby, "royale");
    await untilStorm(match);
    await together(match, rest, { trucks: 32, ways: drive(rest) });
    saw("Cal's Play takes both to one match");
});

journey("A friend leaves in the lobby, and comes back", "The others stay as they are, and the friend is in the next match", async ({ step, saw }) => {
    const { lobby } = await open(three);
    await mustPress(lobby, "Ada", "chase");
    await mustPress(lobby, "Ada", "private");
    step("Bea leaves");
    await pageOf(lobby, "Bea").leave();
    await together(lobby, ["Ada", "Cal"], { trucks: 2, ways: { Ada: "may press Play", Cal: "waits for Ada" } });
    step("Bea comes back, and Start");
    await lobby.joinPage({ name: "Bea" });
    await lobby.play(0.5);
    await pick(lobby, "Bea", 1);
    await together(lobby, three, { trucks: 3, ways: { Bea: "waits for Ada" } });
    await mustPress(lobby, "Ada", "start");
    await untilStorm(lobby);
    await together(lobby, three, { trucks: 8, mode: Mode.Chase, ways: drive(three) });
    wearOwn(lobby, three);
    saw("all three and 5 computer drivers in the next chase");
});

for (const [who, rest] of [["The host", ["Bea", "Cal"]], ["A friend", ["Ada", "Cal"]]] as const) {
    const leaver = who === "The host" ? "Ada" : "Bea";
    journey(`${who} leaves in a public match`, "A computer driver takes the truck; the others drive on, play again together and are together in the lobby", async ({ step, saw }) => {
        const { lobby, move } = await open(three);
        await mustPress(lobby, "Ada", "royale");
        await mustPress(lobby, "Ada", "search");
        await lobby.play(0.5);
        const first = await move(lobby, "royale");
        await untilStorm(first);
        step(`${leaver} leaves`);
        const { seat } = truckOf(first, leaver)!;
        await pageOf(first, leaver).leave();
        await together(first, rest, { trucks: 32, ways: drive([...rest]) });
        must(inOf(first).find((truck) => truck.seat === seat)?.isPerson === false, `${leaver}'s truck has no computer driver`);
        saw("still 32 trucks, the others drive on");
        step("the others play again");
        await putOut(first, ...rest);
        for (const name of rest) await go(first, name, "again");
        await first.play(0.5);
        const second = await move(first, "royale");
        await untilStorm(second);
        await together(second, rest, { trucks: 32, ways: drive([...rest]) });
        saw("both in the next match");
        step("the others go to the lobby");
        await toBoard(second);
        for (const name of rest) await go(second, name, "lobby");
        await arrive(second, lobby, rest);
        await together(lobby, rest, { trucks: 2, ways: { [rest[0]]: "may press Play" } });
        saw(`both in the lobby, ${rest[0]} may press Play`);
    });

    journey(`${who} leaves in a private chase`, "The others drive on with a computer driver in the open place, and get from the board to the next one", async ({ step, saw }) => {
        const { lobby } = await open(three);
        await mustPress(lobby, "Ada", "chase");
        await mustPress(lobby, "Ada", "private");
        await mustPress(lobby, "Ada", "start");
        await untilStorm(lobby);
        step(`${leaver} leaves`);
        await pageOf(lobby, leaver).leave();
        await together(lobby, rest, { trucks: 8, mode: Mode.Chase, ways: drive([...rest]) });
        saw("8 trucks, the others drive on");
        step("the next one");
        await toBoard(lobby);
        await go(lobby, rest[0], "again");
        await untilStorm(lobby);
        await together(lobby, rest, { trucks: 8, ways: drive([...rest]) });
        saw(`${rest[0]}'s Play again takes both along`);
    });
}

journey("A friend leaves in a private battle royale, and comes back by the invite", "A computer driver takes the truck, and the friend gets a truck again", async ({ step, saw }) => {
    const { lobby } = await open(three);
    await mustPress(lobby, "Ada", "royale");
    await mustPress(lobby, "Ada", "private");
    await mustPress(lobby, "Ada", "start");
    await untilStorm(lobby);
    const { seat } = truckOf(lobby, "Bea")!;
    step("Bea leaves");
    await pageOf(lobby, "Bea").leave();
    await together(lobby, ["Ada", "Cal"], { trucks: 32, ways: drive(["Ada", "Cal"]) });
    step("Bea comes back");
    await lobby.joinPage({ name: "Bea" });
    await together(lobby, three, { trucks: 32, ways: drive(three) });
    must(truckOf(lobby, "Bea")!.seat === seat, "Bea has another truck than before");
    saw("Bea drives the same truck again, 32 in all");
});
