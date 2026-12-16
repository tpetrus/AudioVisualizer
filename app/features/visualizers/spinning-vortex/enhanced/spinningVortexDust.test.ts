import { describe, expect, it, vi } from 'vitest';
import { AdditiveBlending, Points, ShaderMaterial, Vector2, type IUniform } from 'three';
import { CLEARANCE_RADIUS, RIB_SPACING } from '../spinningVortexConfig';
import {
    DUST_DEPTH,
    DUST_MAX_BRIGHTNESS,
    DUST_REFERENCE_HEIGHT,
    DUST_REDUCED_MOTION_SPEED,
    SpinningVortexDust,
} from './spinningVortexDust';

function makeUniforms() {
    return {
        uTan: { value: new Vector2(1.4, 0.7) },
        uRibTravel: { value: 0 },
        uTimePhase: { value: 0 },
        uIntensity: { value: 0 },
        uSway: { value: new Vector2() },
    } satisfies Record<string, IUniform>;
}

function create(maxCount = 100, reducedMotion = false, uniforms = makeUniforms()) {
    const dust = new SpinningVortexDust({ maxCount, reducedMotion, uniforms });
    const points = dust.scene.children[0] as Points;
    return { dust, points, uniforms, material: points.material as ShaderMaterial };
}

describe('SpinningVortexDust', () => {
    it('allocates once at maxCount with matching attribute sizes', () => {
        const { dust, points } = create(100);
        expect(dust.count).toBe(100);
        expect(points.geometry.getAttribute('position').count).toBe(100);
        expect(points.geometry.getAttribute('aMote').array.length).toBe(300);
        expect(points.geometry.getAttribute('aLook').array.length).toBe(200);
    });

    it('clamps setCount through the draw range and never replaces the arrays', () => {
        const { dust, points } = create(100);
        const arrays = ['position', 'aMote', 'aLook'].map((n) => points.geometry.getAttribute(n).array);
        dust.setCount(-5);
        expect(dust.count).toBe(0);
        expect(points.geometry.drawRange.count).toBe(0);
        dust.setCount(500);
        expect(dust.count).toBe(100);
        dust.setCount(40.9);
        expect(dust.count).toBe(40);
        expect(points.geometry.drawRange).toEqual({ start: 0, count: 40 });
        dust.setCount(Number.NaN);
        expect(dust.count).toBe(0);
        ['position', 'aMote', 'aLook'].forEach((n, i) => {
            expect(points.geometry.getAttribute(n).array).toBe(arrays[i]);
        });
    });

    it('keeps every mote inside the clearance tube with a margin', () => {
        const { points } = create(1200);
        const mote = points.geometry.getAttribute('aMote').array;
        for (let i = 0; i < 1200; i++) {
            expect(mote[i * 3 + 1]).toBeLessThanOrEqual(CLEARANCE_RADIUS * 0.85);
            expect(mote[i * 3 + 1]).toBeGreaterThan(0);
            expect(mote[i * 3 + 2]).toBeGreaterThanOrEqual(0);
            expect(mote[i * 3 + 2]).toBeLessThan(DUST_DEPTH);
        }
    });

    it('shows the same motes just before and just after the travel wraps', () => {
        // The vertex shader places a mote at depth mod(aMote.z - uRibTravel, DUST_DEPTH) and takes everything else from
        // its attributes. uRibTravel wraps from RIB_SPACING back to 0, so the field at travel RIB_SPACING must equal the
        // field at travel 0, mote for mote, or every mote would jump on each wrap.
        const { points } = create(1200);
        const mote = points.geometry.getAttribute('aMote').array;
        const look = points.geometry.getAttribute('aLook').array;
        const depthAt = (i: number, travel: number) =>
            (((mote[i * 3 + 2] - travel) % DUST_DEPTH) + DUST_DEPTH) % DUST_DEPTH;
        expect(DUST_DEPTH % RIB_SPACING).toBe(0);
        const slabs = DUST_DEPTH / RIB_SPACING;
        for (let i = 0; i < 1200; i++) {
            // After the wrap, mote i sits where the mote of the same base one slab nearer sat before it.
            const partner = i - (i % slabs) + (((i % slabs) + slabs - 1) % slabs);
            expect(depthAt(partner, 0)).toBeCloseTo(depthAt(i, RIB_SPACING), 4);
            expect([mote[partner * 3], mote[partner * 3 + 1], look[partner * 2], look[partner * 2 + 1]]).toEqual([
                mote[i * 3],
                mote[i * 3 + 1],
                look[i * 2],
                look[i * 2 + 1],
            ]);
        }
    });

    it('drifts at full speed, or slowly under reduced motion', () => {
        const normal = create(10, false);
        const reduced = create(10, true);
        expect(normal.dust.driftScale).toBe(1);
        expect(reduced.dust.driftScale).toBe(DUST_REDUCED_MOTION_SPEED);
        expect(normal.material.uniforms.uDrift.value).toBe(1);
        expect(reduced.material.uniforms.uDrift.value).toBe(0.25);
    });

    it('sizes the motes from the target height, and falls back to the reference size for a bad height', () => {
        const { dust, material } = create();
        expect(material.uniforms.uPointScale.value).toBe(1);
        dust.setTargetHeight(DUST_REFERENCE_HEIGHT / 2);
        expect(material.uniforms.uPointScale.value).toBe(0.5);
        dust.setTargetHeight(-4);
        expect(material.uniforms.uPointScale.value).toBe(0);
        dust.setTargetHeight(Number.NaN);
        expect(material.uniforms.uPointScale.value).toBe(1);
        expect(material.vertexShader).toContain('uPointScale');
    });

    it('scales mote brightness by the fade, clamped to 0..1, and 0 for a bad value', () => {
        const { dust, material } = create(10);
        expect(material.uniforms.uFade.value).toBe(1);
        dust.setFade(0.4);
        expect(material.uniforms.uFade.value).toBe(0.4);
        dust.setFade(2);
        expect(material.uniforms.uFade.value).toBe(1);
        dust.setFade(-1);
        expect(material.uniforms.uFade.value).toBe(0);
        dust.setFade(Number.NaN);
        expect(material.uniforms.uFade.value).toBe(0);
        expect(material.vertexShader).toContain('lift * uFade');
    });

    it('bounds the point size with min then max, never a clamp that tiny targets would invert', () => {
        const { material } = create(10);
        expect(material.vertexShader).toMatch(/gl_PointSize = max\(1\.0, min\(/);
        expect(material.vertexShader).not.toMatch(/gl_PointSize = clamp/);
    });

    it('shares the march uniform objects by identity', () => {
        const { uniforms, material } = create();
        for (const name of ['uTan', 'uRibTravel', 'uTimePhase', 'uIntensity', 'uSway'] as const) {
            expect(material.uniforms[name]).toBe(uniforms[name]);
        }
    });

    it('blends additively with no depth test or write', () => {
        const { material } = create();
        expect(material.blending).toBe(AdditiveBlending);
        expect(material.transparent).toBe(true);
        expect(material.depthTest).toBe(false);
        expect(material.depthWrite).toBe(false);
    });

    it('projects in the march convention and never reads a flash or beat signal', () => {
        const { material } = create();
        const source = material.vertexShader + material.fragmentShader;
        expect(material.vertexShader).toContain('rel / uTan');
        expect(source).not.toContain('projectionMatrix');
        expect(source).not.toMatch(/flash|strobe|kick|snare/i);
    });

    it('bounds brightness in the GLSL by the exported constant', () => {
        const { material } = create();
        expect(DUST_MAX_BRIGHTNESS).toBeLessThanOrEqual(0.6);
        expect(material.vertexShader).toContain(`MAX_BRIGHTNESS = ${DUST_MAX_BRIGHTNESS.toFixed(2)}`);
    });

    it('builds identical attributes in two instances', () => {
        const a = create(50).points.geometry;
        const b = create(50).points.geometry;
        expect(Array.from(a.getAttribute('aMote').array)).toEqual(Array.from(b.getAttribute('aMote').array));
        expect(Array.from(a.getAttribute('aLook').array)).toEqual(Array.from(b.getAttribute('aLook').array));
    });

    it('frees geometry and material once, even when disposed twice', () => {
        const { dust, points, material } = create();
        const geometryDispose = vi.spyOn(points.geometry, 'dispose');
        const materialDispose = vi.spyOn(material, 'dispose');
        dust.dispose();
        dust.dispose();
        expect(geometryDispose).toHaveBeenCalledTimes(1);
        expect(materialDispose).toHaveBeenCalledTimes(1);
        expect(dust.scene.children).toHaveLength(0);
    });
});
