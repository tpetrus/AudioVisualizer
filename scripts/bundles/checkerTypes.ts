import type { BundleGraph, GraphAsset, GraphChunk } from './graphTypes';

// The interface between the general bundle checker (checkBundles.ts) and this app's bundle config (bundleMap.ts and
// bundleBudgets.ts): contracts C3 and C6 of docs/plans/bundle-budgets. The checker knows nothing about this app's
// folders, owners or routes; everything app-specific comes through a BundleConfig. That keeps the checker movable to
// tpetrus/ci-workflows unchanged, with only this folder's config staying here.

// An owner is a name the config gives to a source path (`app`, `landing`, `viz:cubes`, ...). `null` from ownerOf
// means nobody owns the module, which fails the check when the module ships. The config may return NEUTRAL for code
// that belongs to no bundle on its own (bundler helpers, three/addons): it is never reported and never constrains
// imports, and its chunk is charged by the other modules in it.
export type Owner = string;
export const NEUTRAL: Owner = 'neutral';

// What a file of the build is charged to: a bundle name, or why it cannot be charged. An error is reported with the
// file and fails the check (a chunk mixing two visualizers, a file no rule claims).
export type Charge = { bundle: string } | { error: string };

// What chargeFile is given about a file. `chunk` is set when the file is a JS chunk in the graph, `asset` when it is an
// asset in the graph (CSS, media, the worklet); neither is set for files the bundler did not emit (public/ copies, the
// React Router manifest written after the build).
export interface FileContext {
    // Relative to the build directory, forward slashes (for example `assets/root-6xTEh1dO.js`).
    file: string;
    chunk?: GraphChunk;
    asset?: GraphAsset;
    graph: BundleGraph;
    buildDir: string;
}

// One page a visitor can open. `files` are the build-relative files the page loads up front by itself (its entry
// chunks and any file outside the graph, such as the manifest); the checker adds each chunk's static import closure
// and the CSS of every chunk in it, so code moved into a shared chunk is still counted.
export interface Page {
    // The URL path, for example `/` or `/cubes`.
    name: string;
    files: string[];
}

// A default limit for every bundle or page whose name matches `match` (a regular expression source, anchored by the
// checker) and that has no fixed limit, so a new visualizer gets limits with no config edit.
export interface DefaultLimit {
    match: string;
    limit: number;
    // Shown in the report next to the limit, for example `visualizer code default`.
    label: string;
}

// A limit that differs from the fixed or default one. `reason` must not be empty, and the target must match a bundle,
// page or file of the build, or the check fails as a stale entry.
export interface LimitException {
    bundle?: string;
    page?: string;
    file?: string;
    limit: number;
    reason: string;
}

// A boundary or dev-only break that existed when enforcement started (decision D21). It is allowed until the slice in
// `removedBy` removes it; an entry that matches nothing, or has no reason, fails the check. `from` and `to` are module
// ids as in the graph. A `dev-only` entry names the shipped dev-only module as `from` and leaves `to` out.
export interface KnownViolation {
    rule: 'boundary' | 'dev-only';
    from: string;
    to?: string;
    reason: string;
    removedBy: string;
}

// Limits are bytes: the sum of each file's gzip size (level 9) for .js and .css files, and the raw size of every
// other file.
export interface Budgets {
    bundles: Record<string, number>;
    bundleDefaults: DefaultLimit[];
    pages: Record<string, number>;
    pageDefaults: DefaultLimit[];
    exceptions: LimitException[];
    knownViolations: KnownViolation[];
    // Build-relative files that are not budgeted at all (index.html, _headers, bundle-graph.json, ...).
    unbudgeted: string[];
}

export interface BundleConfig {
    ownerOf(moduleId: string): Owner | null;
    isDevOnly(owner: Owner): boolean;
    // Whether a module owned by `from` may import one owned by `to`. Only called for two shipped modules with
    // different owners, neither of them NEUTRAL. The ids are passed for rules that depend on the exact module.
    mayImport(from: Owner, to: Owner, dynamic: boolean, fromId: string, toId: string): boolean;
    // Charges every budgeted file of the build (everything but `unbudgeted`), including CSS and media.
    chargeFile(context: FileContext): Charge;
    pagesOf(buildDir: string, graph: BundleGraph): Page[];
    budgets: Budgets;
}
