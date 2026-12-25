import { cosine, sine } from "@spawnite/engine/core";
import { car as drive, CarMode } from "../../car/drive";
import { shown, type ShownCar } from "../scene";
import { clamp, findCar, readPan, type Loop, type Mix } from "./mix";

function readSide(car: ShownCar) {
    return readPan(car.position.x, car.position.z);
}

/** Only the strongest flank rub needs a continuous voice. Follow the two
 * drawn bodies as they slide past, even when they keep leaning together. */
function readRub(car: ShownCar, other: ShownCar) {
    const dx = other.position.x - car.position.x;
    const dz = other.position.z - car.position.z;
    if (dx * dx + dz * dz > 19 || Math.abs(other.position.y - car.position.y) > 1.35) return 0;
    const forwardX = -sine(car.yaw);
    const forwardZ = -cosine(car.yaw);
    const across = Math.abs(dz * forwardX - dx * forwardZ);
    const along = Math.abs(dx * forwardX + dz * forwardZ);
    if (across > 2.38 || along > 2.88) return 0;
    const slip = Math.abs((car.velocity.x - other.velocity.x) * forwardX + (car.velocity.z - other.velocity.z) * forwardZ);
    return clamp((slip - 0.5) / 13) * clamp((2.38 - across) / 0.32) * clamp((2.88 - along) / 0.61);
}

export class Impacts {
    private readonly scrape: Loop;
    private readonly airborne = new WeakSet<ShownCar>();

    constructor(private readonly mix: Mix) {
        this.scrape = mix.loop("scrape", true);
    }

    private slam(hit: ShownCar, attacker: ShownCar) {
        const { mix } = this;
        const local = hit.isMine || attacker.isMine;
        const other = hit.isMine ? attacker : hit;
        const mine = shown.mine;
        if (!mine) return;
        const distance = local ? 0 : mine.position.distanceTo(hit.position);
        if (distance > 62) return;
        const pan = readSide(other);
        const force = clamp(0.31 + hit.velocity.distanceTo(attacker.velocity) / 62 + Math.abs(attacker.speed) / (2 * drive.boostTopSpeed));
        const rate = (hit.isMine ? 1.09 : 1.21) - 0.31 * force;
        const at = mix.context.currentTime;
        if (!local) {
            const priority = distance < 18 ? 3 : 2;
            const level = (0.31 + force * 0.35) * clamp((62 - distance) / 44) / (1 + distance / 16);
            const cutoff = 980 + 9000 / (1 + distance / 12);
            mix.once("crumple", { level, rate, pan, cutoff, priority });
            mix.once("chassis", { level: level * 0.77, rate, pan, priority });
            if (distance < 23) mix.once(force > 0.66 ? "fragments" : "clatter", { level: level * 0.55, rate, pan, at: at + 0.04 });
            return;
        }
        mix.duck(0.31, 0.43);
        const power = 0.65 + 0.43 * force;
        // A hit through the door shakes the cabin. A hit seen over the hood
        // puts the torn metal and loose trim on the other car.
        mix.once("chassis", { level: (hit.isMine ? 0.85 : 0.63) * power, rate, priority: 5 });
        mix.once("crumple", { level: (hit.isMine ? 0.7 : 0.85) * power, rate, pan: pan * 0.69, priority: 5 });
        mix.once("fragments", {
            level: (hit.isMine ? 0.61 : 0.54) * power, rate: rate * 1.06, pan: pan * 0.86,
            at: at + 0.017 + Math.random() * 0.035, priority: 4,
        });
        mix.once("clatter", {
            level: hit.isRolling ? 0.65 : 0.29 + 0.21 * force,
            rate: rate * (0.76 + Math.random() * 0.3),
            pan: pan * 0.71,
            at: at + 0.105 + Math.random() * 0.16,
            priority: 4,
        });
    }

    private bump(car: ShownCar, mine: ShownCar) {
        const other = findCar(car.contactSeat);
        if (!other || car.contactSpeed < 1.5) return;
        // Both drivers get the same mark. Prefer the listener's side of it.
        const paired = other.contactAge === 0 && other.contactSeat === car.seat;
        if (paired && !car.isMine && (other.isMine || car.seat > other.seat)) return;
        if (Math.min(car.blowAge, car.struckAge, other.blowAge, other.struckAge) < 0.3) return;
        const local = car.isMine || other.isMine;
        const distance = local ? 0 : mine.position.distanceTo(car.position);
        if (distance > 45 || (!local && car.contactSpeed < 3 && distance > 10)) return;
        const force = clamp(car.contactSpeed / 24);
        const level = (0.17 + force * 0.59) * (local ? 1 : clamp((45 - distance) / 30) / (1 + distance / 12));
        const rate = 1.19 - 0.4 * force + Math.random() * 0.09;
        const pan = readSide(car.isMine ? other : car) * (local ? 0.74 : 1);
        const priority = !local ? 2 : force > 0.43 ? 4 : 3;
        const nose = !car.contactSide && car.contactSpeed > 4;
        this.mix.once(nose ? "nose" : "panel", { level, rate, pan, priority, cutoff: 9600 / (1 + distance / 9) });
        if (car.contactSpeed < 4) return;
        this.mix.once("chassis", { level: level * (nose ? 0.83 : 0.68), rate: rate * 0.91, pan, priority });
        if (local && force > 0.43) this.mix.duck(0.62 - force * 0.23, 0.26);
        if (force > 0.28 && distance < 18) {
            this.mix.once(force > 0.69 ? "fragments" : "clatter", {
                level: level * 0.71, rate, pan, priority: priority - 1,
                at: this.mix.context.currentTime + 0.032 + Math.random() * 0.067,
            });
        }
    }

    /** Into something on the land: a crunch where it stands, a clatter of boards where it goes. */
    private hitLand(car: ShownCar, mine: ShownCar) {
        const distance = car.isMine ? 0 : mine.position.distanceTo(car.position);
        if (distance > 45 || (!car.isMine && car.wallSpeed < 3)) return;
        const force = clamp(car.wallSpeed / 22);
        const level = (0.2 + force * 0.62) * (1 / (1 + distance / 12));
        const rate = 1.1 - 0.34 * force + Math.random() * 0.1;
        const pan = car.isMine ? 0 : readSide(car);
        const priority = car.isMine ? 4 : 2;
        const at = this.mix.context.currentTime;
        if (car.isWall || force > 0.22) this.mix.once("nose", { level, rate, pan, priority });
        if (car.isWall && force > 0.2) this.mix.once("crumple", { level: level * 0.8, rate: rate * 0.92, pan, priority });
        this.mix.once("clatter", { level: level * 0.7, rate: rate * 1.1, pan, priority: priority - 1, at: at + 0.02 + Math.random() * 0.04 });
        if (car.isMine && force > 0.3) this.mix.duck(0.7 - force * 0.25, 0.24);
    }

    private land(car: ShownCar, mine: ShownCar) {
        const { mix } = this;
        const { x, z } = car.rotation;
        const roof = 1 - 2 * (x * x + z * z) < 0;
        const heavy = car.landedAge === 0 || roof;
        const force = heavy ? 1 : clamp(car.falling / 23);
        const rate = 1.13 - 0.32 * force;
        const kind = roof ? "roof" : "land";
        if (!car.isMine) {
            const distance = mine.position.distanceTo(car.position);
            if (distance < 46) mix.once(kind, { level: 0.52 * force / (1 + distance / 13), rate, pan: readSide(car), cutoff: 4300 });
            return;
        }
        if (force < 0.21) return;
        mix.duck(0.84 - 0.61 * force, 0.19 + 0.39 * force);
        mix.once(kind, { level: 0.99 * force, rate, priority: 6 });
        if (!heavy) return;
        mix.once(roof ? "chassis" : "crumple", { level: roof ? 0.75 : 0.39, rate: rate * 0.87, priority: 5 });
        mix.once(roof ? "fragments" : "clatter", { level: roof ? 0.58 : 0.39, rate, at: mix.context.currentTime + 0.083, priority: 4 });
    }

    step(mine: ShownCar) {
        let rubbing = 0;
        let side = 0;
        for (const car of shown.cars) {
            if (car.blowAge === 0) {
                const attacker = findCar(car.shovedBy);
                if (attacker) this.slam(car, attacker);
            }
            if (car.contactAge === 0) this.bump(car, mine);
            if (car.wallAge === 0) this.hitLand(car, mine);
            // The storm has its own wheel-contact clock. For other jumps and
            // counter rolls, wait for the displayed body to settle too.
            if (car.mode === CarMode.Air) this.airborne.add(car);
            if (car.landedAge === 0 || (car.mode === CarMode.Ground && car.above <= 0.08 && this.airborne.has(car))) {
                this.airborne.delete(car);
                this.land(car, mine);
            }
            if (car.isMine || mine.mode !== CarMode.Ground || car.mode !== CarMode.Ground) continue;
            const rub = Math.max(readRub(mine, car), readRub(car, mine));
            if (rub > rubbing) {
                rubbing = rub;
                side = readSide(car);
            }
        }
        this.scrape.pan?.setTargetAtTime(side * 0.82, this.mix.context.currentTime, 0.036);
        this.scrape.follow(0.46 * Math.sqrt(rubbing), 0.58 + 0.56 * rubbing);
    }
}
