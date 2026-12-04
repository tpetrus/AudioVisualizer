import * as THREE from 'three';
import { auroraCurtainConfig, layerRow } from './auroraCurtainConfig';
import { auroraFragmentShader, auroraVertexShader } from './auroraShaders';
import type { AuroraCaps, AuroraCurtainApi, AuroraUniforms, AuroraVariant } from './auroraTypes';

// A value that is not a finite number would reach the GPU as NaN and blank or flash the whole screen, so every number
// written to a uniform goes through this and falls back to a safe one.
function finiteOr(value: number, fallback: number): number {
    return Number.isFinite(value) ? value : fallback;
}

// The northern-lights curtain behind the bass-ink cloud (contract C2): one fullscreen quad, one draw, layers summed in
// the fragment shader. Everything that changes at run time is a uniform, so the program compiles once.
export class AuroraCurtain implements AuroraCurtainApi {
    readonly object3d: THREE.Mesh;
    enabled = true;

    private readonly geometry = new THREE.PlaneGeometry(2, 2);
    private readonly material: THREE.ShaderMaterial;
    private readonly uniforms: Record<string, THREE.IUniform>;
    // The tints now shown, and the ones to cross-fade from after a section change. Preallocated and written in place.
    private readonly tints = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
    private readonly previousTints = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
    // The tints as they stood at the end of the last update(), which is what the screen showed. The scene calls
    // setTints before update, so by the time update sees a fade start, `tints` already holds the new palette.
    private readonly lastShownTints = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
    private lastTintMix = 1;
    private disposed = false;

    constructor(private readonly caps: AuroraCaps) {
        const rest = auroraCurtainConfig.restTint;
        for (const tint of this.tints) tint.setRGB(rest, rest, rest, THREE.LinearSRGBColorSpace);
        for (const tint of this.previousTints) tint.copy(this.tints[0]);
        for (const tint of this.lastShownTints) tint.copy(this.tints[0]);
        this.uniforms = {
            uIntensity: { value: 0 },
            uHeight: { value: 0 },
            uRipple: { value: 0 },
            uSway: { value: 0 },
            uHueShift: { value: 0 },
            uTintMix: { value: 1 },
            uParallax: { value: 0 },
            uAspect: { value: 1 },
            uLayers: { value: 0 },
            uRays: { value: 0 },
            uMaxLuma: { value: 0 },
            uTint0: { value: this.tints[0] },
            uTint1: { value: this.tints[1] },
            uTint2: { value: this.tints[2] },
            uPrevTint0: { value: this.previousTints[0] },
            uPrevTint1: { value: this.previousTints[1] },
            uPrevTint2: { value: this.previousTints[2] },
        };
        this.material = new THREE.ShaderMaterial({
            uniforms: this.uniforms,
            vertexShader: auroraVertexShader,
            fragmentShader: auroraFragmentShader,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
        this.object3d = new THREE.Mesh(this.geometry, this.material);
        // The vertex shader ignores the camera, so a bounding-sphere test would only ever be wrong.
        this.object3d.frustumCulled = false;
        // Drawn before the cloud, which the scene renders at the default order.
        this.object3d.renderOrder = -1;
        this.setVariant('standard');
    }

    update(u: Readonly<AuroraUniforms>): void {
        const uniforms = this.uniforms;
        uniforms.uIntensity.value = finiteOr(u.intensity, 0);
        uniforms.uHeight.value = finiteOr(u.height, 0);
        uniforms.uRipple.value = finiteOr(u.ripple, 0);
        uniforms.uSway.value = finiteOr(u.sway, 0);
        uniforms.uHueShift.value = finiteOr(u.hueShift, 0);
        uniforms.uParallax.value = finiteOr(u.parallax, 0);
        const tintMix = finiteOr(u.tintMix, 1);
        // A falling tintMix means a section change just started: freeze what was on screen as the colors to fade from.
        // That is the blend of the previous and the last shown tints at the old mix, so a change in the middle of a
        // fade starts from the blended color and does not pop.
        if (tintMix < this.lastTintMix) {
            for (let i = 0; i < this.tints.length; i++) {
                this.previousTints[i].lerp(this.lastShownTints[i], this.lastTintMix);
            }
        }
        for (let i = 0; i < this.tints.length; i++) this.lastShownTints[i].copy(this.tints[i]);
        this.lastTintMix = tintMix;
        uniforms.uTintMix.value = tintMix;
    }

    setTints(palette: { readonly core: ArrayLike<number>; readonly edge: ArrayLike<number> }): void {
        const { core, edge } = palette;
        const keep = 1 - auroraCurtainConfig.desaturation;
        const near = this.tints[0];
        const between = this.tints[1];
        const far = this.tints[2];
        this.desaturate(near, core[0], core[1], core[2], keep);
        this.desaturate(far, edge[0], edge[1], edge[2], keep);
        // The third tint sits halfway between the two, so the depth gradient has a middle stop.
        between.copy(near).lerp(far, 0.5);
    }

    // Writes one linear RGB color into `out`, pulled toward its own luminance by the desaturation amount.
    private desaturate(out: THREE.Color, r: number, g: number, b: number, keep: number): void {
        const red = Math.max(0, finiteOr(r, 0));
        const green = Math.max(0, finiteOr(g, 0));
        const blue = Math.max(0, finiteOr(b, 0));
        const luma = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
        out.r = luma + (red - luma) * keep;
        out.g = luma + (green - luma) * keep;
        out.b = luma + (blue - luma) * keep;
    }

    setVariant(variant: AuroraVariant, level = 0): void {
        const row = layerRow(variant, level);
        this.uniforms.uLayers.value = row.layers;
        this.uniforms.uRays.value = row.rays ? 1 : 0;
        this.uniforms.uMaxLuma.value = variant === 'rich' ? this.caps.enhanced : this.caps.standard;
    }

    setAspect(aspect: number): void {
        if (Number.isFinite(aspect) && aspect > 0) this.uniforms.uAspect.value = aspect;
    }

    setEnabled(on: boolean): void {
        this.enabled = on;
        this.object3d.visible = on;
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.geometry.dispose();
        this.material.dispose();
    }
}
