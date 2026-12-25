import { finish } from "../camera/finish";
import { flashesAt, leap, namedAt, winnerStage } from "../camera/winner";
import { shown } from "../scene";
import { joinsAt, readHornPitch } from "./horns";
import type { Mix } from "./mix";

/** My place's own sound: the winner's song, two of the first three, and all the others, each at the level where it stands as far above
 *  the play as the song does: their files are 4 and 6.5 dB softer. The storm and the engine make room for it, down to `depth`, and are
 *  back after `seconds`: under the song as the winner's truck lands. A cue is one file: the mixer deals out any of those that share a
 *  name before the hyphen. */
const cues = {
    win: { level: 0.95, depth: 0.5, seconds: 5.1 },
    podium: { level: 1.5, depth: 0.5, seconds: 5.1 },
    place: { level: 2, depth: 0.5, seconds: 3.5 },
} as const;
/** The flash, and how much louder the names and the horn are: beside the song's second half, and alone on every other page. */
const flash = { song: { level: 0.95, lift: 1 }, alone: { level: 2.6, lift: 1.4 } } as const;
/** Seconds into the winner's song at which its second half begins, in a gap of it. That half starts with the flash, however late the
 *  room's word or a slow page brings it: its accent falls as the winner's truck lands. */
const halfAt = 3.56;
const readCue = (place: number) => (place === 1 ? "win" : place <= 3 ? "podium" : "place");

/** A name's hit: the start of the place sound, higher and a little louder toward the winner, by their place. */
const nameHit = { kind: "place", seconds: 0.19, rates: [0, 1.27, 1.1, 0.95], levels: [0, 1.14, 0.95, 0.755] } as const;

/** What the end of a match sounds like after its last second: my place, and the first three as a flash shows them. */
export class Finale {
    private wasOn = false;
    private hasArrived = false;
    /** The winner's song has its second half to come. */
    private hasSong = false;
    /** The second of the last picture up to which the names are told. */
    private told = 0;
    /** How much louder these are where no song plays. */
    private lift = 1;

    constructor(private readonly mix: Mix) {}

    step() {
        const isOn = finish.age >= 0;
        if (isOn && !this.wasOn) this.hasSong = finish.place === 1;
        if (isOn && !this.wasOn && finish.place > 0) {
            const cue = readCue(finish.place);
            this.mix.once(cue, { level: cues[cue].level, priority: 5, ...(cue === "win" ? { duration: halfAt } : {}) });
            this.mix.duck(cues[cue].depth, cues[cue].seconds);
        }
        this.wasOn = isOn;
        const isThere = winnerStage.isUp && winnerStage.age >= flashesAt;
        if (isThere && !this.hasArrived) {
            const { level, lift } = this.hasSong ? flash.song : flash.alone;
            this.lift = lift;
            this.mix.once("arrive", { level, priority: 5 });
            if (this.hasSong) this.mix.once("win", { level: cues.win.level, from: halfAt, priority: 5 });
            this.hasSong = false;
        }
        if (isThere) this.stepNames(winnerStage.age);
        else this.told = 0;
        this.hasArrived = isThere;
    }

    /** A hit for each name as it is told, and the winner's own horn, one tap, as that truck lands: by the picture's own seconds, which run
     *  slower than the clock on a page that draws slowly. */
    private stepNames(age: number) {
        const isNow = (at: number) => this.told < at && age >= at;
        for (let place = Math.min(3, winnerStage.stands.size); place > 0; place--) {
            const rate = nameHit.rates[place]!;
            if (isNow(namedAt[place]!)) this.mix.once(nameHit.kind, { duration: nameHit.seconds / rate, level: nameHit.levels[place]! * this.lift, rate, priority: 5 });
        }
        const winner = shown.cars.find(({ seat }) => seat === winnerStage.seat);
        if (winner && isNow(namedAt[1] + leap.seconds)) {
            const rate = readHornPitch(winner.paint);
            this.mix.once("hornstart", { level: 0.4 * this.lift, rate, priority: 4 });
            this.mix.once("hornend", { at: this.mix.context.currentTime + joinsAt / rate, level: 0.4 * this.lift, rate, priority: 4 });
        }
        this.told = age;
    }
}
