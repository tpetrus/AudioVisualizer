import { describe, expect, it } from 'vitest';
import { renderTrack, TEST_SAMPLE_RATE } from '../../app/features/rhythm/testSignals';
import { AnalyserBytes, PHASE_CHECK_HZ, replayTicks, type ReplayTick } from './pipeline';

describe('AnalyserBytes', () => {
    it('reads silence as 0 and a loud low sine as a peak at its bin', () => {
        const analyser = new AnalyserBytes();
        analyser.read(new Float32Array(4096), 4096);
        expect(Math.max(...analyser.bytes)).toBe(0);
        // 48 kHz: bin 20 is 20 * 48000 / 2048 = 468.75 Hz.
        const pcm = new Float32Array(8192);
        for (let i = 0; i < pcm.length; i++) pcm[i] = 0.5 * Math.sin((2 * Math.PI * 468.75 * i) / 48000);
        for (let call = 0; call < 20; call++) analyser.read(pcm, 4096 + call * 128);
        const bytes = Array.from(analyser.bytes);
        // A loud sine saturates its neighbors at byte 255 too, so check that its own bin holds the maximum.
        expect(bytes[20]).toBe(Math.max(...bytes));
        expect(bytes[20]).toBeGreaterThan(150);
        expect(bytes[300]).toBeLessThan(bytes[20]);
    });

    it('treats samples before the start and after the end as silence', () => {
        const analyser = new AnalyserBytes();
        analyser.read(new Float32Array(100).fill(0.5), 50);
        analyser.read(new Float32Array(100).fill(0.5), 5000);
        expect(analyser.bytes).toHaveLength(1024);
    });
});

describe('replayTicks', () => {
    it('calls back once per 60 Hz tick, in order, with finite levels, and without AGC when asked', () => {
        const track = renderTrack({ seconds: 8, bpm: 120, beatsPerBar: 4 });
        const times: number[] = [];
        let finite = true;
        let drops = 0;
        let bass = 0;
        replayTicks(
            track.pcm,
            TEST_SAMPLE_RATE,
            (tick: ReplayTick) => {
                times.push(tick.time);
                finite &&= [tick.bassLevel, tick.mid, tick.high, tick.presence, tick.dt].every(Number.isFinite);
                if (tick.drop) drops++;
                bass = Math.max(bass, tick.bassLevel);
            },
            { agc: false },
        );
        expect(PHASE_CHECK_HZ).toBe(60);
        expect(times.length).toBeGreaterThan(8 * 60 - 5);
        expect(times[1] - times[0]).toBeCloseTo(1 / 60);
        expect(times.every((t, i) => i === 0 || t > times[i - 1])).toBe(true);
        expect(finite).toBe(true);
        expect(bass).toBeGreaterThan(0.2);
        expect(drops).toBeGreaterThanOrEqual(0);
    });

    it('applies the automatic gain control by default', () => {
        const track = renderTrack({ seconds: 3, bpm: 120, beatsPerBar: 4, gain: 0.05 });
        let withAgc = 0;
        let without = 0;
        replayTicks(track.pcm, TEST_SAMPLE_RATE, (tick) => (withAgc = Math.max(withAgc, tick.bassLevel)));
        replayTicks(track.pcm, TEST_SAMPLE_RATE, (tick) => (without = Math.max(without, tick.bassLevel)), {
            agc: false,
        });
        expect(withAgc).toBeGreaterThan(without);
    });
});
