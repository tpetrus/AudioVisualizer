// The shape of build/client/bundle-graph.json (contract C2 of docs/plans/bundle-budgets). The graph plugin writes it
// from the bundler's own chunk data during the client build; the bundle checker and the lazy-loading specs read it.
// Every path is repo-relative with forward slashes and no query string, so the file reads the same on every machine.

export const BUNDLE_GRAPH_FILE = 'bundle-graph.json';
// Version 2 follows imports through re-export files (`via`). A version 1 graph lacks those edges, so checking one would
// pass imports it cannot see; the checker refuses it instead.
export const BUNDLE_GRAPH_VERSION = 2;

// One source module inside a chunk. `renderedLength` is the module's code length after tree-shaking: a module with 0
// is listed because the bundler resolved it, but none of its code ships, so the ownership, dev-only and boundary
// checks ignore it. Imports that pass through one that re-exports are still drawn, see GraphEdge.
export interface GraphModule {
    id: string;
    renderedLength: number;
}

export interface GraphChunk {
    // The output file, relative to build/client (for example `assets/root-6xTEh1dO.js`).
    file: string;
    name: string;
    isEntry: boolean;
    isDynamicEntry: boolean;
    // The source module the chunk was created for, when it has one (a route module, a lazy import target).
    facadeModuleId: string | null;
    modules: GraphModule[];
    // Other chunks' files, relative to build/client.
    imports: string[];
    dynamicImports: string[];
    css: string[];
    // Non-CSS assets the chunk's code references (models, textures, fonts, the worklet).
    assets: string[];
}

export interface GraphAsset {
    file: string;
    // The source files the asset was emitted from, repo-relative.
    sources: string[];
}

// A static or dynamic import between two shipped modules (both with renderedLength above 0). An import of a file that
// ships no code of its own, but re-exports (an `index.ts` barrel) or loads others for their side effects, is drawn to
// every shipped module that file leads to, since the bundler does not say which of its names the importer uses.
// `dynamic` is how `from` itself imports.
export interface GraphEdge {
    from: string;
    to: string;
    dynamic: boolean;
    // The files without code the import passes through, in order. Absent when `from` imports `to` directly.
    via?: string[];
}

export interface BundleGraph {
    version: typeof BUNDLE_GRAPH_VERSION;
    chunks: GraphChunk[];
    assets: GraphAsset[];
    edges: GraphEdge[];
}
