import { BassBump, GATE_BASS_BUMP } from '~/features/audio/hub/bassBump';
import type { BassFrame } from '~/features/audio/hub/bassTypes';
import { reactionConfig } from './reactionConfig';

const clamp01 = (value: number): number => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

// Whether the swell's bump target is weighted by the bass's share of the music (BassFrame.presence, D12): a rise that
// comes from louder non-bass content then shows nothing. The one intended behavior change of moving bass ink onto
// BassSource; a spec runs it off to prove the rest is unchanged.
export const BASS_PRESENCE = true;

// The envelope over the gate-input bass, one per source. `frame` is the scene's BassFrame, filled once per animation
// frame before the step; with `weighted` the target is weighted by its presence.
export function createGateBump(
    frame: Readonly<Pick<BassFrame, 'presence'>>,
    weighted: boolean = BASS_PRESENCE,
): BassBump {
    return new BassBump(weighted ? { ...GATE_BASS_BUMP, presence: () => frame.presence } : GATE_BASS_BUMP);
}

// The envelope that moves the cloud, one per source, beside the gate's (createGateBump). The gate's envelope is
// tuned to find the kick, with the margin and gain of a loud bass, so a quiet or muted bassline barely clears its margin
// and the cloud hardly moved on it. This one reads the same input with a margin close to 1 and a higher gain, so a soft
// note already gives a mid-range pulse; it is still weighted by the bass's presence, so mids alone give nothing.
export function createSwellBump(frame: Readonly<Pick<BassFrame, 'presence'>>): BassBump {
    const { bumpMargin, bumpGain } = reactionConfig.swell;
    return new BassBump({ ...GATE_BASS_BUMP, margin: bumpMargin, gain: bumpGain, presence: () => frame.presence });
}

// The bass reaction that needs no tempo lock and no learned gate: the whole cloud swells and glows on every bass hit,
// like the cubes' backdrop does (`bump * bgPulse` in cubesBass.ts). The inputs are the scene's own `lastGateBass`, the
// hub's gate bass already stepped through the shared bump envelope each frame, and the swell bump, the same input
// through the more sensitive envelope (createSwellBump), so no envelope is kept here.
export interface BassSwell {
    // Radial swell of the cloud, 0..1, shaped so quiet bass still moves it (swellFromBump). Only the cloud's size
    // follows it: the shell, the core and the wave's scale.
    swell: number;
    // Strength of the brightness glow, 0..1 (it still goes through BrightnessMix). Unshaped, so the glow behaves as it
    // always did.
    glow: number;
    // The gate bump as it is, 0..1: what the Focused ripple and the spray trigger read, whose levels were tuned on it.
    raw: number;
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
    const { presenceLo, presenceHi, floor, curve } = reactionConfig.swell;
    const level = clamp01(lastGateBass);
    out.raw = level;
    out.glow = level;
    const weight = smoothstep(presenceLo, presenceHi, Number.isFinite(presence) ? presence : 0);
    out.swell = clamp01(weight * (floor + (1 - floor) * Math.pow(clamp01(swellBump), curve)));
}
