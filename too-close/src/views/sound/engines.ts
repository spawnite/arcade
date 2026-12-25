import { exponential, readInput } from "@spawnite/engine/core";
import { car as drive, CarMode } from "../../car/drive";
import { driving } from "../../car/inputs";
import { canDriveIn } from "../../round/roundRecord";
import { shown, type ShownCar } from "../scene";
import { clamp, findCar, readPan, type Loop, type Mix } from "./mix";

// Firing pulses per second per metre per second. The V8 fires four times
// per revolution. A shift drops the pitch by roughly a third.
const ratios = [21, 13.2, 10, 7.55];
const shiftUp = [12, 20, 26];
const shiftDown = [0, 8, 14, 21];

class Transmission {
    private gear = 0;
    private shiftedAt = -1;
    private speed = 0;
    load = 0;
    private frequency = 61;
    level = 0;

    step(car: ShownCar, now: number, throttle?: number) {
        const pace = Math.min(drive.boostTopSpeed + 2, Math.abs(car.speed));
        const seconds = Math.max(0.001, shown.delta);
        const pull = car.isMine
            ? canDriveIn(shown.phase) ? clamp(throttle ?? readInput(car.entity, driving.inputs.throttle)) : 0
            : clamp((pace - this.speed) / (seconds * drive.push) + 0.35);
        this.speed = pace;
        const boost = car.isBoosting && car.boost > 0.02 ? 1 : 0;
        this.load += (Math.max(boost, pull) - this.load) * (1 - exponential(-seconds * 9));
        const free = car.mode !== CarMode.Ground || car.above > 0;
        if (!free && now - this.shiftedAt > 0.5) {
            const gear = this.gear;
            if (gear < shiftUp.length && pace > shiftUp[gear] + boost) this.gear++;
            else if (pace < shiftDown[gear]) this.gear--;
            if (gear !== this.gear) this.shiftedAt = now;
        }
        const bite = clamp((now - this.shiftedAt) / 0.14);
        const spin = Math.min(32, Math.abs(car.slide) * (car.isDrifting ? 2.3 : 0.58));
        const running = Math.max(61 + this.load * 36, pace * ratios[this.gear] + 31 * this.load + 38 * boost + spin);
        // A short hop unloads the crank. Hold the last revs through the jump,
        // then let them fall as the driver tumbles out of the funnel.
        const flying = car.mode === CarMode.Lifted || car.isTumbling || car.isComingDown;
        const target = flying ? 128 : free ? 348 : Math.min(370, running);
        this.frequency += (target - this.frequency) * (1 - exponential(-seconds * (flying ? 1.7 : free ? 3 : 14)));
        this.level = (0.68 + this.load * 0.29 + boost * 0.05) * (0.53 + 0.47 * bite) * (flying ? 0.25 : free ? 0.84 : 1);
        return this.frequency;
    }
}

class Rival {
    readonly transmission = new Transmission();
    readonly motor: Loop;
    seat = -1;
    rank = -1;
    distance = Infinity;

    constructor(mix: Mix, index: number) {
        this.motor = mix.loop(`rival-${1 + index % 3}`, true);
    }

    step(mine: ShownCar, now: number) {
        const car = findCar(this.seat);
        if (!car || this.rank < 0) {
            this.seat = -1;
            this.motor.level.setTargetAtTime(0, now, 0.075);
            return;
        }
        const { distance, motor } = this;
        const dx = car.position.x - mine.position.x;
        const dz = car.position.z - mine.position.z;
        const closing = ((mine.velocity.x - car.velocity.x) * dx + (mine.velocity.z - car.velocity.z) * dz) / Math.max(1, distance);
        const doppler = 343 / (343 - Math.min(85, Math.max(-85, closing)));
        const tuning = 0.86 + ((car.seat * 17) % 11) * 0.027;
        const pitch = this.transmission.step(car, now) * tuning * doppler;
        const clear = this.rank < 3;
        const share = clear ? 1 - this.rank * 0.18 : 0.15 / (this.rank - 2);
        const range = distance / 12;
        const falloff = clamp((65 - distance) / 44) / (1 + range * Math.sqrt(range));
        const pass = 1 + 0.31 * clamp(Math.abs(closing) / drive.topSpeed);
        const level = 0.64 * pass * share * falloff * this.transmission.level;
        motor.pan?.setTargetAtTime(0.92 * readPan(car.position.x, car.position.z), now, 0.041);
        motor.cutoff?.setTargetAtTime(clear ? 800 + 9800 / (1 + distance * 0.12) : 680, now, 0.11);
        motor.follow(level, Math.max(0.43, pitch / 200));
    }
}

class Boost {
    private readonly blower: Loop;
    private active = false;
    private startedAt = -Infinity;
    stoppedAt = -Infinity;
    private surge?: GainNode;

    constructor(private readonly mix: Mix) {
        this.blower = mix.loop("blower");
    }

    step(mine: ShownCar, now: number) {
        const canDrive = canDriveIn(shown.phase) && mine.mode !== CarMode.Lifted;
        const airborne = mine.mode === CarMode.Air || mine.above > 0.12;
        // Holding boost on an empty tank burns each tick of refill. Let the
        // sputter finish before another short charge can fire the intake.
        const empty = mine.boost <= 0.011;
        const firing = canDrive && mine.isBoosting && (this.active ? !empty : mine.boost > 0.04);
        if (firing && !this.active && now - this.startedAt > 0.23) {
            this.active = true;
            this.startedAt = now;
            this.surge = this.mix.once(airborne ? "jet" : "surge", {
                level: airborne ? 0.47 : 0.52,
                rate: 0.95 + 0.09 * Math.random(),
                priority: 3,
                underImpact: true,
            });
        } else if (!firing && this.active) {
            this.active = false;
            this.stoppedAt = now;
            this.surge?.gain.setTargetAtTime(0, now, 0.026);
            if (canDrive) this.mix.once(empty ? "sputter" : "vent", {
                level: airborne ? 0.16 : empty ? 0.43 : 0.41,
                underImpact: true,
                rate: 0.89 + 0.14 * Math.random(),
                priority: 3,
            });
        }
        const climb = clamp((now - this.startedAt) / drive.boostSeconds);
        const push = !this.active ? 0 : airborne ? 0.22 : 0.32 + 0.13 * climb;
        this.blower.follow(push, 0.75 + 0.32 * climb + 0.23 * clamp(mine.speed / drive.boostTopSpeed));
    }
}

export class Engines {
    private readonly idle: Loop;
    private readonly torque: Loop;
    private readonly roar: Loop;
    private readonly own = new Transmission();
    private readonly boost: Boost;
    private onThrottle = false;
    private lastCrackle = -Infinity;
    private readonly rivals: Rival[];
    private readonly nearest: ShownCar[] = [];
    private readonly ranges = new Float32Array(5);

    constructor(private readonly mix: Mix) {
        this.boost = new Boost(mix);
        this.idle = mix.loop("idle");
        this.torque = mix.loop("torque");
        this.roar = mix.loop("roar");
        this.rivals = Array.from({ length: this.ranges.length }, (_, index) => new Rival(mix, index));
    }

    /** Keep each car on its own recording as it trades places with another.
     * Three clear motors and two distant ones leave room for impact layers. */
    private placeRivals(mine: ShownCar) {
        let count = 0;
        for (const car of shown.cars) {
            if (car === mine) continue;
            const away = car.position.distanceTo(mine.position);
            if (away > 70) continue;
            let index = count;
            while (index > 0 && away < this.ranges[index - 1]) {
                if (index < this.ranges.length) {
                    this.nearest[index] = this.nearest[index - 1];
                    this.ranges[index] = this.ranges[index - 1];
                }
                index--;
            }
            if (index < this.ranges.length) {
                this.nearest[index] = car;
                this.ranges[index] = away;
                count = Math.min(count + 1, this.ranges.length);
            }
        }
        for (const rival of this.rivals) {
            rival.rank = -1;
            for (let index = 0; index < count; index++) {
                if (this.nearest[index].seat !== rival.seat) continue;
                rival.rank = index;
                rival.distance = this.ranges[index];
                break;
            }
        }
        for (let index = 0; index < count; index++) {
            let free: Rival | undefined;
            for (const rival of this.rivals) {
                if (rival.rank === index) {
                    free = undefined;
                    break;
                }
                if (rival.rank < 0) free = rival;
            }
            if (!free) continue;
            free.rank = index;
            free.seat = this.nearest[index].seat;
            free.distance = this.ranges[index];
        }
    }

    step(mine: ShownCar, now: number, throttle?: number) {
        const frequency = this.own.step(mine, now, throttle);
        const { load } = this.own;
        if (this.mix.running) this.boost.step(mine, now);
        if (load > 0.64) this.onThrottle = true;
        if (this.onThrottle && load < 0.42) {
            this.onThrottle = false;
            if (mine.mode === CarMode.Ground && mine.speed > 10 && now - this.boost.stoppedAt > 0.37 && now - this.lastCrackle > 0.68) {
                this.lastCrackle = now;
                this.mix.once("overrun", { level: 0.10 + 0.13 * clamp(frequency / 300), rate: 0.71 + frequency / 740, priority: 2, underImpact: true });
            }
        }
        const running = clamp((frequency - 75) / 78);
        const high = clamp((frequency - 147) / 119);
        const power = this.mix.engineLevel * this.own.level * (0.39 + 0.0004 * frequency);
        // Match each take to the firing rate measured in the recording.
        this.idle.follow(power * Math.sqrt(1 - running), Math.min(2, frequency / 80));
        this.torque.follow(power * Math.sqrt(running) * (1 - (0.42 + 0.37 * load) * high), frequency / 160);
        this.roar.follow(power * Math.sqrt(high) * (0.17 + 0.72 * load), Math.max(0.38, frequency / 282));
        this.placeRivals(mine);
        for (const rival of this.rivals) rival.step(mine, now);
    }
}
