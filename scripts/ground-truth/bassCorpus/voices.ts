import { renderVoice, type Hit } from '../render';
import { sweepFilter } from './dsp';

// The voices of the bass corpus beside the ones render.ts already has (snare, hi-hat, pad and the vibrato lead are
// reused from there): a tunable kick, an 808 with a pitch glide, and a sustained sub-bass note, plus a noise riser.
// Each returns one hit as its own buffer starting at its first sample; level is applied by the caller. Pure and
// deterministic. Not part of the app bundle.

// The synth parameters that differ between the tuning and held-out sets (K1: held-out mixes must not share the
// generator's exact sound), so a detector tuned on one set cannot lean on one kick or one 808.
export interface SynthParams {
    kickStartHz: number;
    kickEndHz: number;
    // Time constant of the kick's pitch sweep and of its amplitude decay, seconds.
    kickSweepS: number;
    kickDecayS: number;
    // How hard the kick is saturated (1 is nearly clean).
    kickDrive: number;
    // The 808's glide: it starts `glideSemitones` above the note and falls to it with time constant `glideS`.
    glideSemitones: number;
    glideS: number;
    // Time constant of the 808's decay and the drive of its soft saturation.
    decay808S: number;
    drive808: number;
    // Tuning of every bass note in cents (an 808 is rarely exactly in tune).
    detuneCents: number;
    subAttackS: number;
    subReleaseS: number;
}

const TWO_PI = 2 * Math.PI;

const soft = (value: number, drive: number): number => Math.tanh(drive * value) / Math.tanh(drive);

export const KICK_SECONDS = 0.4;

// A kick: a sine sweeping from `kickStartHz` down to `kickEndHz`, an exponential decay and soft saturation.
export function renderKick(params: SynthParams, sampleRate: number): Float32Array {
    const out = new Float32Array(Math.round(KICK_SECONDS * sampleRate));
    let phase = 0;
    for (let i = 0; i < out.length; i++) {
        const t = i / sampleRate;
        const hz = params.kickEndHz + (params.kickStartHz - params.kickEndHz) * Math.exp(-t / params.kickSweepS);
        phase += (TWO_PI * hz) / sampleRate;
        const attack = Math.min(1, t / 0.001);
        out[i] = 0.9 * attack * Math.exp(-t / params.kickDecayS) * soft(Math.sin(phase), params.kickDrive);
    }
    return out;
}

const detune = (hz: number, cents: number): number => hz * 2 ** (cents / 1200);

// An 808: a sine that starts `glideSemitones` above `hz` and glides down to it exponentially, with a long decay and a
// soft saturation that adds the harmonics small speakers need. `seconds` is how long the note rings before the end.
export function render808(hz: number, seconds: number, params: SynthParams, sampleRate: number): Float32Array {
    const out = new Float32Array(Math.round(seconds * sampleRate));
    const target = detune(hz, params.detuneCents);
    let phase = 0;
    for (let i = 0; i < out.length; i++) {
        const t = i / sampleRate;
        const semitones = params.glideSemitones * Math.exp(-t / params.glideS);
        phase += (TWO_PI * target * 2 ** (semitones / 12)) / sampleRate;
        const attack = Math.min(1, t / 0.003);
        const release = Math.min(1, (seconds - t) / 0.03);
        out[i] = 0.7 * attack * release * Math.exp(-t / params.decay808S) * soft(Math.sin(phase), params.drive808);
    }
    return out;
}

// A sub-bass note: a near-pure sine with a short attack and release, sustained for `seconds`. A touch of second
// harmonic keeps it from being a test tone.
export function renderSub(hz: number, seconds: number, params: SynthParams, sampleRate: number): Float32Array {
    const out = new Float32Array(Math.round(seconds * sampleRate));
    const note = detune(hz, params.detuneCents);
    for (let i = 0; i < out.length; i++) {
        const t = i / sampleRate;
        const attack = Math.min(1, t / params.subAttackS);
        const release = Math.min(1, (seconds - t) / params.subReleaseS);
        const phase = TWO_PI * note * t;
        out[i] = 0.6 * attack * release * (Math.sin(phase) + 0.04 * Math.sin(2 * phase));
    }
    return out;
}

// Noise that grows louder while a resonant high-pass sweeps up from 300 Hz to 9 kHz: the riser of a build.
export function renderRiser(seconds: number, random: () => number, sampleRate: number): Float32Array {
    const out = new Float32Array(Math.round(seconds * sampleRate));
    for (let i = 0; i < out.length; i++) out[i] = random() * 2 - 1;
    sweepFilter(out, 'highpass', (t) => 300 * (9000 / 300) ** (t / seconds), 2, sampleRate);
    for (let i = 0; i < out.length; i++) out[i] *= 0.5 * (i / out.length) ** 2;
    return out;
}

export function renderSnare(random: () => number, sampleRate: number): Float32Array {
    return renderVoice('snare', sampleRate, random, { voice: 'snare', beat: 0, level: 1 }, 0.5, []);
}

export function renderHat(random: () => number, sampleRate: number): Float32Array {
    return renderVoice('highs', sampleRate, random, { voice: 'highs', beat: 0, level: 1 }, 0.5, []);
}

// A sustained pad chord of `beats` beats.
export function renderPad(
    chord: readonly number[],
    beats: number,
    beatSeconds: number,
    random: () => number,
    sampleRate: number,
): Float32Array {
    const hit: Hit = { voice: 'pad', beat: 0, level: 1, lengthBeats: beats };
    return renderVoice('pad', sampleRate, random, hit, beatSeconds, chord);
}

// A vocal-like lead note: the vibrato lead of render.ts, which sits in the voice range.
export function renderLead(
    hz: number,
    beats: number,
    beatSeconds: number,
    random: () => number,
    sampleRate: number,
): Float32Array {
    const hit: Hit = { voice: 'lead', beat: 0, level: 1, pitchHz: hz, lengthBeats: beats };
    return renderVoice('lead', sampleRate, random, hit, beatSeconds, []);
}
