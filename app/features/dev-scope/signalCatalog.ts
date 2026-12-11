import { FEATURE_ONSET_BANDS, HUB_BANDS } from '~/features/rhythm/rhythmConfig';
import {
    isWellFormedSignalId,
    type SignalClock,
    type SignalDef,
    type SignalGroup,
    type SignalKind,
    type SignalReadContext,
    type SignalSource,
} from './scopeTypes';

// DEV only: the static catalog of the dev scope's signals (contract C1) and the runtime probe signals. Every leaf of
// the hub snapshot, the layer reader's object and the bass frame is listed here or in EXCLUDED with a reason; the spec
// derives the leaves from the real objects, so a field added to a reader fails it until it is cataloged.

type Range = readonly [number, number];
type Read = (ctx: SignalReadContext) => number;

const UNIT: Range = [0, 1];
// The linear RMS of the music below 120 Hz (the gate pulse and its read-back): a loud mix stays well under 0.5.
const PULSE_RANGE: Range = [0, 0.5];
// The mean of log(1 + MAGNITUDE_LOG_GAIN * magnitude) of the louder of the sub and kick bands.
const LOW_END_RANGE: Range = [0, 2];

// Leaf paths (or prefixes covering a subtree) the catalog leaves out, with the reason.
export const EXCLUDED: Readonly<Record<string, string>> = {
    'hub.time': 'the hub clock itself, in AudioContext seconds, not a signal',
    ...Object.fromEntries(
        FEATURE_ONSET_BANDS.map((band) => [
            `hub.onsets.${band}.lastTime`,
            'an absolute AudioContext time; see sinceSeconds for the age',
        ]),
    ),
    'hub.section.lastChangeTime': 'an absolute hub time; see changeCount',
    'layers.beat': "the hub's own beat object by reference; see the Beat group",
};

const defs: SignalDef[] = [];

function add(
    id: string,
    group: SignalGroup,
    label: string,
    kind: SignalKind,
    range: Range,
    source: SignalSource,
    read: Read,
    clock: SignalClock = 'render',
): void {
    defs.push({ id, group, label, kind, range, source, clock, read });
}

// ---- Bands ----
HUB_BANDS.forEach((band, index) => {
    add(`hub.bands.${band}`, 'Bands', band, 'level', UNIT, 'hub', (ctx) => ctx.hub.bands[index]);
});

// ---- Onsets ----
for (const band of FEATURE_ONSET_BANDS) {
    const prefix = `hub.onsets.${band}`;
    add(`${prefix}.strength`, 'Onsets', `onset ${band} strength`, 'event', UNIT, 'hub', (ctx) => {
        return ctx.hub.onsets[band].strength;
    });
    // Infinity before the first onset is returned raw; the lane clamps it when drawn.
    add(`${prefix}.sinceSeconds`, 'Onsets', `onset ${band} age (s)`, 'level', [0, 2], 'hub', (ctx) => {
        return ctx.hub.onsets[band].sinceSeconds;
    });
    add(`${prefix}.count`, 'Onsets', `onset ${band} count`, 'counter', UNIT, 'hub', (ctx) => {
        return ctx.hub.onsets[band].count;
    });
}

// ---- Beat ----
add('hub.beat.phase', 'Beat', 'beat phase', 'phase', UNIT, 'hub', (ctx) => ctx.hub.beat.phase ?? NaN);
add('hub.beat.barPhase', 'Beat', 'bar phase', 'phase', UNIT, 'hub', (ctx) => ctx.hub.beat.barPhase ?? NaN);
add('hub.beat.tempo', 'Beat', 'tempo (BPM)', 'level', [0, 200], 'hub', (ctx) => ctx.hub.beat.tempo);
add('hub.beat.confidence', 'Beat', 'tempo confidence', 'level', UNIT, 'hub', (ctx) => ctx.hub.beat.confidence);
add('hub.beat.locked', 'Beat', 'locked', 'index', UNIT, 'hub', (ctx) => (ctx.hub.beat.locked ? 1 : 0));
add('hub.beat.beatsPerBar', 'Beat', 'beats per bar', 'index', [0, 8], 'hub', (ctx) => {
    return ctx.hub.beat.beatsPerBar ?? NaN;
});
add('hub.beat.barLocked', 'Beat', 'bar locked', 'index', UNIT, 'hub', (ctx) => (ctx.hub.beat.barLocked ? 1 : 0));
add('hub.beat.beatCount', 'Beat', 'beat count', 'counter', UNIT, 'hub', (ctx) => ctx.hub.beat.beatCount);
add('hub.beat.downbeatCount', 'Beat', 'downbeat count', 'counter', UNIT, 'hub', (ctx) => {
    return ctx.hub.beat.downbeatCount;
});

// ---- Section ----
add('hub.section.changeCount', 'Section', 'song changes', 'counter', UNIT, 'hub', (ctx) => {
    return ctx.hub.section.changeCount;
});

// ---- Gate bass ----
// The one hub value the sync offset does not shift, so its clock is 'raw' and the label says so.
add(
    'hub.gateBass.pulse',
    'Gate bass',
    'pulse (unshifted)',
    'level',
    PULSE_RANGE,
    'hub',
    (ctx) => ctx.hub.gateBass.pulse,
    'raw',
);
add('hub.gateBass.lowEnd', 'Gate bass', 'low end', 'level', LOW_END_RANGE, 'hub', (ctx) => ctx.hub.gateBass.lowEnd);

// ---- Bass presence ----
add('hub.bassPresence', 'Bass presence', 'bass presence', 'level', UNIT, 'hub', (ctx) => ctx.hub.bassPresence);

// ---- Tracker bass ----
add('hub.trackerBass.kickCount', 'Tracker bass', 'kick count', 'counter', UNIT, 'hub', (ctx) => {
    return ctx.hub.trackerBass.kickCount;
});
add('hub.trackerBass.kickStrength', 'Tracker bass', 'kick strength', 'level', UNIT, 'hub', (ctx) => {
    return ctx.hub.trackerBass.kickStrength;
});
add('hub.trackerBass.bassEnv', 'Tracker bass', 'bass envelope', 'level', UNIT, 'hub', (ctx) => {
    return ctx.hub.trackerBass.bassEnv;
});

// ---- Layers ----
const LAYER_LEVELS = [
    'bassline',
    'kick',
    'snare',
    'hats',
    'low',
    'mid',
    'high',
    'lead',
    'percussive',
    'brightness',
] as const;
for (const field of LAYER_LEVELS) {
    add(`layers.${field}`, 'Layers', field, 'level', UNIT, 'layers', (ctx) => ctx.layers[field]);
}
// An index into DOMINANT_LAYERS, or -1 for none.
add('layers.dominant', 'Layers', 'dominant (index)', 'index', [-1, 2], 'layers', (ctx) => ctx.layers.dominant);

// ---- Bass frame ----
add('bass.kickOnset', 'Bass frame', 'kick onset', 'event', UNIT, 'bass', (ctx) => ctx.bass.kickOnset);
add('bass.kickStrength', 'Bass frame', 'kick strength', 'level', UNIT, 'bass', (ctx) => ctx.bass.kickStrength);
add('bass.bassEnv', 'Bass frame', 'bass envelope', 'level', UNIT, 'bass', (ctx) => ctx.bass.bassEnv);
add('bass.presence', 'Bass frame', 'presence', 'level', UNIT, 'bass', (ctx) => ctx.bass.presence);
add('bass.lowEnd', 'Bass frame', 'low end', 'level', UNIT, 'bass', (ctx) => ctx.bass.lowEnd);
// The gate pulse read back at the render time, so unlike hub.gateBass.pulse it is on the render clock.
add('bass.gateInput', 'Bass frame', 'gate input', 'level', PULSE_RANGE, 'bass', (ctx) => ctx.bass.gateInput);

export const SIGNAL_CATALOG: readonly SignalDef[] = defs;

const STATIC_BY_ID: ReadonlyMap<string, SignalDef> = new Map(defs.map((def) => [def.id, def]));

export function findStaticSignal(id: string): SignalDef | undefined {
    return STATIC_BY_ID.get(id);
}

// About six useful lanes to start from; each must be in the catalog.
export const STARTER_SIGNAL_IDS: readonly string[] = [
    'hub.bands.kick',
    'hub.bands.bass',
    'hub.onsets.kick.strength',
    'hub.beat.phase',
    'hub.bassPresence',
    'hub.trackerBass.kickCount',
];

// ---- Visualizer probes ----

// Probes that duplicate a catalog group (layerReader.ts and bassSource.ts register them).
const DUPLICATE_PROBES: ReadonlySet<string> = new Set(['layers', 'bass']);

// Column names whose values are known to be cumulative counts, or to leave 0..1. Anything else is a 0..1 level.
const COUNTER_COLUMNS: ReadonlySet<string> = new Set([
    'grants',
    'kicks',
    'transitions',
    'beats',
    'beatCount',
    'songChanges',
    'gridEpoch',
    'bumpCount',
    'gridMoves',
    'octaveHolds',
    'barVetoes',
    'placedKicks',
    'phaseOnsets',
    'sprayBursts',
]);
const RANGE_OVERRIDES: Readonly<Record<string, Range>> = {
    bpm: [0, 200],
    rawBeatBpm: [0, 200],
    rawTempoBpm: [0, 200],
    heldTempoBpm: [0, 200],
    rivalBpm: [0, 200],
    beatsPerBar: [0, 8],
    beatsPerLoop: [0, 16],
};

// The signals of the recorder's probe columns (`<probe>.<name>`). Base columns have no dot and are skipped. Called
// only when the probes change, so it may allocate.
export function probeSignals(columns: readonly string[]): SignalDef[] {
    const out: SignalDef[] = [];
    columns.forEach((column, columnIndex) => {
        const dot = column.indexOf('.');
        if (dot <= 0) return;
        const probe = column.slice(0, dot);
        const name = column.slice(dot + 1);
        if (DUPLICATE_PROBES.has(probe)) return;
        const id = `probe.${probe}.${name}`;
        if (!isWellFormedSignalId(id)) return;
        const counter = COUNTER_COLUMNS.has(name);
        out.push({
            id,
            group: 'Visualizer probes',
            label: `${probe} ${name}`,
            kind: counter ? 'counter' : 'level',
            range: RANGE_OVERRIDES[name] ?? UNIT,
            source: 'probe',
            clock: 'probe',
            read: (ctx) => ctx.probeRows[ctx.probeRowStart + columnIndex],
        });
    });
    return out;
}
