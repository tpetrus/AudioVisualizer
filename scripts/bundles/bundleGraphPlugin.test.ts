import { describe, expect, it, vi } from 'vitest';
import { buildBundleGraph, bundleGraphPlugin, normalizeModuleId, type BundleLike } from './bundleGraphPlugin';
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

const info: Record<string, { importedIds: string[]; dynamicallyImportedIds: string[] }> = {
    'C:/work/app/app/a.ts': {
        importedIds: ['C:/work/app/app/z.ts', 'C:/work/app/app/dev.ts', 'C:/work/app/app/z.ts'],
        dynamicallyImportedIds: ['C:/work/app/app/b.ts'],
    },
    'C:/work/app/app/z.ts': { importedIds: ['C:/work/app/app/dev.ts'], dynamicallyImportedIds: [] },
    'C:/work/app/app/b.ts': { importedIds: ['C:/work/app/app/a.ts'], dynamicallyImportedIds: [] },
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

describe('bundleGraphPlugin', () => {
    it('applies to the client build only and emits the graph as an asset', () => {
        const plugin = bundleGraphPlugin();
        const apply = plugin.applyToEnvironment as (environment: { name: string }) => boolean;
        expect(apply({ name: 'client' })).toBe(true);
        expect(apply({ name: 'ssr' })).toBe(false);

        (plugin.configResolved as (config: { root: string }) => void)({ root: ROOT });
        const emitFile = vi.fn();
        const getModuleInfo = (id: string) => info[id] ?? null;
        (plugin.generateBundle as (this: unknown, options: object, bundle: BundleLike) => void).call(
            { emitFile, getModuleInfo },
            {},
            bundle,
        );
        expect(emitFile).toHaveBeenCalledTimes(1);
        const emitted = emitFile.mock.calls[0][0] as { type: string; fileName: string; source: string };
        expect(emitted.type).toBe('asset');
        expect(emitted.fileName).toBe(BUNDLE_GRAPH_FILE);
        const written = JSON.parse(emitted.source) as BundleGraph;
        expect(written.chunks).toHaveLength(2);
        expect(emitted.source.endsWith('\n')).toBe(true);
    });
});
