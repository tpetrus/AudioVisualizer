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
    // The push follows that rise this fast: a few frames, so the pins are thrown out rather than jumping there.
    pushAttackSeconds: 0.02,
    // The ripple: how fast it runs along the square radius (u per second: apex to rim in about 0.07 s, so the
    // whole wall is thrown out as one and only its edge trails), the shallow trough that follows its crest (how much
    // later and how deep), and the history the delays read from. Slower, and one ring rises while the next falls, which
    // reads as shimmer rather than as a hit.
    speed: 14,
    troughDelaySeconds: 0.2,
    troughDepth: 0.15,
    // How long the wall remembers that the bass is playing: what rises with it (the sculptures) holds still without it.
    activityRiseSeconds: 0.15,
    activityFallSeconds: 2.5,
    sampleHz: 120,
    history: 128,
} as const;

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
    // 0..1: whether the bass has been hitting lately.
    activity: number;
    // The push's recent values, `history` samples at `sampleHz`; `head` is the newest.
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
        activity: 0,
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
    const { pushAttackSeconds, activityRiseSeconds, activityFallSeconds } = pinWallBassConfig;
    const step = dt > 0 ? dt : 0;
    ripple.pulse = clamp01(pulse);
    ripple.average += (ripple.pulse - ripple.average) * (1 - Math.exp(-step / riseAverageSeconds));
    const rise = clamp01((ripple.pulse - ripple.average) * riseGain);
    ripple.push = rise > ripple.push ? rise + (ripple.push - rise) * Math.exp(-step / pushAttackSeconds) : rise;
    const tau = ripple.push > ripple.activity ? activityRiseSeconds : activityFallSeconds;
    ripple.activity += (ripple.push - ripple.activity) * (1 - Math.exp(-step / tau));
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
