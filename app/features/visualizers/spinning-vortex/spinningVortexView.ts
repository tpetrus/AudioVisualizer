import {
    BufferGeometry,
    Float32BufferAttribute,
    LinearFilter,
    Mesh,
    OrthographicCamera,
    PerspectiveCamera,
    Scene,
    ShaderMaterial,
    Vector2,
    WebGLRenderTarget,
    type IUniform,
    type WebGLRenderer,
} from 'three';
import { SIGNAL_NEVER, type HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { FOV_DEGREES, RIB_SPACING } from './spinningVortexConfig';
import { limitKickGlow } from './spinningVortexGlowLimit';
import { advanceRayPhases, createRayPhases, spinningVortexMotionScale } from './spinningVortexMotion';
import { advancePhases, createPhaseState, type PhaseUniforms } from './spinningVortexPhase';
import {
    spinningVortexBudgetFor,
    spinningVortexTargetSize,
    type SpinningVortexTier,
    type TargetSize,
} from './spinningVortexBudget';
import { BLIT_FRAGMENT, FULLSCREEN_VERTEX, MARCH_FRAGMENT } from './spinningVortexShaders';
import { createSpinningVortexValues, mapSpinningVortexSignals } from './spinningVortexSignals';
import type { SpinningVortexMarchHost } from './enhanced/spinningVortexEnhancedTypes';

// The Controls panel's settings, read every frame.
export interface SpinningVortexSettings {
    // Multiplies the per-frame increment of travel and shader time, so a change never makes the picture jump; 1 is the
    // speed the concept was tuned at.
    speed: number;
    // 0..1, multiplies the final linear color; 1 leaves it as tuned.
    brightness: number;
    // 0..1, multiplies the kick glow, the rib crystal glow and the rib strobe; 1 leaves them as tuned. It can only turn
    // them down, so the flash cap and the kick-glow limit still hold.
    glow: number;
    // 0..1, the music's slew-limited intensity (spinningVortexIntensity.ts); the shader lifts its glow with it.
    intensity: number;
    // Ribs per second down the nave (spinningVortexTravel.ts, bass ink's aurora drift); the speed control scales it.
    travelRate: number;
}

export interface SpinningVortexViewOptions {
    // The canvas size in CSS pixels and the renderer's pixel ratio.
    width: number;
    height: number;
    pixelRatio: number;
    tier: SpinningVortexTier;
    // The visitor's prefers-reduced-motion, as the scene read it; false when absent.
    reducedMotion?: boolean;
}

// Spinning Vortex: a raymarched flight down an endless crystal nave, drawn at reduced scale into a render target and
// upscaled to the canvas, so the cost follows the budget and not the screen size. The shader ignores the camera's
// transform; the camera only carries the field of view and the aspect ratio the host keeps in step with the canvas.
export class SpinningVortexView implements SpinningVortexMarchHost {
    readonly camera: PerspectiveCamera;
    // The march size in device pixels for the current tier and canvas; updated in place.
    readonly targetSize: Readonly<TargetSize> = { width: 1, height: 1 };

    private readonly renderer: WebGLRenderer;
    private readonly tanHalfFov: number;
    private readonly reducedMotion: boolean;
    private readonly values = createSpinningVortexValues();
    private readonly size: TargetSize = this.targetSize;
    private readonly target: WebGLRenderTarget;
    // Whether `target` may hold GPU memory: set by whatever binds it, so renderHdr frees it once and not every frame.
    private targetInUse = false;
    private readonly uniforms;
    private readonly marchMaterial: ShaderMaterial;
    private readonly blitMaterial: ShaderMaterial;
    // Created on the first renderHdr, so the standard look never pays for a second program.
    private hdrMaterial: ShaderMaterial | undefined;
    // The enhanced look's material, lent by the look that owns it; renderHdr uses it in place of the built-in one.
    private lentHdrMaterial: ShaderMaterial | undefined;
    private readonly geometry: BufferGeometry;
    private readonly quad: Mesh;
    private readonly passScene = new Scene();
    private readonly passCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private tier: SpinningVortexTier;
    private canvasWidth: number;
    private canvasHeight: number;
    private pixelRatio: number;
    // Float64 accumulators, each wrapped to its own period, so a session of hours never reaches float32 as a big number.
    private travelPosition = 0;
    private readonly phaseState = createPhaseState();
    private readonly phases: PhaseUniforms = { ribTravel: 0, beamPhase: 0, timePhase: 0, glintTick: 0 };
    // The end light's two turning ray sets.
    private readonly rayPhases = createRayPhases();

    constructor(renderer: WebGLRenderer, options: SpinningVortexViewOptions) {
        this.renderer = renderer;
        this.tier = options.tier;
        this.reducedMotion = options.reducedMotion ?? false;
        this.canvasWidth = options.width;
        this.canvasHeight = options.height;
        this.pixelRatio = options.pixelRatio;
        const config = spinningVortexBudgetFor(this.tier);

        this.camera = new PerspectiveCamera(FOV_DEGREES, options.width / Math.max(1, options.height), 0.1, 100);
        this.tanHalfFov = Math.tan((FOV_DEGREES * Math.PI) / 360);

        spinningVortexTargetSize(options.width, options.height, options.pixelRatio, config.renderScale, this.size);
        this.target = new WebGLRenderTarget(this.size.width, this.size.height, {
            minFilter: LinearFilter,
            magFilter: LinearFilter,
            depthBuffer: false,
        });

        this.uniforms = {
            uTan: { value: new Vector2(this.tanHalfFov * this.camera.aspect, this.tanHalfFov) },
            uRibTravel: { value: 0 },
            uBeamPhase: { value: 0 },
            uRayPhase: { value: 0 },
            uRayCounter: { value: 0 },
            uTimePhase: { value: 0 },
            uGlintTick: { value: 0 },
            uSpacing: { value: RIB_SPACING },
            uWallHeave: { value: 0 },
            uVaultHeave: { value: 0 },
            uTwist: { value: 0 },
            uSway: { value: new Vector2() },
            uRibPush: { value: 0 },
            uKickGlow: { value: 0 },
            uStrobe: { value: 0 },
            uFissure: { value: 0 },
            uSnareAge: { value: SIGNAL_NEVER },
            uFrost: { value: 0 },
            uLead: { value: 0 },
            uLeadHue: { value: 0 },
            uFrom: { value: 0 },
            uTo: { value: 0 },
            uMix: { value: 0 },
            uBrightness: { value: 1 },
            uGlow: { value: 1 },
            uIntensity: { value: 0 },
            // Multiplies the light shafts. The basic look runs at 1; the enhanced look sets the tier table's value and puts 1
            // back on dispose.
            uShaftStrength: { value: 1 },
        };
        this.marchMaterial = new ShaderMaterial({
            uniforms: this.uniforms,
            defines: { STEPS: config.steps },
            vertexShader: FULLSCREEN_VERTEX,
            fragmentShader: MARCH_FRAGMENT,
            depthTest: false,
            depthWrite: false,
        });
        this.blitMaterial = new ShaderMaterial({
            uniforms: { tMarch: { value: this.target.texture } },
            vertexShader: FULLSCREEN_VERTEX,
            fragmentShader: BLIT_FRAGMENT,
            depthTest: false,
            depthWrite: false,
        });

        this.geometry = new BufferGeometry();
        this.geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
        this.quad = new Mesh(this.geometry, this.marchMaterial);
        this.quad.frustumCulled = false;
        // A private scene and camera for the passes, so the host's scene stays empty.
        this.passScene.add(this.quad);
    }

    // The wrapped phases the shader was last given, for the DEV telemetry probe. It is the view's own object, updated
    // in place, so reading it allocates nothing.
    get phaseReadout(): Readonly<PhaseUniforms> {
        return this.phases;
    }

    update(signals: Readonly<HubSignals>, dtSeconds: number, settings: Readonly<SpinningVortexSettings>): void {
        const { values, uniforms } = this;
        mapSpinningVortexSignals(signals, values);

        // Speed scales the increments and not the totals, so changing it mid-run never moves the picture.
        // The distance down the nave in ribs, at the aurora drift's pace. Only its increments are used, and a float64
        // keeps them exact for far longer than any session, so it is never wrapped.
        const rate = Number.isFinite(settings.travelRate) ? Math.max(0, settings.travelRate) : 0;
        // A bad time step adds nothing: a NaN would stay in the sum, and advancePhases would then drop every later frame.
        this.travelPosition += Number.isFinite(dtSeconds) ? rate * Math.max(0, dtSeconds) : 0;
        advancePhases(this.phaseState, dtSeconds, this.travelPosition, settings.speed, this.phases);
        uniforms.uRibTravel.value = this.phases.ribTravel;
        uniforms.uBeamPhase.value = this.phases.beamPhase;
        uniforms.uTimePhase.value = this.phases.timePhase;
        uniforms.uGlintTick.value = this.phases.glintTick;
        uniforms.uWallHeave.value = values.wallHeave;
        uniforms.uVaultHeave.value = values.vaultHeave;
        // The bar phase's twist and sway calm down with the music and come back in full when it is intense; the march's
        // clearance and camera path read the same uniforms, so they always agree.
        const motion = spinningVortexMotionScale(settings.intensity);
        uniforms.uTwist.value = values.twist * motion;
        uniforms.uSway.value.x = values.swayX * motion;
        uniforms.uSway.value.y = values.swayY * motion;
        advanceRayPhases(this.rayPhases, dtSeconds, settings.intensity, settings.speed);
        uniforms.uRayPhase.value = this.rayPhases.main;
        uniforms.uRayCounter.value = this.rayPhases.counter;
        uniforms.uRibPush.value = values.ribPush;
        // The only fast light besides the strobe, so it always passes the limiter (contract C2).
        uniforms.uKickGlow.value = limitKickGlow(values.kickGlow);
        // A flash-driven strobe is what reduced motion asks to be spared, as the enhanced look already drops its bloom
        // flash. Both looks read this uniform, so zeroing it here covers them.
        uniforms.uStrobe.value = this.reducedMotion ? 0 : values.strobe;
        uniforms.uFissure.value = values.fissure;
        // The rib band's front runs at a fixed speed from the newest snare, so it needs the onset's age. A bad value
        // parks the band out of sight, the same as no snare yet.
        uniforms.uSnareAge.value = Number.isFinite(signals.snareAge) ? Math.max(0, signals.snareAge) : SIGNAL_NEVER;
        uniforms.uFrost.value = values.frost;
        uniforms.uLead.value = values.lead;
        uniforms.uLeadHue.value = values.leadHue;
        uniforms.uFrom.value = values.variant.from;
        uniforms.uTo.value = values.variant.to;
        uniforms.uMix.value = values.variant.mix;
        uniforms.uBrightness.value = settings.brightness;
        uniforms.uGlow.value = settings.glow;
        uniforms.uIntensity.value = settings.intensity;
        // The host keeps the camera's aspect in step with the canvas.
        uniforms.uTan.value.x = this.tanHalfFov * this.camera.aspect;
    }

    // A new loop bound and target scale, without rebuilding anything else. The march materials recompile once.
    setTier(tier: SpinningVortexTier): void {
        if (tier === this.tier) {
            return;
        }
        this.tier = tier;
        const config = spinningVortexBudgetFor(tier);
        for (const material of [this.marchMaterial, this.hdrMaterial, this.lentHdrMaterial]) {
            if (material) {
                material.defines.STEPS = config.steps;
                material.needsUpdate = true;
            }
        }
        this.resizeTarget();
    }

    render(): void {
        const { renderer } = this;
        const previous = renderer.getRenderTarget();
        this.quad.material = this.marchMaterial;
        this.targetInUse = true;
        renderer.setRenderTarget(this.target);
        renderer.render(this.passScene, this.passCamera);
        // The upscale goes to whatever was bound before, usually the canvas.
        this.quad.material = this.blitMaterial;
        renderer.setRenderTarget(previous);
        renderer.render(this.passScene, this.passCamera);
    }

    // The same march with linear, unclamped output straight into `target`, for the enhanced look's post-processing.
    renderHdr(target: WebGLRenderTarget): void {
        const { renderer } = this;
        // The basic march target sits idle while the look runs. dispose() only frees its GPU memory: the object, its size
        // and its texture stay, so three allocates it again the next time render() binds it.
        if (this.targetInUse) {
            this.targetInUse = false;
            this.target.dispose();
        }
        const material = this.lentHdrMaterial ?? this.builtInHdrMaterial();
        const previous = renderer.getRenderTarget();
        this.quad.material = material;
        renderer.setRenderTarget(target);
        renderer.render(this.passScene, this.passCamera);
        renderer.setRenderTarget(previous);
    }

    // A march material for a lazily loaded look: the view's uniform objects, so every per-frame update reaches it, the
    // view's loop bound and HDR output, plus the look's own defines and uniforms. The caller owns it and frees it.
    createMarchMaterial(
        fragmentShader: string,
        defines: Record<string, string | number | boolean>,
        extraUniforms: Record<string, IUniform>,
    ): ShaderMaterial {
        return new ShaderMaterial({
            uniforms: { ...this.uniforms, ...extraUniforms },
            defines: { STEPS: spinningVortexBudgetFor(this.tier).steps, HDR_OUTPUT: 1, ...defines },
            vertexShader: FULLSCREEN_VERTEX,
            fragmentShader,
            depthTest: false,
            depthWrite: false,
        });
    }

    // Builds the program of `material` on the pass quad without drawing, off the render loop. The quad gets its own
    // material back whatever happens, so a rejected compile never leaves it on the wrong program.
    async compileMarchMaterial(material: ShaderMaterial): Promise<void> {
        const previous = this.quad.material;
        this.quad.material = material;
        const { renderer } = this;
        const previousTarget = renderer.getRenderTarget();
        try {
            // three picks a program's output color space from the bound render target and caches the program under
            // it, so compiling with the canvas bound would warm a program renderHdr never uses. compileAsync builds
            // its programs synchronously before it returns the promise, so the target only needs to stay bound
            // until the call returns.
            this.targetInUse = true;
            renderer.setRenderTarget(this.target);
            let compiled: Promise<unknown>;
            try {
                compiled = renderer.compileAsync(this.passScene, this.passCamera);
            } finally {
                renderer.setRenderTarget(previousTarget);
            }
            await compiled;
        } finally {
            this.quad.material = previous;
        }
    }

    // renderHdr draws with `material` until it is set back to undefined. The view never frees it: the look that made it
    // does, after it has set this back. A material made before a tier change still has the old loop bound, and setTier
    // never reached it, so it is brought up to the current tier here, recompiling only when the bound changed.
    setHdrMaterial(material: ShaderMaterial | undefined): void {
        if (material) {
            const { steps } = spinningVortexBudgetFor(this.tier);
            if (material.defines.STEPS !== steps) {
                material.defines.STEPS = steps;
                material.needsUpdate = true;
            }
        }
        this.lentHdrMaterial = material;
    }

    resize(width: number, height: number, pixelRatio: number): void {
        this.canvasWidth = width;
        this.canvasHeight = height;
        this.pixelRatio = pixelRatio;
        this.resizeTarget();
    }

    dispose(): void {
        this.target.dispose();
        this.marchMaterial.dispose();
        this.hdrMaterial?.dispose();
        this.blitMaterial.dispose();
        this.geometry.dispose();
    }

    private builtInHdrMaterial(): ShaderMaterial {
        this.hdrMaterial ??= new ShaderMaterial({
            uniforms: this.uniforms,
            defines: { STEPS: spinningVortexBudgetFor(this.tier).steps, HDR_OUTPUT: 1 },
            vertexShader: FULLSCREEN_VERTEX,
            fragmentShader: MARCH_FRAGMENT,
            depthTest: false,
            depthWrite: false,
        });
        return this.hdrMaterial;
    }

    private resizeTarget(): void {
        const { renderScale } = spinningVortexBudgetFor(this.tier);
        spinningVortexTargetSize(this.canvasWidth, this.canvasHeight, this.pixelRatio, renderScale, this.size);
        this.target.setSize(this.size.width, this.size.height);
    }
}
