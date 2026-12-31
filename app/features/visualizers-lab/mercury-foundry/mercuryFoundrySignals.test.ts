import { describe, expect, it } from 'vitest';
import { describeLabReactions, LabScript } from '~/test/labReactions';
import { labTestSignals } from '~/test/labThree';
import type { MutableReactionSignals } from '~/features/visualizers/shared/reactions/rig/reactionSignals';
import { createMercuryValues, mapMercurySignals, MERCURY_ENV_BASE } from './mercuryFoundrySignals';
import { MERCURY_FRAGMENT_EMISSIVE } from './mercuryFoundryShaders';

function map(signals: Parameters<typeof labTestSignals>[0], reactions: Partial<MutableReactionSignals> = {}) {
    const { frame, reactions: scripted } = new LabScript(true);
    Object.assign(scripted, reactions);
    frame.glint = scripted.high;
    return mapMercurySignals(labTestSignals(signals), frame, createMercuryValues());
}

describeLabReactions('Mercury Foundry', {
    create() {
        const values = createMercuryValues();
        return {
            step: (signals, _dt, frame) => void mapMercurySignals(signals, frame, values),
            read: () => ({ ...values, tilt: Math.abs(values.spinX) }),
        };
    },
    moves: {
        swell: { output: 'spike', range: 1.2, direction: 1 },
        kick: { output: 'punch', range: 0.07, direction: 1 },
        high: { output: 'shiver', range: 0.022, direction: 1 },
        phase: { output: 'tilt', range: 0.7, direction: 1 },
        cue: { output: 'spinY', range: Math.PI * 2, direction: 1 },
    },
    sceneLight: ['envIntensity'],
    glints: ['sparkle'],
    wobbles: ['shiver'],
});

describe('mapMercurySignals', () => {
    it('is calm at rest', () => {
        const v = map({});
        expect(v.swell).toBe(0);
        expect(v.spike).toBe(0);
        expect(v.rippleAmp).toBe(0);
        expect(v.punch).toBe(0);
        expect(v.seam).toBe(0);
        expect(v.sparkle).toBe(0);
        expect(v.lead).toBe(0);
        expect(v.envIntensity).toBe(MERCURY_ENV_BASE);
    });

    it('swells the blob, and grows and sharpens the spikes, with the bass swell', () => {
        const rest = map({});
        const loud = map({}, { swell: 1 });
        expect(loud.swell).toBeGreaterThan(rest.swell);
        expect(loud.spike).toBeGreaterThan(rest.spike);
        expect(loud.spikeSharpness).toBeGreaterThan(rest.spikeSharpness);
    });

    it('swells the equator with the core pulse, larger at the peak of a set', () => {
        const warmUp = map({}, { corePulse: 1, phaseScale: 0.5 });
        expect(warmUp.belt).toBeGreaterThan(0);
        expect(map({}, { corePulse: 1, phaseScale: 1 }).belt).toBeGreaterThan(warmUp.belt);
    });

    it('turns the spike field with the bar and the beat', () => {
        expect(map({ barPhase: 0.25 }).spinY).toBeCloseTo(Math.PI / 2);
        expect(map({ barPhase: 0.5 }).spinY).not.toBe(map({ barPhase: 0.25 }).spinY);
        expect(map({ beatPhase: 0.25 }).spinX).toBeGreaterThan(0.4);
        expect(map({ beatPhase: 0.75 }).spinX).toBeLessThan(-0.4);
    });

    it('sends a kick ripple outward and fades it, with a punch', () => {
        const fresh = map({}, { kickStrength: 1, kickAge: 0.05 });
        const later = map({}, { kickStrength: 1, kickAge: 0.5 });
        expect(fresh.rippleAmp).toBeGreaterThan(later.rippleAmp);
        expect(later.rippleFront).toBeGreaterThan(fresh.rippleFront);
        expect(fresh.punch).toBeGreaterThan(0);
        expect(fresh.punch).toBeGreaterThan(later.punch);
    });

    it('lights the seams with the snare, the glints with the highs and the band with the lead', () => {
        expect(map({ snareStrength: 0.8 }).seam).toBe(0.8);
        expect(map({}, { high: 0.6 }).sparkle).toBe(0.6);
        const lead = map({ lead: 0.7, leadHue: 0.3 });
        expect(lead.lead).toBe(0.7);
        expect(lead.leadHue).toBe(0.3);
    });

    it('orbits the camera slowly with time', () => {
        const start = map({ time: 0 }).orbit;
        expect(map({ time: 10 }).orbit).toBeGreaterThan(start);
        expect(map({ time: 10 }).orbit - start).toBeLessThan(1);
    });

    it('neither shivers nor spins for a shape change under reduced motion', () => {
        const script = new LabScript(true);
        script.drive('high');
        script.transition();
        script.reactions.shape.transitionAge = 1;
        const moving = { ...mapMercurySignals(script.signals, script.frame, createMercuryValues()) };
        script.frame.reducedMotion = true;
        const held = mapMercurySignals(script.signals, script.frame, createMercuryValues());
        expect(moving.shiver).toBeGreaterThan(0);
        expect(moving.spinY).toBeGreaterThan(1);
        expect(held.shiver).toBe(0);
        expect(held.spinY).toBe(0);
    });

    it('writes into the object it is given', () => {
        const out = createMercuryValues();
        expect(mapMercurySignals(labTestSignals(), new LabScript(true).frame, out)).toBe(out);
    });
});

describe('the light kicks, snares and hats can add', () => {
    // A tenth of full luminance: the change WCAG starts to count as a flash.
    const FLASH_THRESHOLD = 0.1;
    // The number the pattern captures from the shader, so a retune there is what gets checked.
    const shaderNumber = (pattern: RegExp) => {
        const match = pattern.exec(MERCURY_FRAGMENT_EMISSIVE);
        expect(match, String(pattern)).not.toBeNull();
        return Number(match![1]);
    };

    it('stays under a flash, averaged over the blob, at full snare and hats', () => {
        const loud = map({ snareStrength: 1, snareAge: 0 }, { kickStrength: 1, kickAge: 0, high: 1 });
        // Each family of seams covers about as much of the sphere as its half width in cells.
        const seamCover = 2 * shaderNumber(/smoothstep\(0\.0, ([\d.]+), lat\)/);
        const seams = shaderNumber(/seam \* uSeam \* ([\d.]+)/) * loud.seam * seamCover;
        // Glints show on the cells past the step, weighted by (1 - cos)^n, which averages 2 / ((n + 1)(n + 2)) over the
        // disk a sphere shows.
        const lit = 1 - shaderNumber(/step\(([\d.]+), cell\)/);
        const n = shaderNumber(/normalize\(vViewPosition\)\)\), ([\d.]+)\)/);
        const glints = shaderNumber(/uSparkle \* ([\d.]+)/) * loud.sparkle * lit * (2 / ((n + 1) * (n + 2)));

        expect(seams + glints).toBeGreaterThan(0);
        expect(seams + glints).toBeLessThanOrEqual(FLASH_THRESHOLD);
        // The kick only moves the surface: it lights nothing, and the scene's brightness stays where it was.
        expect(loud.envIntensity).toBe(MERCURY_ENV_BASE);
    });
});
