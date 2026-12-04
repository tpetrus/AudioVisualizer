import { describe, expect, it } from 'vitest';
import { HUB_BANDS } from '~/features/rhythm/rhythmConfig';
import { bassInkSceneConfig } from '../bassInkSceneConfig';
import {
    ENHANCED_BLOOM_THRESHOLD,
    ENHANCED_GRADE_CONTRAST,
    ENHANCED_GRADE_PIVOT,
    ENHANCED_GRADE_SATURATION,
} from '../enhanced/bassInkEnhancedConfig';
import {
    AURORA_CAP_ENHANCED,
    AURORA_CAP_STANDARD,
    AURORA_FALL_SECONDS,
    AURORA_HUE_RANGE,
    AURORA_REST_INTENSITY,
    AURORA_RISE_SECONDS,
    AURORA_SECTION_FADE_SECONDS,
    AURORA_SWAY_MAX_RATE,
} from './auroraConfig';
import { auroraCap, createAuroraState, createAuroraUniforms, mapAurora, readAuroraBands } from './auroraMapping';
import type { AuroraInput, AuroraUniforms } from './auroraTypes';

const DT = 1 / 60;

function makeInput(patch: Partial<AuroraInput> = {}): AuroraInput {
    return {
        midBand: 0,
        highBand: 0,
        brightness: 0.5,
        barPhase: undefined,
        sectionChangeCount: 0,
        cameraAzimuth: 0,
        dt: DT,
        reducedMotion: false,
        ...patch,
    };
}

// Runs `seconds` of frames, returning the uniforms after the last one.
function run(
    input: AuroraInput,
    state: ReturnType<typeof createAuroraState>,
    out: AuroraUniforms,
    seconds: number,
): void {
    const frames = Math.round(seconds / input.dt);
    for (let i = 0; i < frames; i++) {
        mapAurora(input, state, out);
    }
}

// Shortest signed distance between two phases in cycles.
function phaseDistance(a: number, b: number): number {
    const d = (((a - b) % 1) + 1) % 1;
    return d > 0.5 ? d - 1 : d;
}

describe('createAuroraUniforms', () => {
    it('is the rest pose', () => {
        const u = createAuroraUniforms();
        expect(u.intensity).toBe(AURORA_REST_INTENSITY);
        expect(u.tintMix).toBe(1);
        expect(u.sway).toBe(0);
    });
});

describe('readAuroraBands', () => {
    it('reads lowMid and mid as the mid band and highs as the high band, by HUB_BANDS index', () => {
        const bands = new Float32Array(HUB_BANDS.length);
        bands[HUB_BANDS.indexOf('lowMid')] = 0.2;
        bands[HUB_BANDS.indexOf('mid')] = 0.6;
        bands[HUB_BANDS.indexOf('highs')] = 0.4;
        bands[HUB_BANDS.indexOf('bass')] = 1;
        const out = makeInput();
        readAuroraBands(bands, out);
        expect(out.midBand).toBeCloseTo(0.4, 6);
        expect(out.highBand).toBeCloseTo(0.4, 6);
        expect(out.brightness).toBeCloseTo(0.5, 6);
    });

    it('computes the tilt as high over mid plus high', () => {
        const bands = new Array<number>(HUB_BANDS.length).fill(0);
        bands[HUB_BANDS.indexOf('mid')] = 0.2;
        bands[HUB_BANDS.indexOf('highs')] = 0.3;
        const out = makeInput();
        readAuroraBands(bands, out);
        expect(out.midBand).toBeCloseTo(0.1, 6);
        expect(out.brightness).toBeCloseTo(0.3 / 0.4, 6);
    });

    it('reads 0.5 when both are about zero', () => {
        const out = makeInput({ brightness: 0.9 });
        readAuroraBands(new Array<number>(HUB_BANDS.length).fill(0), out);
        expect(out.brightness).toBe(0.5);
        expect(out.midBand).toBe(0);
    });

    it('reads non-finite and missing values as 0 and clamps to 0..1', () => {
        const bands = new Array<number>(HUB_BANDS.length).fill(0);
        bands[HUB_BANDS.indexOf('lowMid')] = Number.NaN;
        bands[HUB_BANDS.indexOf('mid')] = 5;
        bands[HUB_BANDS.indexOf('highs')] = -3;
        const out = makeInput();
        readAuroraBands(bands, out);
        expect(out.midBand).toBe(1);
        expect(out.highBand).toBe(0);
        readAuroraBands([], out);
        expect(out.midBand).toBe(0);
        expect(out.highBand).toBe(0);
    });
});

describe('mapAurora intensity', () => {
    it('stays at rest with silent bands while the sway still advances', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        const input = makeInput();
        run(input, state, out, 4);
        expect(out.intensity).toBeCloseTo(AURORA_REST_INTENSITY, 9);
        expect(out.sway).toBeGreaterThan(0.3);
        expect(out.sway).toBeLessThan(1);
        expect(out.tintMix).toBe(1);
    });

    it('keeps steady loud bass-only bands at rest', () => {
        const bands = new Array<number>(HUB_BANDS.length).fill(0);
        for (const name of ['sub', 'kick', 'bass'] as const) {
            bands[HUB_BANDS.indexOf(name)] = 1;
        }
        const input = makeInput();
        readAuroraBands(bands, input);
        const state = createAuroraState();
        const out = createAuroraUniforms();
        run(input, state, out, 10);
        expect(out.intensity).toBeCloseTo(AURORA_REST_INTENSITY, 9);
    });

    it('cannot jump more in one frame than the rise slew allows', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        mapAurora(makeInput({ midBand: 1, highBand: 1 }), state, out);
        const maxStep = (1 - AURORA_REST_INTENSITY) * (1 - Math.exp(-DT / AURORA_RISE_SECONDS));
        expect(out.intensity - AURORA_REST_INTENSITY).toBeLessThanOrEqual(maxStep + 1e-9);
        expect(out.intensity).toBeGreaterThan(AURORA_REST_INTENSITY);
    });

    it('falls more slowly than it rises', () => {
        const input = makeInput({ midBand: 1, highBand: 1 });
        const stateUp = createAuroraState();
        const out = createAuroraUniforms();
        mapAurora(input, stateUp, out);
        const rise = out.intensity - AURORA_REST_INTENSITY;

        const stateDown = createAuroraState();
        run(input, stateDown, out, 20);
        const before = out.intensity;
        mapAurora(makeInput(), stateDown, out);
        const fall = before - out.intensity;
        expect(fall).toBeGreaterThan(0);
        expect(fall).toBeLessThan(rise);
        expect(AURORA_FALL_SECONDS).toBeGreaterThan(AURORA_RISE_SECONDS);
    });

    it('lifts above rest for both a quiet and a loud steady mid once settled', () => {
        for (const level of [0.2, 0.9]) {
            const state = createAuroraState();
            const out = createAuroraUniforms();
            run(makeInput({ midBand: level }), state, out, 10);
            expect(out.intensity).toBeGreaterThan(AURORA_REST_INTENSITY + 0.2);
        }
    });

    it('recovers its range on a quiet passage after a loud one', () => {
        const quietOnly = createAuroraState();
        const quietOut = createAuroraUniforms();
        run(makeInput({ midBand: 0.2 }), quietOnly, quietOut, 20);

        const state = createAuroraState();
        const out = createAuroraUniforms();
        run(makeInput({ midBand: 0.9, highBand: 0.9 }), state, out, 10);
        run(makeInput({ midBand: 0.2 }), state, out, 5);
        const justAfter = out.intensity;
        run(makeInput({ midBand: 0.2 }), state, out, 120);
        expect(out.intensity).toBeGreaterThan(justAfter);
        expect(out.intensity).toBeCloseTo(quietOut.intensity, 2);
    });

    it('gives height from the mid band and ripple from the high band', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        run(makeInput({ midBand: 0.8, highBand: 0.3 }), state, out, 10);
        expect(out.height).toBeCloseTo(0.8, 2);
        expect(out.ripple).toBeCloseTo(0.3, 2);
    });
});

describe('mapAurora sway', () => {
    it('free-runs at the configured period when the bar phase is undefined', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        run(makeInput(), state, out, 2);
        const a = out.sway;
        run(makeInput(), state, out, 2);
        expect(phaseDistance(out.sway, a)).toBeCloseTo(0.25, 2);
    });

    it('follows the bar phase at half a cycle per bar and unwraps its wrap', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        // A 2 s bar: the bar phase advances 1/120 per frame and wraps from ~1 to ~0.
        let bar = 0;
        for (let i = 0; i < 600; i++) {
            bar = (bar + 1 / 120) % 1;
            mapAurora(makeInput({ barPhase: bar }), state, out);
        }
        // 10 bars is 5 sway cycles, so the sway is back at the target (bar / 2) modulo 1 at some half cycle.
        const expected = (5 + bar / 2) % 1;
        expect(Math.abs(phaseDistance(out.sway, expected))).toBeLessThan(0.02);
    });

    it('falls back to free-running when the bar phase becomes undefined, without a jump', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        for (let i = 0; i < 60; i++) {
            mapAurora(makeInput({ barPhase: (i / 120) % 1 }), state, out);
        }
        const before = out.sway;
        mapAurora(makeInput(), state, out);
        expect(Math.abs(phaseDistance(out.sway, before))).toBeLessThan(0.01);
    });

    it('walks off a relock jump at the maximum rate instead of snapping', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        run(makeInput({ barPhase: 0.1 }), state, out, 2);
        let previous = out.sway;
        let maxStep = 0;
        // The bar phase jumps by 0.5 bar, a quarter sway cycle.
        for (let i = 0; i < 90; i++) {
            mapAurora(makeInput({ barPhase: 0.6 }), state, out);
            maxStep = Math.max(maxStep, Math.abs(phaseDistance(out.sway, previous)));
            previous = out.sway;
        }
        expect(maxStep).toBeLessThanOrEqual(AURORA_SWAY_MAX_RATE * DT + 1e-9);
        expect(maxStep).toBeGreaterThan(0);
        expect(Math.abs(phaseDistance(out.sway, 0.3))).toBeLessThan(1e-6);
    });

    it('treats a non-finite bar phase as undefined', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        run(makeInput({ barPhase: Number.NaN }), state, out, 1);
        expect(out.sway).toBeCloseTo(1 / 8, 3);
    });

    it('holds the sway and hue still under reduced motion, while intensity follows', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        run(makeInput({ midBand: 0.5, brightness: 0.9 }), state, out, 2);
        const sway = out.sway;
        const hue = out.hueShift;
        run(makeInput({ midBand: 0.9, brightness: 0.1, reducedMotion: true }), state, out, 3);
        expect(out.sway).toBe(sway);
        expect(out.hueShift).toBe(hue);
        run(makeInput({ midBand: 0.9, barPhase: 0.4, reducedMotion: true }), state, out, 1);
        expect(out.sway).toBe(sway);
        expect(out.intensity).toBeGreaterThan(AURORA_REST_INTENSITY);
    });
});

describe('mapAurora ripple', () => {
    it('holds its last value under reduced motion and resumes following when it ends', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        run(makeInput({ highBand: 0.5 }), state, out, 3);
        const ripple = out.ripple;
        expect(ripple).toBeGreaterThan(0.3);
        run(makeInput({ highBand: 0, reducedMotion: true }), state, out, 3);
        expect(out.ripple).toBe(ripple);
        run(makeInput({ highBand: 0 }), state, out, 3);
        expect(out.ripple).toBeLessThan(ripple / 2);
    });
});

describe('mapAurora hue', () => {
    it('drifts slowly toward the tilt and stays within the range', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        run(makeInput({ midBand: 0.5, brightness: 1 }), state, out, 1);
        expect(out.hueShift).toBeGreaterThan(0);
        expect(out.hueShift).toBeLessThan(AURORA_HUE_RANGE / 4);
        run(makeInput({ midBand: 0.5, brightness: 1 }), state, out, 120);
        expect(out.hueShift).toBeCloseTo(AURORA_HUE_RANGE, 3);
        run(makeInput({ midBand: 0.5, brightness: 0 }), state, out, 300);
        expect(out.hueShift).toBeCloseTo(-AURORA_HUE_RANGE, 3);
    });
});

describe('mapAurora section change', () => {
    it('adopts the first count without a fade', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        mapAurora(makeInput({ sectionChangeCount: 7 }), state, out);
        expect(out.tintMix).toBe(1);
    });

    it('drops tintMix to 0 on a change, eases it back to 1 and dips the intensity', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        run(makeInput({ midBand: 0.9, sectionChangeCount: 3 }), state, out, 10);
        const steady = out.intensity;
        mapAurora(makeInput({ midBand: 0.9, sectionChangeCount: 4, dt: 0 }), state, out);
        expect(out.tintMix).toBe(0);
        expect(out.intensity).toBeLessThan(steady);
        expect(out.intensity).toBeGreaterThanOrEqual(AURORA_REST_INTENSITY);

        const mixes: number[] = [];
        for (let i = 0; i < Math.round(AURORA_SECTION_FADE_SECONDS / DT) + 2; i++) {
            mapAurora(makeInput({ midBand: 0.9, sectionChangeCount: 4 }), state, out);
            mixes.push(out.tintMix);
        }
        for (let i = 1; i < mixes.length; i++) {
            expect(mixes[i]).toBeGreaterThanOrEqual(mixes[i - 1]);
        }
        expect(out.tintMix).toBe(1);
        expect(out.intensity).toBeCloseTo(steady, 2);
    });

    it('ignores a non-finite count and a decrease', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        mapAurora(makeInput({ sectionChangeCount: 5 }), state, out);
        mapAurora(makeInput({ sectionChangeCount: Number.NaN }), state, out);
        mapAurora(makeInput({ sectionChangeCount: 2 }), state, out);
        expect(out.tintMix).toBe(1);
    });
});

describe('mapAurora parallax', () => {
    it('is continuous across the +-pi boundary and stays in [0, 1)', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        let previous = Number.NaN;
        // The camera orbits twice, its atan2 azimuth wrapping from +pi to -pi each turn.
        for (let i = 0; i <= 720; i++) {
            const angle = (i / 720) * 4 * Math.PI;
            const azimuth = Math.atan2(Math.sin(angle), Math.cos(angle));
            mapAurora(makeInput({ cameraAzimuth: azimuth }), state, out);
            expect(out.parallax).toBeGreaterThanOrEqual(0);
            expect(out.parallax).toBeLessThan(1);
            if (!Number.isNaN(previous)) {
                const step = Math.abs(phaseDistance(out.parallax, previous));
                expect(step).toBeCloseTo(1 / 360, 4);
            }
            previous = out.parallax;
        }
    });

    it('turns with the camera and holds a non-finite azimuth', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        mapAurora(makeInput({ cameraAzimuth: Math.PI / 2 }), state, out);
        expect(out.parallax).toBeCloseTo(0.25, 6);
        mapAurora(makeInput({ cameraAzimuth: Number.NaN }), state, out);
        expect(out.parallax).toBeCloseTo(0.25, 6);
        mapAurora(makeInput({ cameraAzimuth: -Math.PI / 2 }), state, out);
        expect(out.parallax).toBeCloseTo(0.75, 6);
    });

    it('keeps a tiny negative azimuth inside [0, 1)', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        mapAurora(makeInput({ cameraAzimuth: -1e-18 }), state, out);
        expect(out.parallax).toBeGreaterThanOrEqual(0);
        expect(out.parallax).toBeLessThan(1);
    });
});

describe('mapAurora robustness', () => {
    it('writes into the object it is given', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        const keys = Object.keys(out);
        mapAurora(makeInput({ midBand: 0.5 }), state, out);
        expect(Object.keys(out)).toEqual(keys);
        expect(out.intensity).toBeGreaterThan(AURORA_REST_INTENSITY);
    });

    it('treats dt of 0, negative or non-finite as no time passing', () => {
        for (const dt of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
            const state = createAuroraState();
            const out = createAuroraUniforms();
            mapAurora(makeInput({ midBand: 0.9, dt }), state, out);
            expect(out.intensity).toBe(AURORA_REST_INTENSITY);
            expect(out.sway).toBe(0);
            for (const value of Object.values(out)) {
                expect(Number.isFinite(value)).toBe(true);
            }
        }
    });

    it('gives finite, in-range outputs for non-finite inputs', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        mapAurora(
            makeInput({
                midBand: Number.NaN,
                highBand: Number.POSITIVE_INFINITY,
                brightness: Number.NaN,
                cameraAzimuth: Number.NaN,
                sectionChangeCount: Number.NaN,
            }),
            state,
            out,
        );
        for (const value of Object.values(out)) {
            expect(Number.isFinite(value)).toBe(true);
        }
    });

    it('keeps every output within its range over a seeded random run', () => {
        let seed = 12345;
        const random = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 2 ** 32;
        };
        const state = createAuroraState();
        const out = createAuroraUniforms();
        const input = makeInput();
        let count = 0;
        for (let i = 0; i < 5000; i++) {
            input.midBand = random() * 1.4 - 0.2;
            input.highBand = random() * 1.4 - 0.2;
            input.brightness = random();
            input.barPhase = random() < 0.3 ? undefined : random();
            input.cameraAzimuth = (random() * 2 - 1) * Math.PI;
            input.dt = random() * 0.1;
            input.reducedMotion = random() < 0.1;
            if (random() < 0.01) {
                count++;
            }
            input.sectionChangeCount = count;
            mapAurora(input, state, out);
            for (const key of ['intensity', 'height', 'ripple', 'tintMix', 'sway', 'parallax'] as const) {
                expect(out[key]).toBeGreaterThanOrEqual(0);
                expect(out[key]).toBeLessThanOrEqual(1);
            }
            expect(out.sway).toBeLessThan(1);
            expect(out.parallax).toBeLessThan(1);
            expect(Math.abs(out.hueShift)).toBeLessThanOrEqual(AURORA_HUE_RANGE + 1e-12);
        }
    });
});

describe('auroraCap', () => {
    it('keeps the standard cap at least 0.15 under the standard bloom threshold', () => {
        expect(auroraCap('standard')).toBe(AURORA_CAP_STANDARD);
        expect(auroraCap('standard')).toBeLessThan(bassInkSceneConfig.post.bloomThreshold - 0.15);
    });

    it('keeps both caps at least 0.15 under the lower of the two bloom thresholds, which bloom measures before the grade', () => {
        const limit = Math.min(bassInkSceneConfig.post.bloomThreshold, ENHANCED_BLOOM_THRESHOLD) - 0.15;
        expect(auroraCap('standard')).toBeLessThanOrEqual(limit);
        expect(auroraCap('enhanced')).toBeLessThanOrEqual(limit);
    });

    it('keeps the enhanced cap, after the enhanced grade, under the enhanced bloom threshold', () => {
        const cap = auroraCap('enhanced');
        expect(cap).toBe(AURORA_CAP_ENHANCED);
        const graded =
            ENHANCED_GRADE_PIVOT + (cap - ENHANCED_GRADE_PIVOT) * ENHANCED_GRADE_CONTRAST * ENHANCED_GRADE_SATURATION;
        expect(graded).toBeLessThan(ENHANCED_BLOOM_THRESHOLD - 0.15);
        expect(cap).toBeLessThan(bassInkSceneConfig.post.bloomThreshold - 0.15);
    });
});
