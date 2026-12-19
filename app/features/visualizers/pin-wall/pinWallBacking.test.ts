import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BACKING_OFFSET, DEPTH_MAX } from './pinWallConfig';
import { PinWall } from './pinWallScene';
import { createBackingMaterial, createPinWallCore, pinWallCoreConfig, stepCore } from './pinWallBacking';

describe('stepCore', () => {
    const at = (intensity: number, swell = 0, momentSwell = 0) => {
        const core = createPinWallCore();
        stepCore(core, intensity, momentSwell, swell);
        return core;
    };

    it('is dark in a calm part and heats and spreads outward with the intensity', () => {
        expect(at(0, 1).glow).toBe(0);
        const half = at(0.5);
        const peak = at(1);
        expect(half.glow).toBeGreaterThan(0.2);
        expect(peak.glow).toBeGreaterThan(half.glow);
        expect(peak.spread).toBeGreaterThan(half.spread);
        expect(at(0).spread).toBeCloseTo(pinWallCoreConfig.spreadCalm, 6);
    });

    it('swells with the light of a bass hit and never past 1', () => {
        expect(at(1, 1).glow - at(1).glow).toBeCloseTo(pinWallCoreConfig.swellShare, 6);
        expect(at(1, 1).spread).toBeGreaterThan(at(1).spread);
        expect(at(1, 1, 1).glow).toBeLessThanOrEqual(1);
    });
});

describe('createBackingMaterial', () => {
    it('patches its markings and glow into the standard shader and shares its uniforms with it', () => {
        const { material, uniforms } = createBackingMaterial();
        const shader = {
            uniforms: {} as Record<string, unknown>,
            vertexShader: THREE.ShaderLib.standard.vertexShader,
            fragmentShader: THREE.ShaderLib.standard.fragmentShader,
        };
        material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as never);
        expect(shader.vertexShader).toContain('vPlate = position;');
        expect(shader.fragmentShader).toContain('diffuseColor.rgb *= panelTone');
        expect(shader.fragmentShader).toContain('totalEmissiveRadiance += coreColor');
        expect(shader.uniforms.uGlow).toBe(uniforms.uGlow);
        expect(material.customProgramCacheKey()).toBe('pin-wall-backing');
        material.dispose();
    });

    it('keeps its sockets fitted to the pins through a relayout and a Depth change', () => {
        const settings = { depth: DEPTH_MAX, relief: 1, stiffness: 600 };
        const wall = new PinWall({ tier: 'low', aspect: 16 / 9, settings, reducedMotion: false });
        const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '', fragmentShader: '' };
        const material = wall.backing.material as THREE.MeshStandardMaterial;
        material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as never);
        const check = () => {
            const { layout } = wall;
            expect(shader.uniforms.uPitch.value).toBe(layout.pitch);
            expect((shader.uniforms.uExtent.value as THREE.Vector2).x).toBe(layout.extent.halfWidth);
            expect((shader.uniforms.uExtent.value as THREE.Vector2).y).toBe(layout.extent.halfHeight);
            // The shader's lookup, at the point where each pin crosses its plate: back to that pin's lattice point.
            const n = new THREE.Vector3();
            const at = new THREE.Vector3();
            for (let i = 0; i < layout.count; i += 13) {
                n.fromArray(layout.normal, i * 3);
                at.fromArray(layout.base, i * 3).addScaledVector(n, -BACKING_OFFSET * n.z);
                const x = (at.x + n.x * BACKING_OFFSET * n.z) / layout.pitch;
                const y = (at.y + n.y * BACKING_OFFSET * n.z) / layout.pitch;
                expect(x).toBeCloseTo(Math.round(x), 3);
                expect(y).toBeCloseTo(Math.round(y), 3);
            }
        };
        check();
        wall.relayout(9 / 16, 'full');
        check();
        wall.relayout(21 / 9, 'low');
        check();
        wall.dispose();
    });
});
