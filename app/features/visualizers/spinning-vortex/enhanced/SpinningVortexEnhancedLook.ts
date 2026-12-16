import {
    BufferGeometry,
    Float32BufferAttribute,
    HalfFloatType,
    LinearFilter,
    Mesh,
    OrthographicCamera,
    Scene,
    ShaderMaterial,
    Vector2,
    WebGLRenderTarget,
    type WebGLRenderer,
} from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { SpinningVortexTier } from '../spinningVortexBudget';
import { limitEffectSum, limitFlash } from '../spinningVortexGlowLimit';
import { FULLSCREEN_VERTEX } from '../spinningVortexShaders';
import { SpinningVortexDust } from './spinningVortexDust';
import {
    DUST_MAX_COUNT,
    spinningVortexEnhancedConfig,
    spinningVortexTierEffects,
} from './spinningVortexEnhancedConfig';
import { ENHANCED_OUTPUT_FRAGMENT } from './spinningVortexEnhancedShader';
import type {
    SpinningVortexEnhancedFrame,
    SpinningVortexEnhancedLookApi,
    SpinningVortexEnhancedLookOptions,
    SpinningVortexEnhancedSettings,
    SpinningVortexMarchHost,
} from './spinningVortexEnhancedTypes';

// The bloom strength is scaled by INTENSITY_BLOOM_BASE + INTENSITY_BLOOM_GAIN * intensity (C5): 0.7 in a quiet passage up
// to 1.3 at full intensity. The intensity is already slew-limited upstream, so the look uses it as given and the bloom
// can never move faster than that slew; anything fast stays on the flash term.
export const INTENSITY_BLOOM_BASE = 0.7;
export const INTENSITY_BLOOM_GAIN = 0.6;
// The most one frame may move the bloom strength (contract C2): the largest flash contribution the response already had,
// so today's behavior passes the limiter unchanged and nothing can make the bloom move faster.
export const BLOOM_STEP_CAP =
    spinningVortexEnhancedConfig.bloomFlashGain * (INTENSITY_BLOOM_BASE + INTENSITY_BLOOM_GAIN);

export function halfFloatRenderable(renderer: WebGLRenderer): boolean {
    return renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
}

// The enhanced look of the Spinning Vortex: the view's march (the enhanced material: dark saturated surfaces with
// glowing rims, edges and veins in the palette) writes linear, unclamped color into `target`, a bloom adds light around
// what is above the threshold, and the output pass tone maps the result. The look owns the material it was given, its
// target, the bloom, the output material and geometry (contract C4), and fades from the basic picture over
// `fadeSeconds`: at the start the march, the bloom and the output are all the basic ones, so switching on never pops.
// Only the Bloom control, the capped hub flash and the slew-limited music intensity move the bloom.
interface Freeable {
    dispose(): void;
}

export class SpinningVortexEnhancedLook implements SpinningVortexEnhancedLookApi {
    readonly target: WebGLRenderTarget;

    private readonly renderer: WebGLRenderer;
    private readonly host: SpinningVortexMarchHost;
    private readonly reducedMotion: boolean;
    private readonly bloom: UnrealBloomPass;
    // Created once and updated in place.
    private readonly bloomResolution = new Vector2(1, 1);
    private readonly material: ShaderMaterial;
    private readonly outputMaterial: ShaderMaterial;
    private readonly geometry: BufferGeometry;
    private readonly quad: Mesh;
    // The motes drawn into the target after the march; undefined only while the constructor is still building.
    private readonly dust: SpinningVortexDust;
    // The output's chromatic aberration strength, shared by reference with the output material.
    private readonly chromaticUniform = { value: 0 };
    // The one-element budget the aberration passes through (contract C2), allocated once.
    private readonly chromaticParts = [0];
    private readonly passScene = new Scene();
    private readonly passCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    // The material's own uniform objects (it was compiled before it got here, so they must not be replaced), shared by
    // the march and the output pass, so they can never disagree about the fade.
    private readonly enhanceUniform: { value: number };
    // The view's shaft strength, shared through the material (contract C3): the tier's row sets it while the look runs,
    // and dispose puts the basic look's 1 back. Undefined only for a material built without the view's uniforms.
    private readonly shaftUniform: { value: number } | undefined;
    private width: number;
    private height: number;
    // The effects row in use (contract C3); the look starts at full until the host says otherwise.
    private tier: SpinningVortexTier = 'full';
    private lastDt = 0;
    private fade = 0;
    private started = false;
    private disposed = false;

    constructor({ renderer, host, width, height, reducedMotion, material }: SpinningVortexEnhancedLookOptions) {
        // A half-float target that cannot be rendered into would give black frames, so the host keeps the basic look.
        if (!halfFloatRenderable(renderer)) {
            throw new Error('Half-float color targets are not renderable on this device.');
        }
        this.renderer = renderer;
        this.host = host;
        this.reducedMotion = reducedMotion;
        this.material = material;
        this.width = Math.max(1, Math.round(width));
        this.height = Math.max(1, Math.round(height));

        // A throw part way through frees what this constructor made, so a failed build leaks no GPU object. The material,
        // material was handed in and belongs to the caller, which frees it on failure.
        try {
            this.target = new WebGLRenderTarget(this.width, this.height, {
                type: HalfFloatType,
                minFilter: LinearFilter,
                magFilter: LinearFilter,
                depthBuffer: false,
            });
            const { bloomRadius, bloomThreshold, exposure } = spinningVortexEnhancedConfig;
            this.bloom = new UnrealBloomPass(this.bloomResolution, 0, bloomRadius, bloomThreshold);
            this.bloom.enabled = false;
            this.syncBloomSize();

            // uEnhance is the entry point's extra uniform and is driven from here.
            this.enhanceUniform = material.uniforms.uEnhance as { value: number };
            this.shaftUniform = material.uniforms.uShaftStrength as { value: number } | undefined;

            this.outputMaterial = new ShaderMaterial({
                uniforms: {
                    tHdr: { value: this.target.texture },
                    uEnhance: this.enhanceUniform,
                    uExposure: { value: exposure },
                    uChromatic: this.chromaticUniform,
                },
                vertexShader: FULLSCREEN_VERTEX,
                fragmentShader: ENHANCED_OUTPUT_FRAGMENT,
                depthTest: false,
                depthWrite: false,
            });
            this.geometry = new BufferGeometry();
            this.geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
            this.quad = new Mesh(this.geometry, this.outputMaterial);
            this.quad.frustumCulled = false;
            this.passScene.add(this.quad);

            this.dust = new SpinningVortexDust({
                maxCount: DUST_MAX_COUNT,
                reducedMotion,
                uniforms: {
                    uTan: material.uniforms.uTan,
                    uRibTravel: material.uniforms.uRibTravel,
                    uTimePhase: material.uniforms.uTimePhase,
                    uIntensity: material.uniforms.uIntensity,
                    uSway: material.uniforms.uSway,
                },
            });
            this.dust.setTargetHeight(this.height);

            // From the next march on, the view draws with the enhanced material (at uEnhance 0 it is the basic picture).
            host.setHdrMaterial(material);
        } catch (error) {
            const made = this as unknown as Partial<
                Record<'bloom' | 'target' | 'outputMaterial' | 'geometry' | 'dust', Freeable>
            >;
            made.bloom?.dispose();
            made.target?.dispose();
            made.outputMaterial?.dispose();
            made.geometry?.dispose();
            made.dust?.dispose();
            throw error;
        }
    }

    // The fade value, 0 (the basic picture) to 1 (fully enhanced).
    get enhance(): number {
        return this.fade;
    }

    update(frame: Readonly<SpinningVortexEnhancedFrame>, settings: Readonly<SpinningVortexEnhancedSettings>): void {
        const { bloomBase, bloomFlashGain, fadeSeconds } = spinningVortexEnhancedConfig;
        if (this.reducedMotion) {
            this.fade = 1;
        } else if (this.started) {
            // Linear in time and never backwards, so a long frame can only finish the fade, not overshoot it.
            this.fade = Math.min(1, this.fade + Math.max(0, frame.dt) / fadeSeconds);
        }
        // The first enhanced frame renders at 0, whatever dt it carries (it includes the time spent loading).
        this.started = true;
        this.enhanceUniform.value = this.fade;
        if (this.shaftUniform) this.shaftUniform.value = spinningVortexTierEffects[this.tier].shaftStrength;

        // Dust follows the tier's row; a draw range change only, so nothing is allocated.
        const effects = spinningVortexTierEffects[this.tier];
        this.dust.setCount(effects.dustCount);
        this.dust.setFade(this.fade);
        // The aberration is the tier's strength through the effect budget with the same strength as its cap, so nothing
        // can push it past the tier. It is off under reduced motion, and at fade 0 it is 0, which is the basic output.
        this.chromaticParts[0] = this.reducedMotion ? 0 : effects.caStrength * this.fade;
        limitEffectSum(this.chromaticParts, effects.caStrength);
        this.chromaticUniform.value = this.chromaticParts[0];

        // With reduced motion the flash term is dropped, so the glow stays steady.
        const flash = this.reducedMotion ? 0 : Math.min(1, Math.max(0, frame.flash));
        const bloom = Math.min(1, Math.max(0, settings.bloom));
        const intensity = Math.min(1, Math.max(0, Number.isFinite(frame.intensity) ? frame.intensity : 0));
        const target =
            bloom *
            this.fade *
            (bloomBase + bloomFlashGain * flash) *
            (INTENSITY_BLOOM_BASE + INTENSITY_BLOOM_GAIN * intensity) *
            spinningVortexTierEffects[this.tier].bloomStrength;
        this.bloom.strength = limitFlash(this.bloom.strength, target, BLOOM_STEP_CAP);
        this.bloom.enabled = this.bloom.strength > 0 && !this.tooSmallForBloom();
        this.lastDt = frame.dt;
    }

    render(): void {
        const { renderer } = this;
        // Whatever was bound before (the canvas) gets the final picture.
        const previous = renderer.getRenderTarget();
        // The motes go into the march's target after the march and before the bloom, so they bloom and tone map with it.
        if (this.dust.count > 0) {
            // The renderer would clear the march away first, so its auto clear is off for this one draw.
            const autoClear = renderer.autoClear;
            renderer.autoClear = false;
            // Restored even if the draw throws, or every later frame would draw over the last one uncleared.
            try {
                renderer.setRenderTarget(this.target);
                renderer.render(this.dust.scene, this.passCamera);
            } finally {
                renderer.autoClear = autoClear;
            }
        }
        if (this.bloom.enabled) {
            // Adds the bloom to the target in place; the view draws the whole target again next frame.
            this.bloom.render(renderer, null as never, this.target, this.lastDt, false);
        }
        renderer.setRenderTarget(previous);
        renderer.render(this.passScene, this.passCamera);
    }

    setTier(tier: SpinningVortexTier): void {
        this.tier = tier;
    }

    // The tier whose effects row the look applies.
    get currentTier(): SpinningVortexTier {
        return this.tier;
    }

    resize(width: number, height: number): void {
        const w = Math.max(1, Math.round(width));
        const h = Math.max(1, Math.round(height));
        if (w === this.width && h === this.height) return;
        this.width = w;
        this.height = h;
        this.target.setSize(w, h);
        this.dust.setTargetHeight(h);
        this.syncBloomSize();
        if (this.bloom.enabled && this.tooSmallForBloom()) this.bloom.enabled = false;
    }

    // Frees what the look owns, in the reverse of the order it was handed over: the view stops using the material first,
    // so nothing draws with a freed program.
    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        if (this.shaftUniform) this.shaftUniform.value = 1;
        this.host.setHdrMaterial(undefined);
        this.material.dispose();
        this.bloom.dispose();
        this.target.dispose();
        this.outputMaterial.dispose();
        this.geometry.dispose();
        this.dust.dispose();
    }

    private tooSmallForBloom(): boolean {
        const min = spinningVortexEnhancedConfig.bloomMinSidePx;
        return this.width < min || this.height < min;
    }

    // The bloom's first target is half of the size it is given, so this runs the blur at half the march size.
    private syncBloomSize(): void {
        this.bloomResolution.set(this.width, this.height);
        this.bloom.setSize(this.width, this.height);
    }
}
