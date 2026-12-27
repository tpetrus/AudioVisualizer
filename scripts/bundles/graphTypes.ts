// The shape of build/client/bundle-graph.json (contract C2 of docs/plans/bundle-budgets). The graph plugin writes it
// from the bundler's own chunk data during the client build; the bundle checker and the lazy-loading specs read it.
// Every path is repo-relative with forward slashes and no query string, so the file reads the same on every machine.

export const BUNDLE_GRAPH_FILE = 'bundle-graph.json';
export const BUNDLE_GRAPH_VERSION = 1;

// One source module inside a chunk. `renderedLength` is the module's code length after tree-shaking: a module with 0
// is listed because the bundler resolved it, but none of its code ships, so the ownership, dev-only and boundary
// checks ignore it.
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

// A static or dynamic import between two shipped modules (both with renderedLength above 0).
export interface GraphEdge {
    from: string;
    to: string;
    dynamic: boolean;
}

export interface BundleGraph {
    version: typeof BUNDLE_GRAPH_VERSION;
    chunks: GraphChunk[];
    assets: GraphAsset[];
    edges: GraphEdge[];
}
