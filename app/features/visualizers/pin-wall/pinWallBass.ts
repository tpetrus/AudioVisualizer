import { BassBump, GATE_BASS_BUMP } from '~/features/audio/hub/bassBump';
import type { BassFrame } from '~/features/audio/hub/bassTypes';

// The bass pulse: every bass hit pushes the whole wall out as a ripple that runs from the apex to the rim, the way the
// cubes' backdrop lifts on a bass hit. The hit itself is found the way bass ink finds its swell (bassInkBass.ts,
// createBassInkSwellBump and swellFromBump), not the cubes' way: the cubes' envelope is the gate's, tuned for a loud
// bass, so a soft bassline hardly clears its margin, and nothing stops a rise from louder non-bass content. This reads
// the same gate input (BassFrame.gateInput) through a sensitive envelope weighted by the bass's share of the music, so
// a soft note is already a clear pulse and silence or mids alone leave the wall at rest. The numbers are bass ink's
// (bassInkSceneConfig.swell); they are repeated here rather than imported so one visualizer does not load another's
// chunk.

export const pinWallBassConfig = {
    // The swell envelope: a margin close to 1 and a high gain, so a rise of a couple of percent starts a pulse.
    bumpMargin: 1.02,
    bumpGain: 4,
    // A smooth step of BassFrame.presence between these two weights the pulse: 0 below the lower one.
    presenceLo: 0.06,
    presenceHi: 0.22,
    // Share of the pulse any hit gives once the bass is there, and the exponent (below 1) that makes a mid-sized pulse
    // reach most of the range.
    floor: 0.1,
    curve: 0.8,
    // Bass ink's swell is a size: it rises on a hit and holds while the bass plays, which on a wall would hold every pin
    // up. The ripple carries only its rise over this short average, scaled by the gain, so each hit is one push (about
    // 1.5 a second on a 128 BPM house track, at rest between them half the time).
    riseAverageSeconds: 0.25,
    riseGain: 2.5,
    // The ripple: how fast it runs along the square radius (u per second: apex to rim in half a second), the trough that
    // follows its crest (how much later and how deep), and the history the delays read from.
    speed: 2,
    troughDelaySeconds: 0.12,
    troughDepth: 0.45,
    sampleHz: 120,
    history: 128,
    // The center's break-apart, the cubes' shatter (cubesFxState.ts) on this file's push: a push past `scatterArm`, at
    // most every `scatterCooldown` seconds, kicks the scatter to the push's size; it eases in over `scatterAttack` and
    // falls back over `scatterDecay` (the cubes' 0.28 s and 0.3 s).
    scatterArm: 0.45,
    scatterCooldown: 0.3,
    scatterAttack: 0.04,
    scatterDecay: 0.28,
    // Where it breaks: pins are weighted by exp(-(u / scatterRadius)^2), so the middle of the screen breaks and the rim
    // stays. How far a full scatter moves a pin, in world units: out from the center across the wall, and toward the
    // viewer. Each pin takes 0.4..1.4 of it by its own hash, so the middle comes apart rather than moving as one.
    scatterRadius: 0.45,
    scatterSpread: 4,
    scatterLift: 14,
} as const;

export interface BassScatter {
    // The kicked size, decaying, and the eased level the pins show, 0..1.
    impulse: number;
    level: number;
    cooldown: number;
}

export function createBassScatter(): BassScatter {
    return { impulse: 0, level: 0, cooldown: 0 };
}

// Advances the break-apart by dt with this frame's push (BassRipple.push). Allocation-free.
export function stepBassScatter(scatter: BassScatter, push: number, dt: number): void {
    const { scatterArm, scatterCooldown, scatterAttack, scatterDecay } = pinWallBassConfig;
    const step = dt > 0 ? dt : 0;
    scatter.impulse *= Math.exp(-step / scatterDecay);
    scatter.cooldown = Math.max(0, scatter.cooldown - step);
    const kick = clamp01(push);
    if (kick > scatterArm && scatter.cooldown <= 0) {
        scatter.impulse = Math.max(scatter.impulse, kick);
        scatter.cooldown = scatterCooldown;
    }
    scatter.level += (scatter.impulse - scatter.level) * (1 - Math.exp(-step / scatterAttack));
}

// A pin's 0.4..1.4 share of the scatter, fixed by its lattice cell so it is the same every hit and after a relayout.
export function scatterShare(cell: number): number {
    let h = Math.imul(cell | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h ^= h >>> 13;
    return 0.4 + (h >>> 0) / 4294967296;
}

const clamp01 = (value: number): number => (Number.isFinite(value) ? (value > 0 ? (value < 1 ? value : 1) : 0) : 0);

function smoothstep(lo: number, hi: number, value: number): number {
    const t = clamp01((value - lo) / (hi - lo));
    return t * t * (3 - 2 * t);
}

// The envelope over the gate input, one per scene. `frame` is the scene's BassFrame, filled once per animation frame
// before the step; the pulse's target is weighted by its presence, as bass ink's is.
export function createPinWallBassBump(frame: Readonly<Pick<BassFrame, 'presence'>>): BassBump {
    const { bumpMargin, bumpGain } = pinWallBassConfig;
    return new BassBump({ ...GATE_BASS_BUMP, margin: bumpMargin, gain: bumpGain, presence: () => frame.presence });
}

// Bass ink's swell shaping (swellFromBump's `swell`): the bump lifted by a floor and bent by a curve, gated by the
// bass's presence. Input that is not finite reads as 0.
export function shapeBassPulse(bump: number, presence: number): number {
    const { presenceLo, presenceHi, floor, curve } = pinWallBassConfig;
    const weight = smoothstep(presenceLo, presenceHi, Number.isFinite(presence) ? presence : 0);
    return clamp01(weight * (floor + (1 - floor) * Math.pow(clamp01(bump), curve)));
}

export interface BassRipple {
    // The newest shaped pulse (the swell), 0..1, its short average, and the push the ripple carries now, 0..1.
    pulse: number;
    average: number;
    push: number;
    // The pulse's recent values, `history` samples at `sampleHz`; `head` is the newest.
    samples: Float32Array;
    head: number;
    pending: number;
    // The ripple along u, the same number of points as the zone profile: crest minus trough, about -0.45..1.
    profile: Float32Array;
}

export function createBassRipple(profileSize: number): BassRipple {
    return {
        pulse: 0,
        average: 0,
        push: 0,
        samples: new Float32Array(pinWallBassConfig.history),
        head: 0,
        pending: 0,
        profile: new Float32Array(profileSize),
    };
}

function pulseAt(ripple: BassRipple, delay: number): number {
    const { sampleHz, history } = pinWallBassConfig;
    const slots = delay * sampleHz;
    const back = Math.floor(slots);
    if (back >= history - 1) return 0;
    const frac = slots - back;
    const a = ripple.samples[(ripple.head - back + history) % history];
    const b = ripple.samples[(ripple.head - back - 1 + history) % history];
    return a + (b - a) * frac;
}

// Records this frame's push (the shaped pulse's rise over its short average) and rewrites the ripple profile: at square
// radius u the push of u / speed seconds ago, less a share of the push a little before that, so each hit is a crest
// followed by a shallow trough running outward. Allocation-free.
export function stepBassRipple(ripple: BassRipple, pulse: number, dt: number): void {
    const { sampleHz, history, speed, troughDelaySeconds, troughDepth, riseAverageSeconds, riseGain } =
        pinWallBassConfig;
    const step = dt > 0 ? dt : 0;
    ripple.pulse = clamp01(pulse);
    ripple.average += (ripple.pulse - ripple.average) * (1 - Math.exp(-step / riseAverageSeconds));
    ripple.push = clamp01((ripple.pulse - ripple.average) * riseGain);
    ripple.pending += step;
    let samples = Math.floor(ripple.pending * sampleHz);
    ripple.pending -= samples / sampleHz;
    if (samples > history) samples = history;
    for (let s = 0; s < samples; s++) {
        ripple.head = (ripple.head + 1) % history;
        ripple.samples[ripple.head] = ripple.push;
    }
    const profile = ripple.profile;
    const last = profile.length - 1;
    for (let k = 0; k <= last; k++) {
        const delay = k / last / speed;
        profile[k] = pulseAt(ripple, delay) - troughDepth * pulseAt(ripple, delay + troughDelaySeconds);
    }
}
