import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { auroraCurtainConfig } from './auroraCurtainConfig';
import { AuroraTunnel } from './auroraTunnel';
import { auroraTunnelConfig as config } from './auroraTunnelConfig';
import { auroraTunnelFragmentShader, auroraTunnelVertexShader } from './auroraTunnelShaders';
import type { AuroraUniforms } from './auroraTypes';

const caps = { standard: 0.2, enhanced: 0.35 };
const rest: AuroraUniforms = {
    intensity: 0.5,
    calm: 0.5,
    vividness: 0,
    height: 0.6,
    ripple: 0.3,
    sway: 0.25,
    hueShift: 0.01,
    tintMix: 1,
    parallax: 0.4,
    drift: 0.3,
};
const palette = { core: [1, 0.2, 0.1], edge: new Float32Array([0.1, 0.3, 1]) };

function make(): {
    tunnel: AuroraTunnel;
    mesh: THREE.Mesh;
    material: THREE.ShaderMaterial;
    u: Record<string, THREE.IUniform>;
} {
    const tunnel = new AuroraTunnel(caps);
    const mesh = tunnel.object3d;
    const material = mesh.material as THREE.ShaderMaterial;
    return { tunnel, mesh, material, u: material.uniforms };
}

function saturation(c: THREE.Color): number {
    const hi = Math.max(c.r, c.g, c.b);
    return hi === 0 ? 0 : (hi - Math.min(c.r, c.g, c.b)) / hi;
}

describe('AuroraTunnel mesh', () => {
    it('is one open additive cone seen from inside, drawn behind the cloud', () => {
        const { mesh, material } = make();
        expect(mesh).toBeInstanceOf(THREE.Mesh);
        expect(mesh.renderOrder).toBe(-1);
        expect(mesh.frustumCulled).toBe(false);
        expect(material.side).toBe(THREE.BackSide);
        expect(material.transparent).toBe(true);
        expect(material.blending).toBe(THREE.AdditiveBlending);
        expect(material.depthTest).toBe(false);
        expect(material.depthWrite).toBe(false);
        expect(material.vertexShader).toBe(auroraTunnelVertexShader);
        expect(material.fragmentShader).toBe(auroraTunnelFragmentShader);
    });

    it('runs along local -Z, wide at z = 0 and narrow at z = -1, with v 0 at the camera end', () => {
        const { mesh } = make();
        const position = mesh.geometry.getAttribute('position');
        const uv = mesh.geometry.getAttribute('uv');
        let wide = 0;
        let narrow = 0;
        for (let i = 0; i < position.count; i++) {
            const radius = Math.hypot(position.getX(i), position.getY(i));
            const z = position.getZ(i);
            if (uv.getY(i) === 0) {
                expect(z).toBeCloseTo(0, 9);
                expect(radius).toBeCloseTo(config.cameraEndRadius, 6);
                wide++;
            } else if (uv.getY(i) === 1) {
                expect(z).toBeCloseTo(-1, 9);
                expect(radius).toBeCloseTo(config.inkEndRadius, 6);
                narrow++;
            }
        }
        expect(wide).toBe(config.radialSegments + 1);
        expect(narrow).toBe(config.radialSegments + 1);
        // Open: no cap triangles beyond the side wall.
        expect(mesh.geometry.getIndex()?.count).toBe(config.radialSegments * config.heightSegments * 6);
    });

    it('starts standard, enabled, at rest, with dim gray tints and the curtain uniform shape', () => {
        const { tunnel, u } = make();
        expect(tunnel.enabled).toBe(true);
        expect(tunnel.object3d.visible).toBe(true);
        for (const name of [
            'uIntensity',
            'uHeight',
            'uRipple',
            'uSway',
            'uDrift',
            'uHueShift',
            'uTintMix',
            'uParallax',
            'uAspect',
            'uLayers',
            'uRays',
            'uMaxLuma',
            'uTint0',
            'uTint1',
            'uTint2',
            'uPrevTint0',
            'uPrevTint1',
            'uPrevTint2',
        ]) {
            expect(u[name]).toBeDefined();
        }
        expect(u.uLayers.value).toBe(2);
        expect(u.uRays.value).toBe(1);
        expect(u.uMaxLuma.value).toBe(caps.standard);
        expect(u.uAspect.value).toBe(1);
        expect(u.uTintMix.value).toBe(1);
        expect(u.uIntensity.value).toBe(0);
        const tint = u.uTint0.value as THREE.Color;
        expect(tint.r).toBeCloseTo(auroraCurtainConfig.restTint, 6);
        expect(saturation(tint)).toBe(0);
    });

    it('shows and hides with setEnabled', () => {
        const { tunnel } = make();
        tunnel.setEnabled(false);
        expect(tunnel.enabled).toBe(false);
        expect(tunnel.object3d.visible).toBe(false);
        tunnel.setEnabled(true);
        expect(tunnel.enabled).toBe(true);
        expect(tunnel.object3d.visible).toBe(true);
    });

    it('scales the intensity by setFade, clamped, and treats a non-finite fade as 1', () => {
        const { tunnel, u } = make();
        const uniforms: AuroraUniforms = { ...rest, intensity: 0.8 };
        tunnel.update(uniforms);
        expect(u.uIntensity.value).toBeCloseTo(0.8, 6);
        tunnel.setFade(0.25);
        tunnel.update(uniforms);
        expect(u.uIntensity.value).toBeCloseTo(0.2, 6);
        tunnel.setFade(-1);
        tunnel.update(uniforms);
        expect(u.uIntensity.value).toBe(0);
        tunnel.setFade(Number.NaN);
        tunnel.update(uniforms);
        expect(u.uIntensity.value).toBeCloseTo(0.8, 6);
        tunnel.setFade(2);
        tunnel.update(uniforms);
        expect(u.uIntensity.value).toBeCloseTo(0.8, 6);
    });
});

describe('AuroraTunnel.setVariant', () => {
    const cases: [Parameters<AuroraTunnel['setVariant']>[0], number, number, number, number][] = [
        ['software', 0, 1, 0, caps.standard],
        ['software', 5, 1, 0, caps.standard],
        ['standard', 3, 2, 1, caps.standard],
        ['rich', 0, 4, 1, caps.enhanced],
        ['rich', 1, 3, 1, caps.enhanced],
        ['rich', 2, 2, 1, caps.enhanced],
        ['rich', 5, 2, 1, caps.enhanced],
        ['rich', NaN, 4, 1, caps.enhanced],
    ];
    it.each(cases)('%s level %s gives %s layers, rays %s, cap %s', (variant, level, layers, rays, luma) => {
        const { tunnel, u } = make();
        tunnel.setVariant(variant, level);
        expect(u.uLayers.value).toBe(layers);
        expect(u.uRays.value).toBe(rays);
        expect(u.uMaxLuma.value).toBe(luma);
    });

    it('defaults the level to 0 and never asks for a recompile', () => {
        const { tunnel, material, u } = make();
        const version = material.version;
        tunnel.setVariant('rich');
        expect(u.uLayers.value).toBe(4);
        tunnel.setVariant('rich', 1);
        tunnel.setVariant('rich', 1);
        expect(material.version).toBe(version);
    });
});

describe('AuroraTunnel.update', () => {
    it('adds the warp phase to the drift, wrapped, and passes the clamped warp level (contract C8)', () => {
        const { tunnel, u } = make();
        expect(u.uWarp.value).toBe(0);
        tunnel.setWarp(0.6, 0.9);
        tunnel.update(rest);
        expect(u.uWarp.value).toBe(0.6);
        expect(u.uDrift.value).toBeCloseTo(0.2, 10);
        tunnel.setWarp(4, Number.NaN);
        tunnel.update(rest);
        expect(u.uWarp.value).toBe(1);
        expect(u.uDrift.value).toBe(0.3);
        tunnel.setWarp(Number.NaN, 0);
        expect(u.uWarp.value).toBe(0);
        tunnel.setWarp(-1, 0);
        expect(u.uWarp.value).toBe(0);
    });

    it('copies every field into its uniform and leaves the parallax at 0', () => {
        const { tunnel, u } = make();
        tunnel.update(rest);
        expect(u.uIntensity.value).toBe(0.5);
        expect(u.uHeight.value).toBe(0.6);
        expect(u.uRipple.value).toBe(0.3);
        expect(u.uSway.value).toBe(0.25);
        expect(u.uHueShift.value).toBe(0.01);
        expect(u.uTintMix.value).toBe(1);
        expect(u.uDrift.value).toBe(0.3);
        expect(u.uParallax.value).toBe(0);
    });

    it('replaces non-finite values with safe ones', () => {
        const { tunnel, u } = make();
        tunnel.update({
            intensity: NaN,
            calm: NaN,
            vividness: Infinity,
            height: Infinity,
            ripple: NaN,
            sway: -Infinity,
            drift: NaN,
            hueShift: NaN,
            tintMix: NaN,
            parallax: NaN,
        });
        for (const name of ['uIntensity', 'uHeight', 'uRipple', 'uSway', 'uDrift', 'uHueShift', 'uParallax']) {
            expect(u[name].value).toBe(0);
        }
        expect(u.uTintMix.value).toBe(1);
    });
});

describe('AuroraTunnel.setTints', () => {
    it('copies in place, keeping the Color objects, and desaturates', () => {
        const { tunnel, u } = make();
        const before = [u.uTint0.value, u.uTint1.value, u.uTint2.value];
        tunnel.setTints(palette);
        tunnel.update(rest);
        before.forEach((c, i) => expect(c).toBe([u.uTint0.value, u.uTint1.value, u.uTint2.value][i]));
        const core = u.uTint0.value as THREE.Color;
        const edge = u.uTint2.value as THREE.Color;
        const middle = u.uTint1.value as THREE.Color;
        expect(saturation(core)).toBeLessThan(saturation(new THREE.Color().setRGB(1, 0.2, 0.1)));
        expect(saturation(core)).toBeGreaterThan(0);
        expect(middle.r).toBeCloseTo((core.r + edge.r) / 2, 6);
        expect(middle.b).toBeCloseTo((core.b + edge.b) / 2, 6);
    });

    it('desaturates less as the vividness rises, clamps it, and reads NaN as 0', () => {
        const shown = (vividness: number) => {
            const { tunnel, u } = make();
            tunnel.setTints(palette);
            tunnel.update({ ...rest, vividness });
            return u.uTint0.value as THREE.Color;
        };
        const flat = saturation(shown(0));
        const vivid = saturation(shown(1));
        expect(vivid).toBeGreaterThan(flat);
        expect(saturation(shown(0.5))).toBeGreaterThan(flat);
        expect(saturation(shown(0.5))).toBeLessThan(vivid);
        expect(saturation(shown(5))).toBeCloseTo(vivid, 9);
        expect(saturation(shown(Number.NaN))).toBeCloseTo(flat, 9);
        const keep = 1 - auroraCurtainConfig.desaturation * (1 - auroraCurtainConfig.vividBoost);
        const luma = 0.2126 * 1 + 0.7152 * 0.2 + 0.0722 * 0.1;
        expect(shown(1).r).toBeCloseTo(luma + (1 - luma) * keep, 6);
    });

    it('creates no new colors on update', () => {
        const { tunnel } = make();
        tunnel.setTints(palette);
        const spy = vi.spyOn(THREE.Color.prototype, 'clone');
        for (let i = 0; i < 5; i++) tunnel.update({ ...rest, vividness: i / 4 });
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
    });

    it('treats bad channels as 0 and keeps luminance', () => {
        const { tunnel, u } = make();
        tunnel.setTints({ core: [0.5, 0.5, 0.5], edge: [NaN, -1, Infinity] });
        tunnel.update(rest);
        expect((u.uTint0.value as THREE.Color).g).toBeCloseTo(0.5, 6);
        const edge = u.uTint2.value as THREE.Color;
        expect([edge.r, edge.g, edge.b]).toEqual([0, 0, 0]);
    });

    it('snapshots the shown tints as the previous ones when tintMix drops, and only then', () => {
        const { tunnel, u } = make();
        const previous = u.uPrevTint0.value as THREE.Color;
        tunnel.setTints(palette);
        tunnel.update(rest);
        expect(previous.r).toBeCloseTo(auroraCurtainConfig.restTint, 6);
        tunnel.update({ ...rest, tintMix: 0 });
        expect(previous.r).toBeCloseTo((u.uTint0.value as THREE.Color).r, 6);
        tunnel.setTints({ core: [0, 1, 0], edge: [0, 0, 1] });
        tunnel.update({ ...rest, tintMix: 0.5 });
        expect(previous.r).not.toBeCloseTo((u.uTint0.value as THREE.Color).r, 3);
        tunnel.update({ ...rest, tintMix: 0.5 });
        expect(previous.r).toBeGreaterThan(0.1);
    });

    it('starts a change in the middle of a fade from the blended color', () => {
        const { tunnel, u } = make();
        const previous = u.uPrevTint0.value as THREE.Color;
        tunnel.setTints(palette);
        tunnel.update(rest);
        const first = (u.uTint0.value as THREE.Color).clone();
        tunnel.setTints({ core: [0, 1, 0], edge: [0, 0, 1] });
        tunnel.update({ ...rest, tintMix: 0 });
        const second = (u.uTint0.value as THREE.Color).clone();
        tunnel.update({ ...rest, tintMix: 0.4 });
        tunnel.setTints({ core: [1, 1, 1], edge: [1, 1, 1] });
        tunnel.update({ ...rest, tintMix: 0.1 });
        expect(previous.r).toBeCloseTo(first.r * 0.6 + second.r * 0.4, 6);
        expect(previous.g).toBeCloseTo(first.g * 0.6 + second.g * 0.4, 6);
    });
});

describe('AuroraTunnel.setAspect and dispose', () => {
    it('stores a good aspect and ignores bad ones', () => {
        const { tunnel, u } = make();
        tunnel.setAspect(1.78);
        expect(u.uAspect.value).toBe(1.78);
        for (const bad of [NaN, Infinity, 0, -2]) {
            tunnel.setAspect(bad);
            expect(u.uAspect.value).toBe(1.78);
        }
    });

    it('frees the geometry and the material once', () => {
        const { tunnel, mesh, material } = make();
        const geometrySpy = vi.spyOn(mesh.geometry, 'dispose');
        const materialSpy = vi.spyOn(material, 'dispose');
        tunnel.dispose();
        tunnel.dispose();
        expect(geometrySpy).toHaveBeenCalledTimes(1);
        expect(materialSpy).toHaveBeenCalledTimes(1);
    });
});

describe('auroraTunnelConfig', () => {
    it('keeps the lane counts, speed multipliers and segment counts whole and the geometry sane', () => {
        for (const lanes of config.lanes) expect(Number.isInteger(lanes)).toBe(true);
        expect(Number.isInteger(config.speedMin)).toBe(true);
        expect(Number.isInteger(config.speedMax)).toBe(true);
        expect(config.speedMin).toBeGreaterThanOrEqual(1);
        expect(config.speedMax).toBeGreaterThanOrEqual(config.speedMin);
        expect(Number.isInteger(config.repeatMax)).toBe(true);
        expect(Number.isInteger(config.radialSegments)).toBe(true);
        expect(Number.isInteger(config.heightSegments)).toBe(true);
        expect(config.cameraEndRadius).toBeGreaterThan(config.inkEndRadius);
        expect(config.inkEndRadius).toBeGreaterThan(0);
        expect(config.startDistance).toBeGreaterThan(0.5);
        expect(config.endShare).toBeGreaterThan(0);
        expect(config.endShare).toBeLessThan(1);
        expect(config.cameraFadeLength + config.inkFadeLength).toBeLessThan(1);
        expect(config.switchFadeSeconds).toBeCloseTo(0.4, 6);
    });
});
