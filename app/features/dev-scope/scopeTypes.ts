import type { BassFrame } from '~/features/audio/hub/bassTypes';
import type { HubLayers } from '~/features/audio/hub/layers/types';
import type { AudioHubReader, AudioHubSnapshot } from '~/features/audio/hub/types';
import type { TelemetryView } from '~/features/audio/devTelemetry';

// DEV only: the shared contracts of the dev scope (docs/plans/dev-hub-scope, C1 to C4). Frozen by the orchestrator: a
// change is an escalation. Nothing here may be imported by shipped code; root.tsx loads the scope through an
// `import.meta.env.DEV`-guarded lazy import, so the production build drops all of it.

// ---- C1: the signal catalog ----

// How a lane draws a signal.
// - level: a line scaled by `range`.
// - event: a tick where the value is above 0, its height the value over range[1] (an onset strength, a 0/1 flag).
// - counter: the sampler stores the step since the previous sample (0 most of the time, 1 or more on an event), and the
//   lane draws it as a tick, so a beat count reads as beats rather than as a rising staircase.
// - phase: 0..1 that wraps; drawn as a sawtooth with no line back down at the wrap.
// - index: a step line (a boolean as 0/1, the dominant layer's index, beats per bar).
export type SignalKind = 'level' | 'event' | 'counter' | 'phase' | 'index';

// Which reader a signal comes from. The sampler reads layers and bass only while a lane of that source is enabled.
export type SignalSource = 'hub' | 'layers' | 'bass' | 'probe';

// Which clock a signal's value describes (AC11), shown as a badge on its lane:
// - render: the hub's render time (sync offset applied): bands, onsets, beat, layers, the bass frame.
// - raw: the newest audio, not sync-shifted: `hub.gateBass.pulse`.
// - probe: the latest recorder row a visualizer wrote (its own frame, up to 250 ms old).
export type SignalClock = 'render' | 'raw' | 'probe';

// Checklist groups, in display order (AC1).
export const SIGNAL_GROUPS = [
    'Bands',
    'Onsets',
    'Beat',
    'Section',
    'Gate bass',
    'Bass presence',
    'Tracker bass',
    'Layers',
    'Bass frame',
    'Visualizer probes',
] as const;
export type SignalGroup = (typeof SIGNAL_GROUPS)[number];

// What a signal reads from, filled by the sampler before it calls `read`. The objects are the readers' own
// (preallocated, updated in place); `read` must not allocate or keep references.
export interface SignalReadContext {
    readonly hub: Readonly<AudioHubSnapshot>;
    readonly layers: Readonly<HubLayers>;
    // The scope's own BassFrame, filled each tick; `kickOnset` is set by the sampler from the source's kick count.
    readonly bass: Readonly<BassFrame>;
    // The recorder's rows and the start index of the latest row in them; `probeRowStart` is -1 when there is no fresh
    // row (no recorder, no rows, or the newest row is older than PROBE_STALE_MS). The sampler never calls `read` of a
    // probe signal then; it writes NaN.
    readonly probeRows: Float32Array;
    readonly probeRowStart: number;
}

export interface SignalDef {
    // Dot path: `hub.bands.kick`, `hub.onsets.kick.strength`, `layers.bassline`, `bass.gateInput`,
    // `probe.<visualizer>.<column>`. Must match SIGNAL_ID_PATTERN; it is what layouts store.
    readonly id: string;
    readonly group: SignalGroup;
    // Short lane label, without the group (`kick`, `onset kick strength`).
    readonly label: string;
    readonly kind: SignalKind;
    // The fixed scale of the lane, [min, max]. Values outside are clamped when drawn.
    readonly range: readonly [number, number];
    readonly source: SignalSource;
    readonly clock: SignalClock;
    // The value now. NaN means no value (an undefined phase, beats per bar unknown) and draws as a gap. For a `counter`
    // it returns the raw count; the sampler turns it into steps.
    read(ctx: SignalReadContext): number;
}

// Every signal id starts with its source, then one or more dot-separated name parts.
export const SIGNAL_ID_PATTERN = /^(hub|layers|bass|probe)(\.[A-Za-z0-9_-]+)+$/;

export function isWellFormedSignalId(id: unknown): id is string {
    return typeof id === 'string' && id.length <= 120 && SIGNAL_ID_PATTERN.test(id);
}

// ---- C2: the sampler ----

// Rings hold this many seconds at up to SCOPE_MAX_RATE_HZ ticks per second; a faster display only shortens the history.
export const SCOPE_HISTORY_SECONDS = 15;
export const SCOPE_MAX_RATE_HZ = 240;
export const SCOPE_RING_CAPACITY = SCOPE_HISTORY_SECONDS * SCOPE_MAX_RATE_HZ;
// A probe row older than this (by the scope's clock, since the recorder's row count last grew) is not shown.
export const PROBE_STALE_MS = 250;

// A live, uncopied view of one ring. `times` is shared by every signal (seconds on the scope's own monotonic clock,
// performance.now() / 1000); `data` is the signal's own ring, NaN where it was not sampled (before it was enabled, a
// stale probe). The newest sample is at (head - 1 + capacity) % capacity, the oldest of the `length` valid ones at
// (head - length + capacity) % capacity, where capacity is `times.length`.
export interface RingView {
    readonly data: Float32Array;
    readonly times: Float64Array;
    readonly head: number;
    readonly length: number;
}

// The layer reader as the sampler needs it (C4 adds `holders`).
export interface ScopeLayersReader {
    readonly layers: Readonly<HubLayers>;
    readonly holders: number;
    update(now?: number): void;
    acquire(tracker?: unknown): () => void;
}

// The bass source as the sampler needs it (C4 adds `holders` and `current`).
export interface ScopeBassSource {
    readonly holders: number;
    // The frame the source last computed for its readers, without computing a new one (kickOnset is always 0 here).
    readonly current: Readonly<BassFrame>;
    // The BassTracker's cumulative kick count at that frame.
    readonly kickCount: number;
    // Computes the frame at the render time of the tracker's clock (stepping the layer reader and the hub at that one
    // time) and copies it into `target`. False with no source.
    fill(target: BassFrame): boolean;
    acquire(tracker?: unknown): () => void;
}

export interface ScopeSamplerDeps {
    readonly hub: AudioHubReader;
    readonly layers: ScopeLayersReader;
    readonly bass: ScopeBassSource;
    // `getTelemetryView` from devTelemetry.
    readonly telemetry: () => TelemetryView | undefined;
    // Looks up a signal by id: the static catalog plus the probe signals of the current recorder columns. Undefined
    // for an unresolved id, which the sampler keeps enabled but leaves at NaN.
    readonly resolve: (id: string) => SignalDef | undefined;
    // The tracker handed to `acquire` when the scope owns a reader.
    readonly tracker?: unknown;
    // Milliseconds on a monotonic clock; performance.now by default.
    readonly now?: () => number;
}

// The sampler's public API (C2), implemented by `ScopeSampler` in scopeSampler.ts.
//
// Each tick, with `advanced` meaning hub.snapshot.time changed since the previous tick:
// 1. Not advanced (nobody else drives the hub, e.g. the landing page): the scope drives, through the deepest reader it
//    owns: bass.fill() if it owns the bass source (steps the layers and the hub at one render time), else
//    layers.update() if it owns the layer reader, else hub.update(). Every call is without a time argument.
// 2. Advanced (a visualizer drives): the scope never calls hub.update(). An owned layer reader is stepped with
//    layers.update(hub.snapshot.time), a no-op for the hub. An owned bass source is not filled (that would move the hub
//    to another time): bass lanes read NaN that tick.
// 3. Reads: hub lanes from hub.snapshot; layers from layers.layers; bass from the scope's frame when it filled it,
//    else bass.current with kickOnset = 1 when bass.kickCount grew since the previous tick; probes from the latest
//    recorder row, NaN when stale. Unresolved ids write NaN.
// Leases: the scope acquires a reader only while a lane of its source is enabled and the reader's `holders` is 0, and
// releases it on disable, on dispose, and as soon as `holders` exceeds 1 (someone else holds it; it then reads
// passively). It never acquires a reader someone else holds.
// Beat marks: every tick, a beatCount or downbeatCount step of hub.snapshot.beat is recorded in the marks ring (data 2
// for a downbeat, 1 for a beat, NaN otherwise), whatever is enabled.
// tick() allocates nothing; rings (SCOPE_RING_CAPACITY each, NaN-filled) are allocated only in setEnabled.
export interface ScopeSamplerApi {
    setEnabled(ids: readonly string[]): void;
    tick(): void;
    // Undefined for an id that is not enabled.
    view(id: string): RingView | undefined;
    beatMarks(): RingView;
    // Frees the rings' references and releases every lease. Safe to call twice.
    dispose(): void;
}

// ---- C3: layout storage ----

export const SCOPE_STORAGE_KEY = 'av.dev.scope.v1';
export const SCOPE_WINDOW_MIN_SECONDS = 1;
export const SCOPE_WINDOW_MAX_SECONDS = 15;
export const SCOPE_WINDOW_DEFAULT_SECONDS = 4;
export const SCOPE_MAX_LANES = 32;
export const SCOPE_MAX_PRESETS = 32;
export const SCOPE_PRESET_NAME_MAX = 40;
// Panel size limits in CSS pixels.
export const SCOPE_SIZE_MIN = { w: 320, h: 200 } as const;
export const SCOPE_SIZE_MAX = { w: 4000, h: 4000 } as const;
export const SCOPE_SIZE_DEFAULT = { w: 720, h: 420 } as const;

// One lane: one signal, or two pinned together on a shared scale (AC3).
export interface ScopeLane {
    ids: string[];
}

export interface ScopeLayout {
    lanes: ScopeLane[];
    windowSec: number;
    size: { w: number; h: number };
    collapsed: boolean;
    open: boolean;
}

// What is stored under SCOPE_STORAGE_KEY.
export interface ScopeStoreState {
    v: 1;
    current: ScopeLayout;
    presets: Record<string, ScopeLayout>;
}

export function defaultScopeLayout(): ScopeLayout {
    return {
        lanes: [],
        windowSec: SCOPE_WINDOW_DEFAULT_SECONDS,
        size: { w: SCOPE_SIZE_DEFAULT.w, h: SCOPE_SIZE_DEFAULT.h },
        collapsed: false,
        open: false,
    };
}
