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
import { FULLSCREEN_VERTEX } from '../spinningVortexShaders';
import { spinningVortexEnhancedConfig } from './spinningVortexEnhancedConfig';
import type {
    SpinningVortexEnhancedFrame,
    SpinningVortexEnhancedLookApi,
    SpinningVortexEnhancedLookOptions,
    SpinningVortexEnhancedSettings,
} from './spinningVortexEnhancedTypes';

// The standard look's output transform (MARCH_FRAGMENT's non-HDR branch), applied after the bloom, so a Bloom of 0
// gives the same picture as the standard look.
const OUTPUT_FRAGMENT = /* glsl */ `
uniform sampler2D tHdr;
varying vec2 vUv;
void main() {
    vec3 col = texture2D(tHdr, vUv).rgb;
    gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(0.4545)), 1.0);
}
`;

function halfFloatRenderable(renderer: WebGLRenderer): boolean {
    return renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
}

// The enhanced look of the Spinning Vortex: the view's march writes linear, unclamped color into `target`, a bloom adds
// light around what is above the threshold, and the standard look's gamma writes the result to the canvas. There is
// no fog (the march already fogs and there is no depth). The bloom is the only thing added and only the Bloom control
// and the capped hub flash move it.
export class SpinningVortexEnhancedLook implements SpinningVortexEnhancedLookApi {
    readonly target: WebGLRenderTarget;

    private readonly renderer: WebGLRenderer;
    private readonly reducedMotion: boolean;
    private readonly bloom: UnrealBloomPass;
    // Created once and updated in place.
    private readonly bloomResolution = new Vector2(1, 1);
    private readonly outputMaterial: ShaderMaterial;
    private readonly geometry: BufferGeometry;
    private readonly quad: Mesh;
    private readonly passScene = new Scene();
    private readonly passCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private width: number;
    private height: number;
    private lastDt = 0;

    constructor({ renderer, width, height, reducedMotion }: SpinningVortexEnhancedLookOptions) {
        // A half-float target that cannot be rendered into would give black frames, so the host keeps the basic look.
        if (!halfFloatRenderable(renderer)) {
            throw new Error('Half-float color targets are not renderable on this device.');
        }
        this.renderer = renderer;
        this.reducedMotion = reducedMotion;
        this.width = Math.max(1, Math.round(width));
        this.height = Math.max(1, Math.round(height));

        this.target = new WebGLRenderTarget(this.width, this.height, {
            type: HalfFloatType,
            minFilter: LinearFilter,
            magFilter: LinearFilter,
            depthBuffer: false,
        });
        const { bloomRadius, bloomThreshold } = spinningVortexEnhancedConfig;
        this.bloom = new UnrealBloomPass(this.bloomResolution, 0, bloomRadius, bloomThreshold);
        this.bloom.enabled = false;
        this.syncBloomSize();

        this.outputMaterial = new ShaderMaterial({
            uniforms: { tHdr: { value: this.target.texture } },
            vertexShader: FULLSCREEN_VERTEX,
            fragmentShader: OUTPUT_FRAGMENT,
            depthTest: false,
            depthWrite: false,
        });
        this.geometry = new BufferGeometry();
        this.geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
        this.quad = new Mesh(this.geometry, this.outputMaterial);
        this.quad.frustumCulled = false;
        this.passScene.add(this.quad);
    }

    update(frame: Readonly<SpinningVortexEnhancedFrame>, settings: Readonly<SpinningVortexEnhancedSettings>): void {
        const { bloomBase, bloomFlashGain } = spinningVortexEnhancedConfig;
        // With reduced motion the flash term is dropped, so the glow stays steady.
        const flash = this.reducedMotion ? 0 : Math.min(1, Math.max(0, frame.flash));
        const bloom = Math.min(1, Math.max(0, settings.bloom));
        this.bloom.strength = bloom * (bloomBase + bloomFlashGain * flash);
        this.bloom.enabled = this.bloom.strength > 0 && !this.tooSmallForBloom();
        this.lastDt = frame.dt;
    }

    render(): void {
        const { renderer } = this;
        // Whatever was bound before (the canvas) gets the final picture.
        const previous = renderer.getRenderTarget();
        if (this.bloom.enabled) {
            // Adds the bloom to the target in place; the view draws the whole target again next frame.
            this.bloom.render(renderer, null as never, this.target, this.lastDt, false);
        }
        renderer.setRenderTarget(previous);
        renderer.render(this.passScene, this.passCamera);
    }

    resize(width: number, height: number): void {
        const w = Math.max(1, Math.round(width));
        const h = Math.max(1, Math.round(height));
        if (w === this.width && h === this.height) return;
        this.width = w;
        this.height = h;
        this.target.setSize(w, h);
        this.syncBloomSize();
        if (this.bloom.enabled && this.tooSmallForBloom()) this.bloom.enabled = false;
    }

    dispose(): void {
        this.target.dispose();
        this.bloom.dispose();
        this.outputMaterial.dispose();
        this.geometry.dispose();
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
