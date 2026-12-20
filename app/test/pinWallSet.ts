import { readFileSync } from 'node:fs';
import { decodeFixture, type FeatureFixture, type TrackFeatures } from '../../scripts/phase-check/features';
import { HUB_BANDS } from '~/features/rhythm/rhythmConfig';
import { createHubSignals } from '~/features/visualizers/hub-signals/hubSignals';
import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { DEPTH_DEFAULT, STIFFNESS_DEFAULT } from '~/features/visualizers/pin-wall/pinWallConfig';
import {
    createPinWallDriveFrame,
    createPinWallDriveInput,
    createPinWallDriveState,
    stepPinWallDrive,
} from '~/features/visualizers/pin-wall/pinWallDrive';
import { createPinWallHitInput } from '~/features/visualizers/pin-wall/pinWallHits';
import { PinWall } from '~/features/visualizers/pin-wall/pinWallScene';
import type { PinWallDriveFrame } from '~/features/visualizers/pin-wall/pinWallTypes';

// Shared by the pin wall's specs: one moment of music, and a run of it through the drive and, when asked, the wall.

export interface MusicTick {
    bass: number;
    mid: number;
    high: number;
    presence: number;
    onsets: ArrayLike<number>;
    songChangeCount?: number;
}

export const TICK = 1 / 60;

// A loud, dense passage with a kick on every beat, the bass pumping under it.
export function loudTick(t: number, bpm = 128): MusicTick {
    const beat = (t * bpm) / 60;
    const phase = beat % 1;
    return {
        bass: 0.78 + 0.14 * Math.exp(-5 * phase),
        mid: 0.6,
        high: 0.45 + 0.1 * Math.exp(-8 * ((beat * 2) % 1)),
        presence: 0.9,
        onsets: [phase < 0.08 ? 1 : 0, (beat + 0.5) % 1 < 0.08 ? 1 : 0, (beat * 4) % 1 < 0.2 ? 1 : 0],
    };
}

// A sparse, quiet passage: no bass, few onsets.
export function calmTick(t: number): MusicTick {
    const on = t % 1.5 < 0.05 ? 1 : 0;
    return { bass: 0.3, mid: 0.32, high: 0.15, presence: 0.04, onsets: [0, on, 0] };
}

export const SILENT_TICK: MusicTick = { bass: 0, mid: 0, high: 0, presence: 0, onsets: [0, 0, 0] };

export function offset(tick: MusicTick, by: number): MusicTick {
    return { ...tick, bass: tick.bass + by, mid: tick.mid + by, high: tick.high + by };
}

export interface Run {
    intensity: number[];
    phase: (number | undefined)[];
    pace: number[];
    shapeWeight: number[];
    push: number[];
    // Launches as [seconds, strength].
    moments: [number, number][];
    // With `wall`: the mean height shown and the mean heat, per tick.
    shown: number[];
    heat: number[];
    frame: PinWallDriveFrame;
    wall?: PinWall;
}

export interface RunOptions {
    reducedMotion?: boolean;
    follow?: number;
    bpm?: number;
    stiffness?: number;
    wall?: boolean;
    // Seconds in before the wall steps (0 by default). Moving the pins is nearly all the cost of a run, and they settle
    // within a few seconds, so a spec that looks at a late part starts them shortly before it. `shown` and `heat` read
    // NaN until then.
    wallFrom?: number;
    onTick?: (k: number, frame: PinWallDriveFrame, wall: PinWall | undefined) => void;
}

// Plays `seconds` of music (undefined means no source) through a fresh drive at 60 Hz.
export function play(seconds: number, at: (t: number) => MusicTick | undefined, options: RunOptions = {}): Run {
    const state = createPinWallDriveState();
    const input = createPinWallDriveInput(options.reducedMotion ?? false);
    input.follow = options.follow ?? 1;
    input.bpm = options.bpm ?? 128;
    input.tempoConfidence = 0.9;
    const frame = createPinWallDriveFrame();
    const settings = { depth: DEPTH_DEFAULT, relief: 1, stiffness: options.stiffness ?? STIFFNESS_DEFAULT };
    const wall = options.wall
        ? new PinWall({ tier: 'low', aspect: 1, settings, reducedMotion: options.reducedMotion ?? false })
        : undefined;
    const signals = createHubSignals();
    signals.sectionAge = SIGNAL_NEVER;
    signals.tempo = input.bpm;
    const bands = new Float32Array(HUB_BANDS.length);
    const peaks = new Float32Array(3).fill(0.05);
    const out: Run = {
        intensity: [],
        phase: [],
        pace: [],
        shapeWeight: [],
        push: [],
        moments: [],
        shown: [],
        heat: [],
        frame,
        wall,
    };
    const hits = createPinWallHitInput();
    let kickAge = Infinity;
    let wasKick = false;
    let wasSnare = false;
    let age = frame.momentAge;
    for (let k = 0; k < Math.round(seconds / TICK); k++) {
        const tick = at(k * TICK);
        input.levels = tick;
        input.bassPresence = tick?.presence ?? 0;
        input.bandOnsets = tick?.onsets ?? [0, 0, 0];
        input.songChangeCount = tick?.songChangeCount ?? 0;
        stepPinWallDrive(state, input, TICK, frame);
        out.intensity.push(frame.intensity);
        out.phase.push(frame.phase);
        out.pace.push(frame.pace);
        out.shapeWeight.push(frame.shapeWeight);
        out.push.push(frame.push);
        if (frame.momentAge < age) out.moments.push([k * TICK, frame.momentStrength]);
        age = frame.momentAge;
        if (wall) {
            // The hub scales each band to its own recent peak, which is what makes a verse and a chorus look alike there.
            const raw = tick ? [tick.bass, tick.mid, tick.high] : [0, 0, 0];
            const scaled = raw.map((level, b) => {
                peaks[b] = Math.max(level, peaks[b] * Math.exp(-TICK / 8), 0.05);
                return (level / peaks[b]) ** 3;
            });
            bands.set([scaled[0], scaled[0], scaled[0], scaled[1], scaled[1], scaled[2]]);
            signals.sub = signals.bass = scaled[0];
            signals.beatPhase = ((k * TICK * input.bpm) / 60) % 1;
            signals.barPhase = ((k * TICK * input.bpm) / 240) % 1;
            signals.time = k * TICK;
            // The hub's onsets, and the low end each kick leaves behind: what the hits are found in.
            const kick = tick !== undefined && tick.onsets[0] >= 0.4;
            const snare = tick !== undefined && tick.onsets[1] >= 0.4;
            kickAge = kick && !wasKick ? 0 : kickAge + TICK;
            if (kick && !wasKick) hits.kickCount++;
            if (snare && !wasSnare) hits.snareCount++;
            wasKick = kick;
            wasSnare = snare;
            hits.kickStrength = hits.snareStrength = 1;
            hits.presence = input.bassPresence;
            hits.gateInput = 0.35 * Math.exp(-kickAge / 0.1);
            const steps = k * TICK >= (options.wallFrom ?? 0);
            if (steps) wall.update(signals, TICK, settings, frame, undefined, bands, hits);
            const count = wall.layout.count;
            out.shown.push(steps ? mean(wall.shown, 0, count) : NaN);
            out.heat.push(steps ? mean(wall.heat, 0, count) : NaN);
        }
        options.onTick?.(k, frame, wall);
    }
    return out;
}

export function mean(values: ArrayLike<number>, from = 0, to = values.length): number {
    let sum = 0;
    for (let i = from; i < to; i++) sum += values[i];
    return sum / (to - from);
}

// The mean of a per-tick series between two times in seconds.
export function meanBetween(values: readonly number[], from: number, to: number): number {
    return mean(values, Math.round(from / TICK), Math.min(values.length, Math.round(to / TICK)));
}

// One committed reference track (its levels and onsets only, no audio), as a source for `play`.
export function fixtureTrack(name: 'fredagain1' | 'fredagain2') {
    const url = new URL(`../features/rhythm/__fixtures__/sectionFeatures/${name}.json`, import.meta.url);
    const fixture = JSON.parse(readFileSync(url, 'utf8')) as FeatureFixture;
    const f: TrackFeatures = decodeFixture(fixture);
    return {
        seconds: f.count / f.hz,
        drops: fixture.dropStarts,
        at: (t: number): MusicTick => {
            const k = Math.min(f.count - 1, Math.round(t * f.hz));
            return {
                bass: f.bass[k],
                mid: f.mid[k],
                high: f.high[k],
                presence: f.presence[k],
                onsets: f.onsets.map((band) => band[k]),
                songChangeCount: f.songChangeCount[k],
            };
        },
    };
}

// Where a series rises by at least `share` of its crest from the trough before it: one index per swing.
export function risesOver(values: readonly number[], share: number): number[] {
    const found: number[] = [];
    let low = values[0];
    let high = values[0];
    let rising = false;
    values.forEach((value, k) => {
        if (rising) {
            high = Math.max(high, value);
            if (high - value >= share * high) {
                rising = false;
                low = value;
            }
        } else {
            low = Math.min(low, value);
            if (value - low >= share * value) {
                rising = true;
                high = value;
                found.push(k);
            }
        }
    });
    return found;
}
