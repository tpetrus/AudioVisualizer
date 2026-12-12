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
