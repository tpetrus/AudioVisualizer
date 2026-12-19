import type { AnalyserSettings } from '~/features/audio/types';

// The settings every visualizer reads the reactions' spectrum with (the bass level, the section energy, the high-band
// pulse): the Web Audio defaults the reactions were tuned on, declared explicitly. Bass-ink draws from the same node and
// the cubes ask the engine for one beside their own, so retuning these changes what both react to.
export const REACTION_ANALYSER: AnalyserSettings = {
    fftSize: 2048,
    smoothingTimeConstant: 0.8,
    minDecibels: -100,
    maxDecibels: -30,
};
