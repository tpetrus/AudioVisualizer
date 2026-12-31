import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from './fixtures';

// The visualizer lab is DEV only: app/routes/labPage.tsx loads it through an `import.meta.env.DEV`-guarded lazy import,
// so the production build must contain none of it, and /lab must send the visitor home. These run against the
// production build that wrangler serves.

const CLIENT_BUILD = resolve(import.meta.dirname, '../build/client');

// Text only the lab renders: the prototype labels and the page's data-lab value (LAB_DATA_VALUE). Rendered strings
// rather than identifiers, because the minifier renames identifiers but keeps strings.
// The pin wall graduated to /pin-wall, so its title now ships and is no longer a lab-only marker.
const LAB_MARKERS = [
    'Mercury Foundry',
    'Tidepool Loom',
    'Night Eyes',
    'Alley Choir',
    'Yarn Chase',
    'Liquid Cat',
    // The concept to copy, which the lab itself does not list either.
    'Lab Starter',
    'visualizer-lab',
];

function filesUnder(directory: string): string[] {
    return readdirSync(directory).flatMap((name) => {
        const path = join(directory, name);
        return statSync(path).isDirectory() ? filesUnder(path) : [path];
    });
}

test('/lab redirects home in production', async ({ page }) => {
    await page.goto('/lab');

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
});

// Reads the build on disk, so it cannot run against a remote BASE_URL and is not tagged @smoke.
test('no file in the production build contains lab code', () => {
    const files = filesUnder(CLIENT_BUILD);
    expect(files.length, 'build/client must exist: run `npm run build` first').toBeGreaterThan(0);

    for (const file of files) {
        // Images, fonts and audio cannot hold the markers as text, and reading them as UTF-8 is slow for no gain.
        if (!/\.(js|css|html|json|txt|map)$/.test(file)) continue;
        const text = readFileSync(file, 'utf8');
        for (const marker of LAB_MARKERS) {
            expect(text.includes(marker), `${file} contains "${marker}"`).toBe(false);
        }
    }
});
