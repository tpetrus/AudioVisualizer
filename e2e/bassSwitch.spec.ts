import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './fixtures';

// The bass source's DEV switch (decision D16) must not ship: its local-storage key lives only inside
// `import.meta.env.DEV` branches, which the production build removes. This reads the built files rather than a page,
// so it needs no audio and no browser.
const BUILD_DIR = join(process.cwd(), 'build', 'client');

function builtFiles(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) {
            builtFiles(path, out);
        } else if (/\.(js|mjs|html|css|json)$/.test(name)) {
            out.push(path);
        }
    }
    return out;
}

test('the production build does not contain the bass source DEV switch', () => {
    const files = builtFiles(BUILD_DIR);
    expect(files.length, 'run npm run build first').toBeGreaterThan(0);
    for (const file of files) {
        expect(readFileSync(file, 'utf8'), file).not.toContain('av.dev.bassSource');
    }
});
