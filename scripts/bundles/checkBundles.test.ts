import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { checkBundles, formatConsole, formatKb, formatMarkdown, writeStepSummary, type Report } from './checkBundles';
import { NEUTRAL, type BundleConfig, type Budgets, type Charge, type FileContext } from './checkerTypes';
import { BUNDLE_GRAPH_VERSION, type BundleGraph, type GraphChunk } from './graphTypes';

// The checker is specced against tiny hand-written builds and a fake config, so it stays free of this app's names.

const temp: string[] = [];

afterEach(() => {
    for (const dir of temp.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function chunk(file: string, modules: [string, number][], extra: Partial<GraphChunk> = {}): GraphChunk {
    return {
        file,
        name: path.basename(file),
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

function graphOf(parts: Partial<BundleGraph>): BundleGraph {
    return { version: BUNDLE_GRAPH_VERSION, chunks: [], assets: [], edges: [], ...parts };
}

// Writes a build directory: the graph plus every file, whose content decides its size.
function build(graph: BundleGraph | null, files: Record<string, string>): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-check-'));
    temp.push(dir);
    if (graph) fs.writeFileSync(path.join(dir, 'bundle-graph.json'), JSON.stringify(graph));
    for (const [file, content] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
        fs.writeFileSync(path.join(dir, file), content);
    }
    return dir;
}

const gz = (text: string) => zlib.gzipSync(text, { level: 9 }).length;

function owner(id: string): string | null {
    if (id.startsWith('src/a/')) return 'a';
    if (id.startsWith('src/b/')) return 'b';
    if (id.startsWith('src/lazy/')) return 'lazy';
    if (id.startsWith('src/va/')) return 'viz:a';
    if (id.startsWith('src/vb/')) return 'viz:b';
    if (id.startsWith('src/dev/')) return 'dev';
    if (id.startsWith('helpers/')) return NEUTRAL;
    return null;
}

const emptyBudgets: Budgets = {
    bundles: {},
    bundleDefaults: [],
    pages: {},
    pageDefaults: [],
    exceptions: [],
    knownViolations: [],
    unbudgeted: ['bundle-graph.json', 'index.html'],
};

function configOf(budgets: Partial<Budgets> = {}, pages: BundleConfig['pagesOf'] = () => []): BundleConfig {
    return {
        ownerOf: owner,
        isDevOnly: (name) => name === 'dev',
        // `a` may not import `b`, and nothing may import `lazy` statically.
        mayImport: (from, to, dynamic) => !(from === 'a' && to === 'b') && !(to === 'lazy' && !dynamic),
        chargeFile(context: FileContext): Charge {
            const { chunk: found, asset, file } = context;
            if (found) {
                const names = new Set(
                    found.modules
                        .filter((module) => module.renderedLength > 0)
                        .map((module) => owner(module.id))
                        .filter((name): name is string => name !== null && name !== NEUTRAL),
                );
                const visualizers = [...names].filter((name) => name.startsWith('viz:'));
                if (visualizers.length > 1) return { error: `the chunk mixes ${visualizers.join(' and ')}` };
                return { bundle: [...names][0] ?? 'misc' };
            }
            if (asset) return { bundle: 'media' };
            if (file === 'manifest.js') return { bundle: 'shell' };
            return { error: 'no rule claims it' };
        },
        pagesOf: pages,
        budgets: { ...emptyBudgets, ...budgets },
    };
}

function messages(report: Report): string[] {
    return report.problems.map((problem) => problem.message);
}

describe('checkBundles', () => {
    it('sums gzip for scripts and raw bytes for media, and passes within limits', () => {
        const script = 'console.log("hello world");\n'.repeat(50);
        const dir = build(
            graphOf({
                chunks: [chunk('assets/a.js', [['src/a/one.ts', 10]])],
                assets: [{ file: 'assets/m.glb', sources: ['src/a/m.glb'] }],
            }),
            { 'assets/a.js': script, 'assets/m.glb': 'x'.repeat(300), 'index.html': '<html>' },
        );
        const report = checkBundles(dir, configOf({ bundles: { a: 5000, media: 400 } }));
        expect(report.problems).toEqual([]);
        expect(report.bundles).toEqual([
            expect.objectContaining({ name: 'a', size: gz(script), limit: 5000, label: 'fixed' }),
            expect.objectContaining({ name: 'media', size: 300, limit: 400, percent: 75 }),
        ]);
    });

    it('reports a missing graph and says to build', () => {
        const report = checkBundles(build(null, { 'assets/a.js': 'x' }), configOf());
        expect(messages(report)).toEqual([expect.stringContaining('bundle-graph.json is missing')]);
        expect(report.problems[0].fix).toContain('npm run build');
    });

    it('reports a graph of another version and says to rebuild', () => {
        const graph = { ...graphOf({}), version: 0 } as unknown as BundleGraph;
        const report = checkBundles(build(graph, { 'assets/a.js': 'x' }), configOf());
        expect(messages(report)).toEqual([expect.stringContaining('is version 0')]);
        expect(report.problems[0].fix).toContain('Rebuild');
    });

    it('turns an error from the page list into a problem', () => {
        const dir = build(graphOf({}), {});
        const throwing = () => {
            throw new Error('manifest gone');
        };
        const report = checkBundles(dir, configOf({}, throwing));
        expect(messages(report)).toEqual(['cannot list the pages: manifest gone']);
        expect(report.problems[0].fix).toContain('npm run build');
    });

    it('reports a stale graph when a script is not in it, by content and not by time', () => {
        const dir = build(graphOf({ chunks: [chunk('assets/a.js', [['src/a/one.ts', 1]])] }), {
            'assets/a.js': 'a',
            'assets/new-chunk.js': 'b',
        });
        const report = checkBundles(dir, configOf({ bundles: { a: 100 } }));
        expect(messages(report)).toEqual([expect.stringContaining('stale bundle-graph.json: assets/new-chunk.js')]);
        expect(report.problems[0].fix).toContain('Rebuild');
        expect(report.bundles).toEqual([]);
    });

    it('reports a stale graph when a graph file is not in the build', () => {
        const dir = build(graphOf({ chunks: [chunk('assets/gone.js', [['src/a/one.ts', 1]])] }), {});
        expect(messages(checkBundles(dir, configOf()))).toEqual([
            expect.stringContaining('assets/gone.js is in the graph'),
        ]);
    });

    it('accepts a script outside the graph that the config claims', () => {
        const dir = build(graphOf({ chunks: [chunk('assets/a.js', [['src/a/one.ts', 1]])] }), {
            'assets/a.js': 'a',
            'manifest.js': 'm',
        });
        const report = checkBundles(dir, configOf({ bundles: { a: 100, shell: 100 } }));
        expect(report.problems).toEqual([]);
    });

    it('names the bundle, size, limit, overage and largest files when a bundle is over', () => {
        const big = crypto.randomBytes(400).toString('hex');
        const dir = build(
            graphOf({
                chunks: [
                    chunk('assets/big.js', [['src/a/one.ts', 5]]),
                    chunk('assets/small.js', [['src/a/two.ts', 5]]),
                ],
            }),
            { 'assets/big.js': big, 'assets/small.js': 'small' },
        );
        const report = checkBundles(dir, configOf({ bundles: { a: 100 } }));
        const text = messages(report)[0];
        expect(report.problems).toHaveLength(1);
        expect(text).toContain('bundle a is');
        expect(text).toContain(`${formatKb(gz(big) + gz('small'))}`);
        expect(text).toContain('over its 0.10 kB limit by');
        expect(text.indexOf('assets/big.js')).toBeLessThan(text.indexOf('assets/small.js'));
        expect(report.problems[0].fix).toContain('bundleBudgets.ts');
    });

    it('needs a limit: fixed, matching default, or exception, in that precedence', () => {
        const dir = build(
            graphOf({
                chunks: [
                    chunk('assets/a.js', [['src/a/one.ts', 5]]),
                    chunk('assets/va.js', [['src/va/one.ts', 5]]),
                    chunk('assets/vb.js', [['src/vb/one.ts', 5]]),
                    chunk('assets/b.js', [['src/b/one.ts', 5]]),
                ],
            }),
            { 'assets/a.js': 'a', 'assets/va.js': 'v', 'assets/vb.js': 'v'.repeat(500), 'assets/b.js': 'b' },
        );
        const config = configOf({
            bundles: { a: 1000 },
            // Anchored: `viz:.` must not match a longer name.
            bundleDefaults: [{ match: 'viz:.', limit: 100, label: 'viz default' }],
            exceptions: [{ bundle: 'viz:b', limit: 5000, reason: 'bigger on purpose' }],
        });
        const report = checkBundles(dir, config);
        expect(messages(report)).toEqual([expect.stringContaining('bundle b (')]);
        expect(messages(report)[0]).toContain('has no limit');
        expect(report.bundles.map((entry) => [entry.name, entry.label])).toEqual([
            ['a', 'fixed'],
            ['b', 'none'],
            ['viz:a', 'viz default'],
            ['viz:b', 'exception'],
        ]);
        const unanchored = configOf({
            bundleDefaults: [{ match: 'viz', limit: 100, label: 'x' }],
            bundles: { a: 9, b: 9 },
        });
        expect(messages(checkBundles(dir, unanchored)).filter((text) => text.includes('has no limit'))).toHaveLength(2);
    });

    it('fails a fixed limit, a bundle exception and a page exception that nothing matches', () => {
        const dir = build(graphOf({ chunks: [chunk('assets/a.js', [['src/a/one.ts', 5]])] }), { 'assets/a.js': 'a' });
        const report = checkBundles(
            dir,
            configOf({
                bundles: { a: 100, removed: 100 },
                exceptions: [
                    { bundle: 'gone', limit: 1, reason: 'old' },
                    { page: '/gone', limit: 1, reason: 'old' },
                    { file: 'assets/gone.js', limit: 1, reason: 'old' },
                ],
                pages: { '/missing': 1 },
            }),
        );
        expect(messages(report)).toEqual(
            expect.arrayContaining([
                'stale bundle limit: no file is charged to removed',
                'stale exception: no bundle gone in the build',
                'stale exception: no page /gone in the build',
                'stale exception: no file assets/gone.js in the build',
                'stale page limit: no page /missing in the build',
            ]),
        );
    });

    it('fails an exception with no reason and enforces a file exception on that one file', () => {
        const dir = build(graphOf({ chunks: [chunk('assets/a.js', [['src/a/one.ts', 5]])] }), {
            'assets/a.js': crypto.randomBytes(100).toString('hex'),
        });
        const report = checkBundles(
            dir,
            configOf({
                bundles: { a: 10_000 },
                exceptions: [
                    { bundle: 'a', limit: 10_000, reason: '  ' },
                    { file: 'assets/a.js', limit: 10, reason: 'tiny' },
                ],
            }),
        );
        expect(messages(report)).toEqual(
            expect.arrayContaining([
                'exception for bundle a has no reason',
                expect.stringContaining('file assets/a.js is'),
            ]),
        );
    });

    it('fails a shipped module with no owner, naming its chunk', () => {
        const dir = build(
            graphOf({
                chunks: [
                    chunk('assets/a.js', [
                        ['src/a/one.ts', 5],
                        ['mystery/x.ts', 3],
                    ]),
                ],
            }),
            {
                'assets/a.js': 'a',
            },
        );
        const report = checkBundles(dir, configOf({ bundles: { a: 100 } }));
        expect(messages(report)).toEqual(['unowned module mystery/x.ts ships in assets/a.js']);
        expect(report.problems[0].fix).toContain('ownerOf');
    });

    it('fails a shipped dev-only module with its importers, but not one with no rendered bytes', () => {
        const graph = graphOf({
            chunks: [
                chunk('assets/a.js', [
                    ['src/a/one.ts', 5],
                    ['src/dev/telemetry.ts', 4],
                    ['src/dev/silent.ts', 0],
                ]),
            ],
            edges: [{ from: 'src/a/one.ts', to: 'src/dev/telemetry.ts', dynamic: false }],
        });
        const dir = build(graph, { 'assets/a.js': 'a' });
        const report = checkBundles(dir, configOf({ bundles: { a: 100 } }));
        expect(messages(report)).toEqual([
            'dev-only module src/dev/telemetry.ts ships in assets/a.js, imported by src/a/one.ts',
        ]);
        const clean = build(
            graphOf({
                chunks: [
                    chunk('assets/a.js', [
                        ['src/a/one.ts', 5],
                        ['src/dev/silent.ts', 0],
                    ]),
                ],
            }),
            { 'assets/a.js': 'a' },
        );
        expect(checkBundles(clean, configOf({ bundles: { a: 100 } })).problems).toEqual([]);
    });

    it('allows a known dev-only violation and fails once it stops happening', () => {
        const known = {
            knownViolations: [
                { rule: 'dev-only' as const, from: 'src/dev/telemetry.ts', reason: 'ships today', removedBy: 'S8' },
            ],
            bundles: { a: 100 },
        };
        const shipping = build(
            graphOf({
                chunks: [
                    chunk('assets/a.js', [
                        ['src/a/one.ts', 5],
                        ['src/dev/telemetry.ts', 4],
                    ]),
                ],
            }),
            {
                'assets/a.js': 'a',
            },
        );
        expect(checkBundles(shipping, configOf(known)).problems).toEqual([]);
        const gone = build(graphOf({ chunks: [chunk('assets/a.js', [['src/a/one.ts', 5]])] }), { 'assets/a.js': 'a' });
        expect(messages(checkBundles(gone, configOf(known)))).toEqual([
            'stale known violation (dev-only): src/dev/telemetry.ts no longer happens',
        ]);
    });

    it('fails a file no rule claims and lists the source modules in it', () => {
        const dir = build(graphOf({ assets: [{ file: 'assets/odd.bin', sources: [] }] }), {
            'assets/odd.bin': 'x',
            'stray.txt': 'y',
        });
        const report = checkBundles(dir, {
            ...configOf(),
            chargeFile: (context) => (context.asset ? { error: 'asset has no owner' } : { error: 'no rule claims it' }),
        });
        expect(messages(report)).toEqual([
            'assets/odd.bin cannot be assigned to a bundle: asset has no owner.',
            'stray.txt cannot be assigned to a bundle: no rule claims it.',
        ]);
        expect(report.problems[0].fix).toContain('chargeFile');
    });

    it('fails a chunk that mixes two visualizers, naming its file and modules', () => {
        const dir = build(
            graphOf({
                chunks: [
                    chunk('assets/mixed.js', [
                        ['src/va/one.ts', 5],
                        ['src/vb/two.ts', 5],
                    ]),
                ],
            }),
            { 'assets/mixed.js': 'm' },
        );
        const report = checkBundles(dir, configOf());
        expect(messages(report)).toEqual([
            'assets/mixed.js cannot be assigned to a bundle: the chunk mixes viz:a and viz:b. Source modules in it: src/va/one.ts, src/vb/two.ts.',
        ]);
    });

    it('fails a forbidden static and dynamic import, unless it is a known violation', () => {
        const graph = graphOf({
            chunks: [
                chunk('assets/a.js', [['src/a/one.ts', 5]]),
                chunk('assets/b.js', [['src/b/one.ts', 5]]),
                chunk('assets/l.js', [['src/lazy/one.ts', 5]]),
            ],
            edges: [
                { from: 'src/a/one.ts', to: 'src/b/one.ts', dynamic: true },
                { from: 'src/b/one.ts', to: 'src/lazy/one.ts', dynamic: false },
                { from: 'src/b/one.ts', to: 'src/a/one.ts', dynamic: false },
            ],
        });
        const dir = build(graph, { 'assets/a.js': 'a', 'assets/b.js': 'b', 'assets/l.js': 'l' });
        const budgets = { bundles: { a: 100, b: 100, lazy: 100 } };
        const report = checkBundles(dir, configOf(budgets));
        expect(messages(report)).toEqual([
            'forbidden dynamic import: src/a/one.ts (a) imports src/b/one.ts (b)',
            'forbidden import: src/b/one.ts (b) imports src/lazy/one.ts (lazy)',
        ]);
        const allowed = configOf({
            ...budgets,
            knownViolations: [
                { rule: 'boundary', from: 'src/a/one.ts', to: 'src/b/one.ts', reason: 'moves in S3', removedBy: 'S3' },
                {
                    rule: 'boundary',
                    from: 'src/b/one.ts',
                    to: 'src/lazy/one.ts',
                    reason: 'moves in S3',
                    removedBy: 'S3',
                },
            ],
        });
        expect(checkBundles(dir, allowed).problems).toEqual([]);
    });

    it('names the re-export files a forbidden import passes through, and how to avoid a false one', () => {
        const graph = graphOf({
            chunks: [chunk('assets/a.js', [['src/a/one.ts', 5]]), chunk('assets/b.js', [['src/b/one.ts', 5]])],
            edges: [
                {
                    from: 'src/a/one.ts',
                    to: 'src/b/one.ts',
                    dynamic: false,
                    via: ['src/a/index.ts', 'src/b/index.ts'],
                },
            ],
        });
        const dir = build(graph, { 'assets/a.js': 'a', 'assets/b.js': 'b' });
        const report = checkBundles(dir, configOf({ bundles: { a: 100, b: 100 } }));
        expect(messages(report)).toEqual([
            'forbidden import: src/a/one.ts (a) imports src/b/one.ts (b) through src/a/index.ts and src/b/index.ts',
        ]);
        expect(report.problems[0].fix).toContain('instead of the re-export file');
    });

    it('ignores edges to neutral or same-owner modules', () => {
        const graph = graphOf({
            chunks: [
                chunk('assets/a.js', [
                    ['src/a/one.ts', 5],
                    ['src/a/two.ts', 5],
                    ['helpers/h.js', 5],
                ]),
            ],
            edges: [
                { from: 'src/a/one.ts', to: 'src/a/two.ts', dynamic: false },
                { from: 'src/a/one.ts', to: 'helpers/h.js', dynamic: false },
            ],
        });
        const dir = build(graph, { 'assets/a.js': 'a' });
        expect(checkBundles(dir, configOf({ bundles: { a: 100 } })).problems).toEqual([]);
    });

    it('fails a stale known violation and one with no reason', () => {
        const dir = build(graphOf({ chunks: [chunk('assets/a.js', [['src/a/one.ts', 5]])] }), { 'assets/a.js': 'a' });
        const report = checkBundles(
            dir,
            configOf({
                bundles: { a: 100 },
                knownViolations: [
                    { rule: 'boundary', from: 'src/a/one.ts', to: 'src/b/one.ts', reason: '', removedBy: 'S3' },
                ],
            }),
        );
        expect(messages(report)).toEqual([
            'known violation src/a/one.ts -> src/b/one.ts has no reason',
            'stale known violation (boundary): src/a/one.ts -> src/b/one.ts no longer happens',
        ]);
        expect(report.problems[1].fix).toContain('S3');
    });

    describe('pages', () => {
        // entry imports shared; shared and cyclic import each other; lazy is a dynamic import and is not counted.
        const graph = graphOf({
            chunks: [
                chunk('assets/entry.js', [['src/a/entry.ts', 5]], {
                    imports: ['assets/shared.js'],
                    css: ['assets/entry.css'],
                }),
                chunk('assets/shared.js', [['src/a/shared.ts', 5]], {
                    imports: ['assets/cyclic.js'],
                    css: ['assets/shared.css'],
                }),
                chunk('assets/cyclic.js', [['src/a/cyclic.ts', 5]], {
                    imports: ['assets/shared.js', 'assets/entry.js'],
                }),
                chunk('assets/lazy.js', [['src/a/lazy.ts', 5]], { css: ['assets/lazy.css'] }),
                chunk('assets/other.js', [['src/a/other.ts', 5]], {
                    imports: ['assets/shared.js'],
                    dynamicImports: ['assets/lazy.js'],
                }),
            ],
            assets: [
                { file: 'assets/entry.css', sources: [] },
                { file: 'assets/shared.css', sources: [] },
                { file: 'assets/lazy.css', sources: [] },
            ],
        });
        const files = {
            'assets/entry.js': 'e'.repeat(40),
            'assets/shared.js': 's'.repeat(40),
            'assets/cyclic.js': 'c'.repeat(40),
            'assets/lazy.js': 'l'.repeat(40),
            'assets/other.js': 'o'.repeat(40),
            'assets/entry.css': 'a{}',
            'assets/shared.css': 'b{}',
            'assets/lazy.css': 'c{}',
            'manifest.js': 'm'.repeat(40),
        };

        it('sums the static closure once per file, with CSS, and leaves dynamic imports out', () => {
            const dir = build(graph, files);
            const report = checkBundles(
                dir,
                configOf({ bundles: { a: 1e6, media: 1e6, shell: 1e6 }, pages: { '/': 1e6, '/other': 1e6 } }, () => [
                    { name: '/', files: ['manifest.js', 'assets/entry.js'] },
                    { name: '/other', files: ['manifest.js', 'assets/other.js'] },
                ]),
            );
            expect(report.problems).toEqual([]);
            const sizeOf = (file: string) => gz((files as Record<string, string>)[file]);
            const home = report.pages.find((page) => page.name === '/')!;
            expect(home.files.map((entry) => entry.file).sort()).toEqual(
                [
                    'assets/cyclic.js',
                    'assets/entry.css',
                    'assets/entry.js',
                    'assets/shared.css',
                    'assets/shared.js',
                    'manifest.js',
                ].sort(),
            );
            expect(home.size).toBe(
                [
                    'manifest.js',
                    'assets/entry.js',
                    'assets/shared.js',
                    'assets/cyclic.js',
                    'assets/entry.css',
                    'assets/shared.css',
                ]
                    .map(sizeOf)
                    .reduce((a, b) => a + b),
            );
            const other = report.pages.find((page) => page.name === '/other')!;
            expect(other.files.map((entry) => entry.file)).not.toContain('assets/lazy.js');
            expect(other.files.map((entry) => entry.file)).not.toContain('assets/lazy.css');
        });

        it('fails a page over its limit or with no limit, using a default when one matches', () => {
            const dir = build(graph, files);
            const pages = () => [
                { name: '/', files: ['assets/entry.js'] },
                { name: '/other', files: ['assets/other.js'] },
                { name: '/third', files: ['assets/other.js'] },
            ];
            const report = checkBundles(
                dir,
                configOf(
                    {
                        bundles: { a: 1e6, media: 1e6, shell: 1e6 },
                        pages: { '/': 10 },
                        pageDefaults: [{ match: '/o.*', limit: 1e6, label: 'other default' }],
                    },
                    pages,
                ),
            );
            expect(messages(report)).toEqual([
                expect.stringMatching(
                    /^page \/ downloads .* kB up front, over its 0\.01 kB limit by .*Largest files: assets\//,
                ),
                expect.stringMatching(/^page \/third \(.* kB\) has no limit$/),
            ]);
            expect(report.pages.find((page) => page.name === '/other')?.label).toBe('other default');
        });

        it('fails a page that needs a file the build does not have', () => {
            const dir = build(graph, files);
            const report = checkBundles(
                dir,
                configOf({ bundles: { a: 1e6, media: 1e6, shell: 1e6 }, pages: { '/': 1e6 } }, () => [
                    { name: '/', files: ['assets/entry.js', 'assets/nope.js'] },
                ]),
            );
            expect(messages(report)).toEqual(['page / needs assets/nope.js, which is not in the build']);
        });
    });

    it('formats the report as Markdown and console text, and appends it to the job summary', () => {
        const dir = build(graphOf({ chunks: [chunk('assets/a.js', [['src/a/one.ts', 5]])] }), { 'assets/a.js': 'a' });
        const report = checkBundles(
            dir,
            configOf({ bundles: { a: 1 } }, () => [{ name: '/', files: ['assets/a.js'] }]),
        );
        const markdown = formatMarkdown(report);
        expect(markdown).toContain('## Bundle sizes');
        expect(markdown).toContain('| a |');
        expect(markdown).toContain('## Pages');
        expect(markdown).toContain('## Problems');
        expect(markdown).toContain('  - Fix:');
        const text = formatConsole(report);
        expect(text).toContain('bundle');
        expect(text).toMatch(/2 problems:/);
        const clean = checkBundles(dir, configOf({ bundles: { a: 1000 } }));
        expect(formatMarkdown(clean)).not.toContain('## Problems');
        expect(formatConsole(clean)).not.toContain('problem');
        expect(formatConsole({ ...clean, problems: [clean.problems[0] ?? { message: 'm', fix: 'f' }] })).toContain(
            '1 problem:',
        );

        const summary = path.join(dir, 'summary.md');
        expect(writeStepSummary(report, {})).toBe(false);
        expect(writeStepSummary(report, { GITHUB_STEP_SUMMARY: summary })).toBe(true);
        expect(writeStepSummary(report, { GITHUB_STEP_SUMMARY: summary })).toBe(true);
        expect(fs.readFileSync(summary, 'utf8')).toBe(`${markdown}${markdown}`);
    });

    it('formats bytes as kB with two decimals, 1 kB = 1000 B', () => {
        expect(formatKb(137_188)).toBe('137.19 kB');
        expect(formatKb(0)).toBe('0.00 kB');
    });

    it('skips unbudgeted files', () => {
        const dir = build(graphOf({ chunks: [chunk('assets/a.js', [['src/a/one.ts', 5]])] }), {
            'assets/a.js': 'a',
            'notes.txt': 'unclaimed',
        });
        const budgeted = configOf({ bundles: { a: 100 }, unbudgeted: ['bundle-graph.json', 'notes.txt'] });
        expect(checkBundles(dir, budgeted).problems).toEqual([]);
        expect(messages(checkBundles(dir, configOf({ bundles: { a: 100 } })))).toEqual([
            'notes.txt cannot be assigned to a bundle: no rule claims it.',
        ]);
    });
});
