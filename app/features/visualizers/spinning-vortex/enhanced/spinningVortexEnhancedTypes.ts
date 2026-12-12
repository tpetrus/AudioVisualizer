import type { WebGLRenderTarget } from 'three';

// What the enhanced look takes each frame. `flash` is the HubSignals flash (already capped at three per second); it is
// the only audio-driven input, so nothing else can move the brightness.
export interface SpinningVortexEnhancedFrame {
    dt: number;
    flash: number;
}

export interface SpinningVortexEnhancedSettings {
    // 0..1, the Bloom control. 0 turns the pass off, so the picture equals the standard look.
    bloom: number;
}

export interface SpinningVortexEnhancedLookApi {
    // HalfFloat, sized from the view's march size; the view's renderHdr draws linear, unclamped color into it.
    readonly target: WebGLRenderTarget;
    update(frame: SpinningVortexEnhancedFrame, settings: SpinningVortexEnhancedSettings): void;
    // Bloom over the target, then the standard look's output transform to the render target bound before the call
    // (the canvas).
    render(): void;
    // The march size in device pixels.
    resize(width: number, height: number): void;
    dispose(): void;
}

export interface SpinningVortexEnhancedLookOptions {
    renderer: import('three').WebGLRenderer;
    // The march size in device pixels.
    width: number;
    height: number;
    reducedMotion: boolean;
}

// Contract C2 (docs/plans/spinning-vortex/enhanced-contracts.md): the three committed stone and ice images, loaded and
// configured by loadSpinningVortexTextures in the lazy chunk. `dispose` frees all three and is safe to call twice.
export interface SpinningVortexTextures {
    // sRGB stone color.
    stoneAlbedo: import('three').Texture;
    // Linear: RGB is the tangent-space stone normal (OpenGL convention), A is roughness.
    stoneNormalRough: import('three').Texture;
    // Linear: R is the frost mask, G the ice crack detail, B a height used for the stone to ice blend.
    iceDetail: import('three').Texture;
    dispose(): void;
}

// What the view lends the enhanced chunk, so the enhanced march shares the view's uniforms and loop bound. The view
// never disposes a material it handed out; whoever created it does.
export interface SpinningVortexMarchHost {
    // The march size in device pixels for the current tier and canvas.
    readonly targetSize: Readonly<{ width: number; height: number }>;
    // A march material with the view's uniforms plus `extraUniforms`, and the view's STEPS and HDR_OUTPUT plus `defines`.
    createMarchMaterial(
        fragmentShader: string,
        defines: Record<string, string | number | boolean>,
        extraUniforms: Record<string, import('three').IUniform>,
    ): import('three').ShaderMaterial;
    // renderer.compileAsync of the view's fullscreen pass with `material`; the view's own materials are untouched.
    compileMarchMaterial(material: import('three').ShaderMaterial): Promise<void>;
    // renderHdr draws with `material` instead of the view's own HDR program until it is set back to undefined; setTier
    // keeps its STEPS in step.
    setHdrMaterial(material: import('three').ShaderMaterial | undefined): void;
}
