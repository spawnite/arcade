import { runAfterLoadingScreen, waitForSpareTime } from "@spawnite/engine";
import { cosine, measureLength, sine } from "@spawnite/engine/core";
import { sight } from "../sight";
import { shown, type ShownCar } from "../scene";
import { storms } from "../storm/storms";

const files = import.meta.glob<string>("../../assets/sounds/*.ogg", { eager: true, query: "?url", import: "default" });

const kindOf = (name: string) => name.split("-")[0]!;

/** What a round's first seconds play beside the loops, so it comes with the page. The rest,
 *  the blows and the breakage, comes once the lobby shows and leaves the load its line. */
const isFirst = (kind: string) => ["hornstart", "hornhold", "hornend", "wind", "count", "clock", "go", "ignition", "launch", "last", "grip", "surge"].includes(kind);
/** What a car sounds on its first drive and boost, so it comes first of the rest. */
const isNext = (kind: string) => ["jet", "vent", "sputter", "overrun"].includes(kind);
/** A blow may come while a match still fills: one take of each kind comes before the rest. */
const isFirstBlow = (kind: string, name: string) => ["crumple", "chassis", "clatter", "fragments", "nose", "panel", "land"].includes(kind) && name.endsWith("-1");
/** Of a second storm alone: a page that can meet none loads none of it. */
const isOfSecond = (kind: string) => ["rift", "touchdown", "confluence", "satellite"].includes(kind);

/** How many recordings are on their way at once after the loading screen: all at once held the page as it lifted. */
const lanes = 3;
/** One that has no answer by then gives its place to the next, milliseconds. */
const longestWait = 20_000;

export const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** The driver hears from the car. The camera sets left and right even in a spin. */
export function readPan(x: number, z: number) {
    const mine = shown.mine;
    if (!mine) return 0;
    const dx = x - mine.position.x;
    const dz = z - mine.position.z;
    const right = sight.camera?.matrixWorld.elements;
    const across = right ? dx * right[0] + dz * right[2] : dx * cosine(mine.yaw) - dz * sine(mine.yaw);
    return across / Math.max(1, measureLength(dx, dz));
}

export function findCar(seat: number): ShownCar | undefined {
    for (const car of shown.cars) if (car.seat === seat) return car;
    return undefined;
}

export class Loop {
    readonly source: AudioBufferSourceNode;
    readonly gain: GainNode;
    readonly level: AudioParam;
    readonly pan?: AudioParam;
    readonly cutoff?: AudioParam;

    constructor(bus: AudioNode, placed: boolean) {
        const { context } = bus;
        this.source = context.createBufferSource();
        this.source.loop = true;
        const gain = context.createGain();
        this.gain = gain;
        this.level = gain.gain;
        this.level.value = 0;
        this.source.connect(gain);
        if (placed) {
            const filter = context.createBiquadFilter();
            filter.Q.value = -3;
            this.cutoff = filter.frequency;
            this.cutoff.value = 14000;
            const side = context.createStereoPanner();
            this.pan = side.pan;
            gain.connect(filter).connect(side).connect(bus);
        } else gain.connect(bus);
    }

    follow(level: number, rate: number) {
        const now = this.source.context.currentTime;
        this.level.setTargetAtTime(level, now, 0.052);
        this.source.playbackRate.setTargetAtTime(rate, now, 0.038);
    }
}

interface Take {
    name: string;
    buffer: AudioBuffer;
}

interface Bag {
    takes: Take[];
    left: number;
    last?: Take;
}

interface CueOptions {
    level: number;
    pan?: number;
    cutoff?: number;
    rate?: number;
    from?: number;
    duration?: number;
    at?: number;
    priority?: number;
    playOnResume?: boolean;
    underImpact?: boolean;
}

/** One sound in the mixer's count, of however many sources. */
export interface Voice {
    gain: GainNode;
    priority: number;
    stop: (at?: number) => void;
}

export class Mix {
    readonly context: BaseAudioContext;
    readonly out: GainNode;
    readonly recording?: GainNode;
    readonly engineLevel: number;
    private readonly fullLevel: number;
    private readonly bed: GainNode;
    private readonly main: GainNode;
    private readonly loops: Loop[] = [];
    private readonly bags = new Map<string, Bag>();
    private readonly voices = new Set<Voice>();
    private disposed = false;
    private sceneLevel = 1;
    private hasRest = false;
    private hasSecond = false;
    private stopWaiting?: () => void;
    /** Recordings that come after the loading screen, the next one first, and how many are under way. */
    private queue: string[] = [];
    private underWay = 0;
    private readonly isFilm: boolean;

    constructor(destination: AudioNode, recording: boolean) {
        const { context } = destination;
        this.isFilm = recording;
        this.context = context;
        this.bed = context.createGain();
        this.main = context.createGain();
        // The driver's engine sits ahead of the steady wind and road noise.
        // Keep the film at its original levels.
        this.fullLevel = recording ? 1 : 0.405;
        this.engineLevel = recording ? 1 : 2.68;
        const sum = recording ? this.main : context.createGain();
        if (recording) this.bed.connect(sum);
        else {
            const background = context.createGain();
            background.gain.value = 0.59;
            // Leave space for speech above the rumble, even with chat off.
            const presence = context.createBiquadFilter();
            presence.type = "peaking";
            presence.frequency.value = 2000;
            presence.Q.value = 0.7;
            presence.gain.value = -3.5;
            this.bed.connect(presence).connect(background).connect(sum);
            this.main.connect(sum);
            // A live recorder taps the film mix without changing the driver's mix.
            if (import.meta.env?.DEV) {
                const film = context.createGain();
                this.bed.connect(film);
                this.main.connect(film);
                this.recording = this.limit(film);
            }
        }
        this.out = this.limit(sum);
        this.out.gain.value = this.fullLevel;
        this.out.connect(destination);
    }

    private limit(sum: GainNode) {
        const { context } = this;
        const output = context.createGain();
        sum.gain.value = 0.85;
        // Keep quiet passages intact. Round off only overlapping peaks, without
        // raising the wind between hits as automatic makeup gain would.
        const limit = context.createWaveShaper();
        limit.curve = Float32Array.from({ length: 4097 }, (_, index) => {
            const sample = index / 2048 - 1;
            const over = Math.abs(sample) - 0.53;
            return over < 0 ? sample : Math.sign(sample) * (0.53 + 0.28 * sine(Math.min(Math.PI / 2, over / 0.28)));
        });
        limit.oversample = "2x";
        sum.connect(limit).connect(output);
        return output;
    }

    // Offline rendering pauses between pictures to advance the game. It
    // has no gesture gate, so it can schedule cues while paused.
    get running() {
        return this.context.state === "running" || "startRendering" in this.context;
    }

    async ready() {
        await Promise.all(this.loads.values());
    }

    loop(name: string, placed = false) {
        const loop = new Loop(this.bed, placed);
        this.loops.push(loop);
        void this.decode(name).then((buffer) => {
            if (this.disposed) return;
            loop.source.buffer = buffer;
            // Offset the cars so two idling side by side never play in unison.
            loop.source.start(0, Math.random() * buffer.duration);
        });
        return loop;
    }

    private readonly loads = new Map<string, Promise<AudioBuffer>>();

    private decode(name: string, priority: RequestPriority = "auto") {
        const existing = this.loads.get(name);
        if (existing) return existing;
        const url = files[`../../assets/sounds/${name}.ogg`];
        if (!url) throw new Error(`Missing chase recording ${name}.ogg`);
        const loading = fetch(url, { priority, ...(priority === "low" ? { signal: AbortSignal.timeout(longestWait) } : {}) }).then(async (response) => {
            if (!response.ok) throw new Error(`Cannot load ${name}.ogg (${response.status})`);
            return this.context.decodeAudioData(await response.arrayBuffer());
        });
        this.loads.set(name, loading);
        return loading;
    }

    loadCues() {
        //  A film's sound is all in before its first picture.
        const isLive = !this.isFilm && !("startRendering" in this.context);
        this.loadKinds((kind) => !isLive || isFirst(kind));
        if (isLive)
            this.stopWaiting = runAfterLoadingScreen(() => {
                this.hasRest = true;
                this.loadLater(isNext);
                this.loadLater(isFirstBlow);
                this.loadLater(() => true);
            });
        else this.hasRest = true;
    }

    /** The sounds of a second storm, once one may come (storms.ts). */
    loadSecond() {
        if (this.hasSecond || !this.hasRest || !storms.mayCome) return;
        this.hasSecond = true;
        this.loadLater(isOfSecond);
    }

    /** The recordings that nobody has asked for yet. */
    private findNew(isWanted: (kind: string, name: string) => boolean) {
        return Object.keys(files)
            .map((path) => path.slice(path.lastIndexOf("/") + 1, -4))
            .filter((name) => !this.loads.has(name) && !this.queue.includes(name) && isWanted(kindOf(name), name) && (storms.mayCome || !isOfSecond(kindOf(name))));
    }

    private loadKinds(isWanted: (kind: string) => boolean) {
        for (const name of this.findNew(isWanted)) void this.bring(name);
    }

    private async bring(name: string, priority?: RequestPriority) {
        const buffer = await this.decode(name, priority);
        if (this.disposed) return;
        const kind = kindOf(name);
        let bag = this.bags.get(kind);
        if (!bag) {
            bag = { takes: [], left: 0 };
            this.bags.set(kind, bag);
        }
        bag.takes.push({ name, buffer });
    }

    /** Brings them a few at a time beside the pictures. */
    private loadLater(isWanted: (kind: string, name: string) => boolean) {
        this.queue.push(...this.findNew(isWanted));
        while (this.underWay < lanes && this.queue.length > 0) this.bringNext();
    }

    private bringNext() {
        const name = this.disposed ? undefined : this.queue.shift();
        if (!name) return;
        this.underWay++;
        const goOn = () =>
            void waitForSpareTime(() => {
                this.underWay--;
                this.bringNext();
            });
        this.bring(name, "low").then(goOn, (why: unknown) => {
            console.error(why);
            goOn();
        });
    }

    private draw(kind: string) {
        const bag = this.bags.get(kind);
        if (!bag) {
            //  It is wanted now, so it comes next.
            const isIt = (name: string) => kindOf(name) === kind;
            if (this.queue.some(isIt)) this.queue = [...this.queue.filter(isIt), ...this.queue.filter((name) => !isIt(name))];
            return;
        }
        const { takes } = bag;
        // Each draw moves the chosen take to the end of the remaining pool.
        // At a refill, the previous take is at zero, so skip that slot once.
        const skip = !bag.left && bag.last && takes.length > 1 ? 1 : 0;
        if (!bag.left) bag.left = takes.length;
        const index = skip + Math.floor(Math.random() * (bag.left - skip));
        const take = takes[index];
        takes[index] = takes[--bag.left];
        takes[bag.left] = take;
        bag.last = take;
        return take;
    }

    /** Whether one more voice fits: the least of them gives way to it. */
    makeRoom(priority: number) {
        if (this.loops.length + this.voices.size < 24) return true;
        const { currentTime } = this.context;
        let quietest: Voice | undefined;
        for (const voice of this.voices)
            if (!quietest || voice.priority < quietest.priority) quietest = voice;
        if (!quietest || quietest.priority > priority) return false;
        quietest.gain.gain.setTargetAtTime(0, currentTime, 0.004);
        quietest.stop(currentTime + 0.02);
        this.voices.delete(quietest);
        return true;
    }

    /** A sound made elsewhere, in the count until what this gives back is called. */
    hold(voice: Voice) {
        this.voices.add(voice);
        return () => void this.voices.delete(voice);
    }

    /** A recording of one take, once it is here. */
    findTake(name: string) {
        return this.bags.get(name)?.takes[0]?.buffer;
    }

    /** Where what the driver hears past their own engine goes. */
    get background(): AudioNode {
        return this.bed;
    }

    /** The film's record of what sounded when. */
    note(line: string) {
        if (import.meta.env?.DEV) (window as unknown as { film?: { log: unknown[] } }).film?.log?.push([performance.now(), line]);
    }

    once(kind: string, options: CueOptions) {
        const { level, pan, rate = 1, from = 0, cutoff, priority = 1 } = options;
        const { context } = this;
        if (level < 0.004 || (!options.playOnResume && !this.running)) return;
        if (!this.makeRoom(priority)) return;
        const take = this.draw(kind);
        if (!take || from >= take.buffer.duration) return;
        const at = Math.max(context.currentTime, options.at ?? 0);
        const source = context.createBufferSource();
        source.buffer = take.buffer;
        source.playbackRate.value = rate;
        const gain = context.createGain();
        gain.gain.value = from > 0.004 ? 0 : level;
        if (from > 0.004) gain.gain.linearRampToValueAtTime(level, at + 0.015);
        if (options.duration !== undefined) {
            gain.gain.setValueAtTime(level, at + options.duration - 0.08);
            gain.gain.linearRampToValueAtTime(0, at + options.duration);
        }
        let end: AudioNode = source.connect(gain);
        if (cutoff !== undefined) {
            const filter = context.createBiquadFilter();
            filter.frequency.value = cutoff;
            filter.Q.value = -3;
            end = end.connect(filter);
        }
        if (pan !== undefined) {
            const side = context.createStereoPanner();
            side.pan.value = pan;
            end = end.connect(side);
        }
        end.connect(options.underImpact ? this.bed : this.main);
        source.onended = this.hold({ gain, priority, stop: (when) => source.stop(when) });
        source.start(at, Math.max(0, from));
        if (options.duration !== undefined) source.stop(at + options.duration);
        this.note(`~ ${take.name} ${level.toFixed(2)}`);
        return gain;
    }

    setSceneLevel(level: number) {
        if (this.sceneLevel === level) return;
        this.sceneLevel = level;
        this.out.gain.setTargetAtTime(level * this.fullLevel, this.context.currentTime, 0.13);
        this.recording?.gain.setTargetAtTime(level, this.context.currentTime, 0.13);
    }

    /** Schedule the dip on the same audio clock as the impact. */
    duck(depth: number, seconds: number) {
        const now = this.context.currentTime;
        const { gain } = this.bed;
        const before = gain.value;
        gain.cancelScheduledValues(now);
        gain.setValueAtTime(before, now);
        gain.linearRampToValueAtTime(depth, now + 0.007);
        gain.setValueAtTime(depth, now + seconds * 0.28);
        gain.linearRampToValueAtTime(1, now + seconds);
    }

    dispose() {
        this.disposed = true;
        this.stopWaiting?.();
        for (const loop of this.loops) if (loop.source.buffer) loop.source.stop();
        for (const voice of this.voices) voice.stop();
        this.out.disconnect();
        this.recording?.disconnect();
    }
}
