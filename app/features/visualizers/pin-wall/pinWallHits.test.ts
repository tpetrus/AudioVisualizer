import { describe, expect, it } from 'vitest';
import {
    createPinWallHitInput,
    createPinWallHits,
    pinWallHitsConfig,
    stepPinWallHits,
    type PinWallHitInput,
    type PinWallHits,
} from './pinWallHits';

const DT = 1 / 60;
const SIZE = 65;

interface Frame {
    t: number;
    bass: number;
    snare: number;
    light: number;
    hits: PinWallHits;
}

// Plays `seconds` of input through fresh hits; `at` fills the input for a time. Returns the landing times of both hits.
function play(seconds: number, at: (t: number, input: PinWallHitInput) => void, each?: (frame: Frame) => void) {
    const hits = createPinWallHits(SIZE);
    const input = createPinWallHitInput();
    input.presence = 1;
    const landed = { bass: [] as number[], snare: [] as number[], lit: [] as number[] };
    for (let k = 0; k < Math.round(seconds / DT); k++) {
        const t = k * DT;
        at(t, input);
        stepPinWallHits(hits, input, DT);
        if (hits.bass.age === 0) landed.bass.push(t);
        if (hits.snare.age === 0) landed.snare.push(t);
        if ((hits.bass.age === 0 && hits.bass.lit) || (hits.snare.age === 0 && hits.snare.lit)) landed.lit.push(t);
        each?.({ t, bass: hits.bass.out, snare: hits.snare.out, light: hits.bass.light, hits });
    }
    return { hits, landed };
}

// A kick every `beat` seconds from 0.5 s on, as the low end carries it.
const kicks = (t: number, beat: number, level = 0.3): number =>
    t < 0.5 ? 0 : level * Math.exp(-((t - 0.5) % beat) / 0.1);

const peakOf = (profile: Float32Array): number => profile.indexOf(Math.max(...profile)) / (profile.length - 1);

describe('finding a bass hit', () => {
    it('lands within two frames of each rise of the low end, quiet or loud, and never between them', () => {
        for (const level of [0.03, 0.6]) {
            const { landed } = play(6, (t, input) => (input.gateInput = kicks(t, 0.5, level)));
            expect(landed.bass).toHaveLength(11);
            landed.bass.forEach((t, k) => expect(t - (0.5 + k * 0.5)).toBeLessThanOrEqual(2 * DT + 1e-6));
        }
    });

    it('adds the kicks a sustained bass hides, from the hub', () => {
        const { landed } = play(6, (t, input) => {
            input.gateInput = 0.3;
            input.kickStrength = 0.8;
            input.kickCount = Math.floor(t / 0.5);
        });
        expect(landed.bass.length).toBeGreaterThanOrEqual(11);
        const weak = play(6, (t, input) => {
            input.gateInput = 0.3;
            input.kickStrength = 0.2;
            input.kickCount = Math.floor(t / 0.5);
        });
        expect(weak.landed.bass).toHaveLength(0);
    });

    it('counts a rise and the kick reported just after it once', () => {
        const { landed } = play(4, (t, input) => {
            input.gateInput = kicks(t, 0.5);
            input.kickStrength = 1;
            input.kickCount = t < 0.55 ? 0 : 1 + Math.floor((t - 0.55) / 0.5);
        });
        expect(landed.bass).toHaveLength(7);
    });

    it('has none without the bass, in a quiet room, or from counters it starts on', () => {
        const thin = play(4, (t, input) => {
            input.gateInput = kicks(t, 0.5);
            input.presence = 0.02;
        });
        expect(thin.landed.bass).toHaveLength(0);
        expect(thin.hits.bass.profile.every((v) => v === 0)).toBe(true);
        expect(play(4, (t, input) => (input.gateInput = kicks(t, 0.5, 0.001))).landed.bass).toHaveLength(0);
        const old = play(1, (_t, input) => {
            input.kickCount = 40;
            input.kickStrength = 1;
            input.snareCount = 40;
            input.snareStrength = 1;
        });
        expect(old.landed).toEqual({ bass: [], snare: [], lit: [] });
    });

    it('catches the first hit of a drop, when the presence lags the bass by a few frames', () => {
        const { landed } = play(3, (t, input) => {
            input.gateInput = kicks(t, 0.5);
            input.presence = Math.max(0, Math.min(1, (t - 0.5) / 0.08));
        });
        expect(landed.bass).toHaveLength(5);
        expect(landed.bass[0] - 0.5).toBeLessThan(0.07);
    });

    it('takes bass that is already playing when it starts for no hit', () => {
        expect(play(2, (_t, input) => (input.gateInput = 0.3)).landed.bass).toHaveLength(0);
    });

    it('sizes a hit by how far the low end rises', () => {
        const sizeOf = (last: number) =>
            play(2.6, (t, input) => (input.gateInput = kicks(t, 0.5, t < 2.4 ? 0.3 : last))).hits.bass.size;
        expect(sizeOf(0.3)).toBeGreaterThan(sizeOf(0.12) + 0.15);
        expect(sizeOf(0.3)).toBeLessThanOrEqual(1);
    });
});

describe('finding a snare', () => {
    it('lands on each strong onset and passes over the faint ones between them', () => {
        const { landed } = play(4, (t, input) => {
            const n = Math.floor(t / 0.25);
            input.snareCount = n;
            input.snareStrength = n % 2 === 0 ? 0.95 : 0.52;
        });
        // Strong ones every half second from 0.5 s on, plus the first faint one, when nothing stronger was heard yet.
        expect(landed.snare).toHaveLength(8);
        const faint = play(4, (t, input) => {
            input.snareCount = Math.floor(t / 0.5);
            input.snareStrength = 0.3;
        });
        expect(faint.landed.snare).toHaveLength(0);
    });
});

describe('the throw', () => {
    it('puts the pins and the light out together within 0.1 s, then eases back more slowly, once per hit', () => {
        const frames: Frame[] = [];
        play(
            3,
            (t, input) => (input.gateInput = kicks(t, 0.5)),
            (f) => {
                if (f.t >= 2 - 1e-6 && f.t < 2.5 - 1e-6) frames.push(f);
            },
        );
        const out = frames.map((f) => f.bass);
        const light = frames.map((f) => f.light);
        const top = out.indexOf(Math.max(...out));
        expect(top * DT).toBeLessThanOrEqual(0.1);
        expect(Math.abs(light.indexOf(Math.max(...light)) - top)).toBeLessThanOrEqual(1);
        for (let k = top + 1; k < out.length; k++) expect(out[k]).toBeLessThanOrEqual(out[k - 1]);
        // Back down to about half by the middle of the beat, and most of the way by the next hit.
        const half = out[Math.round(0.25 / DT)] / out[top];
        expect(half).toBeGreaterThan(0.25);
        expect(half).toBeLessThan(0.6);
        expect(out[out.length - 1]).toBeLessThan(0.25 * out[top]);
    });

    it('runs the bass out from the apex and the snare in from the rim', () => {
        const seen = { bass: [] as number[], snare: [] as number[] };
        const { hits } = play(
            0.5 + 12 * DT,
            (t, input) => {
                input.gateInput = kicks(t, 2);
                input.snareCount = t >= 0.5 ? 1 : 0;
                input.snareStrength = 1;
                input.presence = 1;
            },
            (f) => {
                if (f.t >= 0.5 + DT) {
                    seen.bass.push(f.hits.bass.profile[Math.floor(SIZE * 0.9)] - f.hits.bass.profile[0]);
                    seen.snare.push(peakOf(f.hits.snare.profile));
                }
            },
        );
        // The apex leads, then the ring lifts the rim past it. The snare starts at the rim and its ring leaves it.
        expect(seen.bass[0]).toBeLessThan(-0.1);
        expect(Math.max(...seen.bass)).toBeGreaterThan(0);
        expect(peakOf(hits.bass.profile)).toBeGreaterThan(0.5);
        expect(seen.snare[0]).toBeGreaterThan(0.75);
        expect(Math.min(...seen.snare)).toBeLessThan(0.7);
        expect(hits.snare.profile[0]).toBeLessThan(0.05);
    });

    it('keeps a little of the throw under a held note and lets go in silence', () => {
        const { hits } = play(3, (t, input) => (input.gateInput = t < 0.5 ? 0 : 0.3));
        expect(hits.bass.profile[0]).toBeCloseTo(pinWallHitsConfig.holdShare, 1);
        expect(hits.activity).toBeLessThan(0.5);
        const gone = play(12, (t, input) => (input.gateInput = t > 0.5 && t < 2 ? 0.3 : 0));
        expect(gone.hits.bass.profile.every((v) => v < 1e-3)).toBe(true);
        expect(gone.hits.bass.out).toBe(0);
        expect(gone.hits.bass.light).toBe(0);
    });
});

describe('the light', () => {
    it.each([100, 128, 174, 200])(
        'lights at most three hits in any second at %s BPM, snares between the kicks',
        (bpm) => {
            const beat = 60 / bpm;
            const { landed } = play(12, (t, input) => {
                input.gateInput = kicks(t, beat);
                input.snareCount = Math.max(0, Math.floor((t - 0.5) / beat + 0.5));
                input.snareStrength = 1;
            });
            expect(landed.lit.length).toBeGreaterThan(12);
            for (const t of landed.lit)
                expect(landed.lit.filter((x) => x >= t && x < t + 1).length).toBeLessThanOrEqual(3);
            // Every hit still moves the pins.
            expect(landed.bass.length).toBeGreaterThanOrEqual(Math.floor(11.4 / beat));
        },
    );

    it.each([0.02, 0.05, 0.12])('keeps to three flashes a second with a clap %s s after every kick', (late) => {
        const { landed } = play(12, (t, input) => {
            input.gateInput = kicks(t, 0.36);
            input.snareCount = Math.max(0, Math.floor((t - 0.5 - late) / 0.36) + 1);
            input.snareStrength = 1;
        });
        // Lights this close together are one flash.
        const flashes: number[] = [];
        for (const t of landed.lit) if (t - (flashes.at(-1) ?? -1) > 0.075) flashes.push(t);
        expect(flashes.length).toBeGreaterThan(20);
        for (const t of flashes) expect(flashes.filter((x) => x >= t && x < t + 1).length).toBeLessThanOrEqual(3);
        // Struck nearly together, the clap lights up with its kick.
        if (late < 0.07) expect(landed.snare.filter((t) => landed.lit.includes(t)).length).toBeGreaterThan(15);
    });
});

describe('bad input', () => {
    it('survives values that are not finite and a frame without time', () => {
        const hits = createPinWallHits(SIZE);
        const input = createPinWallHitInput();
        input.gateInput = NaN;
        input.presence = NaN;
        input.snareStrength = NaN;
        stepPinWallHits(hits, input, NaN);
        input.snareCount = 1;
        stepPinWallHits(hits, input, DT);
        expect(hits.bass.profile.every((v) => Number.isFinite(v))).toBe(true);
        expect(hits.snare.profile.every((v) => Number.isFinite(v))).toBe(true);
        expect(hits.snare.out).toBe(0);
    });
});
