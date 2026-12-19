import * as THREE from 'three';

// DEV only: how bright the picture is, for checking the flash limits on real recordings. The scene is drawn once more
// into a small target and read back, so every pixel of it is a fair average of the light in its part of the picture.

const WIDTH = 64;
const HEIGHT = 36;
const COLUMNS = 4;
const ROWS = 3;

// The telemetry columns of the grid: the mean luminance of each cell, row by row from the bottom left.
export const LUMA_CELLS = Array.from({ length: COLUMNS * ROWS }, (_, i) => `luma${i}`);

export class FrameLuma {
    private target: THREE.WebGLRenderTarget | undefined;
    private readonly pixels = new Uint8Array(WIDTH * HEIGHT * 4);

    // Writes the mean luminance (0..1, linear) of the whole picture to `out[offset]` and of each cell after it. A render
    // target holds linear colors without tone mapping, which is what the luminance of a flash is measured in.
    measure(
        renderer: THREE.WebGLRenderer,
        scene: THREE.Scene,
        camera: THREE.Camera,
        out: Float32Array,
        offset: number,
    ): void {
        this.target ??= new THREE.WebGLRenderTarget(WIDTH, HEIGHT);
        const previous = renderer.getRenderTarget();
        renderer.setRenderTarget(this.target);
        renderer.render(scene, camera);
        renderer.readRenderTargetPixels(this.target, 0, 0, WIDTH, HEIGHT, this.pixels);
        renderer.setRenderTarget(previous);

        const { pixels } = this;
        const cellWidth = WIDTH / COLUMNS;
        const cellHeight = HEIGHT / ROWS;
        let total = 0;
        for (let cell = 0; cell < COLUMNS * ROWS; cell++) {
            const left = (cell % COLUMNS) * cellWidth;
            const bottom = Math.floor(cell / COLUMNS) * cellHeight;
            let sum = 0;
            for (let y = bottom; y < bottom + cellHeight; y++) {
                for (let x = left; x < left + cellWidth; x++) {
                    const i = (y * WIDTH + x) * 4;
                    sum += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
                }
            }
            out[offset + 1 + cell] = sum / (cellWidth * cellHeight * 255);
            total += out[offset + 1 + cell];
        }
        out[offset] = total / (COLUMNS * ROWS);
    }

    dispose(): void {
        this.target?.dispose();
    }
}
