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

// Software WebGL picks the low tier on Quality auto, which leaves the shafts, the dust and the chromatic aberration off,
// so the default e2e run never compiles or draws them. Forcing Quality high runs the full tier's shader paths and
// effects under SwiftShader, so a compile error, a console error or a leaked context in them fails here (AC5).
// The march is the slowest thing SwiftShader draws, so the window is small and every wait on the enhanced look is long.
const ENHANCED_READY_TIMEOUT = 120_000;
const SMALL_VIEWPORT = { width: 400, height: 240 };

const vortex = VISUALIZERS_UNDER_TEST.find(({ path }) => path === '/spinning-vortex')!;

test.describe('spinning vortex at Quality high under software WebGL', () => {
    test.setTimeout(300_000);

    test('the full tier renders basic and enhanced, and leaving releases the context', async ({ page }) => {
        await trackWebGLContexts(page);
        await page.setViewportSize(SMALL_VIEWPORT);
        await page.goto('/');
        await chooseInputDevice(page);
        await openVisualizer(page, vortex);
        await openSettings(page);
        await openAllSections(page);

        // The basic look at the full tier first: its march recompiles with the full loop bound and keeps drawing.
        const quality = page.getByLabel('Quality', { exact: true });
        await quality.selectOption('high');
        await expect(quality).toHaveValue('high');
        await expectCanvasRendering(page);

        // Then the enhanced look at the full tier, where the shafts, the dust and the aberration are all on. The
        // fixtures fail the test on any console error, so a program that does not compile or link fails here too.
        const toggle = page.getByRole('switch', { name: /Enhanced graphics/ });
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-checked', 'true');
        await expect(page.getByText('Enhanced graphics on', { exact: true })).toBeVisible({
            timeout: ENHANCED_READY_TIMEOUT,
        });
        await expectSingleCanvas(page);
        await expectCanvasRendering(page);
        await expect.poll(() => liveWebGLContexts(page), { message: 'live contexts with the look on' }).toBe(1);

        await page.goBack();
        await expect(page).toHaveURL('/');
        await expect(page.locator('canvas')).toHaveCount(0);
        await expect.poll(() => liveWebGLContexts(page), { message: 'live contexts after leaving the vortex' }).toBe(0);
    });
});
