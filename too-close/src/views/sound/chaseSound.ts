import { AudioBusName, findAudioMixer } from "@spawnite/engine";
import { slam } from "../../car/drive";
import { RoundPhase } from "../../round/roundRecord";
import { isAimedAt } from "../duel";
import { ChaseEvent, hear, type ChaseNote } from "../events";
import { isFilm } from "../film";
import { shown, type ShownCar } from "../scene";
import { Engines } from "./engines";
import { recordHeldSound, type Driver } from "./heldSound";
import { Finale } from "./finale";
import { Horns } from "./horns";
import { Impacts } from "./impacts";
import { clamp, findCar, Mix, readPan } from "./mix";
import { Road } from "./road";
import { Receiver } from "./receiver";
import { wakeSound } from "./wake";
import { Weather } from "./weather";

export class ChaseSound {
    readonly mix: Mix;
    private readonly engines: Engines;
    private readonly weather: Weather;
    private readonly impacts: Impacts;
    private readonly horns: Horns;
    private readonly stopHearing: () => void;
    private readonly stopWaking: () => void;
    private readonly leans = new Map<number, GainNode>();
    private warning = -1;
    private readonly road: Road;
    private readonly receiver: Receiver;
    private readonly finale: Finale;
    private lastMixTime = -1;

    constructor(destination: AudioNode, recording = isFilm) {
        this.mix = new Mix(destination, recording);
        this.engines = new Engines(this.mix);
        this.weather = new Weather(this.mix);
        this.impacts = new Impacts(this.mix);
        this.horns = new Horns(this.mix);
        this.road = new Road(this.mix);
        this.receiver = new Receiver(this.mix, recording);
        this.finale = new Finale(this.mix);
        this.mix.loadCues();
        this.stopHearing = hear((note) => this.play(note));
        this.stopWaking = wakeSound(this.mix.context);
        if (import.meta.env?.DEV && this.mix.context instanceof AudioContext) {
            const { context, recording: out = this.mix.out } = this.mix;
            Object.assign(window, { soundDev: { context, out, clap: () => clap(context, out) } });
        }
    }

    private dropLean(seat: number) {
        this.leans.get(seat)?.gain.setTargetAtTime(0, this.mix.context.currentTime, 0.005);
        this.leans.delete(seat);
        if (this.warning === seat) this.warning = -1;
    }

    private lean(car: ShownCar, mine: ShownCar) {
        const isWarning = this.warning === car.seat;
        const distance = car.position.distanceTo(mine.position);
        const gain = this.mix.once("wind", {
            from: car.slamAge,
            level: car.isMine ? 0.23 : (isWarning ? 0.62 : 0.17) * clamp((24 - distance) / 12),
            pan: readPan(car.position.x, car.position.z) * 0.83,
            cutoff: car.isMine ? 1440 : 8800,
            priority: isWarning ? 5 : 1,
        });
        if (gain) this.leans.set(car.seat, gain);
    }

    /** A truck's tires as it is set down. */
    private land(car: ShownCar, mine: ShownCar) {
        const distance = car.position.distanceTo(mine.position);
        const range = distance / 45;
        const near = 1 / (1 + range * Math.sqrt(range));
        this.mix.once("land", {
            level: 0.2 * near,
            pan: readPan(car.position.x, car.position.z) * 0.8 * clamp(distance / 8),
            cutoff: 1200 + 9000 * near,
            rate: 1.15,
        });
    }

    /** Keep the first lunge aimed at the driver clear of their own rev. */
    private warn(mine: ShownCar) {
        const previous = findCar(this.warning);
        if (!previous || previous.slamAge > slam.windUp) this.warning = -1;
        let threat: ShownCar | undefined;
        for (const car of shown.cars) {
            if (car.isMine || car.slamAge > slam.windUp - 0.1) continue;
            if (car.slamAge > (threat?.slamAge ?? 0) && isAimedAt(car, mine)) threat = car;
        }
        if (!threat || threat.seat === this.warning) return;
        this.dropLean(this.warning);
        this.dropLean(threat.seat);
        this.dropLean(mine.seat);
        this.warning = threat.seat;
        this.lean(threat, mine);
    }

    private play({ kind, seat, by, isWall, isSeen, prop, tone, left }: ChaseNote) {
        const { mine } = shown;
        if (!mine) return;
        if (kind === ChaseEvent.Called && tone) {
            this.receiver.call(tone, left);
        } else if (kind === ChaseEvent.WindUp) {
            const car = findCar(seat);
            if (!car || (car.isMine ? this.warning !== -1 : isAimedAt(car, mine))) return;
            this.lean(car, mine);
        } else if (kind === ChaseEvent.Slammed || kind === ChaseEvent.Clashed) {
            this.dropLean(seat);
            this.dropLean(by);
        } else if (kind === ChaseEvent.Lifted && seat === mine.seat) {
            this.dropLean(this.warning);
            this.mix.once("lifted", { level: 0.69, priority: 5 });
            this.mix.duck(0.45, 0.57);
        } else if (kind === ChaseEvent.Honked || kind === ChaseEvent.Changed) {
            const car = findCar(seat);
            if (!car) return;
            if (kind === ChaseEvent.Honked) this.horns.start(car, mine);
            else this.land(car, mine);
        } else if (kind === ChaseEvent.Broke && prop) {
            this.weather.breakAt(prop, { mine, isWall, isSeen });
        }
    }

    step(driver?: Driver) {
        const { mine } = shown;
        const { context } = this.mix;
        this.mix.setSceneLevel(!mine ? 0 : shown.phase === RoundPhase.Over ? 0.48 : 1);
        if (mine) this.receiver.prime();
        this.horns.step();
        this.mix.loadSecond();
        // Prime the loops before the first gesture. A suspended clock can
        // advance briefly before the browser reports the running state.
        if (!mine || (!this.mix.running && this.lastMixTime === context.currentTime)) return;
        this.lastMixTime = context.currentTime;
        this.engines.step(mine, context.currentTime, driver?.throttle);
        this.weather.step(mine, context.currentTime, driver?.height);
        if (!this.mix.running) return;
        this.road.step(mine, context.currentTime, driver?.ground);
        this.impacts.step(mine);
        this.warn(mine);
        this.receiver.step();
        this.finale.step();
    }

    dispose() {
        this.stopHearing();
        this.stopWaking();
        this.mix.dispose();
    }
}

/** A white picture and a click at once, for proving a recording's clocks. */
function clap(context: AudioContext, into: AudioNode) {
    const board = document.createElement("div");
    board.style.cssText = "position:fixed;inset:0;background:#fff;z-index:99999";
    const click = context.createBufferSource();
    click.buffer = context.createBuffer(1, 240, context.sampleRate);
    click.buffer.getChannelData(0).forEach((_, index, all) => (all[index] = index % 24 < 12 ? 1.6 : -1.6));
    click.connect(into);
    click.start();
    document.body.append(board);
    setTimeout(() => board.remove(), 70);
}

/** The chase's sound, or nothing on a page with no Web Audio. */
export function createChaseSound() {
    const mixer = findAudioMixer();
    const sound = mixer ? new ChaseSound(mixer.buses[AudioBusName.Effects].input) : undefined;
    if (import.meta.env?.DEV && new URLSearchParams(location.search).has("held"))
        return recordHeldSound(sound, mixer?.context);
    return sound;
}
