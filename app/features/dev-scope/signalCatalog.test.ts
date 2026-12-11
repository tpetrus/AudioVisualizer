import { describe, expect, it } from 'vitest';
import { AudioHub } from '~/features/audio/hub/audioHub';
import { createBassFrame } from '~/features/audio/hub/bassTypes';
import { LayerReader } from '~/features/audio/hub/layers/layerReader';
import { HUB_BANDS } from '~/features/rhythm/rhythmConfig';
import { EXCLUDED, findStaticSignal, probeSignals, SIGNAL_CATALOG, STARTER_SIGNAL_IDS } from './signalCatalog';
import { isWellFormedSignalId, SIGNAL_GROUPS, type SignalReadContext } from './scopeTypes';

// Every leaf path of an object: plain objects by key, a Float32Array by HUB_BANDS name, anything else is a leaf.
function leaves(value: unknown, path: string, out: string[]): string[] {
    if (value instanceof Float32Array) {
        HUB_BANDS.forEach((band) => out.push(`${path}.${band}`));
    } else if (typeof value === 'object' && value !== null) {
        for (const [key, child] of Object.entries(value)) leaves(child, `${path}.${key}`, out);
    } else {
        out.push(path);
    }
    return out;
}

function covered(leaf: string, key: string): boolean {
    return leaf === key || leaf.startsWith(`${key}.`);
}

const hub = new AudioHub();
const layerReader = new LayerReader({ hub });
const bass = createBassFrame();
const ctx: SignalReadContext = {
    hub: hub.snapshot,
    layers: layerReader.layers,
    bass,
    probeRows: new Float32Array([1, 2, 3, 4, 5, 6]),
    probeRowStart: 2,
};

const realLeaves = [
    ...leaves(hub.snapshot, 'hub', []),
    ...leaves(layerReader.layers, 'layers', []),
    ...leaves(bass, 'bass', []),
];

describe('SIGNAL_CATALOG completeness', () => {
    it('finds leaves in all three readers', () => {
        expect(realLeaves).toContain('hub.bands.kick');
        expect(realLeaves).toContain('hub.onsets.kick.strength');
        expect(realLeaves).toContain('layers.beat.phase');
        expect(realLeaves).toContain('bass.gateInput');
    });

    it('catalogs or excludes every real leaf', () => {
        const ids = new Set(SIGNAL_CATALOG.map((def) => def.id));
        const keys = Object.keys(EXCLUDED);
        const missing = realLeaves.filter((leaf) => !ids.has(leaf) && !keys.some((key) => covered(leaf, key)));
        expect(missing).toEqual([]);
    });

    it('has no stale catalog ids or excluded keys', () => {
        const real = new Set(realLeaves);
        expect(SIGNAL_CATALOG.map((def) => def.id).filter((id) => !real.has(id))).toEqual([]);
        const stale = Object.keys(EXCLUDED).filter((key) => !realLeaves.some((leaf) => covered(leaf, key)));
        expect(stale).toEqual([]);
    });

    it('does not catalog an excluded leaf', () => {
        const keys = Object.keys(EXCLUDED);
        expect(SIGNAL_CATALOG.filter((def) => keys.some((key) => covered(def.id, key)))).toEqual([]);
    });
});

describe('SIGNAL_CATALOG definitions', () => {
    it('has unique, well-formed ids', () => {
        const ids = SIGNAL_CATALOG.map((def) => def.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids.filter((id) => !isWellFormedSignalId(id))).toEqual([]);
    });

    it('lists groups in SIGNAL_GROUPS order', () => {
        const indexes = SIGNAL_CATALOG.map((def) => SIGNAL_GROUPS.indexOf(def.group));
        expect(indexes.every((index) => index >= 0)).toBe(true);
        expect(indexes).toEqual([...indexes].sort((a, b) => a - b));
    });

    it('reads a number from every signal on a real context', () => {
        for (const def of SIGNAL_CATALOG) {
            expect(typeof def.read(ctx), def.id).toBe('number');
            expect(def.range[0]).toBeLessThan(def.range[1]);
        }
    });

    it('uses the raw clock only for the gate pulse', () => {
        expect(SIGNAL_CATALOG.filter((def) => def.clock === 'raw').map((def) => def.id)).toEqual([
            'hub.gateBass.pulse',
        ]);
        expect(findStaticSignal('hub.gateBass.pulse')?.label).toContain('unshifted');
        expect(findStaticSignal('bass.gateInput')?.clock).toBe('render');
    });

    it('reads the values from the right fields', () => {
        const snapshot = {
            ...hub.snapshot,
            bands: new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6]),
            beat: {
                ...hub.snapshot.beat,
                phase: undefined,
                barPhase: 0.25,
                beatsPerBar: 4 as const,
                locked: true,
                barLocked: false,
                beatCount: 7,
                downbeatCount: 2,
            },
            trackerBass: { kickCount: 9, kickStrength: 0.5, bassEnv: 0.25 },
        };
        const local = { ...ctx, hub: snapshot };
        const read = (id: string) => findStaticSignal(id)?.read(local);
        expect(read('hub.bands.kick')).toBeCloseTo(0.2);
        expect(read('hub.bands.highs')).toBeCloseTo(0.6);
        expect(read('hub.beat.phase')).toBeNaN();
        expect(read('hub.beat.barPhase')).toBe(0.25);
        expect(read('hub.beat.beatsPerBar')).toBe(4);
        expect(read('hub.beat.locked')).toBe(1);
        expect(read('hub.beat.barLocked')).toBe(0);
        expect(read('hub.beat.beatCount')).toBe(7);
        expect(read('hub.beat.downbeatCount')).toBe(2);
        expect(read('hub.trackerBass.kickCount')).toBe(9);
        expect(findStaticSignal('hub.beat.beatsPerBar')?.read({ ...ctx })).toBeNaN();
    });

    it('marks counters as counters', () => {
        const counters = SIGNAL_CATALOG.filter((def) => def.kind === 'counter').map((def) => def.id);
        expect(counters).toEqual(
            expect.arrayContaining([
                'hub.beat.beatCount',
                'hub.beat.downbeatCount',
                'hub.section.changeCount',
                'hub.trackerBass.kickCount',
                'hub.onsets.kick.count',
            ]),
        );
    });

    it('resolves every starter id', () => {
        expect(STARTER_SIGNAL_IDS.length).toBeGreaterThanOrEqual(5);
        for (const id of STARTER_SIGNAL_IDS) expect(findStaticSignal(id), id).toBeDefined();
        expect(findStaticSignal('nope')).toBeUndefined();
    });
});

describe('probeSignals', () => {
    const columns = [
        't',
        'dt',
        'cubes.in',
        'cubes.kicks',
        'layers.kick',
        'bass.lowEnd',
        'cubes.bad name',
        'x.bpm',
        '.y',
    ];

    it('keeps only well-formed probe columns, skipping base, layers and bass', () => {
        expect(probeSignals(columns).map((def) => def.id)).toEqual([
            'probe.cubes.in',
            'probe.cubes.kicks',
            'probe.x.bpm',
        ]);
    });

    it('reads the column at its index in the latest row', () => {
        const [first, second] = probeSignals(columns);
        expect(first.read(ctx)).toBe(5);
        expect(second.read(ctx)).toBe(6);
    });

    it('describes the signals', () => {
        const [level, counter, tempo] = probeSignals(columns);
        expect(level).toMatchObject({
            group: 'Visualizer probes',
            source: 'probe',
            clock: 'probe',
            kind: 'level',
            range: [0, 1],
        });
        expect(counter.kind).toBe('counter');
        expect(tempo.range).toEqual([0, 200]);
    });

    it('returns nothing for base columns only', () => {
        expect(probeSignals(['t', 'dt'])).toEqual([]);
    });
});
