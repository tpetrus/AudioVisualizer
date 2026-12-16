import type { Page } from '@playwright/test';
import {
    chooseInputDevice,
    expect,
    expectCanvasRendering,
    expectSingleCanvas,
    liveWebGLContexts,
    test,
    trackWebGLContexts,
} from './fixtures';
import { openSettings, openVisualizer, VISUALIZERS_UNDER_TEST } from './visualizers';

// Software WebGL is slow, and the look compiles its shaders and builds an environment map before it reports ready, so
// every wait on it is generous.
const ENHANCED_READY_TIMEOUT = 90_000;
// A small window keeps the software-rendered look affordable.
const SMALL_VIEWPORT = { width: 480, height: 320 };
// Lazy chunk name as built (build/client/assets/pinWallEnhanced-<hash>.js).
const ENHANCED_CHUNK = /pinWallEnhanced-[^/]*\.js/;

const pinWall = VISUALIZERS_UNDER_TEST.find(({ path }) => path === '/pin-wall')!;

const enhancedSwitch = (page: Page) => page.getByRole('switch', { name: /Enhanced graphics/ });
const readyStatus = (page: Page) => page.getByText('Enhanced graphics on', { exact: true });

function trackEnhancedRequests(page: Page): string[] {
    const chunk: string[] = [];
    page.on('request', (request) => {
        if (ENHANCED_CHUNK.test(request.url())) chunk.push(request.url());
    });
    return chunk;
}

// Console messages that mean a shader failed to compile or link. The fixtures already fail on console errors; this also
// catches a warning-level report.
function trackShaderProblems(page: Page): string[] {
    const found: string[] = [];
    page.on('console', (message) => {
        const text = message.text();
        if (/THREE\.WebGLProgram|Shader Error/.test(text)) found.push(text);
    });
    return found;
}

interface Frame {
    // Mean luma (0..255) of the middle half of the canvas.
    luma: number;
    // Every 7th pixel's red, green and blue, to compare two frames.
    samples: number[];
}

// Reads the canvas in an animation frame after the scene's own render callback, while the finished frame is still in the
// buffer (the app does not preserve it).
function readFrame(page: Page): Promise<Frame> {
    return page.evaluate(
        () =>
            new Promise<Frame>((resolve) => {
                requestAnimationFrame(() => {
                    const canvas = document.querySelector('canvas')!;
                    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGL2RenderingContext;
                    const width = gl.drawingBufferWidth;
                    const height = gl.drawingBufferHeight;
                    const x0 = Math.floor(width / 4);
                    const y0 = Math.floor(height / 4);
                    const w = Math.floor(width / 2);
                    const h = Math.floor(height / 2);
                    const pixels = new Uint8Array(w * h * 4);
                    gl.readPixels(x0, y0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
                    let sum = 0;
                    const samples: number[] = [];
                    for (let i = 0; i < pixels.length; i += 4) {
                        sum += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
                        if ((i / 4) % 7 === 0) samples.push(pixels[i], pixels[i + 1], pixels[i + 2]);
                    }
                    resolve({ luma: sum / (w * h), samples });
                });
            }),
    );
}

// The mean luma over several frames, so one dark moment between kicks does not decide a comparison.
async function averageLuma(page: Page, frames = 8): Promise<number> {
    let total = 0;
    for (let i = 0; i < frames; i++) {
        total += (await readFrame(page)).luma;
        await page.waitForTimeout(150);
    }
    return total / frames;
}

async function openPinWallFromLanding(page: Page): Promise<void> {
    await chooseInputDevice(page);
    await openVisualizer(page, pinWall);
}

test.describe('pin wall enhanced graphics', () => {
    test.setTimeout(240_000);

    test('with the preference off the pin wall renders and requests no enhanced chunk', async ({ page }) => {
        const requested = trackEnhancedRequests(page);

        await page.setViewportSize(SMALL_VIEWPORT);
        await page.goto('/');
        await expect(enhancedSwitch(page)).toHaveAttribute('aria-checked', 'false');
        await openPinWallFromLanding(page);
        await expectCanvasRendering(page);
        // Give a stray lazy import time to show up.
        await page.waitForTimeout(2000);

        expect(requested).toEqual([]);
    });

    test('turning enhanced on requests the chunk once, reports it is on, looks brighter and ripples', async ({
        page,
    }) => {
        const requested = trackEnhancedRequests(page);
        const shaderProblems = trackShaderProblems(page);

        await page.setViewportSize(SMALL_VIEWPORT);
        await page.goto('/');
        await openPinWallFromLanding(page);
        await openSettings(page);
        await expectCanvasRendering(page);
        expect(requested).toEqual([]);
        const standardLuma = await averageLuma(page);

        await enhancedSwitch(page).click();
        await expect(readyStatus(page)).toBeVisible({ timeout: ENHANCED_READY_TIMEOUT });
        expect(requested).toHaveLength(1);
        await expectSingleCanvas(page);
        await expectCanvasRendering(page);

        // The bloom, the reflections and the seam light add light to the middle of the picture.
        const enhancedLuma = await averageLuma(page);
        expect(enhancedLuma, `mean luma enhanced ${enhancedLuma} vs standard ${standardLuma}`).toBeGreaterThan(
            standardLuma,
        );

        // The fake input device plays a click track, so kick ripples keep changing the picture: poll until two frames
        // taken apart differ.
        await expect
            .poll(
                async () => {
                    const first = (await readFrame(page)).samples;
                    await page.waitForTimeout(400);
                    const second = (await readFrame(page)).samples;
                    return first.some((value, index) => value !== second[index]);
                },
                { message: 'the enhanced picture never changed between frames', timeout: 20_000 },
            )
            .toBe(true);

        expect(shaderProblems).toEqual([]);
    });

    test('toggling on and off clears the status and leaves one canvas and one live context', async ({ page }) => {
        await trackWebGLContexts(page);
        const shaderProblems = trackShaderProblems(page);

        await page.setViewportSize(SMALL_VIEWPORT);
        await page.goto('/');
        await openPinWallFromLanding(page);
        await openSettings(page);
        const toggle = enhancedSwitch(page);

        await toggle.click();
        await expect(readyStatus(page)).toBeVisible({ timeout: ENHANCED_READY_TIMEOUT });
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-checked', 'false');
        await expect(readyStatus(page)).toBeHidden();

        await expectSingleCanvas(page);
        await expect
            .poll(() => liveWebGLContexts(page), { message: 'live contexts after the toggle', timeout: 20_000 })
            .toBe(1);
        await expectCanvasRendering(page);
        expect(shaderProblems).toEqual([]);
    });
});
