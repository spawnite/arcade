import { hornMost, isSamePress } from "../../car/trucks";
import { shown, type ShownCar } from "../scene";
import { clamp, readPan, type Mix } from "./mix";

/** Three neighbors in the list lie well apart, and no two trucks agree. */
export const readHornPitch = (paint: number) => 0.82 + ((paint * 5) % 12) * 0.033;

//  In the recordings' own seconds. A tap is the start and the end, whose fades
//  add up to one short honk; a held horn has the loop between them.
export const joinsAt = 0.26;
const fades = 0.024;
const loop = { from: 0.16, to: 2.08, turns: 131 };
/** More than this many at once is one rough buzz. */
const most = 3;

/** When a horn let go of at `at` ends: a tap where its own fade is, a held one
 *  as its two notes come round together, so that nothing clicks. */
export function readRelease({ join, at, rate }: { join: number; at: number; rate: number }) {
    if (at <= join) return { isTap: true, endsAt: join };
    const turn = (loop.to - loop.from) / (loop.turns * rate);
    return { isTap: false, endsAt: join + Math.max(2, Math.ceil((at - join) / turn)) * turn };
}

/** A long horn comes down by 3 dB, so the road is heard behind it. */
export function readEase(held: number) {
    const u = clamp((held - 1.5) / 3);
    return 10 ** ((-3 * u * u * (3 - 2 * u)) / 20);
}

/** Which of these horns stops where they are too many: the farthest, and never the driver's own. */
export function pickDropped<Each extends { isMine: boolean; distance: number }>(horns: readonly Each[]): Each | undefined {
    if (horns.length <= most) return undefined;
    return horns.filter(({ isMine }) => !isMine).sort((a, b) => b.distance - a.distance)[0];
}

/** How a truck's horn reaches the driver from where it stands: the driver's own
 *  twice as strong, over the revs and the wind. */
function readPlace(car: ShownCar, mine: ShownCar) {
    const distance = car.position.distanceTo(mine.position);
    const range = distance / 16;
    const near = 1 / (1 + range * Math.sqrt(range));
    return { distance, level: (car.isMine ? 0.96 : 0.48) * near, cutoff: 1200 + 9000 * near, pan: readPan(car.position.x, car.position.z) * 0.8 * clamp(distance / 8) };
}

interface Horn {
    car: ShownCar;
    /** Which press of that truck's it is. */
    honkedAt: number;
    isMine: boolean;
    distance: number;
    rate: number;
    startedAt: number;
    /** When the start hands over to the loop, or to the end. */
    join: number;
    /** When it is silent but for the field's answer. */
    until: number;
    isLetGo: boolean;
    gain: GainNode;
    filter: BiquadFilterNode;
    side: StereoPannerNode;
    letGo: () => void;
    drop: () => void;
}

/** Every truck's horn: as long as its driver holds it. */
export class Horns {
    private horns: Horn[] = [];
    /** The driver's own, pressed as the page's first touch: the browser wakes the sound a moment after it. */
    private unheard?: ShownCar;

    constructor(private readonly mix: Mix) {}

    start(car: ShownCar, mine: ShownCar) {
        const { mix } = this;
        const { context } = mix;
        const [first, held, last] = ["hornstart", "hornhold", "hornend"].map((name) => mix.findTake(name));
        const { distance, level, cutoff, pan } = readPlace(car, mine);
        if (car.isMine) this.unheard = mix.running ? undefined : car;
        //  Still down: the room heard the same press late.
        if (car.isMine && this.horns.some((horn) => horn.car === car && !horn.isLetGo)) return;
        if (!first || !held || !last || !mix.running || level < 0.004) return;
        const now = context.currentTime;
        const { isMine, honkedAt } = car;
        const dropped = pickDropped([...this.horns.filter(({ until }) => now < until), { isMine, distance, drop: undefined }]);
        if (dropped && !dropped.drop) return;
        dropped?.drop?.();
        const priority = distance < 60 ? 3 : 1;
        if (!mix.makeRoom(priority)) return;

        const rate = readHornPitch(car.paint);
        const gain = context.createGain();
        const filter = context.createBiquadFilter();
        const side = context.createStereoPanner();
        gain.gain.value = level;
        filter.frequency.value = cutoff;
        filter.Q.value = -3;
        side.pan.value = pan;
        gain.connect(filter).connect(side).connect(mix.background);
        const play = (buffer: AudioBuffer, into: AudioNode) => {
            const source = context.createBufferSource();
            source.buffer = buffer;
            source.playbackRate.value = rate;
            source.connect(into);
            return source;
        };
        const holds = context.createGain();
        holds.connect(gain);
        const starts = play(first, gain);
        const loops = play(held, holds);
        const ends = play(last, gain);
        const join = now + joinsAt / rate;
        loops.loop = true;
        loops.loopStart = loop.from;
        loops.loopEnd = loop.to;
        const endLoop = (at: number) => {
            holds.gain.cancelScheduledValues(0);
            holds.gain.setValueAtTime(1, at);
            holds.gain.linearRampToValueAtTime(0, at + fades / rate);
            loops.stop(at + fades / rate);
        };
        starts.start(now);
        loops.start(join);
        //  A page nobody looks at draws no picture that would let go of it.
        const latest = now + hornMost + 1;
        endLoop(latest);

        const stop = (at?: number) => {
            for (const source of [starts, loops]) source.stop(at);
            if (horn.isLetGo) ends.stop(at);
            this.horns = this.horns.filter((each) => each !== horn);
        };
        const leave = mix.hold({ gain, priority, stop });
        const forget = () => {
            leave();
            side.disconnect();
            this.horns = this.horns.filter((each) => each !== horn);
        };
        const horn: Horn = {
            car, honkedAt, isMine, distance, rate, startedAt: now, join, until: latest, isLetGo: false, gain, filter, side,
            letGo: () => {
                horn.isLetGo = true;
                if (context.currentTime >= latest) return forget();
                const { isTap, endsAt } = readRelease({ join, at: context.currentTime, rate });
                if (isTap) loops.stop();
                else endLoop(endsAt);
                horn.until = endsAt + fades / rate;
                ends.onended = forget;
                ends.start(endsAt);
            },
            drop: () => {
                const at = context.currentTime;
                gain.gain.cancelScheduledValues(at);
                gain.gain.setValueAtTime(gain.gain.value, at);
                gain.gain.linearRampToValueAtTime(0, at + 0.03);
                stop(at + 0.03);
                leave();
            },
        };
        this.horns.push(horn);
        mix.note(`~ horn ${level.toFixed(2)}`);
    }

    /** Lets go of each horn whose driver did, and carries the others with their trucks. */
    step() {
        const now = this.mix.context.currentTime;
        const { unheard } = this;
        this.unheard = undefined;
        if (unheard && shown.mine === unheard && (unheard.isHornHeld || unheard.honkAge < 0.4)) this.start(unheard, unheard);
        for (const horn of [...this.horns]) {
            if (horn.isLetGo) continue;
            const { car } = horn;
            const isOn = shown.cars.includes(car) && car.isHornHeld && (car.isMine || isSamePress(car.honkedAt, horn.honkedAt));
            if (!shown.mine || !isOn) {
                horn.letGo();
                this.mix.note(`. horn let go after ${(now - horn.startedAt).toFixed(2)}`);
                continue;
            }
            if (now < horn.join) continue;
            const { distance, level, cutoff, pan } = readPlace(car, shown.mine);
            horn.distance = distance;
            horn.gain.gain.setTargetAtTime(level * readEase(now - horn.startedAt), now, 0.05);
            horn.filter.frequency.setTargetAtTime(cutoff, now, 0.05);
            horn.side.pan.setTargetAtTime(pan, now, 0.05);
        }
    }
}
