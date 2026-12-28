import fs from 'node:fs';
import path from 'node:path';
import type { BundleGraph, GraphChunk } from './graphTypes';
import { NEUTRAL, type BundleConfig, type Charge, type FileContext, type Owner, type Page } from './checkerTypes';
import { budgets } from './bundleBudgets';

// This app's bundle map (contract C1 of docs/plans/bundle-budgets): which owner each source path belongs to, which
// owners may import which, how a built file is charged to a bundle and which pages the router serves. The general
// checker (checkBundles.ts) knows none of this; it only calls the functions of `bundleConfig` at the bottom.

export const APP = 'app';
export const LANDING = 'landing';
export const AUDIO = 'audio';
export const HUB = 'hub';
export const THREE = 'three';
export const VIZ_SHARED = 'viz-shared';
export const DEV_ONLY = 'dev-only';

const VISUALIZERS = 'app/features/visualizers/';
const VISUALIZER_SHARED_FOLDERS = new Set(['meshes', 'shared', 'hub-signals']);

// Models, textures, HDRs, audio and fonts: files that are downloaded as they are, never run.
const MEDIA = /\.(?:glb|gltf|bin|fbx|jpe?g|png|webp|avif|gif|svg|hdr|exr|ktx2|basis|mp3|wav|ogg|mp4|woff2?)$/i;

// `bassInkPage` -> `bass-ink`: a route module's name is its visualizer folder in camelCase.
export function kebabCase(camel: string): string {
    return camel.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

export function vizOwner(name: string, part: 'code' | 'enhanced' | 'assets' = 'code'): Owner {
    return part === 'code' ? `viz:${name}` : `viz:${name}:${part}`;
}

interface VizParts {
    name: string;
    part: 'code' | 'enhanced' | 'assets';
}

export function parseVizOwner(owner: Owner): VizParts | null {
    const match = /^viz:([^:]+)(?::(enhanced|assets))?$/.exec(owner);
    if (!match) return null;
    return { name: match[1], part: (match[2] as 'enhanced' | 'assets' | undefined) ?? 'code' };
}

function visualizerOwner(rest: string): Owner | null {
    const slash = rest.indexOf('/');
    // A file straight in visualizers/ belongs to no visualizer.
    if (slash === -1) return null;
    const folder = rest.slice(0, slash);
    const inside = rest.slice(slash + 1);
    if (VISUALIZER_SHARED_FOLDERS.has(folder)) return VIZ_SHARED;
    if (MEDIA.test(inside)) return vizOwner(folder, 'assets');
    // The loader file next to the enhanced look is the standard side's lazy import of it, so it ships with the standard
    // code; only the look itself is the separate download.
    if (/^enhanced\/load[A-Za-z0-9]+Enhanced\.ts$/.test(inside)) return vizOwner(folder);
    if (inside.startsWith('enhanced/')) return vizOwner(folder, 'enhanced');
    return vizOwner(folder);
}

// The owner of a source module by its repo-relative path. Visualizer folders are found by their path pattern, so a new
// folder `app/features/visualizers/<name>/` and its route `app/routes/<camelName>Page.tsx` need no edit here.
export function ownerOf(id: string): Owner | null {
    if (/^(?:rolldown|vite)\//.test(id) || id.startsWith('virtual:') || id === 'package.json') return NEUTRAL;

    if (id.startsWith('node_modules/')) {
        const rest = id.slice('node_modules/'.length);
        // three/addons are imported on demand by whichever visualizer needs them and add to that chunk's own size.
        if (rest.startsWith('three/examples/')) return NEUTRAL;
        if (rest.startsWith('three/build/')) return THREE;
        if (/^(?:react|react-dom|react-router|scheduler|@react-router|@fontsource[^/]*)\//.test(rest)) return APP;
        return null;
    }

    if (!id.startsWith('app/')) return null;
    if (id === 'app/root.tsx' || id === 'app/app.css') return APP;
    if (id.startsWith('app/routes/')) {
        const file = id.slice('app/routes/'.length);
        if (file === 'landingPage.tsx') return LANDING;
        if (file === 'requireAudioLayout.tsx' || file === 'labPage.tsx') return APP;
        const page = /^([A-Za-z0-9]+)Page\.tsx$/.exec(file);
        return page ? vizOwner(kebabCase(page[1])) : null;
    }
    if (id.startsWith('app/components/')) return APP;
    // Hooks that import three belong with the visualizer scaffolding, not the app shell.
    if (id === 'app/hooks/useThreeScene.ts') return VIZ_SHARED;
    if (id.startsWith('app/hooks/')) return APP;
    if (id.startsWith('app/lib/three/')) return VIZ_SHARED;
    if (id.startsWith('app/lib/')) return APP;

    if (!id.startsWith('app/features/')) return null;
    const feature = id.slice('app/features/'.length);
    if (feature.startsWith('settings/') || feature.startsWith('fullscreen/')) return APP;
    if (feature.startsWith('landing/')) return LANDING;
    if (feature.startsWith('rhythm/')) return AUDIO;
    if (feature.startsWith('dev-scope/') || feature.startsWith('visualizers-lab/')) return DEV_ONLY;
    if (feature.startsWith('audio/')) {
        const file = feature.slice('audio/'.length);
        if (file.startsWith('hub/')) return HUB;
        if (/^dev[A-Z][^/]*\.[^/]+$/.test(file)) return DEV_ONLY;
        return AUDIO;
    }
    if (id.startsWith(VISUALIZERS)) return visualizerOwner(id.slice(VISUALIZERS.length));
    return null;
}

export function isDevOnly(owner: Owner): boolean {
    return owner === DEV_ONLY;
}

const CORE = new Set([APP, LANDING, AUDIO]);

// The import rules of contract C5, over two shipped modules with different owners.
export function mayImport(from: Owner, to: Owner, dynamic: boolean): boolean {
    // Dev-only code must never be imported by shipped code. Importing from it is reported through the module itself.
    if (to === DEV_ONLY) return false;
    if (from === DEV_ONLY) return true;

    const fromViz = parseVizOwner(from);
    const toViz = parseVizOwner(to);

    if (CORE.has(from)) {
        if (CORE.has(to)) return true;
        // The hub is heavy and only needed once audio runs, so it may only be loaded on demand.
        return to === HUB && dynamic;
    }
    if (from === HUB) return CORE.has(to) || to === HUB || to === THREE;
    if (from === THREE) return false;
    if (from === VIZ_SHARED) return to === APP || to === AUDIO || to === HUB || to === THREE || to === VIZ_SHARED;
    if (!fromViz) return false;

    // A visualizer, its enhanced look or its media.
    if (toViz) {
        if (toViz.name !== fromViz.name) return false;
        // The enhanced look is a separate download: standard code may only load it on demand.
        if (toViz.part === 'enhanced' && fromViz.part === 'code') return dynamic;
        // Standard code is the base the enhanced look builds on, never the other way round.
        if (toViz.part === 'code' && fromViz.part === 'assets') return false;
        if (toViz.part === 'enhanced' && fromViz.part === 'assets') return false;
        return true;
    }
    return CORE.has(to) || to === HUB || to === THREE || to === VIZ_SHARED;
}

// The React Router manifest `assets/manifest-*.js`, which the router writes after the bundler and so is not in the graph.
interface ManifestRoute {
    id: string;
    parentId?: string;
    path?: string;
    index?: boolean;
    module: string;
    imports?: string[];
    css?: string[];
    [key: string]: unknown;
}

interface Manifest {
    file: string;
    entry: { module: string; imports?: string[]; css?: string[] };
    routes: Record<string, ManifestRoute>;
}

const MANIFEST_FILE = /^assets\/manifest-[^/]+\.js$/;
const WORKLET_FILE = /^assets\/rhythmProcessor\.worklet-[^/]+\.js$/;

// Manifest paths start with `/` and CSS ones may end with `#`; the graph's files are build-relative.
function toFile(reference: string): string {
    return reference.replace(/^\//, '').replace(/#$/, '');
}

export function readManifest(buildDir: string): Manifest | null {
    const assets = path.join(buildDir, 'assets');
    if (!fs.existsSync(assets)) return null;
    const name = fs.readdirSync(assets).find((entry) => MANIFEST_FILE.test(`assets/${entry}`));
    if (!name) return null;
    const source = fs.readFileSync(path.join(assets, name), 'utf8');
    const start = source.indexOf('=');
    const body = source
        .slice(start + 1)
        .trim()
        .replace(/;$/, '');
    const parsed = JSON.parse(body) as Omit<Manifest, 'file'>;
    return { file: `assets/${name}`, entry: parsed.entry, routes: parsed.routes };
}

function routeFiles(route: ManifestRoute): string[] {
    const files = [route.module, ...(route.imports ?? []), ...(route.css ?? [])];
    // clientLoaderModule, clientActionModule and the like are separate chunks the route loads with it.
    for (const [key, value] of Object.entries(route)) {
        if (key !== 'module' && key.endsWith('Module') && typeof value === 'string') files.push(value);
    }
    return files.map(toFile);
}

function ancestry(manifest: Manifest, route: ManifestRoute): ManifestRoute[] {
    const chain: ManifestRoute[] = [];
    for (
        let current: ManifestRoute | undefined = route;
        current;
        current = current.parentId ? manifest.routes[current.parentId] : undefined
    ) {
        chain.unshift(current);
    }
    return chain;
}

// One page per route a visitor can open: a route with a path or an index. The root and pathless layouts load with every
// page below them, so their files belong to each of those pages.
export function pagesOf(buildDir: string): Page[] {
    const manifest = readManifest(buildDir);
    if (!manifest)
        throw new Error(
            `the React Router manifest is missing from ${buildDir}; run \`npm run build\` (it writes the manifest the page list reads)`,
        );
    const pages: Page[] = [];
    for (const route of Object.values(manifest.routes)) {
        if (!route.path && !route.index) continue;
        const chain = ancestry(manifest, route);
        const segments = chain
            .map((entry) => (entry.path ?? '').replace(/^\/+|\/+$/g, ''))
            .filter((segment) => segment !== '');
        const files = new Set<string>([manifest.file, toFile(manifest.entry.module)]);
        for (const reference of [...(manifest.entry.imports ?? []), ...(manifest.entry.css ?? [])])
            files.add(toFile(reference));
        for (const entry of chain) for (const file of routeFiles(entry)) files.add(file);
        pages.push({ name: `/${segments.join('/')}`, files: [...files] });
    }
    return pages.sort((a, b) => a.name.localeCompare(b.name));
}

interface Closures {
    shell: Set<string>;
    landing: Set<string>;
}

const closureCache = new WeakMap<BundleGraph, Map<string, Closures>>();

function staticClosure(roots: string[], chunkByFile: Map<string, GraphChunk>): Set<string> {
    const seen = new Set<string>();
    const visit = (file: string) => {
        if (seen.has(file)) return;
        seen.add(file);
        for (const imported of chunkByFile.get(file)?.imports ?? []) visit(imported);
    };
    for (const root of roots) visit(root);
    return seen;
}

// The chunks the app shell loads before anything else, and the extra ones the landing route needs.
function closuresOf(graph: BundleGraph, buildDir: string): Closures {
    let perBuild = closureCache.get(graph);
    if (!perBuild) {
        perBuild = new Map();
        closureCache.set(graph, perBuild);
    }
    const cached = perBuild.get(buildDir);
    if (cached) return cached;
    const chunkByFile = new Map(graph.chunks.map((chunk) => [chunk.file, chunk]));
    const manifest = readManifest(buildDir);
    let shell = new Set<string>();
    const landing = new Set<string>();
    if (manifest) {
        const root = Object.values(manifest.routes).find((route) => !route.parentId);
        shell = staticClosure(
            [
                toFile(manifest.entry.module),
                ...(manifest.entry.imports ?? []).map(toFile),
                ...(root ? routeFiles(root).filter((file) => file.endsWith('.js')) : []),
            ],
            chunkByFile,
        );
        const page = manifest.routes['routes/landingPage'];
        if (page) {
            for (const file of staticClosure(
                routeFiles(page).filter((entry) => entry.endsWith('.js')),
                chunkByFile,
            )) {
                if (!shell.has(file)) landing.add(file);
            }
        }
    }
    const closures = { shell, landing };
    perBuild.set(buildDir, closures);
    return closures;
}

function shipped(chunk: GraphChunk): string[] {
    return chunk.modules.filter((module) => module.renderedLength > 0).map((module) => module.id);
}

// Charges a JS chunk by the first matching rule of contract C1: the loading path decides before the contents do, so a
// chunk the first page needs always counts against the shell or the landing page, whatever it is called.
export function chargeChunk(chunk: GraphChunk, graph: BundleGraph, buildDir: string): Charge {
    const closures = closuresOf(graph, buildDir);
    if (closures.shell.has(chunk.file)) return { bundle: 'shell' };
    if (closures.landing.has(chunk.file)) return { bundle: 'landing' };

    const owners = shipped(chunk)
        .map((id) => ownerOf(id))
        .filter((owner): owner is Owner => owner !== null && owner !== NEUTRAL);
    const visualizers = owners.map(parseVizOwner).filter((parts): parts is VizParts => parts !== null);
    const names = [...new Set(visualizers.map((parts) => parts.name))].sort();
    if (names.length > 1) return { error: `the chunk mixes code of the visualizers ${names.join(' and ')}` };
    if (names.length === 1) {
        const code = visualizers.filter((parts) => parts.part !== 'assets');
        const enhancedOnly = code.length > 0 && code.every((parts) => parts.part === 'enhanced');
        return { bundle: vizOwner(names[0], enhancedOnly ? 'enhanced' : 'code') };
    }
    if (shipped(chunk).some((id) => id.startsWith('node_modules/three/build/'))) return { bundle: THREE };
    if (owners.length > 0 && owners.every((owner) => owner === AUDIO || owner === HUB)) return { bundle: AUDIO };
    // App code loaded after the first page (the audio guard, the /lab redirect, a late notice), with any audio code the
    // bundler put beside it. Shared visualizer code in the chunk makes it viz-shared instead.
    if (owners.length > 0 && owners.every((owner) => CORE.has(owner) || owner === HUB)) return { bundle: APP };
    // What is left is shared visualizer code, or three/addons on their own, which only visualizers load.
    return { bundle: VIZ_SHARED };
}

// Charges a file that has no source of its own (a stylesheet, a worker) to the bundle of the chunks that reference
// it. They must agree, or nobody could say which bundle grew.
function chargeByReferrers(
    file: string,
    referenced: (chunk: GraphChunk) => readonly string[],
    kind: string,
    graph: BundleGraph,
    buildDir: string,
): Charge {
    const bundles = new Set<string>();
    for (const chunk of graph.chunks) {
        if (!referenced(chunk).includes(file)) continue;
        const charge = chargeChunk(chunk, graph, buildDir);
        if ('error' in charge) return charge;
        bundles.add(charge.bundle);
    }
    if (bundles.size === 1) return { bundle: [...bundles][0] };
    return {
        error:
            bundles.size === 0
                ? `no chunk references this ${kind}`
                : `chunks of ${[...bundles].sort().join(' and ')} share this ${kind}`,
    };
}

function chargeAsset(context: FileContext): Charge {
    const { file, asset, graph, buildDir } = context;
    if (/\.css$/.test(file)) return chargeByReferrers(file, (chunk) => chunk.css, 'stylesheet', graph, buildDir);
    // The audio worklet is built by a separate build and has no sources in the graph, so it is claimed by its name.
    if (WORKLET_FILE.test(file)) return { bundle: AUDIO };
    // Any other script asset is a web worker (`new Worker(new URL(..., import.meta.url))`), built on its own like the
    // worklet: it belongs to whatever loads it, so it is charged with the chunks that reference it, as CSS is.
    if (/\.js$/.test(file)) return chargeByReferrers(file, (chunk) => chunk.assets, 'worker', graph, buildDir);
    const sources = asset?.sources ?? [];
    if (sources.length === 0) return { error: 'the asset has no source file to find an owner from' };
    const bundles = new Set<string>();
    for (const source of sources) {
        const owner = ownerOf(source);
        const parts = owner ? parseVizOwner(owner) : null;
        if (parts?.part === 'assets') bundles.add(vizOwner(parts.name, 'assets'));
        else if (source.startsWith('node_modules/') || source.startsWith('public/')) bundles.add('site-media');
        else return { error: `its source ${source} is not under a visualizer folder` };
    }
    return bundles.size === 1
        ? { bundle: [...bundles][0] }
        : { error: `its sources belong to ${[...bundles].sort().join(' and ')}` };
}

// Charges any file of the build to a bundle (contract C1, CHARGING), or says why it cannot.
export function chargeFile(context: FileContext): Charge {
    const { file, chunk, asset, graph, buildDir } = context;
    if (chunk) return chargeChunk(chunk, graph, buildDir);
    if (asset) return chargeAsset(context);
    // Files the bundler did not emit.
    if (MANIFEST_FILE.test(file)) return { bundle: 'shell' };
    if (file.startsWith('visualization-images/') || /^title-banner[^/]*$/.test(file)) return { bundle: 'site-media' };
    return { error: 'no rule claims this file; it is not in the bundle graph' };
}

export const bundleConfig: BundleConfig = {
    ownerOf,
    isDevOnly,
    mayImport: (from, to, dynamic) => mayImport(from, to, dynamic),
    chargeFile,
    pagesOf: (buildDir) => pagesOf(buildDir),
    budgets,
};
