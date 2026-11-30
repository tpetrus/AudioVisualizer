import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { bassInkConfig } from './bassInkConfig';
import { bassInkSceneConfig } from './bassInkSceneConfig';
import type { PalettePair } from './bassInkTypes';
import { DUST_SPARK_GROUPS, DustField } from './dustField';
import { dustTwinkle } from '../meshes/dustShaders';

const config = bassInkSceneConfig.dust;
const palette: PalettePair = { core: new Float32Array([1, 0.5, 0]), edge: new Float32Array([0.2, 0.4, 0.8]) };

function uniformsOf(field: DustField): Record<string, THREE.IUniform> {
    return (field.object.material as THREE.ShaderMaterial).uniforms;
}

describe('DustField', () => {
    it('has the requested count and every point inside the shell', () => {
        const field = new DustField(500, 3, 64);
        const positions = field.object.geometry.getAttribute('position');
        expect(field.pointCount).toBe(500);
        expect(positions.count).toBe(500);
        for (let i = 0; i < positions.count; i++) {
            const r = Math.hypot(positions.getX(i), positions.getY(i), positions.getZ(i));
            expect(r).toBeGreaterThanOrEqual(config.innerRadius - 1e-3);
            expect(r).toBeLessThanOrEqual(config.outerRadius + 1e-3);
        }
        expect(field.object.frustumCulled).toBe(false);
        field.dispose();
    });

    it('is deterministic for a seed and differs between seeds', () => {
        const a = new DustField(50, 1, 64).object.geometry.getAttribute('position').array;
        const b = new DustField(50, 1, 64).object.geometry.getAttribute('position').array;
        const c = new DustField(50, 2, 64).object.geometry.getAttribute('position').array;
        expect(Array.from(a)).toEqual(Array.from(b));
        expect(Array.from(a)).not.toEqual(Array.from(c));
    });

    it('sets the point scale from the viewport', () => {
        const field = new DustField(10, 1, 64);
        field.setViewport(900, 60);
        expect(uniformsOf(field).uPointScale.value).toBeCloseTo(900 / (2 * Math.tan(Math.PI / 6)), 6);
    });

    it('advances the twinkle phase faster with a higher high band and never backward', () => {
        const calm = new DustField(10, 1, 64);
        const loud = new DustField(10, 1, 64);
        calm.update(0, 0, palette);
        loud.update(0, 1, palette);
        calm.update(1, 0, palette);
        loud.update(1, 1, palette);
        const calmPhase = calm.phaseCycles;
        const loudPhase = loud.phaseCycles;
        expect(calmPhase).toBeCloseTo(config.twinkleSpeed, 9);
        expect(loudPhase).toBeCloseTo(config.twinkleSpeed * (1 + config.highGain), 9);
        // Values past 1 count as 1.
        const over = new DustField(10, 1, 64);
        over.update(0, 5, palette);
        over.update(1, 5, palette);
        expect(over.phaseCycles).toBeCloseTo(loudPhase, 9);

        let last = calmPhase;
        for (const [t, high] of [
            [0.5, 1],
            [2, 0],
            [3, 1],
            [3.5, 0.3],
        ]) {
            calm.update(t, high, palette);
            const phase = calm.phaseCycles;
            expect(phase).toBeGreaterThanOrEqual(last);
            last = phase;
        }
    });

    it('carries the phase and the clock from the field it replaces, so the twinkle continues without a jump', () => {
        const old = new DustField(10, 1, 64);
        old.update(0, 0.5, palette);
        old.update(2.3, 0.5, palette);
        const next = new DustField(20, 1, 64);
        next.carryFrom(old);

        expect(old.phaseCycles).toBeGreaterThan(0);
        expect(next.phaseCycles).toBe(old.phaseCycles);
        expect(uniformsOf(next).uPhase.value).toBe(old.phaseCycles % 1);

        // The next update advances by the time since the old field's last update, exactly as the old one would.
        old.update(2.4, 0.5, palette);
        next.update(2.4, 0.5, palette);
        expect(next.phaseCycles).toBeCloseTo(old.phaseCycles, 12);
    });

    it('hands the shader the phase wrapped to whole cycles', () => {
        const field = new DustField(10, 1, 64);
        field.update(0, 1, palette);
        field.update(1, 1, palette);
        expect(field.phaseCycles).toBeGreaterThan(1);
        expect(uniformsOf(field).uPhase.value).toBeCloseTo(field.phaseCycles % 1, 9);
        expect(uniformsOf(field).uPhase.value).toBeLessThan(1);
    });

    it('reads a NaN high band or clock as no advance in speed and keeps the phase finite', () => {
        const field = new DustField(10, 1, 64);
        field.update(0, 0, palette);
        field.update(1, Number.NaN, palette);
        expect(field.phaseCycles).toBeCloseTo(config.twinkleSpeed, 9);
        field.update(Number.NaN, 0, palette);
        field.update(2, 0, palette);
        expect(Number.isFinite(field.phaseCycles)).toBe(true);
        expect(Number.isFinite(uniformsOf(field).uPhase.value as number)).toBe(true);
    });

    it('turns slowly and follows the palette edge mixed toward white', () => {
        const field = new DustField(10, 1, 64);
        field.update(10, 0, palette);
        expect(field.object.rotation.y).toBeCloseTo(10 * config.driftSpeed, 9);
        const color = uniformsOf(field).uColor.value as Float32Array;
        for (let k = 0; k < 3; k++) {
            const expected = palette.edge[k] + (1 - palette.edge[k]) * config.whiteMix;
            expect(color[k]).toBeCloseTo(expected, 6);
        }
    });

    it('keeps the same uniform objects and arrays across updates', () => {
        const field = new DustField(10, 1, 64);
        const uniforms = uniformsOf(field);
        const before = Object.values(uniforms).map((u) => u.value);
        const slots = Object.values(uniforms);
        for (let i = 0; i < 20; i++) {
            field.update(i * 0.016, 0.5, palette);
        }
        expect(uniformsOf(field)).toBe(uniforms);
        expect(Object.values(uniformsOf(field))).toEqual(slots);
        expect(uniforms.uColor.value).toBe(before[Object.keys(uniforms).indexOf('uColor')]);
    });

    it('keeps the mean twinkle over the real points at 1 on every phase', () => {
        // The shader multiplies each point by its own factor around 1, so the total light only stays constant if the
        // average over the field is 1 at every phase. Check it on the points the field really builds, not random draws.
        for (const count of [800, 6400]) {
            for (const seed of [1, 2, 3]) {
                const rand = new DustField(count, seed, 64).object.geometry.getAttribute('aRand').array;
                for (const phase of [0, 0.25, 0.5, 0.8]) {
                    let sum = 0;
                    for (let i = 0; i < rand.length; i++) sum += dustTwinkle(rand[i], phase, config.twinkleDepth);
                    expect(Math.abs(sum / rand.length - 1)).toBeLessThanOrEqual(0.015);
                }
            }
        }
    });

    describe('the focused sparks', () => {
        const sparks = (hats: number, high = 0, mid = 0, lead = 0) => new Float32Array([hats, high, mid, lead]);

        it('spreads the points over the four groups', () => {
            const group = new DustField(4000, 1, 64).object.geometry.getAttribute('aGroup').array;
            const counts = new Array<number>(DUST_SPARK_GROUPS).fill(0);
            for (const g of group) counts[g]++;
            for (const count of counts) expect(count).toBeGreaterThan(900);
        });

        it('has as many groups as the shaders have vec4 lanes', () => {
            // uSpark and uSparkPhase are vec4 and the shader picks one of four lanes: a fifth group would get no spark.
            expect(DUST_SPARK_GROUPS).toBe(4);
        });

        it('keeps the whole field at its mean light with one group fully sparked, on the real points', () => {
            // A busy hat line must never read as a flash: the sparked group swings around the same mean. The scene's
            // seed, at the smallest field it builds (8000 points at most on a software renderer, 8% of them dust).
            for (const seed of [bassInkConfig.director.formationSeed, 1, 2]) {
                const geometry = new DustField(640, seed, 64).object.geometry;
                const rand = geometry.getAttribute('aRand').array;
                const group = geometry.getAttribute('aGroup').array;
                for (const phase of [0, 0.3, 0.7]) {
                    let sum = 0;
                    for (let i = 0; i < rand.length; i++) {
                        const spark = group[i] === 0 ? 1 : 0;
                        sum += dustTwinkle(rand[i], phase, config.twinkleDepth, spark, spark * 0.4, config.sparkDepth);
                    }
                    expect(Math.abs(sum / rand.length - 1)).toBeLessThanOrEqual(0.025);
                }
            }
        });

        it('follows each layer up fast and down slowly, and runs its phase only while it is busy', () => {
            const field = new DustField(10, 1, 64);
            const phases = uniformsOf(field).uSparkPhase.value as Float32Array;
            field.update(0, 0, palette, sparks(1));
            for (let t = 1; t <= 6; t++) field.update(t * 0.016, 0, palette, sparks(1));
            expect(field.sparkLevels[0]).toBeGreaterThan(0.9);
            expect(field.sparkLevels[1]).toBe(0);
            expect(phases[0]).toBeGreaterThan(0);
            expect(phases[1]).toBe(0);
            // After a hit, the level falls with the release, much slower than it rose.
            const peak = field.sparkLevels[0];
            field.update(0.016 * 12, 0, palette, sparks(0));
            expect(field.sparkLevels[0]).toBeGreaterThan(0.5 * peak);
            for (let t = 13; t < 200; t++) field.update(t * 0.016, 0, palette);
            expect(field.sparkLevels[0]).toBe(0);
            expect(uniformsOf(field).uSpark.value).toBe(field.sparkLevels);
        });

        it('reads bad levels as 0 and caps a long frame', () => {
            const field = new DustField(10, 1, 64);
            field.update(0, 0, palette, sparks(Number.NaN, 5, -1, Number.POSITIVE_INFINITY));
            field.update(10, 0, palette, sparks(Number.NaN, 5, -1, Number.POSITIVE_INFINITY));
            // The 10 s frame counts as 0.1 s: the level rises as far as 0.1 s takes it, not all the way.
            const rise = 1 - Math.exp(-0.1 / config.sparkAttackSeconds);
            expect(Array.from(field.sparkLevels)).toEqual([0, expect.closeTo(rise, 5), 0, 0]);
            const phases = uniformsOf(field).uSparkPhase.value as Float32Array;
            expect(phases[1]).toBeCloseTo((0.1 * config.sparkSpeed * field.sparkLevels[1]) % 1, 5);
        });

        it('carries the sparks to the field it replaces', () => {
            const old = new DustField(10, 1, 64);
            old.update(0, 0, palette, sparks(1, 0.5));
            old.update(0.05, 0, palette, sparks(1, 0.5));
            const next = new DustField(20, 1, 64);
            next.carryFrom(old);
            expect(Array.from(next.sparkLevels)).toEqual(Array.from(old.sparkLevels));
            expect(Array.from(uniformsOf(next).uSparkPhase.value as Float32Array)).toEqual(
                Array.from(uniformsOf(old).uSparkPhase.value as Float32Array),
            );
        });
    });

    it('disposes the geometry and the material', () => {
        const field = new DustField(10, 1, 64);
        const geometry = vi.spyOn(field.object.geometry, 'dispose');
        const material = vi.spyOn(field.object.material as THREE.Material, 'dispose');
        field.dispose();
        expect(geometry).toHaveBeenCalledTimes(1);
        expect(material).toHaveBeenCalledTimes(1);
    });
});
