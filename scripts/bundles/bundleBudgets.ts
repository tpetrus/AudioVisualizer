import type { Budgets } from './checkerTypes';

// The size limits of this app's bundles and pages (contract C3 of docs/plans/bundle-budgets). Limits are bytes: the sum
// of each file's gzip size for JS and CSS, and the raw size of every other file. A limit is the size measured on
// 2026-12-27 plus about 5% (decision D8), rounded up to 0.25 kB, so real growth fails and a small fix does not.
// Raise a limit only in the PR that causes the growth, and say why in its description.

// 1 kB = 1000 bytes, as the report prints them.
const KB = 1000;

export const budgets: Budgets = {
    bundles: {
        // Measured 2026-12-27 at 130.38 kB, +5% and 1 kB for the manifest entry of each new visualizer.
        shell: 138 * KB,
        // Measured 2026-12-27 at 12.72 kB, +5% and 1 kB for a new visualizer's landing card.
        landing: 14.5 * KB,
        // Measured 2026-12-27 at 1.61 kB, +5% and 1 kB, because 5% of so little is less than one small component. App
        // code loaded after the first page: the audio guard, the /lab redirect and the slow-frame notice.
        app: 2.75 * KB,
        // Measured 2026-12-27 at 21.95 kB: the rhythm worklet, the rhythm analyzer (7.51 kB, moved here from the shell),
        // the audio hub and the bass gate. All of it loads once a source is chosen.
        audio: 23.25 * KB,
        // Measured 2026-12-27 at 155.49 kB: the one chunk that holds three.js, which the bundler also fills with the
        // settings panel, the stats readouts and the hub layers, so growth in those counts here too.
        three: 163.5 * KB,
        // Measured 2026-12-27 at 16.62 kB: orbit view, shared reactions, post-processing passes and hub signals.
        'viz-shared': 17.5 * KB,
        // Measured 2026-12-27 at 9203.21 kB: the landing card images (PNG originals included) and title banner, and
        // the Inter font.
        'site-media': 9663.5 * KB,
    },
    // A visualizer folder, its route and its enhanced look get these limits with no edit here. They are the
    // second-largest of the six visualizers measured on 2026-12-27, +5%, so at most one needs an exception per kind.
    bundleDefaults: [
        // Largest standard code under it is bass-ink at 29.94 kB; dancing-character is over it, see the exception below.
        { match: 'viz:[^:]+', limit: 31.5 * KB, label: 'visualizer code default' },
        // Second-largest enhanced look is cubes at 5.71 kB.
        { match: 'viz:[^:]+:enhanced', limit: 6 * KB, label: 'visualizer enhanced default' },
        // Models, textures and HDRs by raw size. Only dancing-character is over this; see the exception below.
        { match: 'viz:[^:]+:assets', limit: 2000 * KB, label: 'visualizer assets default' },
    ],
    pages: {
        // Measured 2026-12-27 at 143.36 kB, +5% and 1 kB. This is what a first visit downloads.
        '/': 151.75 * KB,
        // Measured 2026-12-27 at 139.45 kB. A production redirect stub, so it should stay near the shell.
        '/lab': 146.5 * KB,
    },
    pageDefaults: [
        // Second-largest visualizer page is dancing-character at 348.88 kB; bass-ink (349.02 kB) fits under it too.
        { match: '/[^/]+', limit: 354.75 * KB, label: 'visualizer page default' },
    ],
    exceptions: [
        {
            bundle: 'viz:spinning-vortex:enhanced',
            // Measured 2026-12-27 at 6.58 kB, +5%.
            limit: 7 * KB,
            reason: 'Its enhanced look replaces the scene output with a full-screen pass of its own (a 200-line fragment shader and its render-target and bloom pipeline) and adds a GPU dust layer, where the other looks tune a scene they already have.',
        },
        {
            bundle: 'viz:dancing-character',
            // Measured 2026-12-30 at 38.33 kB, +5%.
            limit: 40.25 * KB,
            reason: 'Its intensity show (moving heads, laser fans, formations, drop effects, camera moves and the opt-in strobe with its flash limits) runs in the standard look too, on top of the club, the character loading and the dance logic.',
        },
        {
            bundle: 'viz:dancing-character:assets',
            // Measured 2026-12-27 at 18719.40 kB, +5%.
            limit: 19655.5 * KB,
            reason: 'Four rigged character models (2.1 to 3.1 MB each) and their dance clips, plus the 5.2 MB studio HDR and 2k concrete textures of its enhanced look. They load one at a time on demand, never up front.',
        },
    ],
    // Boundary or dev-only breaks that existed when the check started (decision D21), each removed by the slice in
    // `removedBy`. None are left; new code cannot add one, so keep this empty.
    knownViolations: [],
    // Files at the root of build/client that are not part of any bundle.
    unbudgeted: ['.assetsignore', '_headers', 'bundle-graph.json', 'favicon.ico', 'index.html'],
};
