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

// Software WebGL is slow, and the look builds an environment map and compiles a heavy march before it reports ready, so
// every wait on it is generous.
const ENHANCED_READY_TIMEOUT = 90_000;
// A small window keeps the software-rendered march and bloom affordable.
const SMALL_VIEWPORT = { width: 480, height: 320 };

const vortex = VISUALIZERS_UNDER_TEST.find(({ path }) => path === '/spinning-vortex')!;

const enhancedSwitch = (page: Page) => page.getByRole('switch', { name: /Enhanced graphics/ });
const readyStatus = (page: Page) => page.getByText('Enhanced graphics on', { exact: true });

// Records every request for the lazy enhanced chunk and the three textures it loads.
function trackEnhancedRequests(page: Page): { chunk: string[]; textures: string[] } {
    const requested = { chunk: [] as string[], textures: [] as string[] };
    page.on('request', (request) => {
        const url = request.url();
        if (/createSpinningVortexEnhanced/.test(url)) requested.chunk.push(url);
        if (/(stone-albedo|stone-normal-rough|ice-detail)-[^/]*\.webp/.test(url)) requested.textures.push(url);
    });
    return requested;
}

// From the landing page, choose the fake input device and open the vortex with the preference as the caller left it.
async function openVortexFromLanding(page: Page): Promise<void> {
    await chooseInputDevice(page);
    await openVisualizer(page, vortex);
}

test.describe('spinning vortex enhanced graphics', () => {
    test.setTimeout(240_000);

    test('with the preference off the vortex renders and requests no enhanced chunk or texture', async ({ page }) => {
        const requested = trackEnhancedRequests(page);

        await page.setViewportSize(SMALL_VIEWPORT);
        await page.goto('/');
        await expect(enhancedSwitch(page)).toHaveAttribute('aria-checked', 'false');
        await openVortexFromLanding(page);
        await expectCanvasRendering(page);
        // Give a stray lazy import time to show up.
        await page.waitForTimeout(2000);

        expect(requested.chunk).toEqual([]);
        expect(requested.textures).toEqual([]);
    });

    test('with the preference on the textured look loads its textures, reports it is on and renders', async ({
        page,
    }) => {
        const requested = trackEnhancedRequests(page);

        await page.setViewportSize(SMALL_VIEWPORT);
        await page.goto('/');
        await enhancedSwitch(page).click();
        await openVortexFromLanding(page);
        await openSettings(page);

        // The fixtures fail the test on any console error, so a shader that does not compile or link fails here too.
        await expect(readyStatus(page)).toBeVisible({ timeout: ENHANCED_READY_TIMEOUT });
        expect(requested.chunk.length).toBeGreaterThan(0);
        expect(new Set(requested.textures.map((url) => url.replace(/-[^/-]*\.webp.*$/, ''))).size).toBe(3);
        await expectSingleCanvas(page);
        await expectCanvasRendering(page);
    });

    test('toggling five times, once mid-load, leaves one canvas and one live context', async ({ page }) => {
        await trackWebGLContexts(page);
        await page.setViewportSize(SMALL_VIEWPORT);
        await page.goto('/');
        await openVortexFromLanding(page);
        await openSettings(page);
        const toggle = enhancedSwitch(page);

        for (let cycle = 0; cycle < 5; cycle++) {
            await toggle.click();
            if (cycle > 0) {
                await expect(toggle).toHaveAttribute('aria-checked', 'true');
                await expect(readyStatus(page)).toBeVisible({ timeout: ENHANCED_READY_TIMEOUT });
            }
            // The first cycle flips straight back, with nothing awaited in between, so the look is still loading and that
            // load has to be abandoned cleanly.
            await toggle.click();
            await expect(toggle).toHaveAttribute('aria-checked', 'false');
        }

        await expectSingleCanvas(page);
        await expect
            .poll(() => liveWebGLContexts(page), { message: 'live contexts after the toggle loop', timeout: 20_000 })
            .toBe(1);
        await expectCanvasRendering(page);
    });
});
