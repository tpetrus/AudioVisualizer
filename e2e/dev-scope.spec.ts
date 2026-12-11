import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from './fixtures';

// The dev scope is DEV only: root.tsx loads it through an `import.meta.env.DEV`-guarded lazy import, so the production
// build must contain none of it. These run against the production build that wrangler serves.

const CLIENT_BUILD = resolve(import.meta.dirname, '../build/client');

// Text that only the dev scope's code or storage key contains.
const SCOPE_MARKERS = ['av.dev.scope', 'hub.bands.kick', 'DevScope', 'Visualizer probes'];

function filesUnder(directory: string): string[] {
    return readdirSync(directory).flatMap((name) => {
        const path = join(directory, name);
        return statSync(path).isDirectory() ? filesUnder(path) : [path];
    });
}

test('the production page has no dev scope toggle', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();

    await expect(page.getByLabel('Dev scope')).toHaveCount(0);
});

// Reads the build on disk, so it cannot run against a remote BASE_URL and is not tagged @smoke.
test('no file in the production build contains dev scope code', () => {
    const files = filesUnder(CLIENT_BUILD);
    expect(files.length, 'build/client must exist: run `npm run build` first').toBeGreaterThan(0);

    for (const file of files) {
        // Images, fonts and audio cannot hold the markers as text, and reading them as UTF-8 is slow for no gain.
        if (!/\.(js|css|html|json|txt|map)$/.test(file)) continue;
        const text = readFileSync(file, 'utf8');
        for (const marker of SCOPE_MARKERS) {
            expect(text.includes(marker), `${file} contains "${marker}"`).toBe(false);
        }
    }
});
