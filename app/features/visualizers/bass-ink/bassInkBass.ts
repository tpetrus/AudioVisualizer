import { BassBump, GATE_BASS_BUMP } from '~/features/audio/hub/bassBump';
import type { BassFrame } from '~/features/audio/hub/bassTypes';
import { bassInkSceneConfig } from './bassInkSceneConfig';

const clamp01 = (value: number): number => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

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

// The envelope that moves the cloud, one per source, beside the gate's (createBassInkBump). The gate's envelope is
// tuned to find the kick, with the margin and gain of a loud bass, so a quiet or muted bassline barely clears its margin
// and the cloud hardly moved on it. This one reads the same input with a margin close to 1 and a higher gain, so a soft
// note already gives a mid-range pulse; it is still weighted by the bass's presence, so mids alone give nothing.
export function createBassInkSwellBump(frame: Readonly<Pick<BassFrame, 'presence'>>): BassBump {
    const { bumpMargin, bumpGain } = bassInkSceneConfig.swell;
    return new BassBump({ ...GATE_BASS_BUMP, margin: bumpMargin, gain: bumpGain, presence: () => frame.presence });
}

// The bass reaction that needs no tempo lock and no learned gate: the whole cloud swells and glows on every bass hit,
// like the cubes' backdrop does (`bump * bgPulse` in cubesBass.ts). The inputs are the scene's own `lastGateBass`, the
// hub's gate bass already stepped through the shared bump envelope each frame, and the swell bump, the same input
// through the more sensitive envelope (createBassInkSwellBump), so no envelope is kept here.
export interface BassSwell {
    // Radial swell of the cloud, 0..1, shaped so quiet bass still moves it (swellFromBump). Only the cloud's size
    // follows it: the shell, the core, the wave's scale and the disc flow.
    swell: number;
    // Strength of the brightness glow, 0..1 (it still goes through BrightnessMix). Unshaped, so the glow behaves as it
    // always did.
    glow: number;
    // The gate bump as it is, 0..1: what the Focused ripple and the spray trigger read, whose levels were tuned on it.
    raw: number;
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

// Hermite step from 0 at `lo` to 1 at `hi`, so the weight has no corner a presence hovering at an edge could flicker on.
function smoothstep(lo: number, hi: number, value: number): number {
    const t = clamp01((value - lo) / (hi - lo));
    return t * t * (3 - 2 * t);
}

// The glow and the raw swell are the gate bump itself. It reacts instantly, without waiting for the beat lock or any
// learned level, because instant feedback matters more than accuracy here (user request): the beat lock takes seconds,
// and until then the cloud would barely move. The shaped swell that sizes the cloud is the swell bump, lifted by a
// floor so a soft note is already a clear bounce, bent by a curve, and gated by the bass's presence: below presenceLo
// it is exactly 0, so silence and mids-only stay at rest. Input that is not finite reads as 0. Allocates nothing.
export function swellFromBump(lastGateBass: number, swellBump: number, presence: number, out: BassSwell): void {
    const { presenceLo, presenceHi, floor, curve } = bassInkSceneConfig.swell;
    const level = clamp01(lastGateBass);
    out.raw = level;
    out.glow = level;
    const weight = smoothstep(presenceLo, presenceHi, Number.isFinite(presence) ? presence : 0);
    out.swell = clamp01(weight * (floor + (1 - floor) * Math.pow(clamp01(swellBump), curve)));
}
