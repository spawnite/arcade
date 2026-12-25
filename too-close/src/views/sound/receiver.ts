import { CallTone, lastSeconds } from "../../round/calls";
import { RoundPhase } from "../../round/roundRecord";
import { royale } from "../../royale/numbers";
import { shown } from "../scene";
import { clamp, type Mix } from "./mix";

export class Receiver {
    private nextAt = 0;
    private hasStarted = false;
    private wasReady = false;
    private lastSecond = -1;
    /** Whether the end was heard at the final's last second, before the match was over. */
    private hasEnded = false;

    constructor(private readonly mix: Mix, private readonly recording: boolean) {}

    /** Follow the displayed number. A film keeps its own launch and clock. */
    call(tone: CallTone, left = lastSeconds) {
        if (this.recording) return;
        if (tone === CallTone.Count) this.mix.once(tone, { level: 0.61, priority: 4 });
        else if (tone === CallTone.Go) this.mix.once(tone, { level: 0.42, priority: 5 });
        else if (tone === CallTone.Left || tone === CallTone.Joined) this.mix.once(CallTone.Left, { level: 0.59, priority: 5 });
        else if (tone === CallTone.Last) {
            // By the seconds left, so a late join or a skipped number keeps the same pitch.
            const rise = clamp((lastSeconds - left) / (lastSeconds - 1));
            this.mix.once(tone, { level: 0.69 + 0.16 * rise, rate: 0.96 + 0.22 * rise, priority: 5 });
        }
    }

    // Schedule once while the audio clock still waits for a gesture.
    prime() {
        if (this.hasStarted) return;
        if (!this.mix.once("ignition", { level: 0.64, priority: 4, playOnResume: true })) return;
        this.hasStarted = true;
        this.wasReady = shown.phase === RoundPhase.Ready;
        this.nextAt = this.mix.context.currentTime + 0.86;
    }

    private end() {
        //  In a match my place comes right after it (finale.ts), and is the louder.
        this.mix.once("finish", { level: shown.isMatch ? 0.36 : 0.83, priority: 5 });
        this.hasEnded = true;
    }

    private countdown() {
        //  A match's final is decided before the match is over.
        const left = Math.ceil(shown.ends - (shown.isMatch ? royale.endSeconds : 0) - shown.stormClock);
        if ((shown.phase === RoundPhase.Over || (shown.isMatch && left <= 0)) && this.lastSecond > 0 && !this.hasEnded) this.end();
        if (shown.phase !== RoundPhase.Storm) {
            this.lastSecond = -1;
            this.hasEnded = false;
        }
        else if (left > 0 && (this.lastSecond < 0 || left < this.lastSecond)) {
            if (this.recording && left <= lastSeconds) {
                const final = left <= 3;
                const tick = this.mix.once("clock", {
                    level: final ? 0.5 : 0.27, rate: 0.72, cutoff: 680, priority: final ? 5 : 4,
                });
                if (!tick) return;
            }
            this.lastSecond = left;
        }
    }

    step() {
        const now = this.mix.context.currentTime;
        this.countdown();
        if (this.recording && this.wasReady && shown.phase === RoundPhase.Storm && now >= this.nextAt) {
            this.mix.once("launch", { level: 0.64, priority: 4 });
        }
        this.wasReady = shown.phase === RoundPhase.Ready;
    }
}
