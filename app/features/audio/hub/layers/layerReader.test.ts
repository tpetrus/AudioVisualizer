import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import type { HubOnsetBand } from '../types';
import { LAYER_MAX_STEP_SECONDS } from './layerConfig';
import { LayerReader } from './layerReader';
import { NO_DOMINANT_LAYER, type HubLayers, type LayerSpectrumSource, type LayerTracker } from './types';

const probe = vi.hoisted(() => {
    const unregister = vi.fn();
    return {
        unregister,
        register: vi.fn((_name: string, _columns: readonly string[], _read: (out: Float32Array) => void) => unregister),
    };
});
vi.mock('~/features/audio/devTelemetry', () => ({ registerTelemetryProbe: probe.register }));

const FPS = 60;
// Band indices of HUB_BANDS: sub, kick, bass, lowMid, mid, highs.
const [SUB, KICK_BAND, BASS, LOW_MID, MID, HIGHS] = [0, 1, 2, 3, 4, 5];

function bandsOf(levels: Partial<Record<number, number>>): number[] {
    const bands = [0, 0, 0, 0, 0, 0];
    for (const [index, level] of Object.entries(levels)) bands[Number(index)] = level ?? 0;
    return bands;
}

// Drives a reader the way a render loop does: the spec sets the hub's snapshot, then updates at a time. The fake hub
// does not age onsets, so the rig sets each onset's `sinceSeconds` the way the real hub does.
class Rig {
    readonly hub = new FakeAudioHub();
    readonly reader: LayerReader;
    time = 0;

    constructor(make?: (hub: FakeAudioHub) => LayerReader) {
        this.reader = make ? make(this.hub) : new LayerReader({ hub: this.hub });
    }

    get layers(): HubLayers {
        return this.reader.layers;
    }

    at(time: number): void {
        this.time = time;
        for (const onset of Object.values(this.hub.snapshot.onsets)) {
            onset.sinceSeconds = Math.max(0, time - onset.lastTime);
        }
        this.reader.update(time);
    }

    // Steps `seconds` of frames at `fps`, calling `before` with each frame's time first and `after` once it is updated.
    run(seconds: number, before?: (time: number) => void, after?: (time: number) => void, fps = FPS): void {
        const frames = Math.round(seconds * fps);
        for (let i = 0; i < frames; i++) {
            const time = this.time + 1 / fps;
            before?.(time);
            this.at(time);
            after?.(time);
        }
    }

    bands(levels: Partial<Record<number, number>>): void {
        this.hub.setBands(bandsOf(levels));
    }

    fire(kind: HubOnsetBand, strength: number, time: number): void {
        this.hub.fireOnset(kind, { time, strength });
    }
}

function trackerOf(source: { value: AnalyserNode | undefined }): LayerTracker {
    return { getSource: () => source.value };
}

function fakeAnalyser(): AnalyserNode {
    return {} as AnalyserNode;
}

function fakeSpectrum(): LayerSpectrumSource & { dispose: Mock<() => void> } {
    return { binCount: 4, binHz: 100, poll: () => undefined, dispose: vi.fn<() => void>() };
}

function allLayers(layers: HubLayers): number[] {
    return [layers.bassline, layers.kick, layers.snare, layers.hats, layers.low, layers.mid, layers.high];
}

beforeEach(() => {
    probe.register.mockClear();
    probe.unregister.mockClear();
});

describe('LayerReader at rest', () => {
    it('starts with every layer 0, dominant -1 and the hub beat by reference', () => {
        const rig = new Rig();
        expect(allLayers(rig.layers)).toEqual([0, 0, 0, 0, 0, 0, 0]);
        expect(rig.layers.lead).toBe(0);
        expect(rig.layers.percussive).toBe(0);
        expect(rig.layers.brightness).toBe(0);
        expect(rig.layers.dominant).toBe(NO_DOMINANT_LAYER);
        expect(rig.layers.beat).toBe(rig.hub.snapshot.beat);
    });

    it('stays at 0 in silence', () => {
        const rig = new Rig();
        rig.run(5);
        expect(allLayers(rig.layers)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    });

    it('updates the hub first, with the time it was given', () => {
        const rig = new Rig();
        rig.at(2);
        expect(rig.hub.update).toHaveBeenCalledWith(2);
        rig.reader.update();
        expect(rig.hub.update).toHaveBeenLastCalledWith(undefined);
    });

    it('does nothing when the hub time did not move', () => {
        const rig = new Rig();
        rig.run(2);
        rig.bands({ [BASS]: 1 });
        rig.at(rig.time);
        expect(rig.layers.bassline).toBe(0);
        rig.run(1 / FPS);
        expect(rig.layers.bassline).toBeGreaterThan(0.3);
        const held = rig.layers.bassline;
        rig.bands({});
        rig.at(rig.time);
        expect(rig.layers.bassline).toBe(held);
    });
});

describe('LayerReader bands', () => {
    it('raises bassline and low on a new bass note, and not mid or high', () => {
        const rig = new Rig();
        rig.run(2);
        rig.bands({ [BASS]: 0.9 });
        rig.run(0.1);
        expect(rig.layers.bassline).toBeGreaterThan(0.5);
        expect(rig.layers.low).toBeGreaterThan(0.5);
        expect(rig.layers.mid).toBe(0);
        expect(rig.layers.high).toBe(0);
    });

    it('reads sub into bassline and the kick band into low only', () => {
        const rig = new Rig();
        rig.run(2);
        rig.bands({ [SUB]: 0.9 });
        rig.run(0.1);
        expect(rig.layers.bassline).toBeGreaterThan(0.5);
        rig.bands({});
        rig.run(3);
        rig.bands({ [KICK_BAND]: 0.9 });
        rig.run(0.1);
        expect(rig.layers.low).toBeGreaterThan(0.5);
        expect(rig.layers.bassline).toBe(0);
    });

    it('maps lowMid and mid to mid and highs to high', () => {
        for (const [band, layer] of [
            [LOW_MID, 'mid'],
            [MID, 'mid'],
            [HIGHS, 'high'],
        ] as const) {
            const rig = new Rig();
            rig.run(2);
            rig.bands({ [band]: 0.9 });
            rig.run(0.1);
            expect(rig.layers[layer]).toBeGreaterThan(0.5);
            expect(rig.layers.bassline).toBe(0);
        }
    });

    it('lets a sustained bass note fade out of bassline and never raises the kick (K5)', () => {
        const rig = new Rig();
        rig.run(2);
        rig.bands({ [SUB]: 0.8, [BASS]: 0.9 });
        let kickMax = 0;
        rig.run(12, undefined, () => (kickMax = Math.max(kickMax, rig.layers.kick)));
        expect(kickMax).toBe(0);
        expect(rig.layers.bassline).toBe(0);
    });
});

describe('LayerReader onsets', () => {
    it('shows kick, snare and hats from their own onset kinds, decaying with age', () => {
        for (const [kind, layer] of [
            ['kick', 'kick'],
            ['snare', 'snare'],
            ['highs', 'hats'],
        ] as const) {
            const rig = new Rig();
            rig.run(2);
            rig.fire(kind, 0.9, rig.time + 1 / FPS);
            rig.run(1 / FPS);
            const peak = rig.layers[layer];
            expect(peak).toBeGreaterThan(0.5);
            for (const other of ['kick', 'snare', 'hats'] as const) {
                if (other !== layer) expect(rig.layers[other]).toBe(0);
            }
            rig.run(0.5);
            expect(rig.layers[layer]).toBeLessThan(peak * 0.2);
        }
    });

    it('ignores the bass onset kind', () => {
        const rig = new Rig();
        rig.run(2);
        rig.fire('bass', 1, rig.time + 1 / FPS);
        rig.run(0.5);
        expect(rig.layers.kick).toBe(0);
        expect(rig.layers.snare).toBe(0);
        expect(rig.layers.hats).toBe(0);
    });

    it('peaks within one frame of each kick over a sustained pad, near rest between, and the pad does not raise the kick (AC2)', () => {
        const rig = new Rig();
        const pad = (time: number) =>
            rig.bands({ [BASS]: 0.1, [LOW_MID]: 0.6, [MID]: 0.5 + 0.05 * Math.sin(time * 3), [HIGHS]: 0.2 });
        let padKick = 0;
        rig.run(3, pad, () => (padKick = Math.max(padKick, rig.layers.kick)));
        expect(padKick).toBe(0);

        const period = 0.5;
        let nextKick = rig.time + 0.01;
        let kicks = 0;
        let lastKick = -Infinity;
        const atKick: number[] = [];
        const beforeNext: number[] = [];
        let leadMax = 0;
        rig.run(
            10,
            (time) => {
                pad(time);
                if (time > nextKick) {
                    // The kick happened up to one frame ago; the hub reveals it at this frame.
                    rig.fire('kick', 0.9, nextKick);
                    lastKick = nextKick;
                    nextKick += period;
                    kicks++;
                }
            },
            (time) => {
                leadMax = Math.max(leadMax, rig.layers.lead);
                if (time - lastKick < 1 / FPS) atKick.push(rig.layers.kick);
                if (nextKick - time < 1.5 / FPS && nextKick - time > 0.5 / FPS) beforeNext.push(rig.layers.kick);
            },
        );
        expect(kicks).toBeGreaterThanOrEqual(19);
        expect(atKick.length).toBeGreaterThanOrEqual(19);
        // After a few kicks of history, every kick stands out at its own frame.
        expect(Math.min(...atKick.slice(3))).toBeGreaterThan(0.5);
        expect(Math.max(...beforeNext)).toBeLessThan(0.1);
        expect(leadMax).toBe(0);
    });
});

describe('LayerReader restarts (AC11)', () => {
    function playing(): { rig: Rig; source: { value: AnalyserNode | undefined } } {
        const source = { value: fakeAnalyser() as AnalyserNode | undefined };
        const rig = new Rig((hub) => new LayerReader({ hub, createSpectrumSource: () => fakeSpectrum() }));
        rig.reader.acquire(trackerOf(source));
        rig.run(1);
        return { rig, source };
    }

    it('reads 0 and dominant -1 while the tracker has no source, and restarts from 0 when one comes back', () => {
        const { rig, source } = playing();
        rig.bands({ [BASS]: 0.9 });
        rig.run(0.1);
        expect(rig.layers.bassline).toBeGreaterThan(0.3);
        source.value = undefined;
        rig.run(1 / FPS);
        expect(allLayers(rig.layers)).toEqual([0, 0, 0, 0, 0, 0, 0]);
        expect(rig.layers.dominant).toBe(NO_DOMINANT_LAYER);
        rig.run(2);
        expect(allLayers(rig.layers)).toEqual([0, 0, 0, 0, 0, 0, 0]);
        source.value = fakeAnalyser();
        rig.run(1 / FPS);
        expect(rig.layers.bassline).toBe(0);
        rig.run(5);
        expect(rig.layers.bassline).toBe(0);
    });

    it('restarts without a flash when the source object changes in the middle of a loud passage', () => {
        const { rig, source } = playing();
        rig.run(1, () => rig.bands({ [BASS]: 0.9 }));
        source.value = fakeAnalyser();
        const seen: number[] = [];
        rig.run(2, undefined, () => seen.push(rig.layers.bassline));
        expect(Math.max(...seen)).toBe(0);
    });

    it('restarts on acquire without a flash and starts from 0', () => {
        const rig = new Rig();
        rig.run(1, () => rig.bands({ [BASS]: 0.9, [MID]: 0.9, [HIGHS]: 0.9 }));
        const seen: number[] = [];
        rig.reader.acquire();
        rig.run(1, undefined, () => seen.push(...allLayers(rig.layers)));
        expect(Math.max(...seen)).toBe(0);
    });

    it('restarts when the time steps by more than 250 ms or backwards', () => {
        const rig = new Rig();
        rig.run(2);
        rig.bands({ [BASS]: 0.9 });
        rig.run(0.1);
        expect(rig.layers.bassline).toBeGreaterThan(0.3);
        rig.at(rig.time + LAYER_MAX_STEP_SECONDS + 0.01);
        expect(rig.layers.bassline).toBe(0);

        rig.bands({});
        rig.run(10);
        rig.bands({ [BASS]: 0.9 });
        rig.run(0.1);
        expect(rig.layers.bassline).toBeGreaterThan(0.3);
        // The hub's time resets to 0.
        rig.at(0);
        expect(rig.layers.bassline).toBe(0);
        rig.run(0.5);
        expect(rig.layers.bassline).toBe(0);
    });

    it('keeps integrating a step of exactly 250 ms', () => {
        const rig = new Rig();
        rig.run(2);
        rig.bands({ [BASS]: 0.9 });
        rig.at(rig.time + LAYER_MAX_STEP_SECONDS);
        expect(rig.layers.bassline).toBeGreaterThan(0);
    });
});

describe('LayerReader time basis (AC12)', () => {
    it('follows the hub render time, which lags the audio clock by the sync offset', () => {
        const hub = new FakeAudioHub();
        const reader = new LayerReader({ hub });
        const offset = 0.1;
        // A hub that renders `offset` behind the clock and reveals an onset only when its render time reaches it.
        const kickAt = 3;
        let revealed = false;
        const frame = (audio: number) => {
            const render = audio - offset;
            hub.update(render);
            if (!revealed && render >= kickAt) {
                revealed = true;
                hub.fireOnset('kick', { time: kickAt, strength: 0.9 });
            }
            hub.snapshot.onsets.kick.sinceSeconds = Math.max(0, render - hub.snapshot.onsets.kick.lastTime);
            reader.update(render);
        };
        let audio = 0;
        for (; audio < kickAt + 0.05; audio += 1 / FPS) frame(audio);
        expect(reader.layers.kick).toBe(0);
        for (; audio < kickAt + offset + 0.03; audio += 1 / FPS) frame(audio);
        expect(reader.layers.kick).toBeGreaterThan(0.3);
    });
});

describe('LayerReader lifecycle', () => {
    it('builds the spectrum source for the tracker source while acquired, rebuilds it on a new source and disposes on release', () => {
        const sources: ReturnType<typeof fakeSpectrum>[] = [];
        const analysers: AnalyserNode[] = [];
        const rig = new Rig(
            (hub) =>
                new LayerReader({
                    hub,
                    createSpectrumSource: (analyser) => {
                        analysers.push(analyser);
                        const made = fakeSpectrum();
                        sources.push(made);
                        return made;
                    },
                }),
        );
        const first = fakeAnalyser();
        const source = { value: first as AnalyserNode | undefined };
        const release = rig.reader.acquire(trackerOf(source));
        expect(sources).toHaveLength(0);
        rig.run(0.1);
        expect(analysers).toEqual([first]);
        expect(sources).toHaveLength(1);

        const second = fakeAnalyser();
        source.value = second;
        rig.run(0.1);
        expect(sources[0].dispose).toHaveBeenCalledTimes(1);
        expect(analysers).toEqual([first, second]);

        source.value = undefined;
        rig.run(0.1);
        expect(sources[1].dispose).toHaveBeenCalledTimes(1);
        expect(sources).toHaveLength(2);

        source.value = first;
        rig.run(0.1);
        expect(sources).toHaveLength(3);
        release();
        expect(sources[2].dispose).toHaveBeenCalledTimes(1);
        // The release is idempotent.
        release();
        expect(sources[2].dispose).toHaveBeenCalledTimes(1);
    });

    it('uses a fixed spectrum source whatever the tracker source and never disposes it', () => {
        const fixed = fakeSpectrum();
        const create = vi.fn(() => fakeSpectrum());
        const rig = new Rig((hub) => new LayerReader({ hub, spectrum: fixed, createSpectrumSource: create }));
        const source = { value: fakeAnalyser() as AnalyserNode | undefined };
        const release = rig.reader.acquire(trackerOf(source));
        rig.run(0.2);
        source.value = fakeAnalyser();
        rig.run(0.2);
        release();
        expect(create).not.toHaveBeenCalled();
        expect(fixed.dispose).not.toHaveBeenCalled();
    });

    it('builds the live analyser source by default', () => {
        const hub = new FakeAudioHub();
        const reader = new LayerReader({ hub });
        const context = {
            currentTime: 0,
            sampleRate: 48000,
            createAnalyser: () => ({
                fftSize: 0,
                smoothingTimeConstant: 0.8,
                frequencyBinCount: 1024,
                getFloatFrequencyData: () => undefined,
                disconnect: vi.fn(),
            }),
        };
        const analyser = { context, connect: vi.fn(), disconnect: vi.fn() } as unknown as AnalyserNode;
        const release = reader.acquire({ getSource: () => analyser });
        reader.update(1);
        expect(analyser.connect).toHaveBeenCalledTimes(1);
        release();
        expect(analyser.disconnect).toHaveBeenCalledTimes(1);
    });

    it('binds while any consumer holds it: calls nest and the last release unbinds', () => {
        const create = vi.fn(() => fakeSpectrum());
        const rig = new Rig((hub) => new LayerReader({ hub, createSpectrumSource: create }));
        const source = { value: fakeAnalyser() as AnalyserNode | undefined };
        const releaseA = rig.reader.acquire(trackerOf(source));
        const releaseB = rig.reader.acquire();
        rig.run(0.1);
        expect(create).toHaveBeenCalledTimes(1);
        const made = create.mock.results[0].value;
        releaseA();
        expect(made.dispose).not.toHaveBeenCalled();
        releaseB();
        expect(made.dispose).toHaveBeenCalledTimes(1);
        // Unbound: a tracker with no source no longer zeroes anything.
        source.value = undefined;
        rig.run(2);
        rig.bands({ [BASS]: 0.9 });
        rig.run(0.1);
        expect(rig.layers.bassline).toBeGreaterThan(0.3);
    });

    it('adopts the tracker of a later acquire when the first had none', () => {
        const rig = new Rig();
        const source = { value: undefined as AnalyserNode | undefined };
        rig.reader.acquire();
        rig.reader.acquire(trackerOf(source));
        rig.bands({ [BASS]: 0.9 });
        rig.run(0.1);
        expect(rig.layers.bassline).toBe(0);
    });

    it('registers the layers telemetry probe while acquired and unregisters on the last release', () => {
        const rig = new Rig();
        const releaseA = rig.reader.acquire();
        const releaseB = rig.reader.acquire();
        expect(probe.register).toHaveBeenCalledTimes(1);
        const [name, columns, read] = probe.register.mock.calls[0];
        expect(name).toBe('layers');
        expect(columns).toEqual([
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
            'dominant',
        ]);
        // The probe only reports a reader that updated since its last read.
        rig.at(1);
        Object.assign(rig.layers, {
            bassline: 0.5,
            kick: 0.25,
            snare: 0.125,
            hats: 0.75,
            low: 0.5,
            mid: 0.25,
            high: 0.125,
            lead: 0.75,
            percussive: 0.5,
            brightness: 0.25,
            dominant: 2,
        });
        const out = new Float32Array(11);
        read(out);
        expect(Array.from(out)).toEqual([0.5, 0.25, 0.125, 0.75, 0.5, 0.25, 0.125, 0.75, 0.5, 0.25, 2]);
        // No update since that read: a full-mode recording shows zeros, not the stale focused values.
        read(out);
        expect(Array.from(out)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, NO_DOMINANT_LAYER]);
        rig.at(2);
        read(out);
        expect(out[0]).toBe(rig.layers.bassline);
        releaseA();
        expect(probe.unregister).not.toHaveBeenCalled();
        releaseB();
        expect(probe.unregister).toHaveBeenCalledTimes(1);
    });
});

describe('LayerReader robustness', () => {
    it('retries a failed spectrum source on the next update, warns once and keeps the layers following the hub', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        let fail = true;
        const create = vi.fn(() => {
            if (fail) throw new Error('analyser failed');
            return fakeSpectrum();
        });
        const rig = new Rig((hub) => new LayerReader({ hub, createSpectrumSource: create }));
        rig.reader.acquire(trackerOf({ value: fakeAnalyser() }));

        rig.bands({ [BASS]: 0.1 });
        rig.run(0.5);
        rig.bands({ [BASS]: 1 });
        expect(() => rig.run(0.2)).not.toThrow();
        expect(rig.layers.bassline).toBeGreaterThan(0.3);
        expect(create.mock.calls.length).toBeGreaterThan(1);
        expect(warn).toHaveBeenCalledTimes(1);

        fail = false;
        const calls = create.mock.calls.length;
        rig.run(0.1);
        expect(create).toHaveBeenCalledTimes(calls + 1);
        rig.run(0.1);
        expect(create).toHaveBeenCalledTimes(calls + 1);
        warn.mockRestore();
    });

    it('restarts instead of stepping on a time that is not finite', () => {
        const rig = new Rig();
        rig.bands({ [BASS]: 0.1 });
        rig.run(0.5);
        rig.bands({ [BASS]: 1 });
        rig.run(0.2);
        expect(rig.layers.bassline).toBeGreaterThan(0.3);

        rig.hub.snapshot.time = Number.NaN;
        rig.reader.update();
        expect(rig.layers.bassline).toBe(0);
        rig.reader.update();
        expect(allLayers(rig.layers).every(Number.isFinite)).toBe(true);
    });
});

describe('LayerReader holder count (dev scope C4)', () => {
    it('counts nested holds and drops them on release', () => {
        const reader = new LayerReader({ hub: new FakeAudioHub() });
        expect(reader.holders).toBe(0);
        const releaseA = reader.acquire();
        const releaseB = reader.acquire();
        expect(reader.holders).toBe(2);
        releaseA();
        releaseA();
        releaseB();
        expect(reader.holders).toBe(0);
    });
});
