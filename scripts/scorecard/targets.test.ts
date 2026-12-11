import { describe, expect, it } from 'vitest';
import {
    LIVE_METRICS,
    METRICS,
    SCENARIO_TARGETS,
    TARGETS_VERSION,
    directionOf,
    effectiveFloor,
    floorFor,
    liveAllowanceOf,
    offlineEffectiveFloor,
    liveEffectiveFloor,
    meetsFloor,
    unitOf,
} from './targets';
import type { TrackMeasures } from './types';

function measures(overrides: Partial<TrackMeasures> = {}): TrackMeasures {
    return {
        track: 't.wav',
        class: 'synthetic',
        seconds: 30,
        everLocked: true,
        lockSeconds: 5,
        tempoWithinShareAfterLock: 1,
        maxTempoErrorAfterLock: 0.01,
        falseSongChanges: 0,
        beatErrorMedianMs: 10,
        onsetF50: { kick: 0.95 },
        gateFirstOpenSeconds: 1,
        gateOpenShare: 0.5,
        dancerLockSeconds: 0.5,
        prehubGateFirstOpenSeconds: 1,
        prehubGateOpenShare: 0.5,
        cubesHitShare: 0.8,
        cubesLatencyMs: 20,
        prehubCubesHitShare: 0.8,
        prehubCubesLatencyMs: 20,
        ...overrides,
    };
}

const metric = (id: string) => {
    const found = METRICS.find((candidate) => candidate.id === id);
    if (!found) throw new Error(`no metric ${id}`);
    return found;
};

describe('targets', () => {
    it('has a version and unique metric ids', () => {
        expect(TARGETS_VERSION).toBe(14);
        const ids = [...METRICS, ...SCENARIO_TARGETS].map((entry) => entry.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    it('makes every offline metric blocking except the report-only ones', () => {
        const reportOnly = METRICS.filter((entry) => !entry.blocking).map((entry) => entry.id);
        expect(reportOnly.sort()).toEqual(['gate.closedOnNoKick', 'gate.firstOpenSeconds', 'tempo.lockSeconds']);
        for (const entry of METRICS.filter((candidate) => !candidate.blocking)) expect(entry.floor).toBeNull();
    });

    it('applies tempo.maxErrorAfterLock to everything but beatless', () => {
        const entry = metric('tempo.maxErrorAfterLock');
        expect(entry.applies('synthetic', false)).toBe(true);
        expect(entry.applies('tapped', true)).toBe(true);
        expect(entry.applies('drifting', false)).toBe(true);
        expect(entry.applies('beatless', false)).toBe(false);
        expect(entry.value(measures())).toBe(0.01);
    });

    it('applies tempo.falseSongChanges to every class', () => {
        const entry = metric('tempo.falseSongChanges');
        expect(entry.applies('beatless', false)).toBe(true);
        expect(entry.value(measures({ falseSongChanges: 2 }))).toBe(2);
    });

    it('scores the beatless lock as 1 or 0 on beatless tracks only', () => {
        const entry = metric('tempo.beatlessNeverLocks');
        expect(entry.applies('beatless', false)).toBe(true);
        expect(entry.applies('synthetic', false)).toBe(false);
        expect(entry.value(measures({ everLocked: true }))).toBe(1);
        expect(entry.value(measures({ everLocked: false }))).toBe(0);
    });

    it('uses a tighter beat error floor on synthetic tracks', () => {
        const entry = metric('beat.errorMedianMs');
        expect(floorFor(entry, 'synthetic')).toBe(20);
        expect(floorFor(entry, 'tapped')).toBe(40);
        expect(floorFor(entry, 'drifting')).toBe(40);
        expect(entry.applies('beatless', false)).toBe(false);
        expect(entry.applies('tapped', false)).toBe(true);
        expect(entry.value(measures())).toBe(10);
    });

    it('scores each onset band on synthetic tracks and treats an unlabelled band as n/a', () => {
        for (const band of ['kick', 'bass', 'snare', 'highs']) {
            const entry = metric(`onset.f50.${band}`);
            expect(entry.floor).toBe(0.9);
            expect(entry.direction).toBe('higher');
            expect(entry.applies('synthetic', false)).toBe(true);
            expect(entry.applies('tapped', false)).toBe(false);
        }
        const kick = metric('onset.f50.kick');
        expect(kick.value(measures())).toBe(0.95);
        expect(kick.notApplicable?.(measures())).toBe(false);
        expect(kick.notApplicable?.(measures({ onsetF50: null }))).toBe(true);
        expect(kick.value(measures({ onsetF50: null }))).toBeNull();
        const bass = metric('onset.f50.bass');
        expect(bass.notApplicable?.(measures())).toBe(true);
        expect(bass.value(measures())).toBeNull();
    });

    it('reports the gate opening time from track start on kick tracks that have a beat, without blocking', () => {
        const entry = metric('gate.firstOpenSeconds');
        expect(entry.visualizer).toBe('dancing-character');
        expect(entry.floor).toBeNull();
        expect(entry.stretch).toBeNull();
        expect(entry.blocking).toBe(false);
        expect(entry.applies('synthetic', true)).toBe(true);
        expect(entry.applies('synthetic', false)).toBe(false);
        expect(entry.applies('beatless', true)).toBe(false);
        expect(entry.value(measures({ gateFirstOpenSeconds: null }))).toBeNull();
    });

    it('reads the pre-hub gate time for the gate metric only', () => {
        const entry = metric('gate.firstOpenSeconds');
        expect(entry.prehubValue?.(measures({ prehubGateFirstOpenSeconds: 2.5 }))).toBe(2.5);
        expect(entry.prehubValue?.(measures({ prehubGateFirstOpenSeconds: null }))).toBeNull();
        expect(metric('tempo.lockSeconds').prehubValue).toBeUndefined();
        expect(metric('beat.errorMedianMs').prehubValue).toBeUndefined();
    });

    it('holds the gap between the dancer lock and the gate opening to AC6, now and pre-hub', () => {
        const entry = metric('gate.secondsAfterLock');
        expect(entry).toMatchObject({
            visualizer: 'dancing-character',
            floor: 4,
            stretch: 2,
            blocking: true,
            needsBeats: false,
        });
        expect(entry.applies('synthetic', true)).toBe(true);
        expect(entry.applies('synthetic', false)).toBe(false);
        expect(entry.applies('beatless', true)).toBe(false);
        const m = measures({ gateFirstOpenSeconds: 3, prehubGateFirstOpenSeconds: 2, dancerLockSeconds: 0.5 });
        expect(entry.value(m)).toBe(2.5);
        expect(entry.prehubValue?.(m)).toBe(1.5);
        expect(entry.value(measures({ gateFirstOpenSeconds: null }))).toBeNull();
        expect(entry.value(measures({ dancerLockSeconds: null }))).toBeNull();
        expect(entry.prehubValue?.(measures({ prehubGateFirstOpenSeconds: null }))).toBeNull();
        expect(entry.prehubValue?.(measures({ dancerLockSeconds: null }))).toBeNull();
    });

    it('reports whether the gate opened on a track with no kick', () => {
        const entry = metric('gate.closedOnNoKick');
        expect(entry.applies('synthetic', false)).toBe(true);
        expect(entry.applies('synthetic', true)).toBe(false);
        expect(entry.applies('beatless', false)).toBe(false);
        expect(entry.value(measures({ gateFirstOpenSeconds: null }))).toBe(0);
        expect(entry.value(measures({ gateFirstOpenSeconds: 3 }))).toBe(1);
    });

    it('reports the lock time without a floor', () => {
        const entry = metric('tempo.lockSeconds');
        expect(entry.applies('tapped', false)).toBe(true);
        expect(entry.applies('beatless', false)).toBe(false);
        expect(entry.value(measures())).toBe(5);
    });

    it('scores the AC9 scenarios and ignores an unobservable soft boundary count', () => {
        const [counted, quiet] = SCENARIO_TARGETS;
        expect(counted.scenario).toBe('scenario:dotted-100-150');
        expect(counted.value({ id: counted.scenario, songChanges: 1, softBoundaries: 0 })).toBe(1);
        expect(quiet.scenario).toBe('scenario:dotted-passage');
        expect(quiet.value({ id: quiet.scenario, songChanges: 0, softBoundaries: 2 })).toBe(2);
        expect(quiet.value({ id: quiet.scenario, songChanges: 1, softBoundaries: -1 })).toBe(1);
    });
});

describe('offlineEffectiveFloor', () => {
    const metric = (id: string) => METRICS.find((candidate) => candidate.id === id)!;

    it('widens the pre-hub value by the tolerance for a metric that has one', () => {
        expect(offlineEffectiveFloor(metric('cubes.hit.share50ms'), null, 0.8)).toBeCloseTo(0.75, 12);
        expect(offlineEffectiveFloor(metric('cubes.reaction.latencyMs'), null, 30)).toBeCloseTo(30 + 1000 / 60, 12);
        expect(offlineEffectiveFloor(metric('cubes.hit.share50ms'), null, null)).toBeNull();
        // Version 9: the tolerance is relative below 0.5 (a tenth of the pre-hub value), 0.05 at most.
        expect(offlineEffectiveFloor(metric('cubes.hit.share50ms'), null, 0.138)).toBeCloseTo(0.1242, 12);
        expect(offlineEffectiveFloor(metric('cubes.hit.share50ms'), null, 0)).toBe(0);
    });

    it('takes the stricter of an AC floor and the widened pre-hub value', () => {
        const share = metric('cubes.hit.share50ms');
        expect(offlineEffectiveFloor(share, 0.9, 0.8)).toBe(0.9);
        expect(offlineEffectiveFloor(share, 0.5, 0.8)).toBeCloseTo(0.75, 12);
        const latency = metric('cubes.reaction.latencyMs');
        expect(offlineEffectiveFloor(latency, 20, 30)).toBe(20);
        expect(offlineEffectiveFloor(latency, 100, 30)).toBeCloseTo(30 + 1000 / 60, 12);
    });

    it('is effectiveFloor for a metric without a tolerance', () => {
        expect(offlineEffectiveFloor(metric('gate.secondsAfterLock'), 4, 2)).toBe(2);
    });
});

describe('effectiveFloor', () => {
    it('is null for a report-only floor', () => {
        expect(effectiveFloor('lower', null, 3)).toBeNull();
    });

    it('keeps the floor without a pre-hub value', () => {
        expect(effectiveFloor('lower', 4, null)).toBe(4);
    });

    it('takes the stricter of floor and pre-hub value by direction', () => {
        expect(effectiveFloor('lower', 4, 2)).toBe(2);
        expect(effectiveFloor('lower', 4, 6)).toBe(4);
        expect(effectiveFloor('higher', 0.9, 0.95)).toBe(0.95);
        expect(effectiveFloor('higher', 0.9, 0.5)).toBe(0.9);
    });
});

describe('liveAllowanceOf', () => {
    it('gives each live metric its minimum and everything else none', () => {
        expect(liveAllowanceOf('live.reaction.latencyMs')).toBeCloseTo(1000 / 60, 10);
        expect(liveAllowanceOf('live.hit.share50ms')).toBe(0.05);
        expect(liveAllowanceOf('live.gate.secondsAfterLock')).toBe(0.5);
        expect(liveAllowanceOf('live.falseFire.share')).toBe(0.05);
        expect(liveAllowanceOf('live.lock.spreadSeconds')).toBe(0.25);
        expect(liveAllowanceOf('live.clip.maxDeviationBeats')).toBe(0);
        expect(liveAllowanceOf('beat.errorMedianMs')).toBe(0);
        expect(liveAllowanceOf('nope')).toBe(0);
    });
});

describe('lookups', () => {
    it('finds direction and unit for track and scenario metrics', () => {
        expect(directionOf('beat.errorMedianMs')).toBe('lower');
        expect(directionOf('ac9.dottedChangeCounted')).toBe('higher');
        expect(directionOf('nope')).toBeNull();
        expect(unitOf('beat.errorMedianMs')).toBe('ms');
        expect(unitOf('ac9.dottedChangeCounted')).toBe('count');
        expect(unitOf('nope')).toBe('fraction');
    });
});

describe('live metrics', () => {
    const live = (id: string) => {
        const metric = LIVE_METRICS.find((candidate) => candidate.id === id);
        if (!metric) throw new Error(id);
        return metric;
    };

    it('have unique ids that do not clash with the offline metrics, and are known to directionOf and unitOf', () => {
        const ids = LIVE_METRICS.map((metric) => metric.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const metric of LIVE_METRICS) {
            expect(metric.id.startsWith('live.')).toBe(true);
            expect(METRICS.some((offline) => offline.id === metric.id)).toBe(false);
            expect(directionOf(metric.id)).toBe(metric.direction);
            expect(unitOf(metric.id)).toBe(metric.unit);
        }
    });

    it('bound the floor by the pre-hub median widened by the tolerance', () => {
        // The gate: within 4 s and no later than pre-hub plus 0.5 s.
        expect(liveEffectiveFloor(live('live.gate.secondsAfterLock'), null)).toBe(4);
        expect(liveEffectiveFloor(live('live.gate.secondsAfterLock'), 2)).toBe(2.5);
        expect(liveEffectiveFloor(live('live.gate.secondsAfterLock'), 6)).toBe(4);
        // Hit share has no absolute floor: pre-hub minus 0.05 is the bound, and without pre-hub it is report-only.
        expect(liveEffectiveFloor(live('live.hit.share50ms'), null)).toBeNull();
        expect(liveEffectiveFloor(live('live.hit.share50ms'), 0.5)).toBeCloseTo(0.45);
        // Version 9: the hit share may lose at most a tenth of its pre-hub value, and never more than 0.05, so a low
        // pre-hub share is no longer a cell that cannot fail.
        expect(liveEffectiveFloor(live('live.hit.share50ms'), 0.2)).toBeCloseTo(0.18, 12);
        expect(liveEffectiveFloor(live('live.hit.share50ms'), 0.017)).toBeCloseTo(0.0153, 12);
        expect(liveEffectiveFloor(live('live.hit.share50ms'), 0)).toBe(0);
        // Latency may be one 60 Hz frame later than pre-hub, the step a reaction moves by from run to run.
        expect(liveEffectiveFloor(live('live.reaction.latencyMs'), 28)).toBeCloseTo(28 + 1000 / 60);
        // False fires and clip phase show pre-hub without being bounded by it.
        expect(liveEffectiveFloor(live('live.falseFire.share'), 0.3)).toBeNull();
        expect(liveEffectiveFloor(live('live.clip.maxDeviationBeats'), 0.01)).toBe(0.2);
    });

    it('apply AC7 to real tracks only and AC8 to kick tracks with a beat', () => {
        expect(live('live.lock.spreadSeconds').applies('tapped', false)).toBe(true);
        expect(live('live.lock.spreadSeconds').applies('synthetic', true)).toBe(false);
        expect(live('live.hit.share50ms').applies('synthetic', true)).toBe(true);
        expect(live('live.hit.share50ms').applies('beatless', true)).toBe(false);
        expect(live('live.hit.share50ms').applies('tapped', false)).toBe(false);
    });
});

describe('meetsFloor float tolerance', () => {
    const prehubLatency = 33.33333333333499;
    const tolerance = 1000 / 60;
    const prehubShare = 0.8;
    const live = (id: string) => {
        const found = LIVE_METRICS.find((candidate) => candidate.id === id);
        if (!found) throw new Error(id);
        return found;
    };

    it('passes a lower-is-better value within 1e-9 of the bound and fails one 1e-3 past it', () => {
        const floor = offlineEffectiveFloor(metric('cubes.reaction.latencyMs'), null, prehubLatency);
        expect(meetsFloor('lower', 50.00000000000071, floor)).toBe(true);
        expect(meetsFloor('lower', prehubLatency + tolerance + 1e-9, floor)).toBe(true);
        expect(meetsFloor('lower', prehubLatency + tolerance + 1e-3, floor)).toBe(false);
        const liveFloor = liveEffectiveFloor(live('live.reaction.latencyMs'), prehubLatency);
        expect(meetsFloor('lower', prehubLatency + tolerance + 1e-9, liveFloor)).toBe(true);
        expect(meetsFloor('lower', prehubLatency + tolerance + 1e-3, liveFloor)).toBe(false);
    });

    it('passes a higher-is-better value within 1e-9 of the bound and fails one 1e-3 past it', () => {
        const floor = offlineEffectiveFloor(metric('cubes.hit.share50ms'), null, prehubShare);
        expect(meetsFloor('higher', prehubShare - 0.05 - 1e-9, floor)).toBe(true);
        expect(meetsFloor('higher', prehubShare - 0.05 - 1e-3, floor)).toBe(false);
        const liveFloor = liveEffectiveFloor(live('live.hit.share50ms'), prehubShare);
        expect(meetsFloor('higher', prehubShare - 0.05 - 1e-9, liveFloor)).toBe(true);
        expect(meetsFloor('higher', prehubShare - 0.05 - 1e-3, liveFloor)).toBe(false);
    });

    it('treats a null floor as met', () => {
        expect(meetsFloor('lower', 1e9, null)).toBe(true);
    });
});
