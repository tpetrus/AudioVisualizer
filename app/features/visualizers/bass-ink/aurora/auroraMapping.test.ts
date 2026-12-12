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
    AURORA_FULL_INTENSITY,
    AURORA_HUE_RANGE,
    AURORA_REST_INTENSITY,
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
        percussive: 0,
        energy: 0,
        tempoRate: 0.5,
        phaseTarget: 0,
        phaseWeight: 0,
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
        expect(u.calm).toBe(1);
        expect(u.vividness).toBe(1);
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

// Percussive balances measured with debug:viz (contracts.md, D12b): a drum track sits at 0.58 to 0.78, a passage of
// pads and melody about 0.34.
const GROOVE_PERCUSSIVE = 0.75;
const CALM_PERCUSSIVE = 0.3;

// Runs `frames` frames of a groove (a high percussive balance) with the other inputs from `patch`.
function runGroove(
    state: ReturnType<typeof createAuroraState>,
    out: AuroraUniforms,
    patch: Partial<AuroraInput>,
    frames: number,
): void {
    for (let i = 0; i < frames; i++) {
        mapAurora(makeInput({ ...patch, percussive: GROOVE_PERCUSSIVE }), state, out);
    }
}

describe('mapAurora intensity', () => {
    it('is calm and dim with silent bands and no percussive balance, while the sway and the drift still advance', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        const input = makeInput();
        run(input, state, out, 4);
        expect(out.calm).toBe(1);
        expect(out.vividness).toBe(1);
        expect(out.intensity).toBeCloseTo(AURORA_REST_INTENSITY, 5);
        expect(out.drift).toBeGreaterThan(0);
        expect(out.sway).toBeGreaterThan(0.3);
        expect(out.sway).toBeLessThan(1);
        expect(out.tintMix).toBe(1);
    });

    it('does not move with bass bands, which are not an input', () => {
        const bands = new Array<number>(HUB_BANDS.length).fill(0);
        for (const name of ['sub', 'kick', 'bass'] as const) {
            bands[HUB_BANDS.indexOf(name)] = 1;
        }
        const input = makeInput();
        readAuroraBands(bands, input);
        const state = createAuroraState();
        const out = createAuroraUniforms();
        run(input, state, out, 10);

        const quietState = createAuroraState();
        const quiet = createAuroraUniforms();
        run(makeInput(), quietState, quiet, 10);
        expect(out.intensity).toBeCloseTo(quiet.intensity, 9);
        expect(out.height).toBeCloseTo(quiet.height, 9);
    });

    it('raises the intensity with the energy it is given, dim but not off at 0 and never past the full level', () => {
        let last = -1;
        for (const energy of [0, 0.25, 0.5, 0.75, 1]) {
            const state = createAuroraState();
            const out = createAuroraUniforms();
            run(makeInput({ energy }), state, out, 2);
            expect(out.intensity).toBeGreaterThan(last);
            expect(out.intensity).toBeLessThanOrEqual(AURORA_FULL_INTENSITY + 1e-9);
            last = out.intensity;
        }
        const silent = createAuroraState();
        const silentOut = createAuroraUniforms();
        run(makeInput({ energy: 0 }), silent, silentOut, 2);
        expect(silentOut.intensity).toBeCloseTo(AURORA_REST_INTENSITY, 9);
    });

    it('keeps the intensity of a loud passage whether the drums are busy or calm', () => {
        const calmState = createAuroraState();
        const calm = createAuroraUniforms();
        run(makeInput({ energy: 0.8 }), calmState, calm, 20);
        const grooveState = createAuroraState();
        const groove = createAuroraUniforms();
        runGroove(grooveState, groove, { energy: 0.8 }, 20 * 60);
        expect(groove.calm).toBeLessThan(0.1);
        expect(groove.intensity).toBeCloseTo(calm.intensity, 9);
        expect(calm.vividness).toBeGreaterThan(groove.vividness + 0.7);
        expect(calm.height).toBeGreaterThan(groove.height + 0.3);
    });

    it('drops calm below 0.5 within 4 s of a step from 0.3 to 0.75', () => {
        const mids = { midBand: 0.5, highBand: 0.4 };
        const state = createAuroraState();
        const out = createAuroraUniforms();
        run(makeInput({ ...mids, percussive: CALM_PERCUSSIVE }), state, out, 20);
        const calmIntensity = out.intensity;
        expect(out.calm).toBeGreaterThan(0.95);
        runGroove(state, out, mids, 4 * 60);
        expect(out.calm).toBeLessThan(0.5);
        expect(out.intensity).toBeCloseTo(calmIntensity, 9);
    });

    it('is not moved by a one-frame spike to 1 in a calm passage', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        run(makeInput({ midBand: 0.5, percussive: CALM_PERCUSSIVE }), state, out, 20);
        const before = out.intensity;
        mapAurora(makeInput({ midBand: 0.5, percussive: 1 }), state, out);
        let widest = Math.abs(out.intensity - before);
        for (let i = 0; i < 60; i++) {
            mapAurora(makeInput({ midBand: 0.5, percussive: CALM_PERCUSSIVE }), state, out);
            widest = Math.max(widest, Math.abs(out.intensity - before));
        }
        expect(widest).toBeLessThan(0.05);
    });

    it('recovers after the percussive balance falls more slowly than it faded', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        let fadeFrames = 0;
        const groove = makeInput({ percussive: GROOVE_PERCUSSIVE });
        while (out.calm > 0.5 && fadeFrames < 6000) {
            mapAurora(groove, state, out);
            fadeFrames++;
        }
        expect(fadeFrames).toBeLessThan(6000);
        run(groove, state, out, 20);
        expect(out.calm).toBeLessThan(0.05);
        const stopped = makeInput({ percussive: CALM_PERCUSSIVE });
        let riseFrames = 0;
        while (out.calm < 0.5 && riseFrames < 6000) {
            mapAurora(stopped, state, out);
            riseFrames++;
        }
        expect(riseFrames).toBeLessThan(6000);
        expect(riseFrames).toBeGreaterThan(fadeFrames * 1.5);
    });

    it('reads a non-finite percussive balance as 0 and clamps one out of range', () => {
        for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
            const state = createAuroraState();
            const out = createAuroraUniforms();
            run(makeInput({ percussive: bad }), state, out, 5);
            expect(state.percussive).toBe(0);
            expect(out.calm).toBe(1);
        }
        const state = createAuroraState();
        const out = createAuroraUniforms();
        run(makeInput({ percussive: 7 }), state, out, 30);
        expect(state.percussive).toBeLessThanOrEqual(1);
        expect(out.calm).toBeLessThan(0.01);
        run(makeInput({ percussive: -3 }), state, out, 30);
        expect(state.percussive).toBeGreaterThanOrEqual(0);
    });

    it('lifts above rest for both a quiet and a loud energy', () => {
        for (const energy of [0.2, 0.9]) {
            const state = createAuroraState();
            const out = createAuroraUniforms();
            run(makeInput({ energy }), state, out, 10);
            expect(out.intensity).toBeGreaterThan(AURORA_REST_INTENSITY + 0.1);
        }
    });

    it('gives height from the mid band and ripple from the high band', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        run(makeInput({ midBand: 0.8, highBand: 0.3 }), state, out, 10);
        // Height is a share of the smoothed mid plus the rest from calm, which is 1 with no percussive balance.
        expect(out.height).toBeCloseTo(0.35 * 0.8 + 0.65, 2);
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
        run(makeInput({ energy: 0.5, brightness: 0.9 }), state, out, 2);
        const sway = out.sway;
        const hue = out.hueShift;
        run(makeInput({ energy: 0.9, brightness: 0.1, reducedMotion: true }), state, out, 3);
        expect(out.sway).toBe(sway);
        expect(out.hueShift).toBe(hue);
        run(makeInput({ energy: 0.9, barPhase: 0.4, reducedMotion: true }), state, out, 1);
        expect(out.sway).toBe(sway);
        expect(out.intensity).toBeGreaterThan(AURORA_REST_INTENSITY);
    });
});

describe('mapAurora drift', () => {
    // Drift phase advance per second, measured through mapAurora over `seconds` after a settling second.
    function driftRate(patch: Partial<AuroraInput>, seconds = 4): number {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        run(makeInput(patch), state, out, 1);
        let advance = 0;
        let last = out.drift;
        for (let i = 0; i < Math.round(seconds / DT); i++) {
            mapAurora(makeInput(patch), state, out);
            advance += (out.drift - last + 1) % 1;
            last = out.drift;
        }
        return advance / seconds;
    }

    it('never stops: the idle rate is above 0 with no energy', () => {
        expect(driftRate({ energy: 0 })).toBeGreaterThan(0.005);
    });

    it('rises with the energy and with the tempo rate', () => {
        expect(driftRate({ energy: 1 })).toBeGreaterThan(driftRate({ energy: 0.4 }));
        expect(driftRate({ energy: 0.4 })).toBeGreaterThan(driftRate({ energy: 0 }));
        expect(driftRate({ energy: 0.5, tempoRate: 1 })).toBeGreaterThan(driftRate({ energy: 0.5, tempoRate: 0 }));
    });

    it('stays in [0, 1) across the wrap and reads a non-finite energy and tempo as rest', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        for (let i = 0; i < 60 * 60; i++) {
            mapAurora(makeInput({ energy: 1, tempoRate: 1, dt: 0.1 }), state, out);
            expect(out.drift).toBeGreaterThanOrEqual(0);
            expect(out.drift).toBeLessThan(1);
        }
        const bad = createAuroraState();
        const badOut = createAuroraUniforms();
        run(makeInput({ energy: Number.NaN, tempoRate: Number.NaN }), bad, badOut, 2);
        expect(Number.isFinite(badOut.drift)).toBe(true);
        expect(badOut.intensity).toBeCloseTo(AURORA_REST_INTENSITY, 9);
    });

    it('holds still under reduced motion and resumes after', () => {
        const state = createAuroraState();
        const out = createAuroraUniforms();
        run(makeInput({ energy: 0.5 }), state, out, 2);
        const held = out.drift;
        run(makeInput({ energy: 0.5, reducedMotion: true }), state, out, 3);
        expect(out.drift).toBe(held);
        run(makeInput({ energy: 0.5 }), state, out, 1);
        expect(out.drift).not.toBe(held);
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
        run(makeInput({ energy: 0.9, sectionChangeCount: 3 }), state, out, 10);
        const steady = out.intensity;
        mapAurora(makeInput({ energy: 0.9, sectionChangeCount: 4, dt: 0 }), state, out);
        expect(out.tintMix).toBe(0);
        expect(out.intensity).toBeLessThan(steady);
        expect(out.intensity).toBeGreaterThanOrEqual(AURORA_REST_INTENSITY);

        const mixes: number[] = [];
        for (let i = 0; i < Math.round(AURORA_SECTION_FADE_SECONDS / DT) + 2; i++) {
            mapAurora(makeInput({ energy: 0.9, sectionChangeCount: 4 }), state, out);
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
        mapAurora(makeInput({ energy: 0.5 }), state, out);
        expect(Object.keys(out)).toEqual(keys);
        expect(out.intensity).toBeGreaterThan(AURORA_REST_INTENSITY);
    });

    it('treats dt of 0, negative or non-finite as no time passing', () => {
        for (const dt of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
            const state = createAuroraState();
            const out = createAuroraUniforms();
            mapAurora(makeInput({ midBand: 0.9, dt, percussive: 1 }), state, out);
            // Nothing advanced: calm and the follower of the energy are as created.
            expect(out.calm).toBe(1);
            expect(state.drift).toBe(0);
            expect(state.percussive).toBe(0);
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
