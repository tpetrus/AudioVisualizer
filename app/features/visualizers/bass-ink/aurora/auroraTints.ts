import * as THREE from 'three';
import { auroraCurtainConfig } from './auroraCurtainConfig';

// A value that is not a finite number would reach the GPU as NaN and blank or flash the whole screen, so every number
// written to a uniform goes through this and falls back to a safe one.
export function finiteOr(value: number, fallback: number): number {
    return Number.isFinite(value) ? value : fallback;
}

// The palette handling the curtain and the cone share: the raw palette, its desaturated shown tints and the
// section cross-fade. The three arrays of shown and previous tints are handed to the shader uniforms by reference, so
// everything here writes in place and nothing allocates after construction.
export class AuroraTints {
    // The palette as handed in, before desaturation: apply() derives the shown tints from it with the current vividness.
    private readonly raw = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
    // The tints now shown, and the ones to cross-fade from after a section change.
    readonly shown = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
    readonly previous = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
    // The tints as they stood at the end of the last advance(), which is what the screen showed. The scene calls
    // setPalette before update, so by the time advance sees a fade start, `shown` already holds the new palette.
    private readonly lastShown = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
    private lastTintMix = 1;
    private hasPalette = false;

    constructor() {
        const rest = auroraCurtainConfig.restTint;
        for (const tint of this.shown) tint.setRGB(rest, rest, rest, THREE.LinearSRGBColorSpace);
        for (const tint of this.previous) tint.copy(this.shown[0]);
        for (const tint of this.lastShown) tint.copy(this.shown[0]);
    }

    setPalette(palette: { readonly core: ArrayLike<number>; readonly edge: ArrayLike<number> }): void {
        const { core, edge } = palette;
        // Kept raw: the desaturation depends on the vividness, which only update() knows.
        this.raw[0].setRGB(
            Math.max(0, finiteOr(core[0], 0)),
            Math.max(0, finiteOr(core[1], 0)),
            Math.max(0, finiteOr(core[2], 0)),
            THREE.LinearSRGBColorSpace,
        );
        this.raw[2].setRGB(
            Math.max(0, finiteOr(edge[0], 0)),
            Math.max(0, finiteOr(edge[1], 0)),
            Math.max(0, finiteOr(edge[2], 0)),
            THREE.LinearSRGBColorSpace,
        );
        this.hasPalette = true;
    }

    // Writes the shown tints from the raw palette: each is pulled toward its own luminance by the desaturation, which a
    // vivid (calm) passage mostly takes back. Until the first palette arrives the rest tints stay as they are.
    apply(vividness: number): void {
        if (!this.hasPalette) return;
        const keep = 1 - auroraCurtainConfig.desaturation * (1 - auroraCurtainConfig.vividBoost * vividness);
        this.desaturate(this.shown[0], this.raw[0], keep);
        this.desaturate(this.shown[2], this.raw[2], keep);
        // The third tint sits halfway between the two, so the depth gradient has a middle stop.
        this.shown[1].copy(this.shown[0]).lerp(this.shown[2], 0.5);
    }

    // Tracks the section cross-fade and returns the sanitized mix for the uniform.
    advance(rawTintMix: number): number {
        const tintMix = finiteOr(rawTintMix, 1);
        // A falling tintMix means a section change just started: freeze what was on screen as the colors to fade from.
        // That is the blend of the previous and the last shown tints at the old mix, so a change in the middle of a
        // fade starts from the blended color and does not pop.
        if (tintMix < this.lastTintMix) {
            for (let i = 0; i < this.shown.length; i++) {
                this.previous[i].lerp(this.lastShown[i], this.lastTintMix);
            }
        }
        for (let i = 0; i < this.shown.length; i++) this.lastShown[i].copy(this.shown[i]);
        this.lastTintMix = tintMix;
        return tintMix;
    }

    private desaturate(out: THREE.Color, raw: THREE.Color, keep: number): void {
        const luma = 0.2126 * raw.r + 0.7152 * raw.g + 0.0722 * raw.b;
        out.r = luma + (raw.r - luma) * keep;
        out.g = luma + (raw.g - luma) * keep;
        out.b = luma + (raw.b - luma) * keep;
    }
}
