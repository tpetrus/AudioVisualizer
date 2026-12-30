import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { FrameLuma, LUMA_CELLS } from './dancingCharacterFrameLuma';

describe('FrameLuma', () => {
    it('writes the mean of the picture and of each cell, and puts the render target back', () => {
        const previous = {} as THREE.WebGLRenderTarget;
        const renderer = {
            getRenderTarget: () => previous,
            setRenderTarget: vi.fn(),
            render: vi.fn(),
            // White in the bottom left cell (16 by 12 of the 64 by 36 pixels) and black elsewhere.
            readRenderTargetPixels: vi.fn(
                (_target: unknown, _x: number, _y: number, width: number, height: number, out: Uint8Array) => {
                    for (let y = 0; y < height; y++) {
                        for (let x = 0; x < width; x++) {
                            out.fill(x < 16 && y < 12 ? 255 : 0, (y * width + x) * 4, (y * width + x) * 4 + 4);
                        }
                    }
                },
            ),
        };
        const luma = new FrameLuma();
        const out = new Float32Array(2 + LUMA_CELLS.length);
        const measure = () =>
            luma.measure(
                renderer as unknown as THREE.WebGLRenderer,
                new THREE.Scene(),
                new THREE.PerspectiveCamera(),
                out,
                1,
            );
        measure();
        expect(out[0]).toBe(0);
        expect(out[1]).toBeCloseTo(1 / 12);
        expect(out[2]).toBeCloseTo(1);
        expect(Math.max(...out.slice(3))).toBe(0);
        expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(previous);

        measure();
        const target = renderer.setRenderTarget.mock.calls[0][0] as THREE.WebGLRenderTarget;
        expect(renderer.setRenderTarget.mock.calls[2][0]).toBe(target);
        const dispose = vi.spyOn(target, 'dispose');
        luma.dispose();
        expect(dispose).toHaveBeenCalledTimes(1);
    });

    it('has nothing to free before its first measurement', () => {
        expect(() => new FrameLuma().dispose()).not.toThrow();
    });
});
