import type { Page } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { expectPointerCursors } from './cursorSweep';
import { expect, test } from './fixtures';
import { openAllSections, openSettings, startVisualizer, VISUALIZERS_UNDER_TEST } from './visualizers';

// Sees the dancer's strobe question, so unlike the rest of the suite it does not pre-answer it.
test.use({ seedPromptSeen: false });

const dancer = VISUALIZERS_UNDER_TEST.find(({ path }) => path === '/dancing-character')!;
const prompt = (page: Page) => page.getByRole('dialog', { name: 'Photosensitivity warning' });
const audioDialog = (page: Page) => page.getByRole('dialog', { name: 'Audio source' });

async function expectStrobe(page: Page, checked: boolean): Promise<void> {
    await openSettings(page);
    await openAllSections(page);
    await expect(page.getByRole('checkbox', { name: 'Strobe' })).toBeChecked({ checked });
}

test('asks on the first visit, accessible, and remembers Turn on after a reload', async ({ page }, testInfo) => {
    await startVisualizer(page, dancer);
    await expect(prompt(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Keep strobe off' })).toBeFocused();
    await expectNoA11yViolations(page, testInfo, 'strobe prompt');
    await expectPointerCursors(page, 'strobe prompt');

    await page.getByRole('button', { name: 'Turn on strobe' }).click();
    await expect(prompt(page)).toBeHidden();
    await expectStrobe(page, true);

    // The input device is reopened silently, so the page comes straight back.
    await page.reload();
    await expectStrobe(page, true);
    await expect(prompt(page)).toBeHidden();
});

test('after a deep link it waits for the audio dialog, and Escape keeps the strobe off for good', async ({ page }) => {
    await page.goto(dancer.path);
    await audioDialog(page).getByRole('button', { name: 'Choose device' }).click();
    await audioDialog(page).getByRole('button', { name: 'Start' }).click();
    await expect(audioDialog(page).getByText('Using', { exact: true })).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(1);
    await expect(prompt(page)).toHaveCount(0);

    await audioDialog(page).getByRole('button', { name: 'Done' }).click();
    await expect(prompt(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(prompt(page)).toBeHidden();
    await expectStrobe(page, false);

    await page.reload();
    await expectStrobe(page, false);
    await expect(prompt(page)).toBeHidden();
});
