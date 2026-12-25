import { measureLength } from "@spawnite/engine/core";
import { car as drive, CarMode, liftRadius, windRadius } from "../../car/drive";
import type { StormNews } from "../../storm/news";
import { readHeight } from "../../world/land";
import { PropKind, type Prop } from "../../world/props";
import { RoundPhase } from "../../round/roundRecord";
import { stormUniforms } from "../storm/atmosphere";
import { placeNearest, readFirst, type Slot } from "../storm/nearest";
import { canBeMany } from "../storm/storms";
import { readDread, shown, type ShownCar } from "../scene";
import { clamp, readPan, Loop, type Mix } from "./mix";
import { readStormCue, readWindMix, type StormCue } from "./stormSound";

interface BreakOptions {
    mine: ShownCar;
    isWall?: boolean;
    isSeen?: boolean;
}

const soundSpeed = 343;

export class Weather {
    private lastFlash = -Infinity;
    private nextWood = 0;
    private nextWire = 0;
    private nextWall = 0;
    private heard?: StormCue;
    /** Of the storms that are part of another by now, those whose joining was heard. */
    private joinsHeard = 0;
    /** Of the round that was heard. */
    private seed = NaN;
    private warningAge = 0;
    private masked = false;
    /** The two storms that are heard: the nearest to the truck. */
    private readonly near: [Slot, Slot] = [{ own: 0, weight: 1 }, { own: -1, weight: 0 }];
    private satellite?: Loop;
    private readonly weights = { first: 1, second: 0 };
    private readonly funnel: Loop;
    private readonly wall: Loop;
    private readonly draft: Loop;
    private readonly buffet: Loop;
    private readonly altitude: Loop;

    constructor(private readonly mix: Mix) {
        this.funnel = mix.loop("funnel", true);
        this.wall = mix.loop("wall", true);
        this.draft = mix.loop("draft");
        this.buffet = mix.loop("buffet");
        this.altitude = mix.loop("altitude");
    }

    breakAt(prop: Prop, { mine, isWall, isSeen }: BreakOptions) {
        const now = this.mix.context.currentTime;
        const wire = prop.kind === PropKind.Pole;
        const distance = measureLength(prop.x - mine.position.x, prop.y - mine.position.y, prop.z - mine.position.z);
        const level = (isSeen ? 1 : 0.73) * clamp((145 - distance) / 90) / (1 + distance / 71);
        if (level < 0.04) return;
        if (wire) {
            if (now < this.nextWire) return;
            this.nextWire = now + 0.89;
        } else if (isWall) {
            if (now < this.nextWall) return;
            this.nextWall = now + 0.87;
        } else {
            if (now < this.nextWood) return;
            this.nextWood = now + 0.35;
        }
        this.mix.once(wire ? "wire" : isWall ? "barn" : "timber", {
            level: level * (wire ? 0.46 : isWall ? 0.95 : 0.74),
            pan: readPan(prop.x, prop.z),
            rate: (prop.kind === PropKind.Tree ? 0.79 : 0.87) + Math.random() * (wire ? 0.4 : 0.21),
            cutoff: 15000 / (1 + distance / 45),
            at: now + distance / soundSpeed,
            priority: wire || isWall ? 2 : 1,
        });
    }

    private thunder(mine: ShownCar, now: number) {
        // The sky flashes several times in one discharge. Its vector stores
        // horizontal coordinates in x and y, and brightness in z.
        const flash = stormUniforms.flash.value;
        if (shown.phase !== RoundPhase.Storm || flash.z <= 0 || now - this.lastFlash < 1) return;
        this.lastFlash = now;
        const distance = measureLength(flash.x - mine.position.x, flash.y - mine.position.z);
        this.mix.once("thunder", {
            at: now + distance / soundSpeed,
            pan: readPan(flash.x, flash.y) * 0.79,
            level: 0.87 / (1 + distance / 186),
            cutoff: 13200 / (1 + distance / 44),
            rate: 0.88 + Math.random() * 0.18,
            priority: 2,
        });
    }

    private cue(frame: StormNews, mine: ShownCar) {
        //  A match has more than one joining. What is there of a storm goes from its own on, whatever the clock's corrections.
        const joined = frame.storms.filter(({ age, share }) => age >= 0 && share < 1).length;
        if (this.heard === "confluence" && joined > this.joinsHeard) this.heard = "touchdown";
        const kind = readStormCue(frame, this.heard);
        if (!kind || (kind === "confluence" && joined === this.joinsHeard)) return;
        let played: GainNode | undefined;
        if (kind === "rift") {
            const { x, z } = frame.announced!;
            played = this.mix.once(kind, { level: 0.95, pan: 0.88 * readPan(x, z), priority: 5 });
            this.warningAge = frame.announced!.age;
            this.masked = false;
        } else if (kind === "touchdown") {
            const { x, z } = frame.storms[1];
            const near = 1 / (1 + measureLength(x - mine.position.x, z - mine.position.z) / 178);
            played = this.mix.once(kind, {
                level: 0.53 + 0.45 * near, cutoff: 1690 + 8800 * near, rate: 0.91 + 0.11 * near,
                pan: 0.8 * readPan(x, z), priority: 5,
            });
        } else {
            const isMatch = frame.storms.length > 2;
            //  Where the last one goes into another: there is the most left of it.
            const { x, z } = isMatch ? frame.storms.reduce((last, storm) => (storm.share < 1 && (last.share === 1 || storm.share > last.share) ? storm : last)) : frame.storms[0]!;
            const near = isMatch ? 1 / (1 + measureLength(x - mine.position.x, z - mine.position.z) / 178) : 1;
            played = this.mix.once(kind, { level: 0.55 + 0.55 * near, pan: 0.38 * readPan(x, z), priority: 5 });
        }
        if (!played) return;
        this.heard = kind;
        if (kind === "confluence") this.joinsHeard = joined;
    }

    /** A hard strike can hide the intake on a phone speaker. Give it one
     * more breath from the current bearing, without repeating the tail. */
    private repeatIfMasked({ x, z, age }: NonNullable<StormNews["announced"]>, mine: ShownCar) {
        const elapsed = age - this.warningAge;
        if (elapsed >= 0 && elapsed < 0.3) {
            const contact = mine.contactSpeed > 11 ? mine.contactAge : Infinity;
            const impact = Math.min(mine.blowAge, mine.struckAge, mine.landedAge, contact);
            if (impact <= elapsed + 0.2) this.masked = true;
        }
        if (!this.masked || elapsed < 1.05 || elapsed > 1.4) return;
        this.warningAge = Infinity;
        this.masked = false;
        this.mix.once("rift", { level: 0.95, pan: 0.88 * readPan(x, z), priority: 5, duration: 0.815 });
    }

    /** The second wind loads with the late cues. Only claim a voice while
     * it blows, so a single storm keeps all its impact slots and loop offsets. */
    private secondWind(age: number, now: number) {
        if (this.satellite) return this.satellite;
        const buffer = this.mix.findTake("satellite");
        if (!buffer || !this.mix.makeRoom(5)) return;
        const loop = new Loop(this.mix.background, true);
        loop.source.buffer = buffer;
        loop.source.onended = this.mix.hold({
            gain: loop.gain, priority: Infinity, stop: (at) => loop.source.stop(at),
        });
        loop.source.start(now, age % buffer.duration);
        this.satellite = loop;
        return loop;
    }

    step(mine: ShownCar, now: number, ground = readHeight(mine.position.x, mine.position.z)) {
        const frame = shown.news;
        if (this.mix.running) this.thunder(mine, now);
        //  A page that nobody looks at draws nothing, and can come back in the middle of the next one.
        if (shown.phase !== RoundPhase.Storm || shown.seed !== this.seed) {
            this.seed = shown.seed;
            this.heard = undefined;
            this.joinsHeard = 0;
        }
        if (shown.phase === RoundPhase.Storm && this.mix.running) {
            this.cue(frame, mine);
            if (this.heard === "rift" && frame.announced) this.repeatIfMasked(frame.announced, mine);
        }
        if (canBeMany) placeNearest(frame.storms, mine.position, this.near);
        else this.near[0].own = readFirst();
        const [one, two] = this.near;
        const other = frame.storms[two.own];
        const active = shown.phase === RoundPhase.Storm && other && other.age >= 0 && other.share > 0;
        const wind = active ? this.secondWind(other.age, now) : undefined;
        if (!active && this.satellite) {
            this.satellite.level.setTargetAtTime(0, now, 0.052);
            this.satellite.source.stop(now + 0.35);
            this.satellite = undefined;
        }
        const storm = (wind && frame.storms[one.own]) || shown.storm;
        const held = mine.mode === CarMode.Lifted;
        const height = mine.position.y - ground;
        const high = clamp((height - 9) / 31);
        const below = 1 - high * 0.94;
        const distance = wind ? measureLength(storm.x - mine.position.x, storm.z - mine.position.z) : mine.distance;
        const away = Math.max(0, distance - liftRadius);
        const pressure = readDread(mine);
        const near = held ? 1 : 1 / (1 + away / 73);
        const inside = held ? 1 : clamp(1 - away / (windRadius - liftRadius));
        const side = held ? 0 : readPan(storm.x, storm.z);
        let first = 1;
        let strongest = inside;
        if (wind && other) {
            const range = Math.max(0, measureLength(other.x - mine.position.x, other.z - mine.position.z) - liftRadius);
            const close = 1 / (1 + range / 73);
            const core = clamp(1 - range / (windRadius - liftRadius));
            const weights = readWindMix(1 / (1 + away / 73), close, other.age, two.weight, this.weights);
            first = weights.first * one.weight;
            strongest = Math.max(inside, core);
            wind.pan?.setTargetAtTime(held ? 0 : readPan(other.x, other.z) * 0.78, now, 0.1);
            wind.cutoff?.setTargetAtTime(1050 + 1300 * close + 5460 * core, now, 0.14);
            wind.follow((held ? 0.9 : 0.39 * close + 0.074 * core) * below * weights.second, 1.01 + 0.23 * core + 0.08 * pressure);
        }
        const rush = clamp(measureLength(mine.velocity.x, mine.velocity.z) / drive.boostTopSpeed);
        const boost = mine.isBoosting && mine.boost > 0.02 && !held ? 1 : 0;
        this.funnel.pan?.setTargetAtTime(side * 0.46, now, 0.13);
        this.funnel.cutoff?.setTargetAtTime(280 + 1450 * near, now, 0.15);
        this.funnel.follow((held ? 0.65 : 0.39 * near) * below * first, 0.85 + 0.17 * near);
        this.wall.pan?.setTargetAtTime(side * 0.72, now, 0.088);
        this.wall.cutoff?.setTargetAtTime(980 + 7400 * inside, now, 0.14);
        this.wall.follow((held ? 0.68 : 0.32 * inside * Math.sqrt(inside)) * below * first, 0.87 + 0.22 * inside + 0.11 * pressure);
        this.draft.follow((0.039 + 0.22 * rush * Math.sqrt(rush) + 0.062 * strongest + 0.11 * boost) * below, 0.69 + 0.55 * rush + 0.18 * boost + 0.19 * pressure);
        this.buffet.follow(0.53 * pressure, 0.84 + 0.27 * pressure);
        this.altitude.follow(high * 0.38, 0.87 + 0.19 * high);
    }
}
