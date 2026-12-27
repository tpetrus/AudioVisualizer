import path from 'node:path';
import type { Plugin } from 'vite';
import {
    BUNDLE_GRAPH_FILE,
    BUNDLE_GRAPH_VERSION,
    type BundleGraph,
    type GraphAsset,
    type GraphChunk,
    type GraphEdge,
} from './graphTypes';

// Turns a bundler module id into the graph's form: repo-relative, forward slashes, no query string and no `\0` marker
// of a virtual module. Ids outside the repo (virtual modules, bundler helpers) keep their own name.
export function normalizeModuleId(id: string, root: string): string {
    const withoutMarker = id.startsWith('\0') ? id.slice(1) : id;
    const withoutQuery = withoutMarker.split('?')[0];
    const slashed = withoutQuery.replace(/\\/g, '/');
    const rootSlashed = root.replace(/\\/g, '/').replace(/\/$/, '');
    // Windows drive letters differ in case between the config root and the ids Rolldown reports.
    if (slashed.toLowerCase().startsWith(`${rootSlashed.toLowerCase()}/`)) {
        return slashed.slice(rootSlashed.length + 1);
    }
    return slashed;
}

interface ChunkMetadata {
    importedCss?: Set<string>;
    importedAssets?: Set<string>;
}

// The output types this plugin reads, narrowed to what it needs, so the specs can pass a plain object as the bundle.
interface ChunkLike {
    type: 'chunk';
    fileName: string;
    name: string;
    isEntry: boolean;
    isDynamicEntry: boolean;
    facadeModuleId: string | null;
    modules: Record<string, { renderedLength: number }>;
    imports: string[];
    dynamicImports: string[];
    viteMetadata?: ChunkMetadata;
}

interface AssetLike {
    type: 'asset';
    fileName: string;
    originalFileNames: string[];
}

export type BundleLike = Record<string, ChunkLike | AssetLike>;

export interface ModuleImports {
    importedIds: readonly string[];
    dynamicallyImportedIds: readonly string[];
}

// Builds the graph from the bundle and the bundler's module info. Pure, so the specs check it without a build.
export function buildBundleGraph(
    bundle: BundleLike,
    root: string,
    moduleInfo: (id: string) => ModuleImports | null,
): BundleGraph {
    const normalize = (id: string) => normalizeModuleId(id, root);
    const chunks: GraphChunk[] = [];
    const assets: GraphAsset[] = [];
    // Raw ids of every module with rendered code in some chunk: the modules that ship.
    const shippedRaw = new Set<string>();

    for (const output of Object.values(bundle)) {
        if (output.type === 'asset') {
            assets.push({ file: output.fileName, sources: output.originalFileNames.map(normalize).sort() });
            continue;
        }
        const modules = Object.entries(output.modules).map(([id, info]) => {
            if (info.renderedLength > 0) shippedRaw.add(id);
            return { id: normalize(id), renderedLength: info.renderedLength };
        });
        modules.sort((a, b) => a.id.localeCompare(b.id));
        chunks.push({
            file: output.fileName,
            name: output.name,
            isEntry: output.isEntry,
            isDynamicEntry: output.isDynamicEntry,
            facadeModuleId: output.facadeModuleId === null ? null : normalize(output.facadeModuleId),
            modules,
            imports: [...output.imports].sort(),
            dynamicImports: [...output.dynamicImports].sort(),
            css: [...(output.viteMetadata?.importedCss ?? [])].sort(),
            assets: [...(output.viteMetadata?.importedAssets ?? [])].sort(),
        });
    }

    const edges: GraphEdge[] = [];
    const seen = new Set<string>();
    for (const from of shippedRaw) {
        const info = moduleInfo(from);
        if (!info) continue;
        const add = (to: string, dynamic: boolean) => {
            if (!shippedRaw.has(to)) return;
            const edge = { from: normalize(from), to: normalize(to), dynamic };
            const key = `${edge.from}\n${edge.to}\n${dynamic}`;
            if (seen.has(key)) return;
            seen.add(key);
            edges.push(edge);
        };
        for (const to of info.importedIds) add(to, false);
        for (const to of info.dynamicallyImportedIds) add(to, true);
    }
    edges.sort(
        (a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || Number(a.dynamic) - Number(b.dynamic),
    );

    chunks.sort((a, b) => a.file.localeCompare(b.file));
    assets.sort((a, b) => a.file.localeCompare(b.file));
    return { version: BUNDLE_GRAPH_VERSION, chunks, assets, edges };
}

// Writes build/client/bundle-graph.json during the client build only (React Router's SPA build also runs a server
// build to prerender index.html, whose chunks never reach the browser). The size check charges chunks to bundles from
// this file, never from file names.
export function bundleGraphPlugin(): Plugin {
    let root = process.cwd();
    return {
        name: 'audio-visualizer:bundle-graph',
        apply: 'build',
        applyToEnvironment: (environment) => environment.name === 'client',
        configResolved(config) {
            root = path.resolve(config.root);
        },
        generateBundle(_options, bundle) {
            const graph = buildBundleGraph(bundle, root, (id) => this.getModuleInfo(id));
            this.emitFile({
                type: 'asset',
                fileName: BUNDLE_GRAPH_FILE,
                source: `${JSON.stringify(graph, null, 2)}\n`,
            });
        },
    };
}
