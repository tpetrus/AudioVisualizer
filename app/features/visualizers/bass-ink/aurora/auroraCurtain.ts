import * as THREE from 'three';
import { layerRow } from './auroraCurtainConfig';
import { auroraFragmentShader, auroraVertexShader } from './auroraShaders';
import { AuroraTints, finiteOr } from './auroraTints';
import type { AuroraCaps, AuroraCurtainApi, AuroraUniforms, AuroraVariant } from './auroraTypes';

// The northern-lights curtain behind the bass-ink cloud (contract C2): one fullscreen quad, one draw, layers summed in
// the fragment shader. Everything that changes at run time is a uniform, so the program compiles once.
export class AuroraCurtain implements AuroraCurtainApi {
    readonly object3d: THREE.Mesh;
    enabled = true;

    private readonly geometry = new THREE.PlaneGeometry(2, 2);
    private readonly material: THREE.ShaderMaterial;
    private readonly uniforms: Record<string, THREE.IUniform>;
    // The shown and previous tints are shared with the shader uniforms by reference.
    private readonly palette = new AuroraTints();
    private disposed = false;
    // The style-switch fade-in (setFade), multiplied into the intensity on every update.
    private fade = 1;

    constructor(private readonly caps: AuroraCaps) {
        this.uniforms = {
            uIntensity: { value: 0 },
            uHeight: { value: 0 },
            uRipple: { value: 0 },
            uSway: { value: 0 },
            uDrift: { value: 0 },
            uHueShift: { value: 0 },
            uTintMix: { value: 1 },
            uParallax: { value: 0 },
            uAspect: { value: 1 },
            uLayers: { value: 0 },
            uRays: { value: 0 },
            uMaxLuma: { value: 0 },
            uTint0: { value: this.palette.shown[0] },
            uTint1: { value: this.palette.shown[1] },
            uTint2: { value: this.palette.shown[2] },
            uPrevTint0: { value: this.palette.previous[0] },
            uPrevTint1: { value: this.palette.previous[1] },
            uPrevTint2: { value: this.palette.previous[2] },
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
        uniforms.uIntensity.value = finiteOr(u.intensity, 0) * this.fade;
        this.palette.apply(Math.min(1, Math.max(0, finiteOr(u.vividness, 0))));
        uniforms.uHeight.value = finiteOr(u.height, 0);
        uniforms.uRipple.value = finiteOr(u.ripple, 0);
        uniforms.uSway.value = finiteOr(u.sway, 0);
        uniforms.uDrift.value = finiteOr(u.drift, 0);
        uniforms.uHueShift.value = finiteOr(u.hueShift, 0);
        uniforms.uParallax.value = finiteOr(u.parallax, 0);
        const tintMix = this.palette.advance(u.tintMix);
        uniforms.uTintMix.value = tintMix;
    }

    setTints(palette: { readonly core: ArrayLike<number>; readonly edge: ArrayLike<number> }): void {
        this.palette.setPalette(palette);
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

    setFade(level: number): void {
        this.fade = Math.min(1, Math.max(0, finiteOr(level, 1)));
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.geometry.dispose();
        this.material.dispose();
    }
}
