import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build, parseAst } from 'vite';
import { describe, expect, it, vi } from 'vitest';
import {
    buildBundleGraph,
    bundleGraphPlugin,
    passesImportsOn,
    normalizeModuleId,
    type BundleLike,
    type ModuleImports,
    type ProgramNode,
} from './bundleGraphPlugin';
import { BUNDLE_GRAPH_FILE, BUNDLE_GRAPH_VERSION, type BundleGraph } from './graphTypes';

const ROOT = 'C:/work/app';

describe('normalizeModuleId', () => {
    it('makes ids repo-relative with forward slashes', () => {
        expect(normalizeModuleId('C:/work/app/app/root.tsx', ROOT)).toBe('app/root.tsx');
        expect(normalizeModuleId('C:\\work\\app\\app\\root.tsx', 'C:\\work\\app\\')).toBe('app/root.tsx');
    });

    it('ignores the case of a Windows drive letter and folder names in the root', () => {
        expect(normalizeModuleId('c:/Work/App/app/root.tsx', ROOT)).toBe('app/root.tsx');
        expect(normalizeModuleId('C:/work/app/app/root.tsx', 'c:/WORK/app')).toBe('app/root.tsx');
    });

    it('drops the marker of a virtual module and every query string', () => {
        expect(normalizeModuleId('\0vite/preload-helper.js', ROOT)).toBe('vite/preload-helper.js');
        expect(normalizeModuleId('C:/work/app/app/a.css?inline&lang.css', ROOT)).toBe('app/a.css');
        expect(normalizeModuleId('\0C:/work/app/app/m.glb?url', ROOT)).toBe('app/m.glb');
    });

    it('keeps ids outside the repo as they are', () => {
        expect(normalizeModuleId('C:/work/application/x.ts', ROOT)).toBe('C:/work/application/x.ts');
        expect(normalizeModuleId('rolldown/runtime.js', ROOT)).toBe('rolldown/runtime.js');
    });
});

const bundle: BundleLike = {
    'assets/b.js': {
        type: 'chunk',
        fileName: 'assets/b.js',
        name: 'b',
        isEntry: false,
        isDynamicEntry: true,
        facadeModuleId: null,
        modules: { 'C:/work/app/app/b.ts': { renderedLength: 5 } },
        imports: [],
        dynamicImports: [],
    },
    'assets/a.js': {
        type: 'chunk',
        fileName: 'assets/a.js',
        name: 'a',
        isEntry: true,
        isDynamicEntry: false,
        facadeModuleId: 'C:/work/app/app/a.ts?x',
        modules: {
            'C:/work/app/app/z.ts': { renderedLength: 7 },
            'C:/work/app/app/a.ts': { renderedLength: 10 },
            'C:/work/app/app/dev.ts': { renderedLength: 0 },
        },
        imports: ['assets/b.js', 'assets/a2.js'],
        dynamicImports: ['assets/b.js'],
        viteMetadata: { importedCss: new Set(['assets/a.css']), importedAssets: new Set(['assets/m.glb']) },
    },
    'assets/m.glb': { type: 'asset', fileName: 'assets/m.glb', originalFileNames: ['C:/work/app/app/m.glb'] },
};

function imports(importedIds: string[], dynamicallyImportedIds: string[] = [], passesOn = false): ModuleImports {
    return { importedIds, dynamicallyImportedIds, passesOn: () => passesOn };
}

const info: Record<string, ModuleImports> = {
    'C:/work/app/app/a.ts': imports(
        ['C:/work/app/app/z.ts', 'C:/work/app/app/dev.ts', 'C:/work/app/app/z.ts'],
        ['C:/work/app/app/b.ts'],
    ),
    'C:/work/app/app/z.ts': imports(['C:/work/app/app/dev.ts']),
    'C:/work/app/app/b.ts': imports(['C:/work/app/app/a.ts']),
    // Tree-shaken away: it imports shipped code but passes none of it on, so nothing depends on b.ts through it.
    'C:/work/app/app/dev.ts': imports(['C:/work/app/app/b.ts']),
};

describe('buildBundleGraph', () => {
    const graph = buildBundleGraph(bundle, ROOT, (id) => info[id] ?? null);

    it('lists chunks and assets sorted, with repo-relative ids', () => {
        expect(graph.version).toBe(BUNDLE_GRAPH_VERSION);
        expect(graph.chunks.map((chunk) => chunk.file)).toEqual(['assets/a.js', 'assets/b.js']);
        const a = graph.chunks[0];
        expect(a.facadeModuleId).toBe('app/a.ts');
        expect(a.modules.map((module) => module.id)).toEqual(['app/a.ts', 'app/dev.ts', 'app/z.ts']);
        expect(a.css).toEqual(['assets/a.css']);
        expect(a.assets).toEqual(['assets/m.glb']);
        expect(a.imports).toEqual(['assets/a2.js', 'assets/b.js']);
        expect(graph.chunks[1].facadeModuleId).toBeNull();
        expect(graph.chunks[1].css).toEqual([]);
        expect(graph.assets).toEqual([{ file: 'assets/m.glb', sources: ['app/m.glb'] }]);
    });

    it('keeps a module with no rendered code but draws no edge to it', () => {
        const dev = graph.chunks[0].modules.find((module) => module.id === 'app/dev.ts');
        expect(dev?.renderedLength).toBe(0);
        expect(graph.edges).toEqual([
            { from: 'app/a.ts', to: 'app/b.ts', dynamic: true },
            { from: 'app/a.ts', to: 'app/z.ts', dynamic: false },
            { from: 'app/b.ts', to: 'app/a.ts', dynamic: false },
        ]);
        expect(graph.edges.some((edge) => edge.to === 'app/dev.ts' || edge.from === 'app/dev.ts')).toBe(false);
    });

    it('skips modules the bundler has no information about', () => {
        const empty = buildBundleGraph(bundle, ROOT, () => null);
        expect(empty.edges).toEqual([]);
    });
});

describe('imports through re-export files', () => {
    // One chunk holding every module with its rendered length.
    function edgesOf(lengths: Record<string, number>, modules: Record<string, ModuleImports>) {
        const only: BundleLike = {
            'assets/one.js': {
                type: 'chunk',
                fileName: 'assets/one.js',
                name: 'one',
                isEntry: true,
                isDynamicEntry: false,
                facadeModuleId: null,
                modules: Object.fromEntries(
                    Object.entries(lengths).map(([id, renderedLength]) => [`${ROOT}/${id}`, { renderedLength }]),
                ),
                imports: [],
                dynamicImports: [],
            },
        };
        const inRoot = (ids: readonly string[]) => ids.map((id) => `${ROOT}/${id}`);
        return buildBundleGraph(only, ROOT, (id) => {
            const module = modules[id.slice(ROOT.length + 1)];
            return module
                ? {
                      ...module,
                      importedIds: inRoot(module.importedIds),
                      dynamicallyImportedIds: inRoot(module.dynamicallyImportedIds),
                  }
                : null;
        }).edges;
    }

    it('draws the import to what the file leads to, whether or not the bundler lists it in a chunk', () => {
        const modules = { 'a.ts': imports(['index.ts']), 'index.ts': imports(['b.ts', 'c.ts', 'gone.ts'], [], true) };
        const expected = [
            { from: 'a.ts', to: 'b.ts', dynamic: false, via: ['index.ts'] },
            { from: 'a.ts', to: 'c.ts', dynamic: false, via: ['index.ts'] },
        ];
        expect(edgesOf({ 'a.ts': 1, 'index.ts': 0, 'b.ts': 1, 'c.ts': 1, 'gone.ts': 0 }, modules)).toEqual(expected);
        expect(edgesOf({ 'a.ts': 1, 'b.ts': 1, 'c.ts': 1 }, modules)).toEqual(expected);
    });

    it('follows a chain of them, survives a cycle and names the whole way', () => {
        const modules = {
            'a.ts': imports(['outer.ts']),
            'outer.ts': imports(['inner.ts'], [], true),
            'inner.ts': imports(['outer.ts', 'b.ts'], [], true),
        };
        expect(edgesOf({ 'a.ts': 1, 'b.ts': 1 }, modules)).toEqual([
            { from: 'a.ts', to: 'b.ts', dynamic: false, via: ['outer.ts', 'inner.ts'] },
        ]);
    });

    it('is dynamic when the importer loads the file on demand, and ignores dynamic imports written in it', () => {
        const modules = {
            'a.ts': imports([], ['index.ts']),
            'index.ts': imports(['b.ts'], ['c.ts'], true),
        };
        expect(edgesOf({ 'a.ts': 1, 'b.ts': 1, 'c.ts': 1 }, modules)).toEqual([
            { from: 'a.ts', to: 'b.ts', dynamic: true, via: ['index.ts'] },
        ]);
    });

    it('keeps the direct import when both ways exist, and stops at a file that ships code', () => {
        const modules = {
            'a.ts': imports(['index.ts', 'b.ts']),
            'index.ts': imports(['b.ts'], [], true),
            'b.ts': imports(['c.ts'], [], true),
        };
        expect(edgesOf({ 'a.ts': 1, 'b.ts': 1, 'c.ts': 1 }, modules)).toEqual([
            { from: 'a.ts', to: 'b.ts', dynamic: false },
            { from: 'b.ts', to: 'c.ts', dynamic: false },
        ]);
    });

    it('draws no edge from a module to itself through a wrapper with the same normalized id', () => {
        const modules = {
            'page.tsx': imports(['page.tsx?route']),
            'page.tsx?route': imports(['page.tsx?main'], [], true),
        };
        expect(edgesOf({ 'page.tsx': 1, 'page.tsx?main': 1 }, modules)).toEqual([]);
    });
});

describe('passesImportsOn', () => {
    it.each([
        ["export { a } from './a';", true],
        ["export * from './a';", true],
        ["export * as a from './a';", true],
        ["import { a } from './a'; export { a as b };", true],
        ["import * as a from './a'; export { a };", true],
        ["import a from './a'; export default a;", true],
        ["import { a } from './a'; export function use() { return a; }", false],
        ["import { a } from './a'; const b = 1; export { b }; export default b;", false],
        ["import './a';", true],
        ["export {} from './a';", true],
        ["import { a } from './a'; export default function f() { return a; }", false],
        ['export const a = 1;', false],
    ])('%s -> %s', (code, expected) => {
        expect(passesImportsOn(parseAst(code) as ProgramNode)).toBe(expected);
    });
});

describe('bundleGraphPlugin', () => {
    it('applies to the client build only and emits the graph as an asset', () => {
        const plugin = bundleGraphPlugin();
        const apply = plugin.applyToEnvironment as (environment: { name: string }) => boolean;
        expect(apply({ name: 'client' })).toBe(true);
        expect(apply({ name: 'ssr' })).toBe(false);

        (plugin.configResolved as (config: { root: string }) => void)({ root: ROOT });
        const emitFile = vi.fn();
        // `z.ts` reaches b.ts only through a re-export file; the code-less module is passed over.
        const code: Record<string, { importedIds: string[]; code: string | null }> = {
            'C:/work/app/app/z.ts': {
                importedIds: ['C:/work/app/app/index.ts', 'C:/work/app/app/none.ts'],
                code: '',
            },
            'C:/work/app/app/index.ts': {
                importedIds: ['C:/work/app/app/b.ts'],
                code: "export { b } from './b';",
            },
            'C:/work/app/app/none.ts': { importedIds: ['C:/work/app/app/a.ts'], code: null },
        };
        const getModuleInfo = (id: string) => (id in code ? { ...code[id], dynamicallyImportedIds: [] } : null);
        (plugin.generateBundle as (this: unknown, options: object, bundle: BundleLike) => void).call(
            { emitFile, getModuleInfo, parse: parseAst },
            {},
            bundle,
        );
        expect(emitFile).toHaveBeenCalledTimes(1);
        const emitted = emitFile.mock.calls[0][0] as { type: string; fileName: string; source: string };
        expect(emitted.type).toBe('asset');
        expect(emitted.fileName).toBe(BUNDLE_GRAPH_FILE);
        const written = JSON.parse(emitted.source) as BundleGraph;
        expect(written.chunks).toHaveLength(2);
        // The plugin resolves its root, and `C:/work/app` is only absolute on Windows, so elsewhere the ids stay long.
        const idOf = (file: string) => normalizeModuleId(`${ROOT}/app/${file}`, path.resolve(ROOT));
        expect(written.edges).toEqual([
            { from: idOf('z.ts'), to: idOf('b.ts'), dynamic: false, via: [idOf('index.ts')] },
        ]);
        expect(emitted.source.endsWith('\n')).toBe(true);
    });

    // The specs above hand the plugin its module info. This one takes it from the real bundler, so an upgrade that
    // changes what it reports for a module with no code of its own fails here instead of silently hiding imports.
    it('follows re-export and side-effect files in a real build', async () => {
        const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-graph-')));
        const files = {
            'entry.ts':
                "import { b } from './index';\nimport './effects';\nimport { unused } from './dev';\nif (location.hash === '#x') unused();\nconsole.log(b(1));",
            'index.ts': "export { b } from './b';\nexport type { T } from './b';",
            'b.ts': 'export type T = number;\nexport function b(x: T) { return document.title + x; }',
            'effects.ts': "import './c';",
            'c.ts': "document.title = 'c';",
            'dev.ts': "import { b } from './b';\nexport function unused() {}\nexport function drop() { b(2); }",
        };
        try {
            for (const [name, source] of Object.entries(files)) fs.writeFileSync(path.join(root, name), source);
            await build({
                root,
                configFile: false,
                logLevel: 'silent',
                plugins: [bundleGraphPlugin()],
                build: { outDir: 'out', rollupOptions: { input: path.join(root, 'entry.ts') } },
            });
            const written = JSON.parse(
                fs.readFileSync(path.join(root, 'out', BUNDLE_GRAPH_FILE), 'utf8'),
            ) as BundleGraph;
            expect(written.edges).toContainEqual({ from: 'entry.ts', to: 'b.ts', dynamic: false, via: ['index.ts'] });
            expect(written.edges).toContainEqual({ from: 'entry.ts', to: 'c.ts', dynamic: false, via: ['effects.ts'] });
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
});
