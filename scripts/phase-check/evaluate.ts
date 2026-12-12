import {
    createOnsetRate,
    createSectionEnergyTracker,
    sectionEnergyConfig,
    type SectionEnergyConfig,
    type SectionEnergyInput,
} from '../../app/features/rhythm/sectionEnergy';
import type { TrackFeatures } from './features';

// The tracker's output per tick over one track's features.
export interface TrackerSeries {
    hz: number;
    count: number;
    phase: Uint8Array;
    level: Float32Array;
    trend: Float32Array;
    highTrend: Float32Array;
    onsetRate: Float32Array;
}

// Steps the section-energy tracker over the features exactly as bass ink would per frame: the onset rate from the raw
// band onsets, then the tracker, at the features' own tick rate. `config` is the defaults with any `--set` overrides.
export function runTracker(features: TrackFeatures, config: SectionEnergyConfig = sectionEnergyConfig): TrackerSeries {
    const { count, hz } = features;
    const tracker = createSectionEnergyTracker(config);
    const onsetRate = createOnsetRate(config);
    const out: TrackerSeries = {
        hz,
        count,
        phase: new Uint8Array(count),
        level: new Float32Array(count),
        trend: new Float32Array(count),
        highTrend: new Float32Array(count),
        onsetRate: new Float32Array(count),
    };
    const bandOnsets = new Float32Array(features.onsets.length);
    const input: SectionEnergyInput = {
        bassLevel: 0,
        mid: 0,
        high: 0,
        bassPresent: 0,
        onsetRate: 0,
        songChangeCount: 0,
        drop: false,
    };
    const dt = 1 / hz;
    for (let k = 0; k < count; k++) {
        for (let b = 0; b < bandOnsets.length; b++) bandOnsets[b] = features.onsets[b][k];
        input.bassLevel = features.bass[k];
        input.mid = features.mid[k];
        input.high = features.high[k];
        input.bassPresent = features.presence[k];
        input.onsetRate = onsetRate.step(bandOnsets, dt);
        input.songChangeCount = features.songChangeCount[k];
        input.drop = features.drop[k] === 1;
        tracker.step(input, dt);
        out.phase[k] = tracker.state.phase;
        out.level[k] = tracker.state.level;
        out.trend[k] = tracker.state.trend;
        out.highTrend[k] = tracker.state.highTrend;
        out.onsetRate[k] = input.onsetRate;
    }
    return out;
}
