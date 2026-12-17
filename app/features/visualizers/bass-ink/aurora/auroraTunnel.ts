import * as THREE from 'three';
import { layerRow } from './auroraCurtainConfig';
import { auroraTunnelConfig } from './auroraTunnelConfig';
import { auroraTunnelFragmentShader, auroraTunnelVertexShader } from './auroraTunnelShaders';
import { AuroraTints, finiteOr } from './auroraTints';
import type { AuroraCaps, AuroraCurtainApi, AuroraUniforms, AuroraVariant } from './auroraTypes';

// The conical aurora (contract C2): one open cone in world space, one draw, the curtain's layers summed in the fragment
// shader and mapped onto the cone's surface. Same palette, desaturation, section cross-fade, variants and fade as
// AuroraCurtain, with the same uniforms, so the scene drives either one the same way. Its pose is not part of the
// interface: the scene calls poseTunnel (auroraTunnelPose.ts) on `object3d` every frame.
export class AuroraTunnel implements AuroraCurtainApi {
    readonly object3d: THREE.Mesh;
    enabled = true;

    private readonly geometry: THREE.BufferGeometry;
    private readonly material: THREE.ShaderMaterial;
    private readonly uniforms: Record<string, THREE.IUniform>;
    // The shown and previous tints are shared with the shader uniforms by reference.
    private readonly palette = new AuroraTints();
    private disposed = false;
    // The style-switch fade (setFade), multiplied into the intensity on every update.
    private fade = 1;
    // The warp of a shape transition (setWarp, contract C8): the extra drift phase added to the mapper's.
    private warpPhase = 0;

    constructor(private readonly caps: AuroraCaps) {
        this.uniforms = {
            uIntensity: { value: 0 },
            uHeight: { value: 0 },
            uRipple: { value: 0 },
            uSway: { value: 0 },
            uDrift: { value: 0 },
            uHueShift: { value: 0 },
            uTintMix: { value: 1 },
            // Declared by the shared prelude but never read by the tunnel; kept so both styles have one uniform shape.
            uParallax: { value: 0 },
            uAspect: { value: 1 },
            uLayers: { value: 0 },
            uRays: { value: 0 },
            uMaxLuma: { value: 0 },
            uWarp: { value: 0 },
            uTint0: { value: this.palette.shown[0] },
            uTint1: { value: this.palette.shown[1] },
            uTint2: { value: this.palette.shown[2] },
            uPrevTint0: { value: this.palette.previous[0] },
            uPrevTint1: { value: this.palette.previous[1] },
            uPrevTint2: { value: this.palette.previous[2] },
        };
        // An open cone of unit length: CylinderGeometry runs along +Y with its top (uv.y = 1) at the radiusTop end, so the
        // top is the narrow ink end. Moved so the bottom (the wide camera end) sits at the origin, then turned so +Y
        // becomes -Z: the cone runs from z = 0 (camera end, uv.y 0) to z = -1 (ink end, uv.y 1), the convention that
        // poseTunnel assumes.
        this.geometry = new THREE.CylinderGeometry(
            auroraTunnelConfig.inkEndRadius,
            auroraTunnelConfig.cameraEndRadius,
            1,
            auroraTunnelConfig.radialSegments,
            auroraTunnelConfig.heightSegments,
            true,
        );
        this.geometry.translate(0, 0.5, 0);
        this.geometry.rotateX(-Math.PI / 2);
        this.material = new THREE.ShaderMaterial({
            uniforms: this.uniforms,
            vertexShader: auroraTunnelVertexShader,
            fragmentShader: auroraTunnelFragmentShader,
            // The camera is inside the cone, so its inner faces are the back faces.
            side: THREE.BackSide,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
        this.object3d = new THREE.Mesh(this.geometry, this.material);
        // The pose moves and scales the mesh around the camera each frame, and the bounding sphere of the unit cone does not
        // follow the scale, so a frustum test would only ever be wrong.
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
        // The warp's extra phase rides on the drift; the sum is wrapped, which the whole-number speeds make seamless.
        const drift = finiteOr(u.drift, 0) + this.warpPhase;
        uniforms.uDrift.value = drift - Math.floor(drift);
        uniforms.uHueShift.value = finiteOr(u.hueShift, 0);
        // The parallax is the camera azimuth, which the cone's pose already follows, so it stays 0.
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

    // The cone's shape does not depend on the viewport, so the aspect is only stored (the shared prelude declares uAspect).
    setAspect(aspect: number): void {
        if (Number.isFinite(aspect) && aspect > 0) this.uniforms.uAspect.value = aspect;
    }

    setEnabled(on: boolean): void {
        this.enabled = on;
        this.object3d.visible = on;
    }

    // Contract C8 (tunnel only, not part of AuroraCurtainApi): the warp's level 0..1 and its extra drift phase, from
    // TunnelWarp. Read by the next update for the drift; the level goes to the shader at once. Garbage is 0.
    setWarp(level: number, phase: number): void {
        this.uniforms.uWarp.value = Math.min(1, Math.max(0, finiteOr(level, 0)));
        this.warpPhase = finiteOr(phase, 0);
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
