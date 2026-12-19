// Captures enhanced-graphics frames of each visualizer for its landing card. Run it with
// `npm run cards:capture -- --help`. Not part of the app bundle: nothing under app/ imports this file.

import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';
import sharp, { type OverlayOptions } from 'sharp';
import { VISUALIZATIONS } from '../../app/features/landing/visualizations';
import { ENHANCED_GRAPHICS_KEY } from '../../app/features/settings/enhancedGraphicsStore';
import { STROBE_KEY } from '../../app/features/visualizers/dancing-character/strobePreference';
import { startDevServer, type DevServer } from '../dev-server';
import { frameFileName, frameTimes, HELP, parseArgs, type CaptureArgs } from './args';
import { CARD_RECIPES, type CardRecipe } from './recipes';
import { CAPTION_HEIGHT, escapeXml, layoutSheet, TILE_HEIGHT, TILE_WIDTH, type SheetFrame } from './sheet';

// The card PNGs are center-cropped to 4:3 and must give a 1200 px wide crop (scripts/optimize-images.ts).
const VIEWPORT = { width: 1600, height: 1200 };
const CARD_DIRECTORY = 'public/visualization-images';
const PLAYBACK_TIMEOUT_MS = 30_000;
// The dancing character downloads up to about 30 MB in its enhanced look.
const LOADING_TIMEOUT_MS = 120_000;
// Lets the scene settle into the music once loading ends: the camera eases in and the bands fill their history.
const SETTLE_MS = 3000;
// Time after each seek before the shot, so the reaction to the new spot of the track has built up.
const AFTER_SEEK_MS = 2500;
// A switch from the standard look to the enhanced one, or a new character, takes a moment to apply.
const APPLY_MS = 1500;

class UserError extends Error {}

function sleep(ms: number): Promise<void> {
    return new Promise((done) => setTimeout(done, ms));
}

async function waitForPlayback(page: Page): Promise<void> {
    const deadline = Date.now() + PLAYBACK_TIMEOUT_MS;
    while (Date.now() < deadline) {
        const position = await page.evaluate(() => window.__vizTelemetry?.playback()?.position ?? null);
        if (position !== null) return;
        const alert = page.getByRole('alert');
        if (await alert.count()) throw new UserError((await alert.first().innerText()).trim().split('\n')[0]);
        await sleep(100);
    }
    throw new UserError(`Playback did not start within ${PLAYBACK_TIMEOUT_MS / 1000} s.`);
}

// Opens the closed panel section holding a control, as a user would; only the first section starts open.
async function reveal(page: Page, label: string, role: 'slider' | 'combobox') {
    const control = page.getByRole(role, { name: label, exact: true });
    // The panel animates open, so its controls appear a moment after the click.
    try {
        await control.first().waitFor({ state: 'attached', timeout: 10_000 });
    } catch {
        throw new UserError(`No ${role} labeled "${label}" on this visualizer's panel.`);
    }
    const section = control.first().locator('xpath=ancestor::details[1]');
    if ((await section.count()) && !(await section.evaluate((element) => (element as HTMLDetailsElement).open))) {
        await section.locator('summary').first().click();
    }
    return control.first();
}

// Sets the recipe's controls in the standard look, where the page runs at full speed, then turns enhanced graphics on
// from the panel. Without settings the page starts enhanced (see the init script) and the panel is never opened.
async function applySettings(page: Page, recipe: CardRecipe): Promise<void> {
    const sliders = Object.entries(recipe.sliders ?? {});
    const selects = Object.entries(recipe.selects ?? {});
    if (sliders.length === 0 && selects.length === 0) return;
    await page.getByRole('button', { name: '☰ Settings' }).click();
    for (const [label, value] of sliders) {
        await (await reveal(page, label, 'slider')).fill(String(value));
    }
    for (const [label, option] of selects) {
        await (await reveal(page, label, 'combobox')).selectOption({ label: option });
        await sleep(APPLY_MS);
    }
    await page.getByRole('switch', { name: /Enhanced graphics/ }).click();
    await page.getByRole('button', { name: '✕ Close' }).click({ force: true });
    await sleep(APPLY_MS);
}

async function moveCamera(page: Page, camera: CardRecipe['camera']): Promise<void> {
    if (!camera) return;
    const lock = page.getByRole('button', { name: /^Camera locked/ });
    if (await lock.count()) await lock.click({ force: true });
    const center = { x: VIEWPORT.width / 2, y: VIEWPORT.height / 2 };
    await page.mouse.move(center.x, center.y);
    for (let notch = 0; notch < (camera.zoom ?? 0); notch++) {
        await page.mouse.wheel(0, -120);
        await sleep(120);
    }
    if (camera.tilt) {
        await page.mouse.down();
        await page.mouse.move(center.x, center.y + camera.tilt, { steps: 10 });
        await page.mouse.up();
    }
    await sleep(APPLY_MS);
}

// Hides everything but the scene's canvas (the largest one; the dev scope draws small signal canvases).
async function showSceneOnly(page: Page): Promise<void> {
    const found = await page.evaluate(() => {
        const canvases = Array.from(document.querySelectorAll('canvas'));
        const scene = canvases.sort((a, b) => b.width * b.height - a.width * a.height)[0];
        scene?.setAttribute('data-card-capture', '');
        return scene !== undefined;
    });
    if (!found) throw new UserError('The visualizer drew no canvas.');
    await page.addStyleTag({
        content: 'body * { visibility: hidden !important; } [data-card-capture] { visibility: visible !important; }',
    });
}

async function captureVisualizer(
    browser: Browser,
    origin: string,
    viz: string,
    trackPath: string,
    times: readonly number[],
    outDir: string,
): Promise<string[]> {
    const recipe = CARD_RECIPES[viz];
    const context = await browser.newContext({ viewport: VIEWPORT });
    try {
        // A fresh context, so the developer's own saved settings are never read or changed.
        const startEnhanced = !recipe.sliders && !recipe.selects;
        await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [
            ENHANCED_GRAPHICS_KEY,
            String(startEnhanced),
        ] as const);
        // Answered, so the strobe question never covers a capture.
        await context.addInitScript((key) => localStorage.setItem(key, 'false'), STROBE_KEY);
        const page = await context.newPage();
        await page.goto(`${origin}/${viz}`);
        await page.getByRole('dialog', { name: 'Audio source' }).getByLabel('Audio file').setInputFiles(trackPath);
        await waitForPlayback(page);
        const done = page.getByRole('button', { name: 'Done' });
        if (await done.count()) await done.first().click();
        await applySettings(page, recipe);
        await page
            .getByRole('status')
            .filter({ hasText: /^Loading/ })
            .waitFor({ state: 'hidden', timeout: LOADING_TIMEOUT_MS });
        await moveCamera(page, recipe.camera);
        await sleep(SETTLE_MS);
        await showSceneOnly(page);

        const paths: string[] = [];
        for (const seconds of times) {
            await page.evaluate((time) => window.__vizTelemetry?.seek(time), seconds);
            await sleep(AFTER_SEEK_MS);
            const path = join(outDir, frameFileName(viz, seconds));
            await page.screenshot({ path });
            paths.push(path);
        }
        return paths;
    } finally {
        await context.close();
    }
}

async function writeSheet(outDir: string, rows: { viz: string; frames: SheetFrame[] }[]): Promise<string> {
    const layout = layoutSheet(rows);
    const composites: OverlayOptions[] = [];
    for (const tile of layout.tiles) {
        composites.push({
            input: await sharp(tile.path).resize(TILE_WIDTH, TILE_HEIGHT, { fit: 'cover' }).toBuffer(),
            left: tile.left,
            top: tile.top,
        });
        const caption = `<svg width="${TILE_WIDTH}" height="${CAPTION_HEIGHT}"><text x="8" y="23" font-family="Arial" font-size="20" fill="#fff">${escapeXml(tile.caption)}</text></svg>`;
        composites.push({ input: Buffer.from(caption), left: tile.left, top: tile.top - CAPTION_HEIGHT });
    }
    const path = join(outDir, 'sheet.png');
    await sharp({ create: { width: layout.width, height: layout.height, channels: 3, background: '#111' } })
        .composite(composites)
        .png()
        .toFile(path);
    return path;
}

async function main(): Promise<void> {
    const known = VISUALIZATIONS.map((visualization) => visualization.to.slice(1));
    const parsed = parseArgs(process.argv.slice(2), known);
    if (parsed.kind === 'help') {
        console.log(HELP);
        return;
    }
    if (parsed.kind === 'error') throw new UserError(parsed.message);
    const args: CaptureArgs = parsed.args;

    // Check every track before starting anything slow.
    const tracks = new Map<string, string>();
    for (const viz of args.viz) {
        const recipe = CARD_RECIPES[viz];
        if (!recipe) throw new UserError(`No card recipe for "${viz}"; add one to scripts/card-images/recipes.ts.`);
        const trackPath = resolve(args.dir, args.track ?? recipe.track);
        if (!existsSync(trackPath)) {
            throw new UserError(`Track not found: ${trackPath}. Put it in --dir, or explore with --track <file>.`);
        }
        tracks.set(viz, trackPath);
    }
    const outDir = resolve(args.out);
    mkdirSync(outDir, { recursive: true });

    let server: DevServer | undefined;
    let browser: Browser | undefined;
    const stop = () => server?.stop();
    process.once('SIGINT', () => {
        stop();
        process.exit(130);
    });
    try {
        server = await startDevServer();
        browser = await chromium.launch({
            headless: args.headless,
            // The full Chromium build in new headless mode keeps GPU rendering; the default headless shell draws WebGL
            // in software, where enhanced graphics fall back to the standard look.
            channel: args.headless ? 'chromium' : undefined,
            args: ['--autoplay-policy=no-user-gesture-required'],
        });
        const rows: { viz: string; frames: SheetFrame[] }[] = [];
        for (const viz of args.viz) {
            const recipe = CARD_RECIPES[viz];
            const times = frameTimes(args, recipe.seconds);
            const trackPath = tracks.get(viz) ?? '';
            const paths = await captureVisualizer(browser, server.origin, viz, trackPath, times, outDir);
            console.log(`captured ${viz}: ${paths.length} frame${paths.length === 1 ? '' : 's'}`);
            const current = args.track === undefined;
            rows.push({
                viz,
                frames: paths.map((path, i) => ({
                    path,
                    seconds: times[i],
                    current: current && times[i] === recipe.seconds,
                })),
            });
            if (args.install) {
                const target = join(CARD_DIRECTORY, `${viz}.png`);
                copyFileSync(paths[0], target);
                console.log(`  wrote ${target}`);
            }
        }
        if (args.install) {
            console.log(
                'Now run `npm run images` to regenerate the AVIF and WebP variants, and check the landing page.',
            );
        } else {
            console.log(
                `Frames in ${outDir}; contact sheet ${await writeSheet(outDir, rows)} (* marks each card's current frame).`,
            );
        }
    } finally {
        await browser?.close().catch(() => {});
        stop();
    }
}

main().then(
    () => process.exit(0),
    (error: unknown) => {
        process.stderr.write(`${error instanceof UserError ? error.message : String(error)}\n`);
        process.exit(1);
    },
);
