import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
    bundleConfig,
    chargeFile,
    isDevOnly,
    kebabCase,
    mayImport,
    ownerOf,
    pagesOf,
    parseVizOwner,
    readManifest,
    vizOwner,
} from './bundleMap';
import { budgets } from './bundleBudgets';
import { NEUTRAL, type Charge } from './checkerTypes';
import { BUNDLE_GRAPH_VERSION, type BundleGraph, type GraphAsset, type GraphChunk } from './graphTypes';

const temp: string[] = [];

afterEach(() => {
    for (const dir of temp.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('ownerOf', () => {
    it.each([
        ['app/root.tsx', 'app'],
        ['app/app.css', 'app'],
        ['app/routes/requireAudioLayout.tsx', 'app'],
        ['app/routes/labPage.tsx', 'app'],
        ['app/routes/landingPage.tsx', 'landing'],
        ['app/components/ControlPanel.tsx', 'app'],
        ['app/hooks/useLatestRef.ts', 'app'],
        ['app/hooks/useThreeScene.ts', 'viz-shared'],
        ['app/lib/three/disposeScene.ts', 'viz-shared'],
        ['app/features/settings/enhancedGraphicsStore.ts', 'app'],
        ['app/features/fullscreen/FullscreenLayer.tsx', 'app'],
        ['app/features/landing/VisualizationCard.module.css', 'landing'],
        ['app/features/audio/audioEngine.ts', 'audio'],
        ['app/features/audio/components/SourceChooser.tsx', 'audio'],
        ['app/features/rhythm/rhythmProcessor.worklet.ts', 'audio'],
        ['app/features/audio/hub/bassSource.ts', 'hub'],
        ['app/features/audio/devTelemetry.ts', 'dev-only'],
        ['app/features/audio/devRecordingClock.ts', 'dev-only'],
        ['app/features/audio/audioDevice.ts', 'audio'],
        ['app/features/dev-scope/DevScope.tsx', 'dev-only'],
        ['app/features/visualizers-lab/LabPage.tsx', 'dev-only'],
        ['node_modules/three/build/three.core.js', 'three'],
        ['node_modules/react/index.js', 'app'],
        ['node_modules/react-dom/client.js', 'app'],
        ['node_modules/react-router/dist/production/lib/hooks.js', 'app'],
        ['node_modules/scheduler/index.js', 'app'],
        ['node_modules/@react-router/dev/dist/config/defaults/entry.client.tsx', 'app'],
        ['node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'app'],
        ['app/features/visualizers/meshes/sprayShaders.ts', 'viz-shared'],
        ['app/features/visualizers/shared/renderBudget.ts', 'viz-shared'],
        ['app/features/visualizers/hub-signals/hubSignals.ts', 'viz-shared'],
        ['app/features/visualizers/cubes/useCubesScene.ts', 'viz:cubes'],
        ['app/features/visualizers/cubes/enhanced/CubesEnhancedLook.ts', 'viz:cubes:enhanced'],
        // The loader beside an enhanced look is standard code: it is what imports the look on demand.
        ['app/features/visualizers/cubes/enhanced/loadCubesEnhanced.ts', 'viz:cubes'],
        ['app/features/visualizers/pin-wall/enhanced/loadPinWallEnhanced.ts', 'viz:pin-wall'],
        ['app/features/visualizers/cubes/enhanced/loadModels.ts', 'viz:cubes:enhanced'],
        ['app/features/audio/devices.ts', 'audio'],
        ['app/features/audio/deviceStorage.ts', 'audio'],
        [
            'app/features/visualizers/dancing-character/assets/characters/wario/model.glb',
            'viz:dancing-character:assets',
        ],
        ['app/features/visualizers/spinning-vortex/enhanced/assets/stone-albedo.webp', 'viz:spinning-vortex:assets'],
        ['app/routes/bassInkPage.tsx', 'viz:bass-ink'],
        ['app/routes/trioColorWavePage.tsx', 'viz:trio-color-wave'],
    ])('%s is owned by %s', (id, expected) => {
        expect(ownerOf(id)).toBe(expected);
    });

    it.each([
        'rolldown/runtime.js',
        'vite/preload-helper.js',
        'virtual:react-router/server-build',
        'package.json',
        'node_modules/three/examples/jsm/loaders/GLTFLoader.js',
    ])('%s is neutral', (id) => {
        expect(ownerOf(id)).toBe(NEUTRAL);
    });

    it.each([
        'node_modules/left-pad/index.js',
        'app/features/mystery/thing.ts',
        'app/features/visualizers/loose.ts',
        'app/routes/notARoute.tsx',
        'app/test/fakes.ts',
        'app/unknown.ts',
        'src/other.ts',
    ])('%s is unowned', (id) => {
        expect(ownerOf(id)).toBeNull();
    });

    it('gives a new visualizer folder and its route an owner and default limits with no edit', () => {
        expect(ownerOf('app/features/visualizers/pin-wall/pinWallScene.ts')).toBe('viz:pin-wall');
        expect(ownerOf('app/features/visualizers/pin-wall/enhanced/pinWallLook.ts')).toBe('viz:pin-wall:enhanced');
        expect(ownerOf('app/features/visualizers/pin-wall/assets/pins.glb')).toBe('viz:pin-wall:assets');
        expect(ownerOf('app/routes/pinWallPage.tsx')).toBe('viz:pin-wall');

        const limitFor = (name: string, defaults: typeof budgets.bundleDefaults) =>
            defaults.find((entry) => new RegExp(`^(?:${entry.match})$`).test(name))?.label;
        expect(limitFor('viz:pin-wall', budgets.bundleDefaults)).toBe('visualizer code default');
        expect(limitFor('viz:pin-wall:enhanced', budgets.bundleDefaults)).toBe('visualizer enhanced default');
        expect(limitFor('viz:pin-wall:assets', budgets.bundleDefaults)).toBe('visualizer assets default');
        expect(limitFor('/pin-wall', budgets.pageDefaults)).toBe('visualizer page default');
        // Fixed bundles are not caught by the visualizer defaults.
        expect(limitFor('shell', budgets.bundleDefaults)).toBeUndefined();
        expect(limitFor('viz-shared', budgets.bundleDefaults)).toBeUndefined();
    });

    it('converts route names and parses visualizer owners', () => {
        expect(kebabCase('trioColorWave')).toBe('trio-color-wave');
        expect(kebabCase('cubes')).toBe('cubes');
        expect(vizOwner('a')).toBe('viz:a');
        expect(vizOwner('a', 'enhanced')).toBe('viz:a:enhanced');
        expect(parseVizOwner('viz:a:assets')).toEqual({ name: 'a', part: 'assets' });
        expect(parseVizOwner('viz:a')).toEqual({ name: 'a', part: 'code' });
        expect(parseVizOwner('viz-shared')).toBeNull();
        expect(isDevOnly('dev-only')).toBe(true);
        expect(isDevOnly('app')).toBe(false);
    });
});

describe('mayImport', () => {
    const rule = (from: string, to: string, dynamic = false) => mayImport(from, to, dynamic);

    it('lets app, landing and audio import one another and nothing heavier', () => {
        for (const from of ['app', 'landing', 'audio']) {
            for (const to of ['app', 'landing', 'audio']) expect(rule(from, to)).toBe(true);
            for (const to of ['three', 'viz-shared', 'viz:cubes', 'viz:cubes:enhanced'])
                expect(rule(from, to, true)).toBe(false);
        }
    });

    it('lets the hub be imported only dynamically from app, landing and audio', () => {
        for (const from of ['app', 'landing', 'audio']) {
            expect(rule(from, 'hub', true)).toBe(true);
            expect(rule(from, 'hub', false)).toBe(false);
        }
    });

    it('limits what the hub and three may import', () => {
        expect(rule('hub', 'audio')).toBe(true);
        expect(rule('hub', 'three')).toBe(true);
        expect(rule('hub', 'viz-shared')).toBe(false);
        expect(rule('hub', 'viz:cubes')).toBe(false);
        expect(rule('three', 'audio')).toBe(false);
    });

    it('lets shared visualizer code import the app, audio, hub and three but never a visualizer', () => {
        for (const to of ['app', 'audio', 'hub', 'three']) expect(rule('viz-shared', to)).toBe(true);
        expect(rule('viz-shared', 'landing')).toBe(false);
        expect(rule('viz-shared', 'viz:cubes')).toBe(false);
        expect(rule('viz-shared', 'viz:cubes:enhanced', true)).toBe(false);
    });

    it('lets a visualizer import the shared layers, and its own enhanced look only dynamically', () => {
        for (const to of ['app', 'landing', 'audio', 'hub', 'three', 'viz-shared'])
            expect(rule('viz:cubes', to)).toBe(true);
        expect(rule('viz:cubes', 'viz:cubes:enhanced', true)).toBe(true);
        expect(rule('viz:cubes', 'viz:cubes:enhanced', false)).toBe(false);
        expect(rule('viz:cubes', 'viz:cubes:assets')).toBe(true);
        expect(rule('viz:cubes', 'viz:bass-ink')).toBe(false);
        expect(rule('viz:cubes', 'viz:bass-ink:enhanced', true)).toBe(false);
        expect(rule('viz:cubes', 'dev-only')).toBe(false);
    });

    it('lets an enhanced look import its visualizer and what it may import, never another visualizer', () => {
        expect(rule('viz:cubes:enhanced', 'viz:cubes')).toBe(true);
        expect(rule('viz:cubes:enhanced', 'viz:cubes:assets')).toBe(true);
        expect(rule('viz:cubes:enhanced', 'three')).toBe(true);
        expect(rule('viz:cubes:enhanced', 'viz-shared')).toBe(true);
        expect(rule('viz:cubes:enhanced', 'viz:bass-ink')).toBe(false);
        expect(rule('viz:cubes:assets', 'viz:cubes')).toBe(false);
        expect(rule('viz:cubes:assets', 'viz:cubes:enhanced', true)).toBe(false);
    });

    it('lets nothing import dev-only code, and does not constrain what dev-only code imports', () => {
        for (const from of ['app', 'landing', 'audio', 'hub', 'three', 'viz-shared', 'viz:cubes']) {
            expect(rule(from, 'dev-only')).toBe(false);
        }
        expect(rule('dev-only', 'audio')).toBe(true);
    });

    it('rejects an owner it does not know', () => {
        expect(rule('mystery', 'app')).toBe(false);
    });

    it('is the config used by the checker', () => {
        expect(bundleConfig.mayImport('app', 'hub', true, 'a', 'b')).toBe(true);
        expect(bundleConfig.mayImport('app', 'hub', false, 'a', 'b')).toBe(false);
        expect(bundleConfig.ownerOf).toBe(ownerOf);
        expect(bundleConfig.isDevOnly('dev-only')).toBe(true);
    });
});

function chunk(file: string, modules: [string, number][], extra: Partial<GraphChunk> = {}): GraphChunk {
    return {
        file,
        name: file,
        isEntry: false,
        isDynamicEntry: false,
        facadeModuleId: null,
        modules: modules.map(([id, renderedLength]) => ({ id, renderedLength })),
        imports: [],
        dynamicImports: [],
        css: [],
        assets: [],
        ...extra,
    };
}

function writeBuild(manifest: object | null): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-map-'));
    temp.push(dir);
    fs.mkdirSync(path.join(dir, 'assets'));
    if (manifest) {
        fs.writeFileSync(
            path.join(dir, 'assets/manifest-abc.js'),
            `window.__reactRouterManifest=${JSON.stringify(manifest)};`,
        );
    }
    return dir;
}

const manifest = {
    entry: { module: '/assets/entry.js', imports: ['/assets/react.js'], css: [] },
    routes: {
        root: {
            id: 'root',
            path: '',
            module: '/assets/root.js',
            imports: ['/assets/react.js', '/assets/ctx.js'],
            css: ['/assets/root.css', '/assets/ctx.css#'],
        },
        'routes/landingPage': {
            id: 'routes/landingPage',
            parentId: 'root',
            index: true,
            module: '/assets/landing.js',
            imports: ['/assets/ctx.js', '/assets/dialog.js'],
            css: ['/assets/landing.css'],
        },
        'routes/requireAudioLayout': {
            id: 'routes/requireAudioLayout',
            parentId: 'root',
            module: '/assets/layout.js',
            imports: [],
        },
        'routes/cubesPage': {
            id: 'routes/cubesPage',
            parentId: 'routes/requireAudioLayout',
            path: '/cubes',
            module: '/assets/cubes.js',
            imports: ['/assets/controls.js'],
            css: ['/assets/controls.css#'],
        },
        'routes/labPage': {
            id: 'routes/labPage',
            parentId: 'routes/requireAudioLayout',
            path: '/lab',
            module: '/assets/lab.js',
            imports: [],
            clientLoaderModule: '/assets/lab-loader.js',
        },
    },
};

const graph: BundleGraph = {
    version: BUNDLE_GRAPH_VERSION,
    chunks: [
        chunk('assets/entry.js', [['node_modules/react-dom/client.js', 5]], { imports: ['assets/react.js'] }),
        chunk('assets/react.js', [['node_modules/react/index.js', 5]]),
        chunk(
            'assets/root.js',
            [
                ['app/root.tsx', 5],
                ['app/features/audio/audioEngine.ts', 5],
            ],
            { imports: ['assets/react.js', 'assets/ctx.js'], css: ['assets/root.css'] },
        ),
        chunk(
            'assets/ctx.js',
            [
                ['app/features/audio/audioEngineContext.ts', 5],
                ['vite/preload-helper.js', 5],
            ],
            { css: ['assets/ctx.css'] },
        ),
        chunk('assets/landing.js', [['app/routes/landingPage.tsx', 5]], {
            imports: ['assets/ctx.js', 'assets/dialog.js'],
            css: ['assets/landing.css'],
        }),
        chunk('assets/dialog.js', [['app/components/AudioSourceDialog.tsx', 5]]),
        chunk('assets/layout.js', [['app/routes/requireAudioLayout.tsx', 5]]),
        chunk(
            'assets/cubes.js',
            [
                ['app/routes/cubesPage.tsx', 5],
                ['app/features/visualizers/cubes/cubes.ts', 5],
                ['app/features/visualizers/cubes/assets/logo.png', 1],
            ],
            { imports: ['assets/controls.js'] },
        ),
        chunk(
            'assets/controls.js',
            [
                ['app/components/ControlPanel.tsx', 5],
                ['node_modules/three/build/three.core.js', 5],
            ],
            { css: ['assets/controls.css'] },
        ),
        chunk('assets/cubes-look.js', [
            ['app/features/visualizers/cubes/enhanced/CubesEnhancedLook.ts', 5],
            ['app/features/visualizers/cubes/assets/hdr.hdr', 1],
        ]),
        chunk('assets/mixed.js', [
            ['app/features/visualizers/cubes/a.ts', 5],
            ['app/features/visualizers/bass-ink/b.ts', 5],
        ]),
        chunk('assets/mixed-enhanced.js', [
            ['app/features/visualizers/cubes/enhanced/a.ts', 5],
            ['app/features/visualizers/cubes/b.ts', 5],
        ]),
        chunk('assets/hub.js', [
            ['app/features/audio/hub/audioHub.ts', 5],
            ['app/features/rhythm/bass.ts', 5],
        ]),
        chunk('assets/shared.js', [
            ['app/features/visualizers/shared/renderBudget.ts', 5],
            ['app/features/audio/hub/x.ts', 5],
        ]),
        chunk('assets/late-notice.js', [
            ['app/features/settings/SlowFrameNotice.tsx', 5],
            ['app/features/audio/RequireAudio.tsx', 5],
            ['app/features/audio/hub/useAudioHub.ts', 5],
            ['vite/preload-helper.js', 5],
        ]),
        chunk('assets/app-and-shared.js', [
            ['app/components/Badge.tsx', 5],
            ['app/lib/three/orbitView.ts', 5],
        ]),
        chunk('assets/neutral-only.js', [['package.json', 5]]),
        chunk('assets/only-assets.js', [['app/features/visualizers/cubes/assets/a.png', 5]]),
        chunk('assets/lab.js', [['app/routes/labPage.tsx', 5]]),
    ],
    assets: [
        { file: 'assets/root.css', sources: ['app/root.tsx'] },
        { file: 'assets/ctx.css', sources: [] },
        { file: 'assets/landing.css', sources: ['app/routes/landingPage.tsx'] },
        { file: 'assets/controls.css', sources: [] },
        { file: 'assets/orphan.css', sources: [] },
        { file: 'assets/rhythmProcessor.worklet-abc.js', sources: [] },
        { file: 'assets/model-1.glb', sources: ['app/features/visualizers/cubes/assets/model.glb'] },
        { file: 'assets/font.woff2', sources: ['node_modules/@fontsource-variable/inter/files/inter.woff2'] },
        {
            file: 'assets/both.bin',
            sources: ['app/features/visualizers/cubes/assets/a.glb', 'app/features/visualizers/bass-ink/assets/b.glb'],
        },
        { file: 'assets/stray.glb', sources: ['app/features/audio/stray.glb'] },
        { file: 'assets/nosource.glb', sources: [] },
    ],
    edges: [],
};

function charge(file: string, dir: string): Charge {
    return chargeFile({
        file,
        chunk: graph.chunks.find((entry) => entry.file === file),
        asset: graph.assets.find((entry: GraphAsset) => entry.file === file),
        graph,
        buildDir: dir,
    });
}

describe('chargeFile', () => {
    it('charges by loading path first, then by contents', () => {
        const dir = writeBuild(manifest);
        expect(charge('assets/entry.js', dir)).toEqual({ bundle: 'shell' });
        expect(charge('assets/react.js', dir)).toEqual({ bundle: 'shell' });
        expect(charge('assets/root.js', dir)).toEqual({ bundle: 'shell' });
        // Shared with the landing route but already needed by the shell, so it is the shell's.
        expect(charge('assets/ctx.js', dir)).toEqual({ bundle: 'shell' });
        expect(charge('assets/landing.js', dir)).toEqual({ bundle: 'landing' });
        expect(charge('assets/dialog.js', dir)).toEqual({ bundle: 'landing' });
        expect(charge('assets/cubes.js', dir)).toEqual({ bundle: 'viz:cubes' });
        expect(charge('assets/cubes-look.js', dir)).toEqual({ bundle: 'viz:cubes:enhanced' });
        expect(charge('assets/mixed.js', dir)).toEqual({
            error: 'the chunk mixes code of the visualizers bass-ink and cubes',
        });
        // Code of the standard look in the same chunk makes it standard.
        expect(charge('assets/mixed-enhanced.js', dir)).toEqual({ bundle: 'viz:cubes' });
        expect(charge('assets/controls.js', dir)).toEqual({ bundle: 'three' });
        expect(charge('assets/hub.js', dir)).toEqual({ bundle: 'audio' });
        expect(charge('assets/shared.js', dir)).toEqual({ bundle: 'viz-shared' });
        expect(charge('assets/neutral-only.js', dir)).toEqual({ bundle: 'viz-shared' });
        expect(charge('assets/only-assets.js', dir)).toEqual({ bundle: 'viz:cubes' });
    });

    it('charges app code loaded after the first page to app, not to the shared visualizer code', () => {
        const dir = writeBuild(manifest);
        expect(charge('assets/layout.js', dir)).toEqual({ bundle: 'app' });
        expect(charge('assets/lab.js', dir)).toEqual({ bundle: 'app' });
        expect(charge('assets/late-notice.js', dir)).toEqual({ bundle: 'app' });
        expect(charge('assets/app-and-shared.js', dir)).toEqual({ bundle: 'viz-shared' });
    });

    it('charges a chunk by owners alone when there is no manifest', () => {
        const dir = writeBuild(null);
        expect(charge('assets/landing.js', dir)).toEqual({ bundle: 'app' });
        expect(charge('assets/cubes.js', dir)).toEqual({ bundle: 'viz:cubes' });
    });

    it('charges a stylesheet to the bundle of the chunks that list it', () => {
        const dir = writeBuild(manifest);
        expect(charge('assets/root.css', dir)).toEqual({ bundle: 'shell' });
        expect(charge('assets/ctx.css', dir)).toEqual({ bundle: 'shell' });
        expect(charge('assets/landing.css', dir)).toEqual({ bundle: 'landing' });
        expect(charge('assets/controls.css', dir)).toEqual({ bundle: 'three' });
        expect(charge('assets/orphan.css', dir)).toEqual({ error: 'no chunk references this stylesheet' });

        const shared: BundleGraph = {
            ...graph,
            chunks: [
                chunk('assets/a.js', [['app/features/visualizers/cubes/a.ts', 5]], { css: ['assets/both.css'] }),
                chunk('assets/b.js', [['app/features/visualizers/bass-ink/b.ts', 5]], { css: ['assets/both.css'] }),
                chunk(
                    'assets/m.js',
                    [
                        ['app/features/visualizers/cubes/a.ts', 5],
                        ['app/features/visualizers/bass-ink/b.ts', 5],
                    ],
                    { css: ['assets/m.css'] },
                ),
            ],
            assets: [],
        };
        const context = (file: string) => ({ file, asset: { file, sources: [] }, graph: shared, buildDir: dir });
        expect(chargeFile(context('assets/both.css'))).toEqual({
            error: 'chunks of viz:bass-ink and viz:cubes share this stylesheet',
        });
        expect(chargeFile(context('assets/m.css'))).toEqual({
            error: 'the chunk mixes code of the visualizers bass-ink and cubes',
        });
    });

    it('charges a worker to the bundle of the chunks that reference it', () => {
        const dir = writeBuild(manifest);
        const workers: BundleGraph = {
            ...graph,
            chunks: [
                chunk('assets/a.js', [['app/features/visualizers/cubes/a.ts', 5]], {
                    assets: ['assets/probe.worker-1.js'],
                }),
                chunk('assets/b.js', [['app/features/visualizers/bass-ink/b.ts', 5]], {
                    assets: ['assets/both.worker-1.js'],
                }),
                chunk('assets/c.js', [['app/features/visualizers/cubes/c.ts', 5]], {
                    assets: ['assets/both.worker-1.js'],
                }),
            ],
            assets: [],
        };
        const context = (file: string) => ({ file, asset: { file, sources: [] }, graph: workers, buildDir: dir });
        expect(chargeFile(context('assets/probe.worker-1.js'))).toEqual({ bundle: 'viz:cubes' });
        expect(chargeFile(context('assets/both.worker-1.js'))).toEqual({
            error: 'chunks of viz:bass-ink and viz:cubes share this worker',
        });
        expect(chargeFile(context('assets/orphan.worker-1.js'))).toEqual({ error: 'no chunk references this worker' });
    });

    it('claims the worklet by name and media by the owner of its sources', () => {
        const dir = writeBuild(manifest);
        expect(charge('assets/rhythmProcessor.worklet-abc.js', dir)).toEqual({ bundle: 'audio' });
        expect(charge('assets/model-1.glb', dir)).toEqual({ bundle: 'viz:cubes:assets' });
        expect(charge('assets/font.woff2', dir)).toEqual({ bundle: 'site-media' });
        expect(charge('assets/both.bin', dir)).toEqual({
            error: 'its sources belong to viz:bass-ink:assets and viz:cubes:assets',
        });
        expect(charge('assets/stray.glb', dir)).toEqual({
            error: 'its source app/features/audio/stray.glb is not under a visualizer folder',
        });
        expect(charge('assets/nosource.glb', dir)).toEqual({
            error: 'the asset has no source file to find an owner from',
        });
    });

    it('claims the manifest and public files that are outside the graph', () => {
        const dir = writeBuild(manifest);
        expect(charge('assets/manifest-abc.js', dir)).toEqual({ bundle: 'shell' });
        expect(charge('visualization-images/cubes-640.avif', dir)).toEqual({ bundle: 'site-media' });
        expect(charge('title-banner-2x.png', dir)).toEqual({ bundle: 'site-media' });
        expect(charge('robots.txt', dir)).toEqual({ error: 'no rule claims this file; it is not in the bundle graph' });
    });
});

describe('pagesOf', () => {
    it('makes one page per route with a path or index, with the root and layout files of its ancestry', () => {
        const dir = writeBuild(manifest);
        const pages = pagesOf(dir);
        expect(pages.map((page) => page.name)).toEqual(['/', '/cubes', '/lab']);
        const home = pages.find((page) => page.name === '/')!;
        expect(home.files).toEqual(
            expect.arrayContaining([
                'assets/manifest-abc.js',
                'assets/entry.js',
                'assets/react.js',
                'assets/root.js',
                'assets/root.css',
                'assets/landing.js',
                'assets/landing.css',
            ]),
        );
        // CSS references end with `#` and every path starts with `/` in the manifest; neither is a file name.
        expect(home.files).toContain('assets/ctx.css');
        expect(home.files.some((file) => file.startsWith('/') || file.endsWith('#'))).toBe(false);
        const cubes = pages.find((page) => page.name === '/cubes')!;
        expect(cubes.files).toEqual(
            expect.arrayContaining(['assets/layout.js', 'assets/cubes.js', 'assets/controls.css']),
        );
        expect(cubes.files).not.toContain('assets/landing.js');
        const lab = pages.find((page) => page.name === '/lab')!;
        expect(lab.files).toContain('assets/lab-loader.js');
        expect(bundleConfig.pagesOf(dir, graph)).toEqual(pages);
    });

    it('nests an index route under the path of its parent', () => {
        const dir = writeBuild({
            entry: { module: '/assets/entry.js' },
            routes: {
                root: { id: 'root', path: '', module: '/assets/root.js' },
                'routes/parent': {
                    id: 'routes/parent',
                    parentId: 'root',
                    path: 'section/',
                    module: '/assets/parent.js',
                },
                'routes/child': {
                    id: 'routes/child',
                    parentId: 'routes/parent',
                    index: true,
                    module: '/assets/child.js',
                },
            },
        });
        expect(pagesOf(dir).map((page) => page.name)).toEqual(['/section', '/section']);
    });

    it('throws without a manifest', () => {
        expect(() => pagesOf(writeBuild(null))).toThrow(/manifest is missing.*npm run build/);
        expect(readManifest(writeBuild(null))).toBeNull();
        expect(readManifest(path.join(os.tmpdir(), 'bundle-map-no-such-dir'))).toBeNull();
    });
});
