//  What a player sees in the first seconds after the loading screen, in a real browser with an empty cache, slowed as a
//  phone is. It builds the game and draws, so it takes a graphics card and about two minutes:
//  node tools/journeys.mjs "the first seconds"
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished } from "vitest";
import { journey, must } from "./kit";

/** The part of `spawnite play profile`'s file that this reads. Every time is in milliseconds on the page's clock. */
interface Profile {
    renderer: string;
    timeline: {
        liftedAt: number | null;
        /** `builds` are the programs that landed since the picture before: which one, and how long since it was asked for. */
        frames: { t: number; programs?: [program: number, ms: number][]; builds?: [program: number, ms: number][] }[];
        programs: { material: string }[];
    };
}

const seconds = 7;
//  A freeze is over a quarter of a second, and well over the picture this machine makes at this load. Six programs built
//  after the screen made the longest picture 275 to 730 ms. Without them it was 63 to 160 ms, beside an ordinary picture of
//  18 to 79 ms (12-25, loads of 23 to 52). On a quiet machine the count alone may catch it.
const freezeMs = 250;
const freezeTimes = 4;
const limitMs = 280_000;

/** Runs the engine's profiler. It waits for any other profile on this machine and for room on the card, so a run that ends
 *  without a file says so with the last line it printed, and is no word on the game. */
const profile = (args: readonly string[], env: NodeJS.ProcessEnv) =>
    new Promise<void>((resolve, reject) => {
        //  A group of its own, so the limit ends the profiler and not only npx.
        const child = spawn("npx", ["spawnite", "play", "profile", ...args], { env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
        let said = "";
        const fail = (why: string) => reject(new Error(`NOT MEASURED, ${why}: ${said.trim().split("\n").at(-1)}`));
        for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => void (said = (said + data).slice(-4000)));
        const late = setTimeout(() => {
            fail(`${limitMs / 1000} s were not enough`);
            process.kill(-child.pid!, "SIGTERM");
        }, limitMs);
        child.on("error", reject);
        //  Not "close": something it started may hold its output open. The wait is for its last words.
        child.on("exit", (code) => {
            clearTimeout(late);
            setTimeout(() => (code === 0 ? resolve() : fail(`the profiler ended with ${code}`)), 500);
        });
    });

journey("the first seconds in the lobby hold no freeze", "No program is built once the loading screen is gone, and no picture stands for a quarter of a second", async ({ step, saw }) => {
    const folder = mkdtempSync(join(tmpdir(), "first-seconds-"));
    onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
    const file = join(folder, "profile.json");
    //  Vitest's own marks and the suite's would build the game as a test.
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(VITEST.*|NODE_ENV|MODE|DEV|PROD|SSR|BASE_URL|TEST|JOURNEYS_OUT|TAKE_.*)$/.test(name)));

    step("the build and the visit");
    const phone = ["--cpu-throttle", "3", "--viewport", "800x360", "--quality", "minimum"];
    await profile(["--drive", "idle", "--from-lift", "--seconds", String(seconds), ...phone, "--no-gpu", "--no-cpu", "--query", "devtools=off", "--out", file], env);

    step("the pictures after the loading screen");
    const { renderer, timeline } = JSON.parse(readFileSync(file, "utf8")) as Profile;
    const { liftedAt, frames, programs } = timeline;
    must(liftedAt !== null, "the loading screen never went");
    must(!/swiftshader|llvmpipe/i.test(renderer), `no graphics card drew this: ${renderer}`);
    const gaps: number[] = [];
    const built = new Set<number>();
    for (const [index, frame] of frames.entries()) {
        const before = frames[index - 1];
        if (!before || before.t < liftedAt) continue;
        gaps.push(frame.t - before.t);
        for (const [program] of frame.programs ?? []) built.add(program);
        //  One asked for under the loading screen may land after it, and holds nothing.
        for (const [program, ms] of frame.builds ?? []) if (before.t - ms > liftedAt) built.add(program);
    }
    must(gaps.length > 30, `only ${gaps.length} pictures in ${seconds} s`);
    const longest = Math.round(Math.max(...gaps));
    const ordinary = Math.round([...gaps].sort((a, b) => a - b)[gaps.length >> 1]!);
    saw(`${built.size} programs built after the screen, the longest picture ${longest} ms, an ordinary one ${ordinary} ms`);
    must(built.size === 0, `built after the loading screen: ${[...new Set([...built].map((program) => programs[program]!.material))].join(", ")}`);
    must(longest < Math.max(freezeMs, freezeTimes * ordinary), `a picture stood for ${longest} ms`);
});
