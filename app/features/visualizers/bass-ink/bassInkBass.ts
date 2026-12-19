import { bassInkSceneConfig } from './bassInkSceneConfig';

// The focused look's kicks. The standard look's come from the shared bass gate, which learns where in the beat the
// bassline's kick lands and pulses there on the tracker's beat clock; in a DJ set, where a song can stop and another
// start at any moment, what it learned can hold on to the wrong part of the music until the next song change is
// detected (user feedback). These come from the hub's kick layer instead: a kick-like hit in the low end, judged only
// against the last few seconds, with nothing learned about the beat. Not from the swell: it follows the bass level, so
// a bass note that starts before the beat raised it early and a kick landing on a sounding note raised nothing (on
// drums-128 the swell's kicks hit 17 of 63 beats with 14 off; the kick layer fires on each of its kicks, which fall on
// every other beat, with none off). A kick starts when the layer rises through `kickArm` after falling below
// `kickRearm`, at most every kickMinIntervalSeconds, and for kickFollowSeconds after it its strength follows the layer up,
// so it is the hit's peak rather than its first frame (as the cubes' rings do). It has the gate's shape (KickRing reads bumpCount, bumpTarget and
// weight), so the ring takes either.
export class LayerKicks {
    bumpCount = 0;
    // The layer's value when the newest kick started, 0..1.
    bumpTarget = 0;
    readonly weight = 1;
    // True while the newest kick's strength still follows the layer up (the scene raises the ring's slot with it).
    following = false;
    private armed = true;
    private previous = 0;
    private lastFire = -Infinity;

    step(level: number, nowSeconds: number): void {
        // Garbage in never fires and never changes the state, so one bad frame cannot lock the trigger.
        if (!Number.isFinite(level) || !Number.isFinite(nowSeconds)) {
            return;
        }
        const { kickArm, kickRearm, kickMinIntervalSeconds, kickFollowSeconds } = bassInkSceneConfig.bass;
        const rose = this.previous < kickArm && level >= kickArm;
        this.previous = level;
        if (level < kickRearm) {
            this.armed = true;
        }
        if (rose && this.armed && nowSeconds - this.lastFire >= kickMinIntervalSeconds) {
            this.armed = false;
            this.lastFire = nowSeconds;
            this.bumpTarget = Math.min(1, level);
            this.bumpCount++;
            this.following = true;
            return;
        }
        this.following = nowSeconds - this.lastFire <= kickFollowSeconds;
        if (this.following) {
            this.bumpTarget = Math.max(this.bumpTarget, Math.min(1, level));
        }
    }
}
