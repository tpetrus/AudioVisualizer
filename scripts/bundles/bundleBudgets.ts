import type { Budgets } from './checkerTypes';

// The size limits of this app's bundles and pages (contract C3 of docs/plans/bundle-budgets). Limits are bytes: the sum
// of each file's gzip size for JS and CSS, and the raw size of every other file. A limit is the size measured on
// 2026-12-27 plus about 5% (decision D8), rounded up to 0.25 kB, so real growth fails and a small fix does not.
// Raise a limit only in the PR that causes the growth, and say why in its description.

// 1 kB = 1000 bytes, as the report prints them.
const KB = 1000;

export const budgets: Budgets = {
    bundles: {
        // Measured 2026-12-27 at 137.19 kB, +5% and 1 kB for the manifest entry of each new visualizer.
        shell: 145.25 * KB,
        // Measured 2026-12-27 at 12.71 kB, +5% and 1 kB for a new visualizer's landing card.
        landing: 14.5 * KB,
        // Measured 2026-12-27 at 11.05 kB.
        audio: 11.75 * KB,
        // Measured 2026-12-27 at 155.50 kB. Includes three.js itself and the shared controls chunk that imports it.
        three: 163.5 * KB,
        // Measured 2026-12-27 at 14.43 kB.
        'viz-shared': 15.25 * KB,
        // Measured 2026-12-27 at 6585.79 kB: the landing card images and title banner, and the Inter font.
        'site-media': 6915.25 * KB,
    },
    // A visualizer folder, its route and its enhanced look get these limits with no edit here. They are the
    // second-largest of the five visualizers measured on 2026-12-27, +5%, so at most one needs an exception per kind.
    bundleDefaults: [
        // Second-largest standard code is bass-ink at 29.76 kB; dancing-character (29.93 kB) fits under it too.
        { match: 'viz:[^:]+', limit: 31.25 * KB, label: 'visualizer code default' },
        // Second-largest enhanced look is cubes at 5.56 kB.
        { match: 'viz:[^:]+:enhanced', limit: 6 * KB, label: 'visualizer enhanced default' },
        // Models, textures and HDRs by raw size. Only spinning-vortex (505 kB) is under this; see the exception below.
        { match: 'viz:[^:]+:assets', limit: 2000 * KB, label: 'visualizer assets default' },
    ],
    pages: {
        // Measured 2026-12-27 at 149.90 kB, +5% and 1 kB. This is what a first visit downloads.
        '/': 158.5 * KB,
        // Measured 2026-12-27 at 146.26 kB. A production redirect stub, so it should stay near the shell.
        '/lab': 153.75 * KB,
    },
    pageDefaults: [
        // Second-largest visualizer page is dancing-character at 344.16 kB; bass-ink (349.43 kB) fits under it too.
        { match: '/[^/]+', limit: 361.5 * KB, label: 'visualizer page default' },
    ],
    exceptions: [
        {
            bundle: 'viz:spinning-vortex:enhanced',
            // Measured 2026-12-27 at 7.01 kB, +5%.
            limit: 7.5 * KB,
            reason: 'Its enhanced look is a full-screen HDR pass of its own: a 330-line output fragment shader, a render-target and bloom pipeline and the loaders for its three textures, where the other looks tune a scene they already have.',
        },
        {
            bundle: 'viz:dancing-character:assets',
            // Measured 2026-12-27 at 18719.40 kB, +5%.
            limit: 19700 * KB,
            reason: 'Four rigged character models (2.1 to 3.1 MB each) and their dance clips, plus the 5.2 MB studio HDR and 2k concrete textures of its enhanced look. They load one at a time on demand, never up front.',
        },
    ],
    // Breaks that already exist on main when the check starts (decision D21). New code cannot add one; each is removed
    // by the slice named in `removedBy`, which deletes its entry here.
    knownViolations: [
        {
            rule: 'boundary',
            from: 'app/features/visualizers/meshes/sprayShaders.ts',
            to: 'app/features/visualizers/bass-ink/bassInkSceneConfig.ts',
            reason: 'The shared spray shader reads bass-ink constants, so shared code depends on one visualizer.',
            removedBy: 'S3',
        },
        {
            rule: 'boundary',
            from: 'app/features/visualizers/spinning-vortex/spinningVortexTravel.ts',
            to: 'app/features/visualizers/bass-ink/aurora/auroraDrive.ts',
            reason: 'Spinning vortex reuses the bass-ink aurora drive; S3 moves it to visualizers/shared/aurora.',
            removedBy: 'S3',
        },
        {
            rule: 'boundary',
            from: 'app/features/visualizers/spinning-vortex/spinningVortexTravel.ts',
            to: 'app/features/visualizers/bass-ink/aurora/auroraMapping.ts',
            reason: 'Spinning vortex reuses the bass-ink aurora mapping; S3 moves it to visualizers/shared/aurora.',
            removedBy: 'S3',
        },
        {
            rule: 'dev-only',
            from: 'app/features/audio/devTelemetry.ts',
            reason: 'Ships 193 rendered bytes: the module is imported by the hub and by every scene, and its no-op entry points survive tree-shaking.',
            removedBy: 'S8',
        },
    ],
    // Files at the root of build/client that are not part of any bundle.
    unbudgeted: ['.assetsignore', '_headers', 'bundle-graph.json', 'favicon.ico', 'index.html'],
};
