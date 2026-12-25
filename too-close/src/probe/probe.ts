import { sendCommand, useLoading, useSettings } from "@spawnite/engine";
import type { World } from "@spawnite/engine/core";
import type { Object3D, WebGPURenderer } from "three/webgpu";
import { CarMode } from "../car/drive";
import { rounds } from "../round/rounds";
import { RoundPhase } from "../round/roundRecord";
import { readStorms } from "../storm/path";
import { storms } from "../views/storm/storms";
import { shown } from "../views/scene";
import { beat } from "../views/beat";
import { drawing } from "../views/level";
import { stage, type Part } from "../views/stage";
import { readHeight } from "../world/land";
import "./probe.css";

//  ?probe : one tap, about 105 seconds, no driving, and one screen to send back.
//  My truck and seven more circle the funnel at the ring, the dearest view in
//  the game, while it is drawn as it ships, at other sizes, and with one part away at a time.

//  The page's own work in each picture, and the gaps between them. Timed here
//  before the game takes its first picture.
const taken = { gaps: [] as number[], page: [] as number[], done: [] as number[] };
let openAt: { at: number; from: number; until: number; isDrawn: boolean } | undefined;
let lastAt = 0;
const next = window.requestAnimationFrame.bind(window);
window.requestAnimationFrame = (call) =>
    next((at) => {
        if (openAt?.at !== at) {
            //  A screen turns over more often than a picture is drawn.
            if (openAt?.isDrawn) taken.page.push(openAt.until - openAt.from);
            openAt = { at, from: performance.now(), until: 0, isDrawn: false };
        }
        try {
            call(at);
        } finally {
            openAt.until = performance.now();
            if (isDrawn) {
                openAt.isDrawn = true;
                timeCard();
            }
        }
    });

/** Whether this picture was just handed to the card. */
let isDrawn = false;
/** For a browser that keeps the card's own clock to itself: how long after the
 *  page has handed over a picture the card is through with it. */
function timeCard() {
    isDrawn = false;
    const from = performance.now();
    const tell = () => void taken.done.push(performance.now() - from);
    const { device, gl } = (renderer as unknown as { backend: { device?: GPUDevice; gl?: WebGL2RenderingContext } }).backend;
    if (device) return void device.queue.onSubmittedWorkDone().then(tell);
    const fence = gl?.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!gl || !fence) return;
    gl.flush();
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
        const isDone = gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED;
        if (!isDone && performance.now() - from < 200) return void port2.postMessage(0);
        if (isDone) tell();
        gl.deleteSync(fence);
        port1.close();
    };
    port2.postMessage(0);
}

const settles = 700;
const reads = 4400;
/** Milliseconds from the tap after which no other row is begun. */
const enough = 128_000;

/** The ring's place in the pack of each car: how far round ahead of mine, and
 *  how much farther out. Mine is first. */
const pack: readonly (readonly [number, number])[] = [[0, 0], [0.13, -2.6], [0.2, 2.4], [0.34, -0.6], [0.46, 3.4], [0.62, 0.4], [0.8, 4], [-0.16, 2.2]];
/** Metres from the funnel's middle, and metres a second round it. */
const ring = 34;
const pace = 27;

let world: World | undefined;
let renderer: WebGPURenderer | undefined;
let clock = 24;
let angle = 0.6;

/** The card's own ms for each picture by its number, all of its passes together. */
const spent = new Map<number, number>();
let isAsking = false;
async function askCard() {
    if (isAsking) return;
    isAsking = true;
    try {
        await renderer!.resolveTimestampsAsync("render");
        const { backend } = renderer as unknown as { backend: { timestampQueryPool: { render?: { timestamps: Map<string, number> } } } };
        for (const [pass, ms] of backend.timestampQueryPool.render?.timestamps ?? []) {
            const picture = Number(/:f(\d+)$/.exec(pass)?.[1]);
            spent.set(picture, (spent.get(picture) ?? 0) + ms);
        }
    } catch {
        //  The row then shows how long the page waited for the card.
    }
    isAsking = false;
}

/** Metres a second storm stands from the first, straight ahead of my truck, where the row has one. */
let secondAt: number | undefined;
/** The round's first storm, and another only where the row asks for it, whatever the room's own round has now. */
function placeStorms() {
    const { storms, news } = shown;
    shown.on = 0;
    const one = (shown.storm = readStorms(shown.plan, clock, storms)[0]!);
    Object.assign((news.storms[0] ??= { x: 0, z: 0, age: 0, share: 1 }), { x: one.x, z: one.z, age: clock, share: 1 });
    news.announced = news.joinedAge = null;
    storms.length = news.storms.length = 1;
    if (secondAt === undefined) return;
    const other = { ...one, x: one.x - Math.sin(angle) * secondAt, z: one.z + Math.cos(angle) * secondAt };
    storms.push(other);
    news.storms.push({ x: other.x, z: other.z, age: 20, share: 1 });
}
function addStorm(away: number) {
    secondAt = away;
    return () => {
        secondAt = undefined;
    };
}

function place(from: World, by: unknown) {
    world = from;
    isDrawn = true;
    renderer = by as WebGPURenderer;
    //  The engine keeps this clock and takes it back when the page is left.
    const { backend } = renderer as unknown as { backend: { trackTimestamp: boolean; isWebGPUBackend?: boolean; hasFeature?: (name: string) => boolean } };
    if (backend.isWebGPUBackend && backend.hasFeature?.("timestamp-query")) {
        backend.trackTimestamp = true;
        void askCard();
    }
    const now = performance.now();
    if (lastAt) taken.gaps.push(now - lastAt);
    lastAt = now;
    if (!isPlacing) return;
    //  A tool that takes stills holds the storm and the pack at one moment.
    const { probeAt, probeSecond } = window as unknown as { probeAt?: [number, number]; probeSecond?: number };
    if (probeAt) secondAt = probeSecond;
    const seconds = probeAt ? 0 : shown.delta;
    clock += seconds;
    angle += (pace / ring) * seconds;
    if (probeAt) [clock, angle] = probeAt;
    shown.stormClock = clock;
    shown.phase = RoundPhase.Storm;
    shown.isLined = false;
    placeStorms();
    const mine = shown.mine;
    const cars = mine ? [mine, ...shown.cars.filter((car) => car !== mine)] : shown.cars;
    for (const [index, car] of cars.entries()) {
        const [ahead, out] = pack[index % pack.length]!;
        const at = angle + ahead;
        const far = ring + out;
        const x = shown.storm.x + Math.cos(at) * far;
        const z = shown.storm.z + Math.sin(at) * far;
        car.velocity.set(-Math.sin(at) * pace, 0, Math.cos(at) * pace);
        car.yaw = Math.atan2(-car.velocity.x, -car.velocity.z);
        car.position.set(x, readHeight(x, z), z);
        car.rotation.setFromAxisAngle(up, car.yaw);
        Object.assign(car, { mode: CarMode.Ground, modeAge: 9, isTumbling: false, isRolling: false, speed: pace, lastSpeed: pace, slide: 1.5, yawRate: -pace / ring, steer: 0.2, distance: far, slamAge: 99, shovedAge: 99, blowAge: 99, struckAge: 9, isBoosting: index % 3 === 1, isDrifting: index % 4 === 2 });
    }
}
const up = { x: 0, y: 1, z: 0 } as never;
let isPlacing = location.search.includes("probe=stage");

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const until = async (is: () => unknown, most: number) => {
    for (const from = performance.now(); !is() && performance.now() - from < most; ) await wait(100);
};

interface Reading {
    pictures: number;
    page: number;
    card: number;
    worst: number;
    /** Lines the picture had. */
    lines: number;
}
const middle = (list: number[], share = 0.5) => list.slice().sort((a, z) => a - z)[Math.floor(list.length * share)] ?? Number.NaN;
async function read(ms: number, settle: number): Promise<Reading> {
    await wait(settle);
    for (const list of Object.values(taken)) list.length = 0;
    spent.clear();
    await wait(ms);
    const { gaps, page, done } = taken;
    //  The first and the last may lack a pass.
    const card = [...spent.values()].slice(1, -1);
    if (gaps.length < 3) throw new Error("no pictures came");
    const { width, height } = renderer!.domElement;
    //  The card's own word where the browser passes it on, else as `timeCard` found it.
    return { pictures: (gaps.length * 1000) / gaps.reduce((sum, gap) => sum + gap, 0), page: middle(page), card: middle(card.length ? card : done), worst: Math.max(...gaps), lines: Math.min(width, height) };
}

/** Takes a part of the scene away and gives back the way to return it. */
function takeAway(objects: Object3D[]) {
    const homes = objects.map((object) => [object, object.parent] as const);
    for (const [object, home] of homes) home?.remove(object);
    return () => {
        for (const [object, home] of homes) home?.add(object);
    };
}
function takeParts(...names: Part[]) {
    const back = takeAway(names.flatMap((name) => stage.parts?.[name] ?? []));
    stage.isSkyOff = names.includes("storm");
    return () => {
        back();
        stage.isSkyOff = false;
    };
}
function drawLines(lines: number) {
    const ratio = renderer!.getPixelRatio();
    renderer!.setPixelRatio(lines / Math.min(window.innerWidth, window.innerHeight));
    return () => renderer!.setPixelRatio(ratio);
}
/** The game's own beat of 30, laid on for one row. */
function holdPace() {
    beat.limit = 30;
    return () => {
        beat.limit = null;
    };
}
function drawLean() {
    stage.setLean?.(true);
    return () => stage.setLean?.(false);
}

function drawTracks(isOn: boolean) {
    stage.setTracks?.(isOn);
    return () => stage.setTracks?.();
}
function drawSmooth(hasSky: boolean) {
    stage.setSmooth?.({ hasEdges: true, hasSky });
    return () => stage.setSmooth?.({ hasEdges: false, hasSky: false });
}

interface Row {
    name: string;
    /** Changes the picture and gives back the way to return it. */
    take: () => () => void;
    isPart?: boolean;
    reads?: number;
    settles?: number;
}
const rows: readonly Row[] = [
    { name: "The game now", take: holdPace, reads: 7000 },
    { name: "No limit of 30", take: () => () => undefined },
    //  A second storm as the pack chooses, and as the two become one.
    { name: "Two storms", take: () => addStorm(150) },
    { name: "Two storms, meeting", take: () => addStorm(40) },
    { name: "540 lines", take: () => drawLines(540) },
    { name: "600 lines", take: () => drawLines(600) },
    { name: "756 lines", take: () => drawLines(756) },
    { name: "1080 lines", take: () => drawLines(1080) },
    { name: "No tire tracks", take: () => drawTracks(false) },
    { name: "Tire tracks", take: () => drawTracks(true) },
    { name: "Leaner round", take: drawLean, settles: 1600 },
    //  The engine builds its shaders anew for each of these.
    { name: "Smooth edges", take: () => drawSmooth(false), settles: 4000 },
    { name: "And a finer sky", take: () => drawSmooth(true), settles: 4000 },
    { name: "No storm", take: () => takeParts("storm"), isPart: true, settles: 4000 },
    { name: "No cars", take: () => takeParts("cars"), isPart: true },
    { name: "No dust", take: () => takeParts("bits"), isPart: true },
    { name: "No trees, farms", take: () => takeParts("props"), isPart: true },
    { name: "No grass", take: () => takeParts("grass"), isPart: true },
];

const board = document.createElement("div");
board.className = "probe";
const say = (html: string) => void (board.innerHTML = html);
const sign = document.createElement("div");
sign.className = "probe-sign";

async function readDevice() {
    const { userAgentData: told, userAgent, hardwareConcurrency, deviceMemory } = navigator as Navigator & { userAgentData?: { getHighEntropyValues: (names: string[]) => Promise<{ model?: string; platform?: string; platformVersion?: string }> }; deviceMemory?: number };
    const more = await told?.getHighEntropyValues(["model", "platformVersion"]).catch(() => undefined);
    const system = more?.model ? `${more.model}, ${more.platform} ${more.platformVersion?.split(".")[0]}` : (/\(([^)]+)\)/.exec(userAgent)?.[1] ?? "unknown");
    const browser = /(?:CriOS|Chrome|SamsungBrowser|Firefox|FxiOS|Version)\/\d+/.exec(/SamsungBrowser\/\d+/.exec(userAgent)?.[0] ?? userAgent)?.[0].replace("Version", "Safari") ?? "";
    const { backend } = renderer as unknown as { backend: { isWebGPUBackend?: boolean; device?: { adapterInfo?: { vendor?: string; architecture?: string } }; gl?: WebGL2RenderingContext } };
    const { gl } = backend;
    const chip = backend.isWebGPUBackend ? [backend.device?.adapterInfo?.vendor, backend.device?.adapterInfo?.architecture].filter(Boolean).join(" ") : String(gl?.getParameter(gl.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) ?? "");
    return { system: `${system} · ${browser} · ${hardwareConcurrency} cores${deviceMemory ? `, ${deviceMemory} GB` : ""}`, chip: `${backend.isWebGPUBackend ? "WebGPU" : "WebGL2"} ${chip}` };
}
const plain = (text: string) => text.replace(/[<>&]/g, "");
const tell = (value: number) => (Number.isFinite(value) ? (value < 9.95 ? value.toFixed(1) : String(Math.round(value))) : "–");

/** No wait of the room's may hold the test. */
const send = (command: Promise<unknown>) => Promise.race([command.catch(() => undefined), wait(2500)]);

async function run() {
    const from = performance.now();
    board.remove();
    document.body.append(sign);
    sign.textContent = "Starting. Do not touch the screen.";
    let isLeft = false;
    const leave = () => (isLeft ||= document.hidden);
    document.addEventListener("visibilitychange", leave);
    const found: [Row, Reading | undefined][] = [];
    const { frameRateCap } = useSettings.getState();
    stage.setSmooth?.({ hasEdges: false, hasSky: false });
    try {
        await send(sendCommand(world!, rounds.commands.drivers, { isOn: true }));
        await send(sendCommand(world!, rounds.commands.start, {}));
        await until(() => shown.stormClock > 1 && shown.cars.length > 1, 12_000);
        isPlacing = true;
        await wait(2000);
    } catch (reason) {
        console.error("The test began without its round", reason);
    }
    for (const [index, row] of rows.entries()) {
        sign.textContent = `Testing, ${index + 1} of ${rows.length}. Do not touch the screen.`;
        let back: (() => void) | undefined;
        let one: Reading | undefined;
        //  One row that fails is a dash on the screen, and the next goes on.
        try {
            if (performance.now() - from < enough) {
                useSettings.setState({ frameRateCap: null });
                beat.limit = null;
                back = row.take();
                one = await read(row.reads ?? reads, row.settles ?? settles);
            }
        } catch (reason) {
            console.error(`${row.name} was not timed`, reason);
        }
        try {
            back?.();
        } catch (reason) {
            console.error(`${row.name} was not put back`, reason);
        }
        found.push([row, one]);
    }
    useSettings.setState({ frameRateCap });
    beat.limit = 30;
    document.removeEventListener("visibilitychange", leave);
    isPlacing = false;
    stage.setSmooth?.();
    sign.remove();
    const { system, chip } = await readDevice().catch(() => ({ system: "Unknown device", chip: "Unknown graphics" }));
    const line = ([{ name }, one]: [Row, Reading | undefined]) => `<tr><th>${name}</th>${[one?.pictures, one?.worst, one?.card, one?.page].map((value) => `<td>${tell(value ?? Number.NaN)}</td>`).join("")}</tr>`;
    const table = (title: string, isPart: boolean) => `<table><tr><th>${title}</th><td>Pictures a second</td><td>Longest wait</td><td>Graphics</td><td>Processor</td></tr>${found.filter(([row]) => !!row.isPart === isPart).map(line).join("")}</table>`;
    const game = found[0]?.[1];
    const notes = [isLeft && "The page was left during the test. Run it again.", shown.cars.length < 8 && `Only ${shown.cars.length} cars were there.`, !drawing.isBare && "This phone is not on Minimum."].filter(Boolean).join(" ");
    say(`<div class="probe-page"><h1>${game ? `${tell(game.pictures)} pictures a second, longest wait ${tell(game.worst)}` : "The game itself was not timed"}</h1>
        <p>${plain(system)}<br>${plain(chip)}, ${game?.lines ?? "–"} lines, page ${window.innerWidth}×${window.innerHeight} at ${Number(window.devicePixelRatio.toFixed(2))}</p>
        ${notes ? `<p><b>${notes}</b></p>` : ""}
        <div class="probe-tables">${table("The whole picture", false)}${table("One thing left out", true)}</div>
        <p>Waits and work in thousandths of a second: 33 is 30 pictures a second. <b>Take a screenshot of this page.</b></p><button>Close and play</button></div>`);
    //  Settings, Video has the smoother picture on this link, to be seen by eye as well.
    board.querySelector("button")!.addEventListener("click", () => board.remove());
    document.body.append(board);
    Object.assign(window, { probed: { took: Math.round(performance.now() - from), rows: found.map(([{ name }, one]) => ({ name, ...one })) } });
}

stage.place = place;
say(`<div class="probe-page"><h1>Too Close, speed test</h1><p>It takes about two minutes. Hold the phone as you play, tap once, then do not touch it.</p><button disabled>Getting ready</button></div>`);
document.body.append(board);
void until(() => world && stage.parts && shown.mine && useLoading.getState().shadersCompiled && (storms.areReady || storms.hasFailed), 120_000).then(() => {
    const button = board.querySelector("button")!;
    button.disabled = false;
    button.textContent = "Start the test";
    button.addEventListener("click", () => void run(), { once: true });
});
