import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BACKING_OFFSET, DEPTH_MAX } from './pinWallConfig';
import { PinWall } from './pinWallScene';
import { createBackingMaterial, createPinWallCore, pinWallCoreConfig, stepCore } from './pinWallBacking';

const DT = 1 / 60;

describe('stepCore', () => {
    const settle = (intensity: number, push = 0, swellScale = 1) => {
        const core = createPinWallCore();
        for (let i = 0; i < 120; i++) stepCore(core, intensity, 0, push, DT, swellScale);
        return core;
    };

    it('is dark in a calm part and heats and spreads outward with the intensity', () => {
        expect(settle(0, 1).glow).toBe(0);
        const half = settle(0.5);
        const peak = settle(1);
        expect(half.glow).toBeGreaterThan(0.2);
        expect(peak.glow).toBeGreaterThan(half.glow);
        expect(peak.spread).toBeGreaterThan(half.spread);
        expect(settle(0).spread).toBeCloseTo(pinWallCoreConfig.spreadCalm, 6);
    });

    it('swells with a bass hit, less under reduced motion, and never past 1', () => {
        const swell = (scale: number) => {
            const core = settle(1, 0, scale);
            const before = core.glow;
            for (let i = 0; i < 6; i++) stepCore(core, 1, 0, 1, DT, scale);
            return core.glow - before;
        };
        expect(swell(1)).toBeGreaterThan(0.15);
        expect(swell(0.35)).toBeCloseTo(swell(1) * 0.35, 6);
        const core = settle(1);
        for (let i = 0; i < 30; i++) stepCore(core, 1, 1, 1, DT);
        expect(core.glow).toBeLessThanOrEqual(1);
    });

    it('starts at most three swells in any second, however fast the hits come', () => {
        const core = settle(1);
        const starts: number[] = [];
        for (let k = 0; k < 600; k++) {
            // Hits eight times a second.
            stepCore(core, 1, 0, (k * DT * 8) % 1 < 0.4 ? 1 : 0, DT);
            if (core.age === 0) starts.push(k);
        }
        expect(starts.length).toBeGreaterThan(15);
        for (const from of starts)
            expect(starts.filter((k) => k >= from && k < from + 60).length).toBeLessThanOrEqual(3);
    });

    it('holds still for a frame without time', () => {
        const core = settle(1, 1);
        const before = { ...core };
        stepCore(core, 1, 0, 0, NaN);
        expect(core.swell).toBe(before.swell);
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
