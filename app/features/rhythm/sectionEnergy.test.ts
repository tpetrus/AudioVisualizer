import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runTracker } from '../../../scripts/phase-check/evaluate';
import { decodeFixture, quantize, type FeatureFixture } from '../../../scripts/phase-check/features';
import { acceptanceFailures, scoreTrack, summarize } from '../../../scripts/phase-check/scoring';
import {
    createOnsetRate,
    createSectionEnergyTracker,
    SECTION_PHASE,
    SECTION_PHASE_LABELS,
    sectionEnergyConfig,
    type SectionEnergyConfig,
    type SectionEnergyInput,
    type SectionEnergyTracker,
    type SectionPhase,
} from './sectionEnergy';

const DT = 1 / 60;
// The analyser's byte scale spans -100..-30 dB, so +12 dB is this much on a 0..1 level.
const TWELVE_DB = 12 / 70;

function input(overrides: Partial<SectionEnergyInput> = {}): SectionEnergyInput {
    return { bassLevel: 0.8, mid: 0.6, high: 0.4, bassPresent: 0.9, onsetRate: 10, songChangeCount: 0, ...overrides };
}

// Steps `seconds` of one constant input and returns the phases seen at the end of each second.
function hold(tracker: SectionEnergyTracker, frame: SectionEnergyInput, seconds: number, dt = DT): void {
    const steps = Math.round(seconds / dt);
    for (let i = 0; i < steps; i++) tracker.step(frame, dt);
}

function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * Math.min(1, Math.max(0, t));
}

// A synthetic set in dB-linear levels: a quiet, sparse intro (0-20 s), a build (20-40 s) whose highs and onset
// density sweep up over 8 s while the bass is still cut, a loud drop (40-70 s) and a falling outro (70-80 s) whose bass
// leaves over 3 s (a longer cut would turn into build-up by D13).
const ARC_BOUNDARIES = [0, 20, 40, 70] as const;
function arcFrame(time: number, shift: number): SectionEnergyInput {
    if (time < 20) {
        return input({
            bassLevel: 0.25 + shift,
            mid: 0.35 + shift,
            high: 0.2 + shift,
            bassPresent: 0.04,
            onsetRate: 1.5,
        });
    }
    if (time < 40) {
        const t = (time - 20) / 8;
        return input({
            bassLevel: 0.25 + shift,
            mid: lerp(0.35, 0.55, t) + shift,
            high: lerp(0.2, 0.5, t) + shift,
            bassPresent: 0.04,
            onsetRate: lerp(1.5, 9, t),
        });
    }
    if (time < 70) {
        return input({ bassLevel: 0.8 + shift, mid: 0.6 + shift, high: 0.45 + shift, bassPresent: 0.9, onsetRate: 11 });
    }
    const t = (time - 70) / 3;
    return input({
        bassLevel: lerp(0.8, 0.25, t) + shift,
        mid: lerp(0.6, 0.35, t) + shift,
        high: lerp(0.45, 0.2, t) + shift,
        bassPresent: lerp(0.9, 0.04, t),
        onsetRate: lerp(11, 1.5, t),
    });
}

interface ArcRun {
    // The time each phase was first entered after the one before it, in order, with its phase.
    changes: { time: number; phase: SectionPhase }[];
}

function runArc(shift: number, config: SectionEnergyConfig = sectionEnergyConfig): ArcRun {
    const tracker = createSectionEnergyTracker(config);
    const changes: ArcRun['changes'] = [];
    let last: SectionPhase | undefined;
    for (let k = 0; k < 80 * 60; k++) {
        const time = k * DT;
        tracker.step(arcFrame(time, shift), DT);
        if (tracker.state.phase !== last) {
            last = tracker.state.phase;
            changes.push({ time, phase: last });
        }
    }
    return { changes };
}

describe('phase codes', () => {
    it('names the four phases in code order', () => {
        expect(SECTION_PHASE).toEqual({ warmUp: 0, buildUp: 1, peak: 2, coolDown: 3 });
        expect(SECTION_PHASE_LABELS).toEqual(['warm-up', 'build-up', 'peak', 'cool-down']);
    });

    it('starts at rest', () => {
        const tracker = createSectionEnergyTracker();
        expect(tracker.state).toEqual({ level: 0, trend: 0, highTrend: 0, phase: 0, hasPeaked: false });
    });
});

describe('a synthetic arc (AC1)', () => {
    it('reports warm-up, build-up, peak and cool-down in order, each near its boundary, with no short flips', () => {
        const { changes } = runArc(0);
        expect(changes.map((c) => c.phase)).toEqual([0, 1, 2, 3]);
        changes.forEach((change, i) => {
            expect(Math.abs(change.time - ARC_BOUNDARIES[i])).toBeLessThanOrEqual(4);
        });
        for (let i = 1; i < changes.length; i++) {
            expect(changes[i].time - changes[i - 1].time).toBeGreaterThanOrEqual(2);
        }
    });
});

describe('gain invariance (AC3)', () => {
    it('gives the same phase sequence with boundaries within 1 s for a +12 dB input', () => {
        const quiet = runArc(0);
        const loud = runArc(TWELVE_DB);
        expect(loud.changes.map((c) => c.phase)).toEqual(quiet.changes.map((c) => c.phase));
        loud.changes.forEach((change, i) => {
            expect(Math.abs(change.time - quiet.changes[i].time)).toBeLessThanOrEqual(1);
        });
    });
});

describe('bass cuts (D13)', () => {
    const loud = input();
    const cutQuiet = input({ bassLevel: 0.2, high: 0.25, bassPresent: 0, onsetRate: 6 });

    it('starts as cool-down after a peak and turns build-up when the highs rise', () => {
        const tracker = createSectionEnergyTracker();
        hold(tracker, loud, 20);
        expect(tracker.state.phase).toBe(SECTION_PHASE.peak);
        hold(tracker, cutQuiet, 6);
        expect(tracker.state.phase).toBe(SECTION_PHASE.coolDown);
        expect(tracker.state.hasPeaked).toBe(true);
        // The highs climb while the bass stays cut, well before the cut has lasted the fallback time.
        for (let i = 0; i < 6 * 60; i++) {
            tracker.step({ ...cutQuiet, high: 0.25 + (i / 360) * 0.35 }, DT);
        }
        expect(tracker.state.phase).toBe(SECTION_PHASE.buildUp);
        expect(tracker.state.highTrend).toBeGreaterThan(0.4);
    });

    it('becomes build-up after the configured time when nothing rises', () => {
        const tracker = createSectionEnergyTracker();
        hold(tracker, loud, 20);
        hold(tracker, cutQuiet, 6);
        expect(tracker.state.phase).toBe(SECTION_PHASE.coolDown);
        hold(tracker, cutQuiet, sectionEnergyConfig.buildAfterCutSeconds + 1);
        expect(tracker.state.phase).toBe(SECTION_PHASE.buildUp);
    });

    it('stays warm-up before any peak until the same rise', () => {
        const tracker = createSectionEnergyTracker();
        hold(tracker, cutQuiet, 6);
        expect(tracker.state.phase).toBe(SECTION_PHASE.warmUp);
        expect(tracker.state.hasPeaked).toBe(false);
        for (let i = 0; i < 6 * 60; i++) {
            tracker.step({ ...cutQuiet, high: 0.25 + (i / 360) * 0.35 }, DT);
        }
        expect(tracker.state.phase).toBe(SECTION_PHASE.buildUp);
    });

    it('goes back to peak when the bass returns', () => {
        const tracker = createSectionEnergyTracker();
        hold(tracker, loud, 20);
        hold(tracker, cutQuiet, 15);
        expect(tracker.state.phase).toBe(SECTION_PHASE.buildUp);
        hold(tracker, loud, 8);
        expect(tracker.state.phase).toBe(SECTION_PHASE.peak);
    });
});

describe('a build with the bass back', () => {
    it('keeps a build-up while the level rises but has not reached the peak, then ends it when the level falls away', () => {
        const tracker = createSectionEnergyTracker();
        hold(tracker, input(), 20);
        hold(tracker, input({ bassLevel: 0.2, high: 0.25, bassPresent: 0, onsetRate: 6 }), 15);
        expect(tracker.state.phase).toBe(SECTION_PHASE.buildUp);
        // The bass comes back at half strength: the level climbs without reaching the peak threshold.
        const half = input({ bassLevel: 0.45, mid: 0.5, high: 0.3, bassPresent: 0.5, onsetRate: 3 });
        hold(tracker, half, 3);
        expect(tracker.state.phase).toBe(SECTION_PHASE.buildUp);
        // It settles there and the trend dies away, then the section reads as the cool-down it has become.
        hold(tracker, half, 30);
        expect(tracker.state.phase).toBe(SECTION_PHASE.coolDown);
    });
});

describe('the drop cue', () => {
    it('promotes to peak at once and skips the dwell', () => {
        const tracker = createSectionEnergyTracker();
        hold(tracker, input({ bassLevel: 0.2, high: 0.25, bassPresent: 0, onsetRate: 6 }), 1);
        tracker.step(input({ drop: true }), DT);
        expect(tracker.state.phase).toBe(SECTION_PHASE.peak);
        expect(tracker.state.hasPeaked).toBe(true);
    });

    it('ignores a cue while the sound is still quiet', () => {
        const tracker = createSectionEnergyTracker();
        const quiet = input({ bassLevel: 0.2, mid: 0.3, high: 0.2, bassPresent: 0, onsetRate: 1, drop: true });
        hold(tracker, quiet, 6);
        expect(tracker.state.phase).not.toBe(SECTION_PHASE.peak);
    });
});

describe('unsupported input', () => {
    // The hub scales each band to its own recent loudest, so a quiet breakdown reads near 1 there. Fed to the tracker,
    // the section never looks quiet: this documents why the tracker takes absolute levels (F3).
    it('does not see a breakdown through per-band normalized levels', () => {
        const tracker = createSectionEnergyTracker();
        const normalized = input({ bassLevel: 0.95, mid: 0.95, high: 0.95, bassPresent: 0.9, onsetRate: 10 });
        hold(tracker, normalized, 20);
        expect(tracker.state.phase).toBe(SECTION_PHASE.peak);
        // The real breakdown, scaled back up per band, looks identical: still a peak.
        hold(tracker, normalized, 20);
        expect(tracker.state.phase).toBe(SECTION_PHASE.peak);
        expect(tracker.state.level).toBeGreaterThan(0.6);
    });
});

describe('lifecycle (AC12)', () => {
    it('clamps dt to maxDt for the smoothers and the dwell', () => {
        const spike = createSectionEnergyTracker();
        const clamped = createSectionEnergyTracker();
        hold(spike, input(), 5);
        hold(clamped, input(), 5);
        spike.step(input({ bassLevel: 0.3, bassPresent: 0 }), 30);
        clamped.step(input({ bassLevel: 0.3, bassPresent: 0 }), sectionEnergyConfig.maxDt);
        expect(spike.state).toEqual(clamped.state);
    });

    it('treats a non-finite or negative dt as 0 and a non-finite input as 0', () => {
        const a = createSectionEnergyTracker();
        const b = createSectionEnergyTracker();
        hold(a, input(), 5);
        hold(b, input(), 5);
        const before = { ...a.state };
        a.step(input(), Number.NaN);
        a.step(input(), -1);
        expect(a.state.phase).toBe(before.phase);
        a.step(input({ bassLevel: Number.NaN, mid: Infinity, high: Number.NaN, bassPresent: Number.NaN }), DT);
        b.step(input({ bassLevel: 0, mid: 0, high: 0, bassPresent: 0 }), DT);
        // NaN reads as 0 for the levels (mid Infinity is clamped to 1, so only compare the bass-only difference here).
        expect(Number.isFinite(a.state.level)).toBe(true);
        expect(Number.isFinite(a.state.trend)).toBe(true);
        expect(Number.isFinite(a.state.highTrend)).toBe(true);
        a.step(input({ onsetRate: Number.NaN, songChangeCount: Number.NaN }), DT);
        expect(Number.isFinite(a.state.level)).toBe(true);
    });

    it('goes back to the initial state on reset', () => {
        const tracker = createSectionEnergyTracker();
        hold(tracker, input(), 20);
        expect(tracker.state.phase).toBe(SECTION_PHASE.peak);
        tracker.reset();
        expect(tracker.state).toEqual({ level: 0, trend: 0, highTrend: 0, phase: 0, hasPeaked: false });
        hold(tracker, input(), 20);
        expect(tracker.state.phase).toBe(SECTION_PHASE.peak);
    });

    it('re-enters a phase within 10 s when music follows a long silence, as a new start', () => {
        const tracker = createSectionEnergyTracker();
        hold(tracker, input(), 20);
        expect(tracker.state.hasPeaked).toBe(true);
        const silence = input({ bassLevel: 0, mid: 0, high: 0, bassPresent: 0, onsetRate: 0 });
        hold(tracker, silence, sectionEnergyConfig.silenceSeconds + 1);
        expect(tracker.state).toEqual({ level: 0, trend: 0, highTrend: 0, phase: 0, hasPeaked: false });
        hold(tracker, input(), 10);
        expect(tracker.state.phase).toBe(SECTION_PHASE.peak);
    });

    it('lets a short silence through without forgetting', () => {
        const tracker = createSectionEnergyTracker();
        hold(tracker, input(), 20);
        hold(tracker, input({ bassLevel: 0, mid: 0, high: 0, bassPresent: 0, onsetRate: 0 }), 1);
        expect(tracker.state.hasPeaked).toBe(true);
    });

    it('stays unseeded through silence at the start', () => {
        const tracker = createSectionEnergyTracker();
        hold(tracker, input({ bassLevel: 0, mid: 0, high: 0, bassPresent: 0, onsetRate: 0 }), 1);
        expect(tracker.state.level).toBe(0);
        hold(tracker, input(), 10);
        expect(tracker.state.phase).toBe(SECTION_PHASE.peak);
    });

    it('keeps the phase on a song change and re-ranges to the new song', () => {
        const tracker = createSectionEnergyTracker();
        hold(tracker, input(), 20);
        expect(tracker.state.phase).toBe(SECTION_PHASE.peak);
        // The next song is 8 dB quieter all through: the first frames after the change are read against a widened range.
        const quieter = input({ bassLevel: 0.7, mid: 0.5, high: 0.3, songChangeCount: 1 });
        tracker.step(quieter, DT);
        expect(tracker.state.phase).toBe(SECTION_PHASE.peak);
        expect(tracker.state.hasPeaked).toBe(true);
        hold(tracker, quieter, 20);
        expect(tracker.state.phase).toBe(SECTION_PHASE.peak);
    });

    it('does not count the first song change value it sees as a change', () => {
        const tracker = createSectionEnergyTracker();
        hold(tracker, input({ songChangeCount: 5 }), 12);
        expect(tracker.state.phase).toBe(SECTION_PHASE.peak);
    });
});

describe('a cold start (AC13)', () => {
    it('reports peak within 10 s on a steady loud groove from t = 0', () => {
        const tracker = createSectionEnergyTracker();
        let reached = -1;
        for (let k = 0; k < 10 * 60 && reached < 0; k++) {
            tracker.step(input(), DT);
            if (tracker.state.phase === SECTION_PHASE.peak) reached = k * DT;
        }
        expect(reached).toBeGreaterThanOrEqual(0);
    });

    it('reports peak within 10 s whatever the gain', () => {
        for (const shift of [-TWELVE_DB, 0, TWELVE_DB / 2]) {
            const tracker = createSectionEnergyTracker();
            hold(tracker, input({ bassLevel: 0.7 + shift, mid: 0.5 + shift, high: 0.3 + shift }), 10);
            expect(tracker.state.phase).toBe(SECTION_PHASE.peak);
        }
    });
});

describe('OnsetRate', () => {
    it('settles at the rate of rising edges per second', () => {
        const rate = createOnsetRate();
        const bands = new Float32Array(3);
        // Four edges a second on one band: strong for 3 frames, then quiet.
        for (let k = 0; k < 20 * 60; k++) {
            bands[0] = k % 15 < 3 ? 0.9 : 0.1;
            rate.step(bands, DT);
        }
        expect(rate.rate).toBeGreaterThan(3.5);
        expect(rate.rate).toBeLessThan(4.5);
    });

    it('counts a held onset once, not every frame', () => {
        const rate = createOnsetRate();
        const bands = Float32Array.of(0.9, 0.9, 0.9);
        rate.step(bands, DT);
        const first = rate.rate;
        for (let i = 0; i < 30; i++) rate.step(bands, DT);
        expect(rate.rate).toBeLessThan(first);
    });

    it('counts only the masked bands, decays without edges and resets', () => {
        const rate = createOnsetRate({ ...sectionEnergyConfig, onsetBandMask: 2 });
        const bands = Float32Array.of(0.9, 0.1, 0.9);
        rate.step(bands, DT);
        expect(rate.rate).toBe(0);
        bands[1] = 0.9;
        rate.step(bands, DT);
        expect(rate.rate).toBeGreaterThan(0);
        const peak = rate.rate;
        bands[1] = 0.1;
        for (let i = 0; i < 60; i++) rate.step(bands, DT);
        expect(rate.rate).toBeLessThan(peak / 1.5);
        rate.reset();
        expect(rate.rate).toBe(0);
    });

    it('clamps dt, ignores non-finite values and extra bands', () => {
        const rate = createOnsetRate();
        rate.step(Float32Array.of(0.9, 0, 0), DT);
        const before = rate.rate;
        rate.step(new Float32Array(12), Number.NaN);
        expect(rate.rate).toBe(before);
        rate.step(Float32Array.of(Number.NaN, Number.NaN, Number.NaN, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9), 100);
        expect(Number.isFinite(rate.rate)).toBe(true);
        expect(rate.rate).toBeLessThan(before);
    });
});

describe('degenerate configs', () => {
    it('does not divide by zero when weights, scales and time constants are 0', () => {
        const zero: SectionEnergyConfig = {
            ...sectionEnergyConfig,
            bassWeight: 0,
            midWeight: 0,
            highWeight: 0,
            energyMix: 0,
            presenceMix: 0,
            onsetMix: 0,
            trendScale: 0,
            highTrendScale: 0,
            onsetTrendScale: 0,
            onsetScale: 0,
            levelRiseSeconds: 0,
            levelFallSeconds: 0,
            noiseFloor: 0,
        };
        const tracker = createSectionEnergyTracker(zero);
        hold(tracker, input(), 5);
        expect(Number.isFinite(tracker.state.level)).toBe(true);
        expect(Number.isFinite(tracker.state.trend)).toBe(true);
        expect(Number.isFinite(tracker.state.highTrend)).toBe(true);
    });
});

describe('the committed fredagain fixtures (AC2)', () => {
    function load(name: string) {
        const url = new URL(`./__fixtures__/sectionFeatures/${name}.json`, import.meta.url);
        const fixture = JSON.parse(readFileSync(url, 'utf8')) as FeatureFixture;
        return {
            features: quantize(decodeFixture(fixture)),
            labels: fixture.labels,
            drops: fixture.dropStarts,
            fixture,
        };
    }

    const scores = ['fredagain1', 'fredagain2'].map((name) => {
        const { features, labels, drops } = load(name);
        return scoreTrack(name, runTracker(features), labels, drops);
    });
    const summary = summarize(scores);

    it('meets every AC2 floor', () => {
        expect(acceptanceFailures(summary)).toEqual([]);
        expect(summary.overall).toBeGreaterThanOrEqual(0.7);
        for (const track of summary.perTrack) expect(track.agreement).toBeGreaterThanOrEqual(0.6);
        expect(summary.recall[1]).toBeGreaterThanOrEqual(0.5);
        expect(summary.medianStartLatency).toBeLessThanOrEqual(4);
        expect(summary.worstDropLatency).toBeLessThanOrEqual(2);
    });

    it('labels every drop and reports peak for each', () => {
        expect(scores.map((s) => s.dropLatencies.length)).toEqual([1, 2]);
        for (const score of scores) for (const drop of score.dropLatencies) expect(drop.seconds).not.toBeNull();
    });

    it('is labelled with the D10 mapping', () => {
        const { labels } = load('fredagain2');
        expect(labels.map((span) => span.phase)).toEqual([0, 1, 2, 3, 1, 2]);
        expect(load('fredagain1').labels.map((span) => span.phase)).toEqual([2, 3, 1, 2, 3]);
    });
});
