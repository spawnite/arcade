import { go, inOf, journey, Mode, must, mustPress, open, pageOf, pick, press, pressBoth, putOut, roundOf, RoundPhase, toBoard, together, untilStorm, wearOwn } from "./kit";

const both = ["Ada", "Bea"];
const start = async (names: string[], mode: "royale" | "chase", drivers?: "drivers" | "noDrivers") => {
    const made = await open(names);
    await mustPress(made.lobby, "Ada", mode);
    await mustPress(made.lobby, "Ada", "private");
    if (drivers) await mustPress(made.lobby, "Ada", drivers);
    await mustPress(made.lobby, "Ada", "start");
    await untilStorm(made.lobby);
    return made;
};
const drive = (names: string[]) => Object.fromEntries(names.map((name) => [name, "drives"]));

journey("Private chase with computer drivers, twice", "Both and 6 computer drivers; the host's Play again starts the next one with both, and Lobby brings both back", async ({ step, saw }) => {
    const { lobby, asked } = await start(both, "chase", "drivers");
    await together(lobby, both, { trucks: 8, mode: Mode.Chase, ways: drive(both) });
    wearOwn(lobby, both);
    saw("both and 6 computer drivers");
    step("Play again");
    await toBoard(lobby);
    await go(lobby, "Ada", "again");
    await untilStorm(lobby);
    await together(lobby, both, { trucks: 8, ways: drive(both) });
    wearOwn(lobby, both);
    saw("the next one with both");
    step("Lobby");
    await toBoard(lobby);
    await go(lobby, "Ada", "lobby");
    await together(lobby, both, { trucks: 2, ways: { Ada: "may press Play", Bea: "waits for Ada" } });
    must(asked.length === 0, "a private match asked the queue");
    saw("both in the lobby");
});

journey("Private chase without computer drivers", "Only the two trucks, in the next one too, and nobody is stuck at the board", async ({ step, saw }) => {
    const { lobby } = await start(both, "chase", "noDrivers");
    await together(lobby, both, { trucks: 2, mode: Mode.Chase, ways: drive(both) });
    saw("two trucks");
    step("the board, with nothing pressed");
    await toBoard(lobby);
    await lobby.playUntil(() => roundOf(lobby).phase !== RoundPhase.Over, { maxSeconds: 25 });
    await together(lobby, both, { trucks: 2, ways: { Ada: "may press Play", Bea: "waits for Ada" } });
    saw("both in the lobby by themselves");
    step("Start again");
    await mustPress(lobby, "Ada", "start");
    await untilStorm(lobby);
    await together(lobby, both, { trucks: 2, ways: drive(both) });
    saw("two trucks again");
});

journey("Private battle royale, both Play again, then Lobby", "Both and 30 computer drivers, in the next match too; Lobby brings both back", async ({ step, saw }) => {
    const { lobby } = await start(both, "royale", "drivers");
    await together(lobby, both, { trucks: 32, mode: Mode.Royale, ways: drive(both) });
    wearOwn(lobby, both);
    saw("both and 30 computer drivers");
    step("both press Play again");
    await toBoard(lobby);
    await go(lobby, "Bea", "again");
    await together(lobby, both, { ways: { Bea: "waits for Ada" } });
    await go(lobby, "Ada", "again");
    await untilStorm(lobby);
    await together(lobby, both, { trucks: 32, ways: drive(both) });
    wearOwn(lobby, both);
    saw("the next match with both");
    step("Lobby");
    await toBoard(lobby);
    await go(lobby, "Ada", "lobby");
    await together(lobby, both, { trucks: 2, ways: { Ada: "may press Play", Bea: "waits for Ada" } });
    wearOwn(lobby, both);
    saw("both in the lobby");
});

journey("Private battle royale with computer drivers off", "The match is full all the same: this mode always fills its empty trucks, and its lobby says so", async ({ saw }) => {
    const { lobby } = await start(both, "royale", "noDrivers");
    await together(lobby, both, { trucks: 32, mode: Mode.Royale, ways: drive(both) });
    must(inOf(lobby).filter(({ isPerson }) => !isPerson).length === 30, "the empty trucks have no computer driver");
    saw("both and 30 computer drivers");
});

for (const mode of ["royale", "chase"] as const)
    journey(`Private Start pressed twice, ${mode === "royale" ? "battle royale" : "chase"}`, "One match begins, its count is not begun anew, and a guest's Start is refused", async ({ step, saw }) => {
        const { lobby } = await open(both);
        await mustPress(lobby, "Ada", mode);
        await mustPress(lobby, "Ada", "private");
        const guest = await press(lobby, "Bea", "start");
        must(guest === "not-the-maker", `Bea hears ${guest}`);
        step("two presses in one moment");
        const answers = await pressBoth(lobby, ["Ada", "start"], ["Ada", "start"]);
        must([...answers].sort().join() === "already-started,yes", `the presses hear ${answers.join(" and ")}`);
        await lobby.play(0.3);
        const { startedAt } = roundOf(lobby);
        step("a third in the count, and Play");
        must((await press(lobby, "Ada", "start")) === "already-started", "a third press is taken");
        must((await press(lobby, "Ada", "search")) === "round-running", "Play is taken in the count");
        must(roundOf(lobby).startedAt === startedAt, "the count began anew");
        await untilStorm(lobby);
        await together(lobby, both, { trucks: mode === "royale" ? 32 : 8, ways: drive(both) });
        saw("one match, one count, both in it");
    });

journey("Private battle royale, a friend comes in the middle and stays for the next", "Cal drives in round one, and is in the next match with the two", async ({ step, saw }) => {
    const { lobby } = await start(both, "royale");
    const three = [...both, "Cal"];
    step("Cal joins");
    await lobby.joinPage({ name: "Cal" });
    await lobby.play(0.5);
    await pick(lobby, "Cal", 2);
    await together(lobby, three, { trucks: 32, ways: drive(three) });
    saw("Cal has a computer driver's place");
    step("all three press Play again");
    await putOut(lobby, ...three);
    for (const name of three) await go(lobby, name, "again");
    await untilStorm(lobby);
    await together(lobby, three, { trucks: 32, ways: drive(three) });
    wearOwn(lobby, three);
    saw("all three in the next match");
});

journey("A private match, then a public one, from one lobby", "The same friends go from one to the other and back", async ({ step, saw }) => {
    const { lobby, move } = await start(both, "royale");
    await toBoard(lobby);
    await go(lobby, "Ada", "lobby");
    await together(lobby, both, { trucks: 2, ways: { Ada: "may press Play", Bea: "waits for Ada" } });
    saw("private, and back");
    step("Play");
    await mustPress(lobby, "Ada", "search");
    await lobby.play(0.5);
    const match = await move(lobby, "royale");
    await untilStorm(match);
    await together(match, both, { trucks: 32, ways: drive(both) });
    must(!!pageOf(match, "Bea"), "Bea is not there");
    saw("both in the public match");
});
