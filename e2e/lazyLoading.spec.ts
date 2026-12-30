import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import type { BundleGraph } from '../scripts/bundles/graphTypes';
import { expect, test } from './fixtures';
import { VISUALIZERS_UNDER_TEST, startVisualizer, type VisualizerUnderTest } from './visualizers';

// Lazy-loading checks: which build files the browser really requests, for the landing page, each visualizer and the
// landing page's intent prefetch. A request is turned into its owner with the build's own bundle graph
// (build/client/bundle-graph.json, written by the client build), by the source modules a chunk holds, never by its file
// name: names are hashed and a chunk can be renamed or merged without any code moving. Runs against a local build only
// (the graph is read from disk), so it is not tagged @smoke.

const GRAPH_PATH = resolve(import.meta.dirname, '../build/client/bundle-graph.json');
const graph: BundleGraph | undefined = existsSync(GRAPH_PATH)
    ? (JSON.parse(readFileSync(GRAPH_PATH, 'utf8')) as BundleGraph)
    : undefined;

test.skip(
    !graph,
    `${GRAPH_PATH} is missing: run \`npm run build\` first (the lazy-loading specs need its bundle graph)`,
);

// What a build file is made of, from the modules that ship in it.
interface Owner {
    file: string;
    // Visualizer names (route path without the slash) with shipped code in the file.
    visualizers: Set<string>;
    // Visualizers whose enhanced-look code or assets the file holds.
    enhanced: Set<string>;
    three: boolean;
    audioHub: boolean;
    // The main-thread rhythm analysis, which loads with the first audio source.
    rhythmAnalyzer: boolean;
    // The visualizer's route module, when the file is its route chunk.
    routeOf: string | null;
}

// The analyzer and the trackers it runs. The tracker and its provider are in the shell on purpose.
const RHYTHM_ANALYSIS = /app\/features\/rhythm\/(rhythmAnalyzer|tempo|beatTracker|meter|boundary)\.ts$/;

const kebabToCamel = (name: string) => name.replace(/-([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());

const NAMES = VISUALIZERS_UNDER_TEST.map(({ path }) => path.slice(1));

function describeSources(file: string, ids: readonly string[], facade: string | null): Owner {
    const owner: Owner = {
        file,
        visualizers: new Set(),
        enhanced: new Set(),
        three: false,
        audioHub: false,
        rhythmAnalyzer: false,
        routeOf: null,
    };
    for (const id of ids) {
        if (id.includes('node_modules/three/')) owner.three = true;
        if (id.includes('app/features/audio/hub/')) owner.audioHub = true;
        if (RHYTHM_ANALYSIS.test(id)) owner.rhythmAnalyzer = true;
        for (const name of NAMES) {
            const folder = `app/features/visualizers/${name}/`;
            const inFolder = id.includes(folder);
            if (inFolder || id.endsWith(`app/routes/${kebabToCamel(name)}Page.tsx`)) owner.visualizers.add(name);
            // `<name>/enhanced/` for code, and `<name>/assets/enhanced/` for textures and models. The `load*.ts` stub in
            // the route chunk (`enhanced/loadCubesEnhanced.ts`) is the dynamic import itself, a few hundred bytes every
            // visit carries, so it does not make the chunk an enhanced one.
            const rest = id.slice(id.indexOf(folder) + folder.length).split('/');
            if (inFolder && rest.includes('enhanced') && !/^load[A-Z]/.test(rest[rest.length - 1])) {
                owner.enhanced.add(name);
            }
        }
    }
    if (facade) {
        owner.routeOf = NAMES.find((name) => facade.endsWith(`app/routes/${kebabToCamel(name)}Page.tsx`)) ?? null;
    }
    return owner;
}

function buildOwners(g: BundleGraph): Map<string, Owner> {
    const owners = new Map<string, Owner>();
    for (const chunk of g.chunks) {
        const shipped = chunk.modules.filter((module) => module.renderedLength > 0).map((module) => module.id);
        owners.set(chunk.file, describeSources(chunk.file, shipped, chunk.facadeModuleId));
        // A stylesheet is owned by the chunk that lists it.
        for (const css of chunk.css) {
            if (!owners.has(css)) owners.set(css, describeSources(css, shipped, null));
        }
    }
    for (const asset of g.assets) {
        owners.set(asset.file, describeSources(asset.file, asset.sources, null));
    }
    return owners;
}

// Every `/assets/*` request the page makes, as build files (`assets/name-hash.js`). A request is timestamped by its
// position in the list, so a test can ask for the ones made after a point.
function recordAssetRequests(page: Page): string[] {
    const files: string[] = [];
    page.on('request', (request) => {
        const { pathname } = new URL(request.url());
        if (pathname.startsWith('/assets/')) files.push(pathname.slice(1));
    });
    return files;
}

function ownersOf(files: readonly string[]): Owner[] {
    const owners = buildOwners(graph!);
    const unique = [...new Set(files)];
    return unique.flatMap((file) => {
        const owner = owners.get(file);
        // A file the graph does not know (for example a font or the worklet) has no owner to check.
        if (!owner) return [];
        if (owner.visualizers.size > 1) {
            throw new Error(
                `${file} holds shipped code of ${[...owner.visualizers].join(' and ')}: a chunk must belong to one visualizer, so split it in the bundler config.`,
            );
        }
        return [owner];
    });
}

const describeOwner = (owner: Owner) =>
    `${owner.file} (${[
        ...owner.visualizers,
        ...(owner.enhanced.size ? ['enhanced'] : []),
        ...(owner.three ? ['three.js'] : []),
        ...(owner.audioHub ? ['audio hub'] : []),
        ...(owner.rhythmAnalyzer ? ['rhythm analyzer'] : []),
    ].join(', ')})`;

const nameOf = (visualizer: VisualizerUnderTest) => visualizer.path.slice(1);

// Waits for the page to stop requesting, so the recording is complete.
async function settle(page: Page): Promise<void> {
    await page.waitForLoadState('networkidle');
}

test('the landing page loads no three.js, visualizer, audio hub, rhythm analyzer or enhanced code', async ({
    page,
}) => {
    const requested = recordAssetRequests(page);
    await page.goto('/');
    await expect(page.getByRole('link', { name: VISUALIZERS_UNDER_TEST[0].name })).toBeVisible();
    await settle(page);

    expect(requested.length, 'the landing page requested no build files at all').toBeGreaterThan(0);
    const forbidden = ownersOf(requested).filter(
        (owner) =>
            owner.three ||
            owner.audioHub ||
            owner.rhythmAnalyzer ||
            owner.visualizers.size > 0 ||
            owner.enhanced.size > 0,
    );
    expect(forbidden.map(describeOwner), 'files the landing page must not request').toEqual([]);
});

for (const visualizer of VISUALIZERS_UNDER_TEST) {
    test(`${visualizer.name} in standard mode loads no other visualizer and no enhanced code`, async ({ page }) => {
        const requested = recordAssetRequests(page);
        await startVisualizer(page, visualizer);
        await settle(page);

        const own = nameOf(visualizer);
        const owners = ownersOf(requested);
        expect(
            owners.some((owner) => owner.routeOf === own),
            `${visualizer.name}'s route chunk was never requested`,
        ).toBe(true);
        const forbidden = owners.filter(
            (owner) => owner.enhanced.size > 0 || [...owner.visualizers].some((name) => name !== own),
        );
        expect(forbidden.map(describeOwner), `files ${visualizer.name} must not request`).toEqual([]);
    });
}

// The first card is enough to show what intent starts; a second one proves it picks the card's own visualizer.
const [target, other] = VISUALIZERS_UNDER_TEST;

// After an intent, the target's route chunk is requested and nothing that belongs only to another visualizer.
async function expectOnlyTargetPrefetched(page: Page, requested: string[], from: number): Promise<void> {
    const own = nameOf(target);
    await expect
        .poll(() => ownersOf(requested.slice(from)).some((owner) => owner.routeOf === own), {
            message: `${target.name}'s route chunk was requested`,
        })
        .toBe(true);
    // The prefetch of a card's route is one batch; give a stray one for another card the same time to show up.
    await page.waitForTimeout(500);
    const foreign = ownersOf(requested.slice(from)).filter((owner) =>
        [...owner.visualizers].some((name) => name !== own),
    );
    expect(foreign.map(describeOwner), `files only another visualizer than ${target.name} needs`).toEqual([]);
}

test.describe('intent prefetch on the landing page', () => {
    test.skip(!other, 'needs two visualizers');

    test('hovering a card starts loading its visualizer', async ({ page }) => {
        const requested = recordAssetRequests(page);
        await page.goto('/');
        await settle(page);
        const from = requested.length;

        await page.getByRole('link', { name: target.name }).hover();
        await expectOnlyTargetPrefetched(page, requested, from);
    });

    test('focusing a card with the keyboard starts loading its visualizer', async ({ page }) => {
        const requested = recordAssetRequests(page);
        await page.goto('/');
        await settle(page);
        const from = requested.length;

        const link = page.getByRole('link', { name: target.name });
        for (let presses = 0; presses < 40; presses++) {
            await page.keyboard.press('Tab');
            if (await link.evaluate((element) => element === document.activeElement)) break;
        }
        await expect(link).toBeFocused();
        await expectOnlyTargetPrefetched(page, requested, from);
    });

    test('asking to save data turns the prefetch off', async ({ page }) => {
        // navigator.connection is Chromium-only and read-only, so the page gets a getter that says saveData is on.
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'connection', { get: () => ({ saveData: true }), configurable: true });
        });
        const requested = recordAssetRequests(page);
        await page.goto('/');
        await settle(page);
        const from = requested.length;

        await page.getByRole('link', { name: target.name }).hover();
        await page.waitForTimeout(1000);
        const started = ownersOf(requested.slice(from)).filter((owner) => owner.visualizers.size > 0 || owner.three);
        expect(started.map(describeOwner), 'files requested although the user asked to save data').toEqual([]);
    });

    test.describe('on a touch screen', () => {
        test.use({ hasTouch: true });

        test('touching a card starts loading its visualizer', async ({ page }) => {
            // A touch screen has no hover, so React Router prefetches on touchstart. The event is dispatched instead of a
            // tap so the page does not navigate away.
            const requested = recordAssetRequests(page);
            await page.goto('/');
            await settle(page);
            const from = requested.length;

            await page.getByRole('link', { name: target.name }).dispatchEvent('touchstart');
            await expectOnlyTargetPrefetched(page, requested, from);
        });
    });
});
