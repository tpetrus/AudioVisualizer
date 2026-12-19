import type { Page } from '@playwright/test';
import { expect, expectCanvasRendering, expectSingleCanvas, test } from './fixtures';
import { openAllSections, openSettings, startVisualizer, VISUALIZERS_UNDER_TEST } from './visualizers';

const pinWall = VISUALIZERS_UNDER_TEST.find(({ path }) => path === '/pin-wall')!;

// The pin wall's clear color (BACKGROUND_COLOR in pinWallConfig.ts). A corner that still shows only this color means the
// wall does not reach the edge of the picture.
const BACKGROUND = [0x06, 0x08, 0x0b];
const TOLERANCE = 6;
const WINDOW = 8;
// Each screen corner lies on a diagonal, where the seam gap between two wedges shows the dark backing plate, whose color
// is within TOLERANCE of the background. At full Depth the gap is wide enough to fill the corner's own window, so a
// corner also counts as covered when the windows this far along either edge from it show pins.
const EDGE_OFFSET = 24;

// Small windows keep software WebGL affordable.
const WIDE = { width: 960, height: 540 };
const TALL = { width: 540, height: 960 };

// For each corner of the canvas, whether its 8x8 window and the windows EDGE_OFFSET pixels along both edges from it are
// all flat background. The pixels are read in an animation frame
// after the scene's own render callback, while the finished frame is still in the buffer (the app does not preserve it).
function flatCorners(page: Page): Promise<boolean[]> {
    return page.evaluate(
        ([background, tolerance, size, offset]) =>
            new Promise<boolean[]>((resolve) => {
                requestAnimationFrame(() => {
                    const canvas = document.querySelector('canvas')!;
                    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGL2RenderingContext;
                    const width = gl.drawingBufferWidth;
                    const height = gl.drawingBufferHeight;
                    // Each corner's origin and the directions its two edges run in.
                    const corners = [
                        [0, 0, 1, 1],
                        [width - size, 0, -1, 1],
                        [0, height - size, 1, -1],
                        [width - size, height - size, -1, -1],
                    ];
                    const flat = (x: number, y: number) => {
                        const pixels = new Uint8Array(size * size * 4);
                        gl.readPixels(x, y, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
                        for (let i = 0; i < pixels.length; i += 4) {
                            for (let channel = 0; channel < 3; channel++) {
                                if (Math.abs(pixels[i + channel] - background[channel]) > tolerance) return false;
                            }
                        }
                        return true;
                    };
                    resolve(
                        corners.map(
                            ([x, y, dx, dy]) => flat(x, y) && flat(x + dx * offset, y) && flat(x, y + dy * offset),
                        ),
                    );
                });
            }),
        [BACKGROUND, TOLERANCE, WINDOW, EDGE_OFFSET] as const,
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
            // The camera drifts with the click track, so it is held still here: which pins a corner shows must not depend
            // on when the frame was read. pinWallCamera.test.ts proves the edges stay hidden while it moves.
            await openSettings(page);
            await openAllSections(page);
            await page.locator('#cameraMotion').fill('0');
            await expect(page.locator('#cameraMotion')).toHaveValue('0');

            // The first frames may land before the wall has risen, so poll until every corner is covered.
            await expect
                .poll(async () => (await flatCorners(page)).filter(Boolean).length, {
                    message: 'corners that still show only the background',
                    timeout: 20_000,
                })
                .toBe(0);
        });
    }

    test('survives switching between 16:9 and 9:16 and a burst of container resizes', async ({ page }) => {
        await page.setViewportSize(WIDE);
        await startVisualizer(page, pinWall);
        await expectCanvasRendering(page);

        await page.setViewportSize(TALL);
        await page.setViewportSize(WIDE);
        await page.setViewportSize(TALL);

        // Twenty size changes of the canvas's container, one per animation frame, the way a window or panel drag
        // delivers them: each goes through the scene's ResizeObserver (window resize events do not), so each is a real
        // relayout. The last size must reach the drawing buffer.
        const burst = await page.evaluate(
            () =>
                new Promise<{ expected: number[]; buffer: number[]; deliveries: number }>((done) => {
                    const canvas = document.querySelector('canvas')!;
                    const container = canvas.parentElement!;
                    let deliveries = 0;
                    // A second observer on the same element sees the same deliveries the scene's does.
                    const counter = new ResizeObserver(() => deliveries++);
                    counter.observe(container);
                    const sizes = Array.from({ length: 20 }, (_, i) => [300 + i * 17, 200 + (i % 4) * 45]);
                    let step = 0;
                    const next = () => {
                        if (step < sizes.length) {
                            const [width, height] = sizes[step++];
                            container.style.width = `${width}px`;
                            container.style.height = `${height}px`;
                            requestAnimationFrame(next);
                            return;
                        }
                        // Two more frames: the last delivery, then a render at the new size.
                        requestAnimationFrame(() =>
                            requestAnimationFrame(() => {
                                counter.disconnect();
                                const gl = (canvas.getContext('webgl2') ??
                                    canvas.getContext('webgl')) as WebGL2RenderingContext;
                                const ratio = canvas.width / canvas.clientWidth;
                                const [width, height] = sizes[sizes.length - 1];
                                done({
                                    expected: [Math.round(width * ratio), Math.round(height * ratio)],
                                    buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
                                    deliveries,
                                });
                            }),
                        );
                    };
                    requestAnimationFrame(next);
                }),
        );
        expect(burst.buffer).toEqual(burst.expected);
        // The first delivery is the observer's initial one; most of the twenty changes should arrive one by one.
        expect(burst.deliveries).toBeGreaterThanOrEqual(10);

        // Back to filling the window.
        await page.evaluate(() => {
            const container = document.querySelector('canvas')!.parentElement!;
            container.style.width = '';
            container.style.height = '';
        });
        await expect
            .poll(() => page.evaluate(() => document.querySelector('canvas')!.clientWidth), { timeout: 10_000 })
            .toBe(TALL.width);

        await expectSingleCanvas(page);
        await expectCanvasRendering(page);
    });
});
