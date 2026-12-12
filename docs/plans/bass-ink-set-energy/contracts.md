# Frozen contracts: bass-ink-set-energy (wf-build)

Plan: `bass-ink-set-energy.plan.json` revision 1 (hash 904a1324b661cc93), base 2fc3977. These refine the plan's C1 to C5
into exact TypeScript so the builders can work in parallel. A change needs the orchestrator.

Phase codes everywhere: 0 warm-up, 1 build-up, 2 peak, 3 cool-down. Bounce modes everywhere: 0 beats, 1 phase, 2 swell.

## C1 SectionEnergyTracker: `app/features/rhythm/sectionEnergy.ts` (task T1)

```ts
export type SectionPhase = 0 | 1 | 2 | 3;
export const SECTION_PHASE = { warmUp: 0, buildUp: 1, peak: 2, coolDown: 3 } as const;
export const SECTION_PHASE_LABELS: readonly ['warm-up', 'build-up', 'peak', 'cool-down'];

export interface SectionEnergyInput {
    bassLevel: number;      // absolute low-band level 0..1: bass-ink's `bassLevel(spectrum, bassBins)` (energyEnvelope.ts)
    mid: number;            // absolute 0..1: `readBandLevels(...).mids` over the analyser byte spectrum
    high: number;           // absolute 0..1: `readBandLevels(...).highs`
    bassPresent: number;    // 0..1 hub BassFrame.presence
    onsetRate: number;      // from OnsetRate below
    songChangeCount: number;// rhythm.state.songChangeCount
    drop?: boolean;         // optional caller cue (bass ink: director.cue.phase === 'drop'); outside the module's core
}
export interface SectionEnergyState {
    level: number;     // 0..1
    trend: number;     // -1..1
    highTrend: number; // -1..1
    phase: SectionPhase;
    hasPeaked: boolean;
}
export interface SectionEnergyConfig { maxDt: number; /* every other tunable, plain numbers, flat keys */ }
export const sectionEnergyConfig: SectionEnergyConfig; // the defaults, frozen object
export interface SectionEnergyTracker {
    readonly state: SectionEnergyState;
    step(input: Readonly<SectionEnergyInput>, dtSeconds: number): void; // mutates state; allocates nothing
    reset(): void; // back to the initial state (source loss)
}
export function createSectionEnergyTracker(config?: SectionEnergyConfig): SectionEnergyTracker;

// Decayed count per second of bandOnsets threshold crossings (rising edges), all bands or a configured subset.
export interface OnsetRate { readonly rate: number; step(bandOnsets: ArrayLike<number>, dtSeconds: number): number; reset(): void; }
export function createOnsetRate(config?: SectionEnergyConfig): OnsetRate;
```

Rules: dt clamped to `[0, config.maxDt]`, non-finite dt is 0; non-finite inputs read as 0. Phase rule per D13, song
change per D14 (keep phase, relax the normalization range), silence reseeds per AC12. Config keys are flat numbers so
the phase-check script can override them with `--set NAME=VALUE`.

## C2 BeatTrust: `app/features/visualizers/bass-ink/beatTrust.ts` (task T2)

```ts
export interface BounceWeights { beats: number; phase: number; swell: number } // sum to 1
export type BounceMode = 0 | 1 | 2;
export interface BeatTrust {
    readonly trusted: boolean; // beats target currently on (after hysteresis)
    step(rhythm: Readonly<RhythmState>, dtSeconds: number, out: BounceWeights): void;
    reset(): void;
}
export function createBeatTrust(config?: BeatTrustConfig): BeatTrust; // defaults from bassInkConfig.bounce.trust
export function dominantMode(weights: Readonly<BounceWeights>): BounceMode; // ties: beats > phase > swell
```

beats target only when bpm > 0, tempoConfidence passed the enter threshold (exit lower), beatCount advanced within
`stallPeriods` (1.5) expected periods of its own accumulated clock, and the recent inter-beat intervals (a preallocated
ring) are within `intervalTolerance` (0.15) of 60/bpm. phase target only when beatPhase is defined. Otherwise swell.
Weights move toward the target over `crossfadeBeats` (1) beat periods (fallback period when bpm is 0).

## C3 Bounce composition: `app/features/visualizers/bass-ink/bassInkBounce.ts` (task T2)

```ts
export function composeBassInkBounce(weights: Readonly<BounceWeights>, beatPulse: number, phasePulse: number,
    presence: number, swell: number, phaseScale: number): number;
// = clamp01((w.beats * beatPulse + w.phase * phasePulse * presence + w.swell * swell) * phaseScale)
export function phasePulseFrom(beatPhase: number | undefined): number; // 0..1, peaks at beatPhase 0, 0 when undefined
export interface BeatPulse { readonly value: number; step(beatCount: number, dtSeconds: number): number; reset(): void; }
export function createBeatPulse(): BeatPulse; // fires on beatCount increments, decays per bassInkConfig.bounce
export function phaseScaleFor(phase: SectionPhase | undefined, enabled: boolean): number; // 1 when disabled or undefined
export interface SectionReadout { level: number; trend: number; phase: SectionPhase; bounceMode: BounceMode }
export function createSectionReadout(): SectionReadout;
```

`bassInkConfig` gains `sectionPhase: { enabled: true }` (the kill switch) and `bounce: { phaseScale: [0.5, 0.75, 1, 0.5],
beatPulse..., trust: BeatTrustConfig }`. The bounce replaces only the standard look's swell given to the cloud and the core
(`cloud.setSwell`, `core.setSwell` in the standard look). Focused look, `swellOut.raw`, glow, spray, ripple, punch,
mid/high texture and the shared gate bump keep their current inputs.

## C4 Aurora phase target (task T3)

`stepAuroraDrive(mid, high, bpm, tempoConfidence, dt, state, out, phase?: SectionPhase)`: new optional last argument.
`AuroraInput` gains `phaseTarget: number` (0..1, glided per-phase target from `auroraConfig`, one-pole sized for 2-6 s) and
`phaseWeight: number` (0..`AURORA_PHASE_WEIGHT` ~0.7, glided toward 0 when `phase` is undefined, so with no phase the
aurora behaves exactly as before). `mapAurora` blends: intensity = min(cap, cap * mix(existing / cap, phaseTarget,
phaseWeight)); speed = tempoRate-held base speed * mix(1, phaseSpeed(phaseTarget), phaseWeight). auroraCap and the tempo
hold are unchanged.

## C5 Telemetry (task T2)

`bass-ink` probe appends, after `drift`: `secLevel`, `secTrend`, `secPhase`, `bounceMode`. Existing columns unchanged.

## C6 Stats (task T4)

`useBassInkScene` returns `{ resetView, section: SectionReadout }`: one preallocated object written each frame.
`ControlPanel` gains an optional `rhythmExtra?: ReactNode`, rendered only while its Rhythm stats toggle is on (not in
fullscreen). Bass ink passes a `SectionStats` component that samples `section` every 100 ms like `RhythmStats`.
