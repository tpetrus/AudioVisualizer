import { chooseInputDevice, expect, renderStats, test, trackRenderedFrames } from './fixtures';
import { openVisualizer, VISUALIZERS_UNDER_TEST } from './visualizers';

const STORAGE_KEY = 'audioVisualizer.enhancedGraphics';
// Draws per frame measured on main before the boiler room, and the most the room may add: 25 percent.
const BASELINE_STANDARD = 19;
const BASELINE_ENHANCED = 45;
const ALLOWED_GROWTH = 1.25;
// What the show may draw on top at a peak or a drop, one instanced draw each: moving heads, lasers, jets and confetti, and
// in the enhanced look the heads' cores as well, all of it a second time in the reflective floor.
const SHOW_DRAWS_STANDARD = 4;
const SHOW_DRAWS_ENHANCED = 10;
// How long the model takes to load and the dancer to start, then how long the draws are counted. Software WebGL is slow.
const STANDARD_SETTLE_MS = 10_000;
const ENHANCED_SETTLE_MS = 30_000;
const MEASURE_MS = 5_000;

const dancer = VISUALIZERS_UNDER_TEST.find(({ path }) => path === '/dancing-character')!;

test.describe('dancing character boiler room', () => {
    test.setTimeout(240_000);

    test('standard graphics stay within the draw-call budget', async ({ page }) => {
        await trackRenderedFrames(page);
        await page.goto('/');
        await chooseInputDevice(page);
        await openVisualizer(page, dancer);
        await page.waitForTimeout(STANDARD_SETTLE_MS);

        const before = await renderStats(page);
        await page.waitForTimeout(MEASURE_MS);
        const after = await renderStats(page);
        const drawsPerFrame = (after.draws - before.draws) / (after.frames - before.frames);
        console.info(
            `standard: ${drawsPerFrame.toFixed(1)} draws per frame, longest frame gap ${after.longestGapMs.toFixed(0)} ms`,
        );
        expect(after.frames - before.frames).toBeGreaterThan(0);
        expect(drawsPerFrame).toBeLessThanOrEqual(BASELINE_STANDARD * ALLOWED_GROWTH + SHOW_DRAWS_STANDARD);
    });

    test('enhanced graphics stay within the draw-call budget', async ({ page }) => {
        await page.addInitScript((key) => localStorage.setItem(key, 'true'), STORAGE_KEY);
        await trackRenderedFrames(page);
        await page.goto('/');
        await chooseInputDevice(page);
        await openVisualizer(page, dancer);
        await page.waitForTimeout(ENHANCED_SETTLE_MS);

        const before = await renderStats(page);
        await page.waitForTimeout(MEASURE_MS);
        const after = await renderStats(page);
        const drawsPerFrame = (after.draws - before.draws) / (after.frames - before.frames);
        console.info(
            `enhanced: ${drawsPerFrame.toFixed(1)} draws per frame, longest frame gap ${after.longestGapMs.toFixed(0)} ms`,
        );
        expect(after.frames - before.frames).toBeGreaterThan(0);
        expect(drawsPerFrame).toBeLessThanOrEqual(BASELINE_ENHANCED * ALLOWED_GROWTH + SHOW_DRAWS_ENHANCED);
    });
});
