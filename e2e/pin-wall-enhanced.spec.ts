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

// Sets an Enhanced-section slider by its control key (the input's id) and gives the scene a moment to pick it up.
async function setSlider(page: Page, key: 'glow', value: number): Promise<void> {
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

    test('turning enhanced on requests the chunk once and reports it is on, and Glow renders at both ends', async ({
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

        // Both ends of Glow render without a shader or console error. Neither Glow nor Ripples is compared by brightness:
        // on software WebGL they change the picture by about as much as the click track's own variation (over 8
        // alternating rounds the mean luma was 92 to 95 at Glow 0 and 89 to 100 at 0.6), so any threshold would be
        // flaky. pinWallEnhanced.test.ts checks the glow, bloom strength and shader patch and what addTargets adds, and
        // usePinWallScene.test.ts that the scene step receives the look.
        await setSlider(page, 'glow', 0);
        await expectCanvasRendering(page);
        await setSlider(page, 'glow', 1);
        await expectCanvasRendering(page);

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
