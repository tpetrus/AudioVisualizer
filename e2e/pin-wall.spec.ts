import type { Page } from '@playwright/test';
import { expect, expectCanvasRendering, expectSingleCanvas, test } from './fixtures';
import { startVisualizer, VISUALIZERS_UNDER_TEST } from './visualizers';

const pinWall = VISUALIZERS_UNDER_TEST.find(({ path }) => path === '/pin-wall')!;

// The pin wall's clear color (BACKGROUND_COLOR in pinWallConfig.ts). A corner that still shows only this color means the
// wall does not reach the edge of the picture.
const BACKGROUND = [0x06, 0x08, 0x0b];
const TOLERANCE = 6;
const WINDOW = 8;

// Small windows keep software WebGL affordable.
const WIDE = { width: 960, height: 540 };
const TALL = { width: 540, height: 960 };

// For each corner of the canvas, whether its 8x8 window is flat background. The pixels are read in an animation frame
// after the scene's own render callback, while the finished frame is still in the buffer (the app does not preserve it).
function flatCorners(page: Page): Promise<boolean[]> {
    return page.evaluate(
        ([background, tolerance, size]) =>
            new Promise<boolean[]>((resolve) => {
                requestAnimationFrame(() => {
                    const canvas = document.querySelector('canvas')!;
                    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGL2RenderingContext;
                    const width = gl.drawingBufferWidth;
                    const height = gl.drawingBufferHeight;
                    const corners = [
                        [0, 0],
                        [width - size, 0],
                        [0, height - size],
                        [width - size, height - size],
                    ];
                    resolve(
                        corners.map(([x, y]) => {
                            const pixels = new Uint8Array(size * size * 4);
                            gl.readPixels(x, y, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
                            for (let i = 0; i < pixels.length; i += 4) {
                                for (let channel = 0; channel < 3; channel++) {
                                    if (Math.abs(pixels[i + channel] - background[channel]) > tolerance) return false;
                                }
                            }
                            return true;
                        }),
                    );
                });
            }),
        [BACKGROUND, TOLERANCE, WINDOW] as const,
    );
}

test.describe('pin wall', () => {
    test.setTimeout(120_000);

    for (const [name, viewport] of [
        ['16:9', WIDE],
        ['9:16', TALL],
    ] as const) {
        test(`fills every corner of a ${name} window`, async ({ page }) => {
            await page.setViewportSize(viewport);
            await startVisualizer(page, pinWall);
            await expectCanvasRendering(page);

            // The first frames may land before the wall has risen, so poll until every corner is covered.
            await expect
                .poll(async () => (await flatCorners(page)).filter(Boolean).length, {
                    message: 'corners that still show only the background',
                    timeout: 20_000,
                })
                .toBe(0);
        });
    }

    test('survives switching between 16:9 and 9:16 and a burst of resize events', async ({ page }) => {
        await page.setViewportSize(WIDE);
        await startVisualizer(page, pinWall);
        await expectCanvasRendering(page);

        await page.setViewportSize(TALL);
        await page.setViewportSize(WIDE);
        await page.setViewportSize(TALL);
        // Twenty resize events in one task, the way a window drag floods them.
        await page.evaluate(() => {
            for (let i = 0; i < 20; i++) window.dispatchEvent(new Event('resize'));
        });
        // A few animation frames, so a broken resize would have thrown by now.
        await page.evaluate(
            () =>
                new Promise<void>((done) => {
                    let frames = 0;
                    const tick = () => (++frames >= 5 ? done() : requestAnimationFrame(tick));
                    requestAnimationFrame(tick);
                }),
        );

        await expectSingleCanvas(page);
        await expectCanvasRendering(page);
    });
});
