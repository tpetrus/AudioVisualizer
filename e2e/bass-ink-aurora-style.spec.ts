import {
    expect,
    expectCanvasRendering,
    expectSceneStillDrawing,
    expectSingleCanvas,
    liveWebGLContexts,
    test,
    trackRenderedFrames,
    trackWebGLContexts,
} from './fixtures';
import { openAllSections, openSettings, startVisualizer, VISUALIZERS_UNDER_TEST } from './visualizers';

const bassInk = VISUALIZERS_UNDER_TEST.find(({ path }) => path === '/bass-ink')!;

// The aurora style swaps one GPU object for another in the running scene (the conical tunnel in the scene, the
// horizontal curtain on the camera). These check that the swap works both ways, and with the aurora switched off and on,
// without a console error (the fixtures fail the test on one), a second canvas or a rebuilt WebGL context, and that the
// scene keeps drawing in either style. How each style looks is checked by eye in `npm run dev`: the visual specs hide the
// canvas.
test.describe('bass ink aurora style', () => {
    test.setTimeout(180_000);

    test('starts conical and switches to horizontal and back, keeping one canvas and context', async ({ page }) => {
        await trackWebGLContexts(page);
        await trackRenderedFrames(page);
        await startVisualizer(page, bassInk);
        await openSettings(page);
        await openAllSections(page);

        const style = page.getByLabel('Aurora style', { exact: true });
        await expect(style).toHaveValue('conical');

        for (let cycle = 0; cycle < 2; cycle++) {
            await style.selectOption('horizontal');
            await expect(style).toHaveValue('horizontal');
            await expectSceneStillDrawing(page);
            await style.selectOption('conical');
            await expect(style).toHaveValue('conical');
            await expectSceneStillDrawing(page);
        }

        await expectSingleCanvas(page);
        await expect
            .poll(() => liveWebGLContexts(page), {
                message: 'a style switch never rebuilds the renderer',
                timeout: 20_000,
            })
            .toBe(1);
        await expectCanvasRendering(page);
    });

    test('hides the style while the aurora is off and switches with it back on', async ({ page }) => {
        await trackRenderedFrames(page);
        await startVisualizer(page, bassInk);
        await openSettings(page);
        await openAllSections(page);

        const aurora = page.getByLabel('Aurora', { exact: true });
        const style = page.getByLabel('Aurora style', { exact: true });
        await aurora.uncheck();
        await expect(style).toHaveCount(0);
        await expectSceneStillDrawing(page);

        await aurora.check();
        await expect(style).toBeVisible();
        await style.selectOption('horizontal');
        await expectSceneStillDrawing(page);
        await expectCanvasRendering(page);
    });
});
