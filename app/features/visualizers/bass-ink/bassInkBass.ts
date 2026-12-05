import { BassBump, GATE_BASS_BUMP } from '~/features/audio/hub/bassBump';
import type { BassFrame } from '~/features/audio/hub/bassTypes';
import { bassInkSceneConfig } from './bassInkSceneConfig';

// Whether the swell's bump target is weighted by the bass's share of the music (BassFrame.presence, D12): a rise that
// comes from louder non-bass content then shows nothing. The one intended behavior change of moving bass ink onto
// BassSource; a spec runs it off to prove the rest is unchanged.
export const BASS_INK_BASS_PRESENCE = true;

// The envelope over the gate-input bass, one per source. `frame` is the scene's BassFrame, filled once per animation
// frame before the step; with `weighted` the target is weighted by its presence.
export function createBassInkBump(
    frame: Readonly<Pick<BassFrame, 'presence'>>,
    weighted: boolean = BASS_INK_BASS_PRESENCE,
): BassBump {
    return new BassBump(weighted ? { ...GATE_BASS_BUMP, presence: () => frame.presence } : GATE_BASS_BUMP);
}

// The bass reaction that needs no tempo lock and no learned gate: the whole cloud swells and glows on every bass hit,
// like the cubes' backdrop does (`bump * bgPulse` in cubesBass.ts). The input is the scene's own `lastGateBass`, the
// hub's gate bass already stepped through the shared bump envelope each frame, so no second envelope is kept here.
export interface BassSwell {
    // Radial swell of the cloud, 0..1.
    swell: number;
    // Strength of the brightness glow, 0..1 (it still goes through BrightnessMix).
    glow: number;
}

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

// The swell and the glow are the bump itself. It reacts instantly, without waiting for the beat lock or any learned
// level, because instant feedback matters more than accuracy here (user request): the beat lock takes seconds, and
// until then the cloud would barely move. Input that is not finite reads as no pulse. Allocates nothing.
export function swellFromBump(lastGateBass: number, out: BassSwell): void {
    // NaN would pass both clamps, so it is read as 0 first.
    const level = Number.isFinite(lastGateBass) ? Math.min(1, Math.max(0, lastGateBass)) : 0;
    out.swell = level;
    out.glow = level;
}
