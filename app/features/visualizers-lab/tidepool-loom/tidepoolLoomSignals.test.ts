import { describe, expect, it } from 'vitest';
import { describeLabReactions, LabScript } from '~/test/labReactions';
import { labTestSignals } from '~/test/labThree';
import type { MutableReactionSignals } from '~/features/visualizers/shared/reactions/rig/reactionSignals';
import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { MAX_FORCE_ACCEL } from './tidepoolLoomLimits';
import { DISPLAY_FRAGMENT } from './tidepoolLoomShaders';
import {
    createTidepoolLoomValues,
    hash01,
    hueToRgb,
    mapTidepoolLoomSignals,
    RING_LIFE_SECONDS,
    type TidepoolLoomValues,
} from './tidepoolLoomSignals';

const DT = 1 / 60;

// A frame with the reactions at rest in a warm-up, changed as asked; the glint is the highs at full intensity.
function frameWith(reactions: Partial<MutableReactionSignals> = {}) {
    const { frame, reactions: scripted } = new LabScript(true);
    Object.assign(scripted, reactions);
    frame.glint = scripted.high;
    return frame;
}

const FRAME = frameWith();
// The set's peak, where the pool is as lively as it gets.
const PEAK = { phaseScale: 1 };

function map(
    signals: Parameters<typeof labTestSignals>[0],
    reactions: Partial<MutableReactionSignals> = {},
    out = createTidepoolLoomValues(),
) {
    return mapTidepoolLoomSignals(labTestSignals(signals), DT, frameWith(reactions), out);
}

// The shape state after `count` scene changes, the latest one `transitionAge` seconds ago.
function changed(count: number, transitionAge: number): Partial<MutableReactionSignals> {
    const { shape } = new LabScript(true).reactions;
    return { shape: { cue: { ...shape.cue, transitionCount: count }, transitionAge } };
}

describeLabReactions('Tidepool Loom', {
    create() {
        const values = createTidepoolLoomValues();
        return {
            step: (signals, dt, frame) => void mapTidepoolLoomSignals(signals, dt, frame, values),
            read: () => ({ ...values, crackFire: Number(values.crackFire) }),
        };
    },
    moves: {
        swell: { output: 'gyreAccel', range: 1.2, direction: 1 },
        kick: { output: 'ringAccel', range: 1.8, direction: 1 },
        high: { output: 'ripple', range: 0.004, direction: 1 },
        phase: { output: 'emitterOrbit', range: 0.1, direction: 1 },
        cue: { output: 'paletteMix', range: 1, direction: 1 },
    },
    sceneLight: ['brightness'],
    glints: ['glints'],
    wobbles: ['ripple'],
    // Where and which crack was last is only read while one fires, and a scene change leaves the other palette on.
    keeps: ['crackAx', 'crackAy', 'crackBx', 'crackBy', 'crackCount', 'paletteMix'],
});

describe('mapTidepoolLoomSignals', () => {
    it('is calm at rest', () => {
        const v = map({});
        expect(v.gyreAccel).toBe(0);
        expect(v.sloshX).toBeCloseTo(0);
        expect(v.sloshY).toBeCloseTo(0);
        expect(v.ringAccel).toBe(0);
        expect(v.emitterDye).toBe(0);
        expect(v.crackFire).toBe(false);
        expect(v.leadDyeR + v.leadDyeG + v.leadDyeB).toBe(0);
        expect(v.leadPushX).toBeCloseTo(0);
        expect(v.lens).toBe(0);
        expect(v.ripple).toBe(0);
        expect(v.glints).toBe(0);
        expect(v.paletteMix).toBe(0);
        expect(v.flushRate).toBe(0);
        expect(v.brightness).toBe(1);
    });

    it('writes into the object it is given', () => {
        const out = createTidepoolLoomValues();
        expect(map({}, { swell: 1 }, out)).toBe(out);
    });

    it('the bass swell turns the gyre and drops pigment', () => {
        const v = map({}, { swell: 1, ...PEAK });
        expect(v.gyreAccel).toBeGreaterThan(0.5);
        expect(v.emitterDye).toBeGreaterThan(0);
        expect(v.ringAccel).toBe(0);
        expect(map({}, { swell: 0.5, ...PEAK }).gyreAccel).toBeLessThan(v.gyreAccel);
    });

    it('takes the smoother swell in the full-spectrum mode', () => {
        const { signals, reactions, frame } = new LabScript(false);
        reactions.shellSwell = 1;
        expect(mapTidepoolLoomSignals(signals, DT, frame, createTidepoolLoomValues()).gyreAccel).toBeGreaterThan(0.5);
    });

    it('is calmer in a warm-up than at the peak', () => {
        const warmUp = map({}, { swell: 1, phaseScale: 0.5 });
        const peak = map({}, { swell: 1, ...PEAK });
        expect(warmUp.gyreAccel).toBeLessThan(peak.gyreAccel);
        expect(warmUp.emitterOrbit).toBeLessThan(peak.emitterOrbit);
    });

    it('moves the pigment point with the beat position', () => {
        const a = map({ beatPosition: 0 }, PEAK);
        const b = map({ beatPosition: 2 }, PEAK);
        expect(a.emitterX).toBeCloseTo(0.7);
        expect(b.emitterX).toBeCloseTo(0.5);
        expect(b.emitterY).toBeCloseTo(0.7);
    });

    it('slosh follows the bar and beat phases and scales with the swell', () => {
        const loud = { swell: 1, ...PEAK };
        const quarterBar = map({ barPhase: 0.25, beatPhase: 0 }, loud);
        expect(quarterBar.sloshX).toBeGreaterThan(0.3);
        expect(quarterBar.sloshY).toBeGreaterThan(0);
        const threeQuarterBar = map({ barPhase: 0.75, beatPhase: 0.5 }, loud);
        expect(threeQuarterBar.sloshX).toBeLessThan(-0.3);
        expect(threeQuarterBar.sloshY).toBeLessThan(0);
        expect(map({ barPhase: 0.25 }).sloshX).toBe(0);
    });

    it('kick sends a ring that expands and dies', () => {
        const fresh = map({}, { kickStrength: 1, kickAge: 0 });
        const later = map({}, { kickStrength: 1, kickAge: 0.3 });
        const gone = map({}, { kickStrength: 1, kickAge: RING_LIFE_SECONDS + 0.1 });
        expect(fresh.ringAccel).toBeGreaterThan(later.ringAccel);
        expect(later.ringRadius).toBeGreaterThan(fresh.ringRadius);
        expect(later.ringAccel).toBeGreaterThan(0);
        expect(gone.ringAccel).toBe(0);
        expect(map({}, { kickStrength: 1, kickAge: SIGNAL_NEVER }).ringAccel).toBe(0);
    });

    it('snare fires one crack per new snare, at a hashed angle', () => {
        const out = createTidepoolLoomValues();
        mapTidepoolLoomSignals(labTestSignals({ snareStrength: 0, snareAge: SIGNAL_NEVER }), DT, FRAME, out);
        expect(out.crackFire).toBe(false);
        mapTidepoolLoomSignals(labTestSignals({ snareStrength: 0.8, snareAge: 0.01 }), DT, FRAME, out);
        expect(out.crackFire).toBe(true);
        expect(out.crackDye).toBeGreaterThan(0);
        expect(Math.hypot(out.crackPushX, out.crackPushY)).toBeGreaterThan(0);
        expect(Math.hypot(out.crackBx - out.crackAx, out.crackBy - out.crackAy)).toBeCloseTo(0.5);
        const firstAngle = Math.atan2(out.crackBy - out.crackAy, out.crackBx - out.crackAx);
        // The same snare a frame later (its age grew) does not fire again.
        mapTidepoolLoomSignals(labTestSignals({ snareStrength: 0.7, snareAge: 0.027 }), DT, FRAME, out);
        expect(out.crackFire).toBe(false);
        expect(out.crackDye).toBe(0);
        expect(out.crackPushX).toBe(0);
        // A second snare gets another angle.
        mapTidepoolLoomSignals(labTestSignals({ snareStrength: 0.8, snareAge: 0.01 }), DT, FRAME, out);
        expect(out.crackFire).toBe(true);
        expect(Math.atan2(out.crackBy - out.crackAy, out.crackBx - out.crackAx)).not.toBeCloseTo(firstAngle);
    });

    it('does not crack for a snare that sounded before mounting, and does for the next one', () => {
        const out = createTidepoolLoomValues();
        mapTidepoolLoomSignals(labTestSignals({ snareStrength: 0.8, snareAge: 0.05 }), DT, FRAME, out);
        expect(out.crackFire).toBe(false);
        expect(out.crackDye).toBe(0);
        mapTidepoolLoomSignals(labTestSignals({ snareStrength: 0.7, snareAge: 0.067 }), DT, FRAME, out);
        expect(out.crackFire).toBe(false);
        mapTidepoolLoomSignals(labTestSignals({ snareStrength: 0.8, snareAge: 0.01 }), DT, FRAME, out);
        expect(out.crackFire).toBe(true);
    });

    it('ignores a snare onset whose layer is too weak', () => {
        const out = createTidepoolLoomValues();
        mapTidepoolLoomSignals(labTestSignals({ snareStrength: 0.01, snareAge: 0.01 }), DT, FRAME, out);
        expect(out.crackFire).toBe(false);
    });

    it('the core pulse swells the middle drop, larger at the peak of a set', () => {
        const warmUp = map({}, { corePulse: 1, phaseScale: 0.5 });
        expect(warmUp.lens).toBeGreaterThan(0);
        const peak = map({}, { corePulse: 1, ...PEAK });
        expect(peak.lens).toBeGreaterThan(warmUp.lens);
        // Below 1, so the magnified picture never folds over.
        expect(peak.lens).toBeLessThan(1);
    });

    it('the highs glint and ripple, and still ripple with the flash intensity at 0', () => {
        expect(map({}, { high: 0.7 }).glints).toBeCloseTo(0.7);
        const { signals, reactions, frame } = new LabScript(true);
        reactions.high = 0.7;
        frame.settings = { focused: true, intensity: 0 };
        frame.glint = 0;
        const v = mapTidepoolLoomSignals(signals, DT, frame, createTidepoolLoomValues());
        expect(v.glints).toBe(0);
        expect(v.ripple).toBeGreaterThan(0);
    });

    it('lead draws a colored filament along the Lissajous path', () => {
        const red = map({ lead: 1, leadHue: 0, time: 3 });
        expect(red.leadDyeR).toBeGreaterThan(0);
        expect(red.leadDyeG).toBe(0);
        const blue = map({ lead: 1, leadHue: 2 / 3, time: 3 });
        expect(blue.leadDyeB).toBeGreaterThan(0);
        expect(blue.leadDyeR).toBe(0);
        expect(Math.hypot(red.leadBx - red.leadAx, red.leadBy - red.leadAy)).toBeGreaterThan(0);
        expect(Math.hypot(red.leadPushX, red.leadPushY)).toBeGreaterThan(0);
        expect(map({ lead: 0, time: 3 }).leadDyeR).toBe(0);
    });

    it('does not push the water when the filament has not moved (dt 0)', () => {
        const out = createTidepoolLoomValues();
        mapTidepoolLoomSignals(labTestSignals({ lead: 1, time: 2 }), 0, FRAME, out);
        expect(out.leadPushX).toBe(0);
        expect(out.leadPushY).toBe(0);
    });

    it('a scene change crossfades the palette and flushes, with no hard cut', () => {
        const before = map({}, changed(1, 0));
        const mid = map({}, changed(1, 0.5));
        const after = map({}, changed(1, 1.2));
        expect(before.paletteMix).toBe(0);
        expect(mid.paletteMix).toBeGreaterThan(0.3);
        expect(mid.paletteMix).toBeLessThan(0.7);
        expect(after.paletteMix).toBe(1);
        expect(before.flushRate).toBeGreaterThan(mid.flushRate);
        expect(mid.flushRate).toBeGreaterThan(0);
        expect(after.flushRate).toBe(0);
    });

    it('only flash changes the whole-frame brightness', () => {
        expect(map({ flash: 1 }).brightness).toBeGreaterThan(1);
        const loud = { swell: 1, kickStrength: 1, kickAge: 0, corePulse: 1, high: 1 };
        expect(map({ snareStrength: 1, snareAge: 0, lead: 1 }, loud).brightness).toBe(1);
    });

    it('keeps every force within the bound for the loudest signals', () => {
        const v: TidepoolLoomValues = map(
            { barPhase: 0.25, beatPhase: 0, lead: 1 },
            { swell: 1, kickStrength: 1, kickAge: 0, ...PEAK },
        );
        for (const accel of [v.gyreAccel, v.sloshX, v.sloshY, v.ringAccel]) {
            expect(Math.abs(accel)).toBeLessThanOrEqual(MAX_FORCE_ACCEL);
        }
        expect(Math.hypot(v.leadPushX, v.leadPushY)).toBeLessThan(1);
    });
});

describe('the light the highs can add', () => {
    // A tenth of full luminance: the change WCAG starts to count as a flash.
    const FLASH_THRESHOLD = 0.1;

    // uGlints is the one display uniform that adds light for the highs; the kick, the snare, the drop and the ripples only
    // move and dye the water, and the whole-frame multiplier follows the flash alone (the spec above).
    it('stays under a flash, averaged over the frame, at full glints', () => {
        const sparkle = /sparkle \* ([\d.]+) \* uGlints \* \(([\d.]+) \+ cover\)/.exec(DISPLAY_FRAGMENT);
        const power = /pow\(hash21\(cell \+ floor\(uTime \* [\d.]+\)\), ([\d.]+)\)/.exec(DISPLAY_FRAGMENT);
        expect(sparkle).not.toBeNull();
        expect(power).not.toBeNull();
        const n = Number(power![1]);
        // The strongest a cell gets (cover is at most 1). The display clamps at full luminance, so the mean over cells of
        // min(1, k h^n), for a hash h spread evenly over 0..1, is h0 / (n + 1) + (1 - h0) with h0 where k h^n reaches 1.
        const k = Number(sparkle![1]) * map({}, { high: 1 }).glints * (Number(sparkle![2]) + 1);
        const h0 = Math.min(1, k ** (-1 / n));
        const added = (k * h0 ** (n + 1)) / (n + 1) + (1 - h0);

        expect(added).toBeGreaterThan(0);
        expect(added).toBeLessThanOrEqual(FLASH_THRESHOLD);
    });
});

describe('hash01', () => {
    it('is deterministic and within 0..1', () => {
        for (let n = 0; n < 50; n++) {
            const value = hash01(n);
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThan(1);
            expect(hash01(n)).toBe(value);
        }
        expect(hash01(1)).not.toBe(hash01(2));
    });
});

describe('hueToRgb', () => {
    it('hits the primaries and wraps', () => {
        const rgb = { r: 0, g: 0, b: 0 };
        expect(hueToRgb(0, rgb)).toBe(rgb);
        expect(rgb).toEqual({ r: 1, g: 0, b: 0 });
        hueToRgb(1 / 3, rgb);
        expect(rgb).toEqual({ r: 0, g: 1, b: 0 });
        hueToRgb(2 / 3, rgb);
        expect(rgb).toEqual({ r: 0, g: 0, b: 1 });
        hueToRgb(1, rgb);
        expect(rgb).toEqual({ r: 1, g: 0, b: 0 });
    });

    it('follows the HSV wheel between the primaries', () => {
        const rgb = { r: 0, g: 0, b: 0 };
        for (let i = -20; i <= 100; i++) {
            const hue = i / 80;
            // The textbook form at full saturation and value: each channel is 1 - clamp(min(k, 4 - k), 0, 1).
            const channel = (n: number) => {
                const k = (n + (hue - Math.floor(hue)) * 6) % 6;
                return 1 - Math.max(0, Math.min(k, 4 - k, 1));
            };
            hueToRgb(hue, rgb);
            expect(rgb.r).toBeCloseTo(channel(5), 12);
            expect(rgb.g).toBeCloseTo(channel(3), 12);
            expect(rgb.b).toBeCloseTo(channel(1), 12);
        }
    });
});
