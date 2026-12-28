import { describe, expect, it } from 'vitest';
import { labTestSignals } from '~/test/labThree';
import { createMercuryValues, mapMercurySignals, MERCURY_ENV_BASE } from './mercuryFoundrySignals';
import { MERCURY_FRAGMENT_EMISSIVE } from './mercuryFoundryShaders';

function map(values: Parameters<typeof labTestSignals>[0]) {
    return mapMercurySignals(labTestSignals(values), createMercuryValues());
}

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

    it('swells the blob with sub and bass', () => {
        expect(map({ sub: 1 }).swell).toBeGreaterThan(0);
        expect(map({ bass: 1 }).swell).toBeGreaterThan(0);
    });

    it('grows and sharpens the spikes with bass, and lengthens them with sub', () => {
        const rest = map({});
        expect(map({ bass: 1 }).spike).toBeGreaterThan(rest.spike);
        expect(map({ bass: 1 }).spikeSharpness).toBeGreaterThan(rest.spikeSharpness);
        expect(map({ sub: 1 }).spike).toBeGreaterThan(rest.spike);
    });

    it('turns the spike field with the bar and the beat', () => {
        expect(map({ barPhase: 0.25 }).spinY).toBeCloseTo(Math.PI / 2);
        expect(map({ barPhase: 0.5 }).spinY).not.toBe(map({ barPhase: 0.25 }).spinY);
        expect(map({ beatPhase: 0.25 }).spinX).toBeGreaterThan(0.4);
        expect(map({ beatPhase: 0.75 }).spinX).toBeLessThan(-0.4);
    });

    it('sends a kick ripple outward and fades it, with a punch', () => {
        const fresh = map({ kickStrength: 1, kickAge: 0.05 });
        const later = map({ kickStrength: 1, kickAge: 0.5 });
        expect(fresh.rippleAmp).toBeGreaterThan(later.rippleAmp);
        expect(later.rippleFront).toBeGreaterThan(fresh.rippleFront);
        expect(fresh.punch).toBeGreaterThan(0);
        expect(fresh.punch).toBeGreaterThan(later.punch);
    });

    it('shows no ripple for a kick that never happened', () => {
        expect(map({ kickStrength: 0, kickAge: 1e3 }).rippleAmp).toBe(0);
        expect(map({ kickStrength: 1, kickAge: -5 }).rippleFront).toBe(0);
    });

    it('lights the seams with the snare, the glints with hats and the band with the lead', () => {
        expect(map({ snareStrength: 0.8 }).seam).toBe(0.8);
        expect(map({ hats: 0.6 }).sparkle).toBe(0.6);
        const lead = map({ lead: 0.7, leadHue: 0.3 });
        expect(lead.lead).toBe(0.7);
        expect(lead.leadHue).toBe(0.3);
    });

    it('moves scene-wide brightness only with flash', () => {
        const busy = map({ sub: 1, bass: 1, kickStrength: 1, kickAge: 0, snareStrength: 1, hats: 1, lead: 1 });
        expect(busy.envIntensity).toBe(MERCURY_ENV_BASE);
        expect(map({ flash: 1 }).envIntensity).toBeGreaterThan(MERCURY_ENV_BASE);
    });

    it('orbits the camera slowly with time', () => {
        const start = map({ time: 0 }).orbit;
        expect(map({ time: 10 }).orbit).toBeGreaterThan(start);
        expect(map({ time: 10 }).orbit - start).toBeLessThan(1);
    });

    it('writes into the object it is given', () => {
        const out = createMercuryValues();
        expect(mapMercurySignals(labTestSignals({ bass: 1 }), out)).toBe(out);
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
        const loud = map({ kickStrength: 1, kickAge: 0, snareStrength: 1, snareAge: 0, hats: 1 });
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
