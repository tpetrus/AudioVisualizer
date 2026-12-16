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
import { openAllSections, openSettings, openVisualizer, VISUALIZERS_UNDER_TEST } from './visualizers';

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

// How much the picture moves: the mean absolute sample difference between two frames 150 ms apart, averaged over
// `pairs` pairs. The click track's kicks fire every half second, so a few seconds of pairs cover several kicks.
async function motion(page: Page, pairs = 10): Promise<number> {
    let total = 0;
    for (let i = 0; i < pairs; i++) {
        const first = (await readFrame(page)).samples;
        await page.waitForTimeout(150);
        const second = (await readFrame(page)).samples;
        let diff = 0;
        for (let j = 0; j < first.length; j++) diff += Math.abs(first[j] - second[j]);
        total += diff / first.length;
        await page.waitForTimeout(100);
    }
    return total / pairs;
}

// Sets an Enhanced-section slider by its control key (the input's id) and gives the scene a moment to pick it up.
async function setSlider(page: Page, key: 'glow' | 'ripples', value: number): Promise<void> {
    await page.locator(`#${key}`).fill(String(value));
    await expect(page.locator(`#${key}`)).toHaveValue(String(value));
    await page.waitForTimeout(500);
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

    test('turning enhanced on requests the chunk once and reports it is on, and Glow and Ripples each show', async ({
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

        await enhancedSwitch(page).click();
        await expect(readyStatus(page)).toBeVisible({ timeout: ENHANCED_READY_TIMEOUT });
        expect(requested).toHaveLength(1);
        await expectSingleCanvas(page);
        await expectCanvasRendering(page);

        // The Enhanced section starts closed.
        await openAllSections(page);

        // Glow alone, in one session with the look on: at 0 the tips are unlit and the bloom is off, at 0.6 both add
        // light to the middle of the picture, where the seam light crosses.
        await setSlider(page, 'ripples', 0);
        await setSlider(page, 'glow', 0);
        const dark = await averageLuma(page);
        await setSlider(page, 'glow', 0.6);
        const lit = await averageLuma(page);
        expect(lit, `mean luma at Glow 0.6 ${lit} vs Glow 0 ${dark}`).toBeGreaterThan(dark);

        // Ripples alone: the music moves the pins either way, so compare how much the picture moves with Ripples off
        // and full, twice each and interleaved so a drift in the track or the frame rate does not decide it. With
        // ripples that add nothing to the targets the two would match.
        const off: number[] = [];
        const on: number[] = [];
        for (let round = 0; round < 2; round++) {
            await setSlider(page, 'ripples', 0);
            off.push(await motion(page));
            await setSlider(page, 'ripples', 1);
            on.push(await motion(page));
        }
        const offMean = (off[0] + off[1]) / 2;
        const onMean = (on[0] + on[1]) / 2;
        expect(onMean, `motion with Ripples 1 ${on.join(', ')} vs Ripples 0 ${off.join(', ')}`).toBeGreaterThan(
            offMean * 1.1,
        );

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
