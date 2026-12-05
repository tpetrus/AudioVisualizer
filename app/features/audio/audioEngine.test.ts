// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeDevice, installFakeMediaDevices, type FakeMediaOptions } from '~/test/fakeMedia';
import {
    asWebAudio,
    createFakeStream,
    installFakeWebAudio,
    FakeAnalyserNode,
    type FakeAudioContext,
    type FakeMediaStream,
    FakeGainNode,
} from '~/test/fakeWebAudio';
import { AudioEngine } from './audioEngine';
import { loadNormalize, loadNormalizeSettings, loadSource, saveNormalizeSettings, saveSource } from './storage';
import { DEFAULT_NORMALIZE_SETTINGS, ENGINE_TAP_SETTINGS, type AnalyserSettings } from './types';

// The nodes AudioEngine.connect() builds, in the order it creates them.
interface CapturedGraph {
    context: FakeAudioContext;
    gain: FakeGainNode;
    analyser: FakeAnalyserNode;
    meter: FakeAnalyserNode;
    outputMeter: FakeAnalyserNode;
}

function setup(media: FakeMediaOptions = {}) {
    const web = installFakeWebAudio();
    const mediaDevices = installFakeMediaDevices(media);
    const engine = new AudioEngine();
    const graph = (index = web.contexts.length - 1): CapturedGraph => {
        const context = web.contexts[index];
        const [analyser, meter, outputMeter] = context.createdAnalysers;
        return { context, gain: context.createdGains[0], analyser, meter, outputMeter };
    };
    return { web, media: mediaDevices, engine, graph };
}

// A source that is a bare node, like the dev file source's bus.
function nodeSource(context: AudioContext, label?: string) {
    const node = asWebAudio<AudioNode>(new FakeGainNode(asWebAudio<FakeAudioContext>(context)));
    return { node, stop: vi.fn(), label };
}

beforeEach(() => {
    localStorage.clear();
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('screen capture', () => {
    it('asks for audio and video, keeps only the audio, and starts capturing', async () => {
        const displayStream = createFakeStream({ audio: true, video: true });
        const { engine, media, web, graph } = setup({ displayStream });

        await engine.startScreenCapture();

        expect(media.getDisplayMedia).toHaveBeenCalledWith({
            audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
            video: true,
        });
        expect(displayStream.getVideoTracks()[0].stop).toHaveBeenCalled();
        expect(displayStream.getAudioTracks()[0].stop).not.toHaveBeenCalled();
        expect(engine.getIsCapturing()).toBe(true);
        expect(engine.getAnalyser()).toBe(graph().analyser);
        expect(web.contexts[0].resume).toHaveBeenCalled();
        expect(loadSource()).toEqual({ mode: 'screen' });
    });

    it('wires source -> gain -> analyser, with raw and normalized peak meters', async () => {
        const { engine, web, graph } = setup();
        await engine.startScreenCapture();

        const source = web.contexts[0].createdSources[0];
        const { gain, analyser, meter, outputMeter } = graph();
        expect(source.connect).toHaveBeenCalledWith(gain);
        expect(source.connect).toHaveBeenCalledWith(meter);
        expect(gain.connect).toHaveBeenCalledWith(analyser);
        expect(gain.connect).toHaveBeenCalledWith(outputMeter);
        expect(meter.fftSize).toBe(1024);
        expect(outputMeter.fftSize).toBe(1024);
        // Only the audio tracks reach the Web Audio graph.
        expect(web.streams.at(-1)?.getVideoTracks()).toHaveLength(0);
    });

    it('rejects, stops every track and never builds a graph when no audio was shared', async () => {
        const displayStream = createFakeStream({ audio: false, video: true });
        const { engine, web } = setup({ displayStream });

        await expect(engine.startScreenCapture()).rejects.toThrow('No audio was shared');

        displayStream.getTracks().forEach((track) => expect(track.stop).toHaveBeenCalled());
        expect(web.contexts).toHaveLength(0);
        expect(engine.getIsCapturing()).toBe(false);
        expect(loadSource()).toBeUndefined();
    });

    it('passes on the error when the user cancels the share dialog', async () => {
        const { engine } = setup({ displayStream: new Error('Permission denied') });
        await expect(engine.startScreenCapture()).rejects.toThrow('Permission denied');
        expect(engine.getIsCapturing()).toBe(false);
    });
});

describe('device capture', () => {
    it('requests the exact device with voice processing turned off', async () => {
        const { engine, media } = setup();
        await engine.startDeviceCapture('stereo-mix');

        expect(media.getUserMedia).toHaveBeenCalledWith({
            audio: {
                deviceId: { exact: 'stereo-mix' },
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false,
            },
            video: false,
        });
        expect(engine.getIsCapturing()).toBe(true);
        expect(loadSource()).toEqual({ mode: 'device', deviceId: 'stereo-mix' });
    });

    it('does not remember the device when it cannot be opened', async () => {
        const { engine } = setup({ userStream: new Error('NotFoundError') });
        await expect(engine.startDeviceCapture('gone')).rejects.toThrow('NotFoundError');
        expect(loadSource()).toBeUndefined();
        expect(engine.getIsCapturing()).toBe(false);
    });
});

describe('a capture that fails to start', () => {
    // Makes every context created from now on fail the way the spec asks, and returns the contexts it creates.
    function breakNewContexts(how: 'resume' | 'source' | 'wiring', error: Error) {
        const Base = AudioContext as unknown as new () => FakeAudioContext;
        const created: FakeAudioContext[] = [];
        const fail = () => {
            throw error;
        };
        vi.stubGlobal(
            'AudioContext',
            class extends Base {
                constructor() {
                    super();
                    created.push(this);
                    if (how === 'resume') {
                        this.resume.mockRejectedValue(error);
                    } else if (how === 'source') {
                        this.createMediaStreamSource.mockImplementation(fail);
                    } else {
                        this.createGain.mockImplementation(fail);
                    }
                }
            },
        );
        return created;
    }

    // The old graph runs on its own stream, so the specs can tell its tracks from the failed attempt's.
    async function startFirstCapture(
        oldStream: FakeMediaStream,
        media: ReturnType<typeof setup>['media'],
        engine: AudioEngine,
    ) {
        media.getUserMedia.mockResolvedValueOnce(oldStream);
        await engine.startDeviceCapture('first');
        saveSource({ mode: 'device', deviceId: 'first' });
    }

    const captures = [
        ['screen', (engine: AudioEngine) => engine.startScreenCapture()],
        ['device', (engine: AudioEngine) => engine.startDeviceCapture('mic')],
    ] as const;

    for (const [name, capture] of captures) {
        for (const how of ['resume', 'source', 'wiring'] as const) {
            it(`stops the new ${name} stream, rethrows and keeps the old graph when ${how} fails`, async () => {
                const displayStream = createFakeStream({ audio: true, video: true });
                const userStream = createFakeStream({ audio: true });
                const oldStream = createFakeStream({ audio: true });
                const { engine, media } = setup({ displayStream, userStream });
                await startFirstCapture(oldStream, media, engine);
                const oldAnalyser = engine.getAnalyser();
                const failure = new Error(`${how} failed`);
                const created = breakNewContexts(how, failure);
                const stream = name === 'screen' ? displayStream : userStream;

                await expect(capture(engine)).rejects.toBe(failure);

                stream.getTracks().forEach((track) => expect(track.stop).toHaveBeenCalled());
                oldStream.getTracks().forEach((track) => expect(track.stop).not.toHaveBeenCalled());
                expect(created[0].close).toHaveBeenCalled();
                expect(engine.getAnalyser()).toBe(oldAnalyser);
                expect(engine.getIsCapturing()).toBe(true);
                expect(loadSource()).toEqual({ mode: 'device', deviceId: 'first' });
            });
        }
    }

    it('stops the old stream, and none of the new one, when a later capture succeeds', async () => {
        const userStream = createFakeStream({ audio: true });
        const oldStream = createFakeStream({ audio: true });
        const { engine, media } = setup({ userStream });
        await startFirstCapture(oldStream, media, engine);

        await engine.startDeviceCapture('mic');

        oldStream.getTracks().forEach((track) => expect(track.stop).toHaveBeenCalled());
        userStream.getTracks().forEach((track) => expect(track.stop).not.toHaveBeenCalled());
    });

    it('closes the new context, stops the opened input and rethrows when wiring throws in startSource', async () => {
        const { engine } = setup();
        await engine.startDeviceCapture('first');
        const oldAnalyser = engine.getAnalyser();
        const failure = new Error('analyser failed');
        const Base = AudioContext as unknown as new () => FakeAudioContext;
        const created: FakeAudioContext[] = [];
        vi.stubGlobal(
            'AudioContext',
            class extends Base {
                constructor() {
                    super();
                    created.push(this);
                    this.createAnalyser.mockImplementation(() => {
                        throw failure;
                    });
                }
            },
        );
        const stop = vi.fn();

        await expect(engine.startSource((context) => ({ node: context.createGain(), stop }))).rejects.toBe(failure);

        expect(stop).toHaveBeenCalledTimes(1);
        expect(created[0].close).toHaveBeenCalled();
        expect(engine.getAnalyser()).toBe(oldAnalyser);
    });

    it('still closes the new context and rethrows the original error when the input stop throws', async () => {
        const { engine } = setup();
        await engine.startDeviceCapture('first');
        const oldAnalyser = engine.getAnalyser();
        const failure = new Error('analyser failed');
        const Base = AudioContext as unknown as new () => FakeAudioContext;
        const created: FakeAudioContext[] = [];
        vi.stubGlobal(
            'AudioContext',
            class extends Base {
                constructor() {
                    super();
                    created.push(this);
                    this.createAnalyser.mockImplementation(() => {
                        throw failure;
                    });
                }
            },
        );
        const stop = vi.fn(() => {
            throw new Error('stop failed');
        });

        await expect(engine.startSource((context) => ({ node: context.createGain(), stop }))).rejects.toBe(failure);

        expect(stop).toHaveBeenCalledTimes(1);
        expect(created[0].close).toHaveBeenCalled();
        expect(engine.getAnalyser()).toBe(oldAnalyser);
    });

    it('does not leave an unhandled rejection when closing the failed context rejects', async () => {
        const { engine } = setup();
        const failure = new Error('resume failed');
        const Base = AudioContext as unknown as new () => FakeAudioContext;
        const closed: Promise<unknown>[] = [];
        vi.stubGlobal(
            'AudioContext',
            class extends Base {
                constructor() {
                    super();
                    this.resume.mockRejectedValue(failure);
                    // A plain function, not a vi.fn: a spy attaches its own handler to a returned promise, which would
                    // hide the very unhandled rejection this spec looks for.
                    Object.defineProperty(this, 'close', {
                        value: () => {
                            const rejected = Promise.reject(new Error('already closed'));
                            closed.push(rejected);
                            return rejected;
                        },
                    });
                }
            },
        );
        const unhandled = vi.fn();
        process.on('unhandledRejection', unhandled);
        try {
            await expect(engine.startSource((context) => ({ node: context.createGain(), stop: vi.fn() }))).rejects.toBe(
                failure,
            );
            await new Promise((resolve) => setTimeout(resolve, 0));
            expect(closed).toHaveLength(1);
            expect(unhandled).not.toHaveBeenCalled();
        } finally {
            process.off('unhandledRejection', unhandled);
        }
    });
});

describe('getInputDevices', () => {
    it('lists audio inputs only, dropping the "communications" alias, and releases the permission probe', async () => {
        const userStream = createFakeStream({ audio: true });
        const devices = [
            createFakeDevice({ deviceId: 'mic', label: 'Mic' }),
            createFakeDevice({ deviceId: 'communications', label: 'Communications' }),
            createFakeDevice({ deviceId: 'speakers', kind: 'audiooutput', label: 'Speakers' }),
            createFakeDevice({ deviceId: 'cam', kind: 'videoinput', label: 'Camera' }),
        ];
        const { engine, media } = setup({ userStream, devices });

        const result = await engine.getInputDevices();

        expect(result.map((device) => device.deviceId)).toEqual(['mic']);
        expect(media.getUserMedia).toHaveBeenCalledWith({ audio: true, video: false });
        expect(userStream.getTracks()[0].stop).toHaveBeenCalled();
    });

    it('rejects when microphone access is refused', async () => {
        const { engine } = setup({ userStream: new Error('NotAllowedError') });
        await expect(engine.getInputDevices()).rejects.toThrow('NotAllowedError');
    });
});

describe('resumeSavedSource', () => {
    it('resolves true at once when already capturing, without touching the permission', async () => {
        const { engine, media } = setup();
        await engine.startScreenCapture();

        await expect(engine.resumeSavedSource()).resolves.toBe(true);
        expect(media.query).not.toHaveBeenCalled();
    });

    it('is false with nothing saved, or with a saved screen capture (which cannot be restored)', async () => {
        const { engine, media } = setup();
        await expect(engine.resumeSavedSource()).resolves.toBe(false);
        saveSource({ mode: 'screen' });
        await expect(engine.resumeSavedSource()).resolves.toBe(false);
        expect(media.query).not.toHaveBeenCalled();
    });

    it('is false for a saved device without an id', async () => {
        const { engine } = setup();
        saveSource({ mode: 'device' });
        await expect(engine.resumeSavedSource()).resolves.toBe(false);
    });

    it.each<PermissionState>(['denied', 'prompt'])(
        'never prompts: stays off when the microphone permission is %s',
        async (permission) => {
            const { engine, media } = setup({ permission });
            saveSource({ mode: 'device', deviceId: 'mic' });

            await expect(engine.resumeSavedSource()).resolves.toBe(false);
            expect(media.getUserMedia).not.toHaveBeenCalled();
            expect(engine.getIsCapturing()).toBe(false);
        },
    );

    it('restores the saved device silently when the permission is already granted', async () => {
        const { engine, media } = setup({ permission: 'granted' });
        saveSource({ mode: 'device', deviceId: 'mic' });

        await expect(engine.resumeSavedSource()).resolves.toBe(true);
        expect(media.query).toHaveBeenCalledWith({ name: 'microphone' });
        expect(media.getUserMedia).toHaveBeenCalledTimes(1);
        expect(engine.getIsCapturing()).toBe(true);
    });

    it('is false when the permission query itself fails', async () => {
        const { engine } = setup({ permission: new Error('unsupported') });
        saveSource({ mode: 'device', deviceId: 'mic' });
        await expect(engine.resumeSavedSource()).resolves.toBe(false);
    });

    it('is false when the saved device can no longer be opened', async () => {
        const { engine } = setup({ userStream: new Error('NotFoundError') });
        saveSource({ mode: 'device', deviceId: 'unplugged' });
        await expect(engine.resumeSavedSource()).resolves.toBe(false);
        expect(engine.getIsCapturing()).toBe(false);
    });

    it('shares one attempt between concurrent callers, and allows a new one afterwards', async () => {
        const { engine, media } = setup({ permission: 'denied' });
        saveSource({ mode: 'device', deviceId: 'mic' });

        const first = engine.resumeSavedSource();
        const second = engine.resumeSavedSource();
        expect(second).toBe(first);
        await first;
        expect(media.query).toHaveBeenCalledTimes(1);

        await engine.resumeSavedSource();
        expect(media.query).toHaveBeenCalledTimes(2);
    });
});

describe('replacing and stopping a capture', () => {
    it('stops the old tracks, closes the old context, and hands subscribers straight from the old analyser to the new one', async () => {
        const first = createFakeStream({ audio: true, video: true });
        const media = installFakeMediaDevices({ displayStream: first });
        const web = installFakeWebAudio();
        const engine = new AudioEngine();
        const seen: Array<AnalyserNode | undefined> = [];
        engine.subscribe(() => seen.push(engine.getAnalyser()));

        await engine.startScreenCapture();
        const oldAnalyser = engine.getAnalyser();
        const oldContext = web.contexts[0];
        const oldSource = oldContext.createdSources[0];

        const second = createFakeStream({ audio: true });
        media.getDisplayMedia.mockResolvedValueOnce(second);
        await engine.startScreenCapture();

        expect(first.getAudioTracks()[0].stop).toHaveBeenCalled();
        expect(oldSource.disconnect).toHaveBeenCalled();
        expect(oldContext.close).toHaveBeenCalled();
        expect(engine.getAnalyser()).not.toBe(oldAnalyser);
        expect(web.contexts).toHaveLength(2);
        // First notification: the old analyser appears; second: it goes straight to the new one.
        expect(seen).toHaveLength(2);
        expect(seen.every((analyser) => analyser !== undefined)).toBe(true);
    });

    it('stopCapture tears everything down and notifies', async () => {
        const stream = createFakeStream({ audio: true });
        const { engine, web } = setup({ displayStream: stream });
        await engine.startScreenCapture();
        const listener = vi.fn();
        engine.subscribe(listener);

        engine.stopCapture();

        expect(engine.getIsCapturing()).toBe(false);
        expect(engine.getAnalyser()).toBeUndefined();
        expect(stream.getAudioTracks()[0].stop).toHaveBeenCalled();
        expect(web.contexts[0].close).toHaveBeenCalled();
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('stopCapture is harmless when nothing is captured', () => {
        const { engine } = setup();
        const listener = vi.fn();
        engine.subscribe(listener);
        expect(() => engine.stopCapture()).not.toThrow();
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('forgetSavedSource clears what is remembered', async () => {
        const { engine } = setup();
        await engine.startDeviceCapture('mic');
        expect(engine.savedSource).toEqual({ mode: 'device', deviceId: 'mic' });
        engine.forgetSavedSource();
        expect(engine.savedSource).toBeUndefined();
    });
});

describe('subscribe', () => {
    it('stops notifying a listener once it unsubscribes', () => {
        const { engine } = setup();
        const listener = vi.fn();
        const unsubscribe = engine.subscribe(listener);
        engine.setNormalize(false);
        unsubscribe();
        engine.setNormalize(true);
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('logs a listener that throws and still tells the others', () => {
        const { engine } = setup();
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const failure = new Error('boom');
        const healthy = vi.fn();
        engine.subscribe(() => {
            throw failure;
        });
        engine.subscribe(healthy);

        engine.setNormalize(false);

        expect(healthy).toHaveBeenCalledTimes(1);
        expect(error).toHaveBeenCalledWith('AudioEngine listener failed', failure);
    });

    it('tolerates a listener that unsubscribes itself while being notified', () => {
        const { engine } = setup();
        const later = vi.fn();
        const unsubscribe = engine.subscribe(() => unsubscribe());
        engine.subscribe(later);
        engine.setNormalize(false);
        expect(later).toHaveBeenCalledTimes(1);
    });
});

describe('sync offset', () => {
    it('starts at 0 and loads a saved value on construction', () => {
        expect(setup().engine.getSyncOffsetMs()).toBe(0);
        localStorage.setItem('audioVisualizer.syncOffsetMs', '45');
        expect(setup().engine.getSyncOffsetMs()).toBe(45);
    });

    it('loads 0 for a corrupt stored value and clamps an out-of-range one', () => {
        localStorage.setItem('audioVisualizer.syncOffsetMs', 'oops');
        expect(setup().engine.getSyncOffsetMs()).toBe(0);
        localStorage.setItem('audioVisualizer.syncOffsetMs', '5000');
        expect(setup().engine.getSyncOffsetMs()).toBe(200);
    });

    it('clamps, persists and notifies when the value changes', () => {
        const { engine } = setup();
        const listener = vi.fn();
        engine.subscribe(listener);

        engine.setSyncOffsetMs(-40);
        expect(engine.getSyncOffsetMs()).toBe(-40);
        expect(localStorage.getItem('audioVisualizer.syncOffsetMs')).toBe('-40');
        expect(listener).toHaveBeenCalledTimes(1);

        engine.setSyncOffsetMs(900);
        expect(engine.getSyncOffsetMs()).toBe(200);
        expect(localStorage.getItem('audioVisualizer.syncOffsetMs')).toBe('200');
        expect(listener).toHaveBeenCalledTimes(2);
    });

    it('stays quiet when the clamped value did not change', () => {
        const { engine } = setup();
        engine.setSyncOffsetMs(200);
        const listener = vi.fn();
        engine.subscribe(listener);

        engine.setSyncOffsetMs(200);
        engine.setSyncOffsetMs(5000);

        expect(listener).not.toHaveBeenCalled();
    });

    it('survives a source change and stopCapture', async () => {
        const { engine } = setup();
        engine.setSyncOffsetMs(70);

        await engine.startScreenCapture();
        await engine.startScreenCapture();
        expect(engine.getSyncOffsetMs()).toBe(70);

        engine.stopCapture();
        expect(engine.getSyncOffsetMs()).toBe(70);
    });
});

describe('normalize settings', () => {
    it('loads saved settings and the normalize flag on construction', () => {
        saveNormalizeSettings({ ...DEFAULT_NORMALIZE_SETTINGS, maxGain: 3 });
        localStorage.setItem('audioVisualizer.normalize', 'false');
        const { engine } = setup();
        expect(engine.getNormalizeOptions().maxGain).toBe(3);
        expect(engine.getNormalize()).toBe(false);
    });

    it('merges changes, persists them and notifies with a new object each time', () => {
        const { engine } = setup();
        const before = engine.getNormalizeOptions();
        const listener = vi.fn();
        engine.subscribe(listener);

        engine.updateNormalizeOptions({ targetPeak: 0.5 });

        expect(engine.getNormalizeOptions()).not.toBe(before);
        expect(engine.getNormalizeOptions()).toEqual({ ...DEFAULT_NORMALIZE_SETTINGS, targetPeak: 0.5 });
        expect(loadNormalizeSettings().targetPeak).toBe(0.5);
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('resets to the defaults and forgets the stored values', () => {
        const { engine } = setup();
        engine.updateNormalizeOptions({ targetPeak: 0.5 });
        const listener = vi.fn();
        engine.subscribe(listener);

        engine.resetNormalizeOptions();

        expect(engine.getNormalizeOptions()).toEqual(DEFAULT_NORMALIZE_SETTINGS);
        expect(localStorage.getItem('audioVisualizer.normalizeSettings')).toBeNull();
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('persists the flag; switching it off while capturing glides the gain back to unity', async () => {
        const { engine, graph } = setup();
        await engine.startScreenCapture();
        const { gain, context } = graph();
        context.currentTime = 7;

        engine.setNormalize(false);

        expect(engine.getNormalize()).toBe(false);
        expect(loadNormalize()).toBe(false);
        expect(gain.gain.setTargetAtTime).toHaveBeenCalledWith(1, 7, 0.05);
    });

    it('switching it off with nothing captured only stores the flag', () => {
        const { engine } = setup();
        expect(() => engine.setNormalize(false)).not.toThrow();
        expect(loadNormalize()).toBe(false);
    });
});

describe('levels', () => {
    it('reads zero when nothing is captured', () => {
        const { engine } = setup();
        expect(engine.getLevel()).toBe(0);
        expect(engine.getOutputLevel()).toBe(0);
    });

    it('measures the raw input and the normalized output on their own meters', async () => {
        const { engine, graph } = setup();
        await engine.startScreenCapture();
        const { meter, outputMeter } = graph();

        meter.setPeak(0.5);
        outputMeter.setPeak(0.25);

        expect(engine.getLevel()).toBeCloseTo(0.5, 2);
        expect(engine.getOutputLevel()).toBeCloseTo(0.25, 2);
    });

    it('reads silence (a centred signal) as zero and takes the largest deviation in either direction', async () => {
        const { engine, graph } = setup();
        await engine.startScreenCapture();
        const { meter } = graph();

        meter.setByteTimeDomainData(128);
        expect(engine.getLevel()).toBe(0);

        const below = new Array(1024).fill(128);
        below[10] = 0;
        meter.setByteTimeDomainData(below);
        expect(engine.getLevel()).toBe(1);
    });
});

describe('automatic gain control', () => {
    async function capture(media: FakeMediaOptions = {}) {
        vi.useFakeTimers();
        const context = setup(media);
        await context.engine.startScreenCapture();
        const nodes = context.graph();
        return { ...context, ...nodes };
    }

    it('raises the gain slowly (release time) when the input is quieter than the target', async () => {
        const { meter, gain } = await capture();
        meter.setPeak(0.5);

        vi.advanceTimersByTime(30);

        // envelope 0.5 -> wanted 0.7 / 0.5.
        expect(gain.gain.setTargetAtTime).toHaveBeenCalledTimes(1);
        const [wanted, , timeConstant] = gain.gain.setTargetAtTime.mock.calls[0];
        expect(wanted).toBeCloseTo(1.4, 1);
        expect(timeConstant).toBe(DEFAULT_NORMALIZE_SETTINGS.releaseTime);
    });

    it('lowers the gain quickly (attack) when the input is louder than the target', async () => {
        const { meter, gain } = await capture();
        meter.setPeak(0.5);
        vi.advanceTimersByTime(30);
        meter.setPeak(0.9);

        vi.advanceTimersByTime(30);

        const [wanted, , timeConstant] = gain.gain.setTargetAtTime.mock.calls[1];
        expect(wanted).toBeLessThan(1);
        expect(timeConstant).toBe(0.02);
    });

    it('schedules the change at the context clock', async () => {
        const { meter, gain, context } = await capture();
        context.currentTime = 12.5;
        meter.setPeak(0.5);
        vi.advanceTimersByTime(30);
        expect(gain.gain.setTargetAtTime.mock.calls[0][1]).toBe(12.5);
    });

    it('treats input below the noise floor as silence and leaves the gain alone', async () => {
        const { gain } = await capture();
        vi.advanceTimersByTime(300);
        expect(gain.gain.setTargetAtTime).not.toHaveBeenCalled();
    });

    it('caps the gain at the maximum', async () => {
        const { meter, gain } = await capture();
        // A tiny but audible signal: 1/128 is above the 0.004 floor and would ask for a gain near 90.
        meter.setPeak(0.01);
        vi.advanceTimersByTime(30);
        expect(gain.gain.setTargetAtTime.mock.calls[0][0]).toBe(DEFAULT_NORMALIZE_SETTINGS.maxGain);
    });

    it('never cuts the gain below the minimum', async () => {
        const { engine, meter, gain } = await capture();
        engine.updateNormalizeOptions({ targetPeak: 0.05 });
        meter.setPeak(0.9);
        vi.advanceTimersByTime(30);
        expect(gain.gain.setTargetAtTime.mock.calls[0][0]).toBe(0.25);
    });

    it('holds the peak and lets it halve every "peak hold" seconds', async () => {
        const { meter, gain } = await capture();
        meter.setPeak(0.5);
        vi.advanceTimersByTime(30);
        meter.setPeak(0);

        // 100 ticks = 3 s = one half-life at the default peak hold: envelope 0.5 -> 0.25.
        vi.advanceTimersByTime(3000);

        const calls = gain.gain.setTargetAtTime.mock.calls;
        expect(calls[calls.length - 1][0]).toBeCloseTo(0.7 / 0.25, 1);
    });

    it('does nothing while normalization is off', async () => {
        const { engine, meter, gain } = await capture();
        engine.setNormalize(false);
        gain.gain.setTargetAtTime.mockClear();
        meter.setPeak(0.5);

        vi.advanceTimersByTime(300);

        expect(gain.gain.setTargetAtTime).not.toHaveBeenCalled();
    });

    it('stops measuring when the capture stops, and starts from a clean envelope on the next one', async () => {
        const { engine, meter, gain, web, media } = await capture();
        meter.setPeak(0.9);
        vi.advanceTimersByTime(30);
        const reads = meter.getByteTimeDomainData.mock.calls.length;

        engine.stopCapture();
        vi.advanceTimersByTime(300);
        expect(meter.getByteTimeDomainData.mock.calls.length).toBe(reads);

        media.getDisplayMedia.mockResolvedValueOnce(createFakeStream({ audio: true }));
        await engine.startScreenCapture();
        const next = web.contexts[1];
        vi.advanceTimersByTime(300);
        // The loud envelope from the first capture must not leak into the new one.
        expect(next.createdGains[0].gain.setTargetAtTime).not.toHaveBeenCalled();
        void gain;
    });
});

describe('latencyInfo and trackInfo', () => {
    it('are empty without a capture', () => {
        const { engine } = setup();
        expect(engine.latencyInfo).toEqual({});
        expect(engine.trackInfo).toBe('');
    });

    it('reports what the context offers and leaves out what it does not', async () => {
        const { engine } = setup();
        await engine.startScreenCapture();

        expect(engine.latencyInfo).toEqual({
            sampleRate: 48000,
            baseLatencyMs: 10,
            outputLatencyMs: undefined,
            captureLatencyMs: undefined,
            analysisWindowMs: (2048 / 48000) * 1000,
        });
    });

    it('includes the output and capture latencies when the browser reports them', async () => {
        const { engine, graph } = setup({ displayStream: createFakeStream({ audio: true, latency: 0.05 }) });
        await engine.startScreenCapture();
        graph().context.outputLatency = 0.02;

        const info = engine.latencyInfo;
        expect(info.outputLatencyMs).toBeCloseTo(20, 5);
        expect(info.captureLatencyMs).toBeCloseTo(50, 5);
    });

    it('copes with a stream that has no audio track', async () => {
        const { engine } = setup({ userStream: createFakeStream({ audio: false }) });
        await engine.startDeviceCapture('silent');
        expect(engine.latencyInfo.captureLatencyMs).toBeUndefined();
        expect(engine.trackInfo).toBe('');
    });

    // The name only: the source dialog's signal dot shows whether audio arrives, and a muted track arrives silent.
    it('describes the track by its label alone, muted or not', async () => {
        const stream = createFakeStream({ audio: true, label: 'Stereo Mix' });
        const { engine } = setup({ displayStream: stream });
        await engine.startScreenCapture();

        expect(engine.trackInfo).toBe('Stereo Mix');
        stream.getAudioTracks()[0].muted = true;
        expect(engine.trackInfo).toBe('Stereo Mix');
    });
});

describe('startSource', () => {
    it('wires a node source through the gain stage and both meters without remembering it', async () => {
        const { engine, graph } = setup();
        let node: FakeGainNode | undefined;

        await engine.startSource((context) => {
            const input = nodeSource(context, 'my track');
            node = asWebAudio<FakeGainNode>(input.node);
            return input;
        });

        const { gain, analyser, meter, outputMeter } = graph();
        expect(engine.getIsCapturing()).toBe(true);
        expect(engine.getInputNode()).toBe(node);
        expect(node?.connect).toHaveBeenCalledWith(gain);
        expect(node?.connect).toHaveBeenCalledWith(meter);
        expect(gain.connect).toHaveBeenCalledWith(analyser);
        expect(gain.connect).toHaveBeenCalledWith(outputMeter);
        expect(engine.getGain()).toBe(1);
        expect(loadSource()).toBeUndefined();
    });

    it('reports 1 as the gain and no input node without a source', () => {
        const { engine } = setup();
        expect(engine.getGain()).toBe(1);
        expect(engine.getInputNode()).toBeUndefined();
    });

    it('keeps the old graph and closes the new context when the opener fails', async () => {
        const { engine, web } = setup();
        await engine.startScreenCapture();
        const oldAnalyser = engine.getAnalyser();

        await expect(
            engine.startSource(() => {
                throw new Error('cannot open');
            }),
        ).rejects.toThrow('cannot open');
        await expect(engine.startSource(() => Promise.reject(new Error('later')))).rejects.toThrow('later');

        expect(engine.getAnalyser()).toBe(oldAnalyser);
        expect(web.contexts[0].close).not.toHaveBeenCalled();
        expect(web.contexts[1].close).toHaveBeenCalled();
        expect(web.contexts[2].close).toHaveBeenCalled();
    });

    it('stops the previous input when replaced and the current one on stopCapture', async () => {
        const { engine } = setup();
        const first = vi.fn();
        const second = vi.fn();
        await engine.startSource((context) => ({ ...nodeSource(context), stop: first }));
        await engine.startSource((context) => ({ ...nodeSource(context), stop: second }));
        expect(first).toHaveBeenCalledTimes(1);
        expect(second).not.toHaveBeenCalled();

        engine.stopCapture();
        expect(second).toHaveBeenCalledTimes(1);
    });

    it('describes a node source by its label and has no capture latency', async () => {
        const { engine } = setup();
        await engine.startSource((context) => nodeSource(context, 'my track'));
        expect(engine.trackInfo).toBe('my track');
        expect(engine.latencyInfo.captureLatencyMs).toBeUndefined();
        expect(engine.latencyInfo.sampleRate).toBe(48000);

        await engine.startSource((context) => nodeSource(context));
        expect(engine.trackInfo).toBe('');
    });
});

describe('analysers: the tap and per-consumer nodes', () => {
    const A: AnalyserSettings = { fftSize: 2048, smoothingTimeConstant: 0.5, minDecibels: -100, maxDecibels: -30 };
    const B: AnalyserSettings = { fftSize: 4096, smoothingTimeConstant: 0.9, minDecibels: -90, maxDecibels: -20 };
    const settingsOf = (node: AnalyserNode | undefined): AnalyserSettings => ({
        fftSize: node!.fftSize,
        smoothingTimeConstant: node!.smoothingTimeConstant,
        minDecibels: node!.minDecibels,
        maxDecibels: node!.maxDecibels,
    });

    it('creates the tap with the fixed settings and throws when any is assigned from outside', async () => {
        const { engine } = setup();
        await engine.startSource((context) => nodeSource(context));
        const tap = engine.getAnalyser()!;

        expect(settingsOf(tap)).toEqual(ENGINE_TAP_SETTINGS);
        for (const key of ['fftSize', 'smoothingTimeConstant', 'minDecibels', 'maxDecibels'] as const) {
            expect(() => {
                tap[key] = 1;
            }).toThrow(TypeError);
            expect(() => {
                tap[key] = 1;
            }).toThrow(/useAnalyser\(options\)/);
        }
        expect(settingsOf(tap)).toEqual(ENGINE_TAP_SETTINGS);
    });

    it('gives two consumers their own settings in either acquisition order, untouched by each other and the tap', async () => {
        for (const order of [
            [A, B],
            [B, A],
        ]) {
            const { engine } = setup();
            await engine.startSource((context) => nodeSource(context));
            const handles = order.map((settings) => engine.acquireAnalyser(settings));
            const nodes = handles.map((handle) => handle.getNode());

            expect(nodes[0]).not.toBe(nodes[1]);
            expect(nodes).not.toContain(engine.getAnalyser());
            expect(settingsOf(nodes[0])).toEqual(order[0]);
            expect(settingsOf(nodes[1])).toEqual(order[1]);

            nodes[0]!.fftSize = 512;
            expect(settingsOf(nodes[1])).toEqual(order[1]);
            expect(settingsOf(engine.getAnalyser())).toEqual(ENGINE_TAP_SETTINGS);
        }
    });

    it('feeds an owned node from the gain output and works when acquired before capture starts', async () => {
        const { engine, graph } = setup();
        const early = engine.acquireAnalyser(A);
        expect(early.getNode()).toBeUndefined();

        await engine.startSource((context) => nodeSource(context));
        const node = early.getNode();
        expect(settingsOf(node)).toEqual(A);
        expect(graph().gain.connect).toHaveBeenCalledWith(node);
    });

    it('rebuilds owned nodes in the new context with their current settings and notifies', async () => {
        const { engine, web } = setup();
        await engine.startSource((context) => nodeSource(context));
        const handle = engine.acquireAnalyser(A);
        const first = handle.getNode()!;
        first.smoothingTimeConstant = 0.1;
        const seen: Array<AnalyserNode | undefined> = [];
        engine.subscribe(() => seen.push(handle.getNode()));

        await engine.startSource((context) => nodeSource(context));

        const second = handle.getNode()!;
        expect(second).not.toBe(first);
        expect(second.context).toBe(web.contexts[1]);
        expect(settingsOf(second)).toEqual({ ...A, smoothingTimeConstant: 0.1 });
        expect(seen).toEqual([second]);
        expect(asWebAudio<FakeAnalyserNode>(first).disconnect).toHaveBeenCalled();

        // Stopping drops the node but remembers the settings for the next capture.
        engine.stopCapture();
        expect(handle.getNode()).toBeUndefined();
        await engine.startSource((context) => nodeSource(context));
        expect(settingsOf(handle.getNode())).toEqual({ ...A, smoothingTimeConstant: 0.1 });
    });

    it('release disconnects, stops recreation and is idempotent', async () => {
        const { engine, graph } = setup();
        await engine.startSource((context) => nodeSource(context));
        const handle = engine.acquireAnalyser(A);
        const node = asWebAudio<FakeAnalyserNode>(handle.getNode());
        const { gain } = graph();

        handle.release();
        handle.release();

        // The gain node must let go of the node too, or the released analyser stays in the graph.
        expect(gain.disconnect).toHaveBeenCalledTimes(1);
        expect(gain.disconnect).toHaveBeenCalledWith(node);
        expect(node.disconnect).toHaveBeenCalledTimes(1);
        expect(handle.getNode()).toBeUndefined();
        await engine.startSource((context) => nodeSource(context));
        expect(handle.getNode()).toBeUndefined();
    });
});

// A deterministic model of what a node reports for a fixed input, NOT rendered audio: the level is a closed-form
// function of the node's own window size, smoothing and decibel range. It exists so that any leak of one consumer's
// settings into another's node shows up as a different number.
function bandEnergyDb(node: AnalyserNode): number {
    const settled = -40 - 10 * Math.log10(node.fftSize / 2048) + 6 * node.smoothingTimeConstant;
    return Math.min(node.maxDecibels, Math.max(node.minDecibels, settled));
}

// An engine that breaks the contract on purpose: every consumer gets the same node, configured by the latest one.
class SharingEngine extends AudioEngine {
    private shared: AnalyserNode | undefined;
    public override acquireAnalyser(settings: AnalyserSettings) {
        const handle = super.acquireAnalyser(settings);
        const node = (this.shared ??= handle.getNode()!);
        Object.assign(node, settings);
        return { getNode: () => node, release: handle.release };
    }
}

describe('analyser acquisition order', () => {
    const A: AnalyserSettings = { fftSize: 2048, smoothingTimeConstant: 0.5, minDecibels: -100, maxDecibels: -30 };
    const B: AnalyserSettings = { fftSize: 4096, smoothingTimeConstant: 0.8, minDecibels: -90, maxDecibels: -35 };

    async function readings(order: 'AB' | 'BA', engine: AudioEngine) {
        await engine.startSource((context) => nodeSource(context));
        const nodes = new Map<AnalyserSettings, AnalyserNode>();
        for (const settings of order === 'AB' ? [A, B] : [B, A]) {
            nodes.set(settings, engine.acquireAnalyser(settings).getNode()!);
        }
        return [bandEnergyDb(nodes.get(A)!), bandEnergyDb(nodes.get(B)!)];
    }

    it('gives each consumer the same reading whichever one was acquired first', async () => {
        const ab = await readings('AB', setup().engine);
        const ba = await readings('BA', setup().engine);
        expect(Math.abs(ab[0] - ba[0])).toBeLessThanOrEqual(1);
        expect(Math.abs(ab[1] - ba[1])).toBeLessThanOrEqual(1);
        expect(ab[0]).not.toBeCloseTo(ab[1], 0);
    });

    it('would catch an engine that hands out one shared node', async () => {
        setup();
        const ab = await readings('AB', new SharingEngine());
        const ba = await readings('BA', new SharingEngine());
        expect(Math.abs(ab[0] - ba[0])).toBeGreaterThan(1);
    });
});

describe('analyser decibel ranges', () => {
    const HIGH: AnalyserSettings = { fftSize: 2048, smoothingTimeConstant: 0.5, minDecibels: -20, maxDecibels: 0 };

    it('acquires and rebuilds a range entirely above the fresh node range', async () => {
        const { engine } = setup();
        await engine.startSource((context) => nodeSource(context));
        const handle = engine.acquireAnalyser(HIGH);
        expect(handle.getNode()).toMatchObject({ minDecibels: -20, maxDecibels: 0 });

        await engine.startSource((context) => nodeSource(context));
        expect(handle.getNode()).toMatchObject({ minDecibels: -20, maxDecibels: 0 });
    });

    it('stays capturing with its timer and listeners when one rebuild throws', async () => {
        const { engine } = setup();
        await engine.startSource((context) => nodeSource(context));
        const failing = engine.acquireAnalyser(HIGH);
        const healthy = engine.acquireAnalyser({ ...HIGH, minDecibels: -90, maxDecibels: -30 });
        const listener = vi.fn();
        engine.subscribe(listener);
        const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
        const clear = vi.spyOn(window, 'setInterval');
        // Armed after the first acquisition: from here on, assigning the failing consumer's minimum throws.
        vi.spyOn(FakeAnalyserNode.prototype, 'minDecibels', 'set').mockImplementation((value: number) => {
            if (value === -20) {
                throw new Error('boom');
            }
        });

        await engine.startSource((context) => nodeSource(context));

        expect(engine.getIsCapturing()).toBe(true);
        expect(failing.getNode()).toBeUndefined();
        expect(healthy.getNode()).toBeDefined();
        expect(errors).toHaveBeenCalled();
        expect(listener).toHaveBeenCalled();
        expect(clear).toHaveBeenCalled();
    });
});
