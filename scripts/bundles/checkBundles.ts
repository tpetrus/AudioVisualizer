import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { BUNDLE_GRAPH_FILE, BUNDLE_GRAPH_VERSION, type BundleGraph, type GraphChunk } from './graphTypes';
import { NEUTRAL, type BundleConfig, type DefaultLimit, type Page } from './checkerTypes';

// The general bundle checker (contracts C3, C4 and C6 of docs/plans/bundle-budgets). It reads a finished build and a
// BundleConfig and knows nothing about this app: no folder names, no routes, no bundle names. That keeps it movable to
// tpetrus/ci-workflows unchanged. Everything it imports is in this folder's two type files or in node itself.

export interface FileSize {
    file: string;
    size: number;
}

export interface BundleReport {
    name: string;
    size: number;
    // Null when the bundle has no limit, which is also reported as a problem.
    limit: number | null;
    percent: number | null;
    // Where the limit comes from: `fixed`, a default's label or the reason of an exception.
    label: string;
    files: FileSize[];
}

export interface PageReport {
    name: string;
    size: number;
    limit: number | null;
    percent: number | null;
    label: string;
    files: FileSize[];
}

export interface Problem {
    message: string;
    // What to do about it, printed under the problem.
    fix: string;
}

export interface Report {
    bundles: BundleReport[];
    pages: PageReport[];
    problems: Problem[];
}

const KB = 1000;

// Bytes as kB with two decimals, 1 kB = 1000 B, the way size-limit printed them.
export function formatKb(bytes: number): string {
    return `${(bytes / KB).toFixed(2)} kB`;
}

function percentOf(size: number, limit: number | null): number | null {
    return limit === null || limit === 0 ? null : Math.round((size / limit) * 1000) / 10;
}

function walk(dir: string, prefix = ''): string[] {
    const files: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
        if (entry.isDirectory()) files.push(...walk(path.join(dir, entry.name), relative));
        else files.push(relative);
    }
    return files.sort();
}

// JS and CSS are measured by gzip because that is what the visitor downloads; models, images and fonts are already
// compressed, so their raw size is the honest one.
function measure(buildDir: string, file: string): number {
    const bytes = fs.readFileSync(path.join(buildDir, file));
    return /\.(?:js|css)$/.test(file) ? zlib.gzipSync(bytes, { level: 9 }).length : bytes.length;
}

function shippedModules(chunk: GraphChunk): string[] {
    return chunk.modules.filter((module) => module.renderedLength > 0).map((module) => module.id);
}

interface Limit {
    limit: number;
    label: string;
}

function defaultFor(name: string, defaults: DefaultLimit[]): Limit | null {
    for (const entry of defaults) {
        if (new RegExp(`^(?:${entry.match})$`).test(name)) return { limit: entry.limit, label: entry.label };
    }
    return null;
}

export function checkBundles(buildDir: string, config: BundleConfig): Report {
    const problems: Problem[] = [];
    const report: Report = { bundles: [], pages: [], problems };
    const { budgets } = config;

    const graphPath = path.join(buildDir, BUNDLE_GRAPH_FILE);
    if (!fs.existsSync(graphPath)) {
        problems.push({
            message: `${BUNDLE_GRAPH_FILE} is missing from ${buildDir}`,
            fix: 'Run `npm run build` first; the check reads the build the bundler wrote.',
        });
        return report;
    }
    const graph = JSON.parse(fs.readFileSync(graphPath, 'utf8')) as BundleGraph;
    // A graph written by another version of the plugin may not mean what this checker expects, so stop before using it.
    const found: unknown = graph.version;
    const expected: number = BUNDLE_GRAPH_VERSION;
    if (found !== expected) {
        problems.push({
            message: `${BUNDLE_GRAPH_FILE} is version ${String(found)}, the checker reads version ${expected}`,
            fix: 'Rebuild with `npm run build` so the graph is written by the current bundler plugin.',
        });
        return report;
    }

    const unbudgeted = new Set(budgets.unbudgeted);
    const files = walk(buildDir).filter((file) => !unbudgeted.has(file));
    const chunkByFile = new Map(graph.chunks.map((chunk) => [chunk.file, chunk]));
    const assetByFile = new Map(graph.assets.map((asset) => [asset.file, asset]));
    const present = new Set(files);

    // Freshness is decided by content, never by modification times: the graph must describe exactly the files here.
    const staleFix = 'Rebuild with `npm run build`; the bundle graph does not describe the files in this build.';
    for (const file of [...chunkByFile.keys(), ...assetByFile.keys()]) {
        if (!fs.existsSync(path.join(buildDir, file))) {
            problems.push({
                message: `stale ${BUNDLE_GRAPH_FILE}: ${file} is in the graph but not in the build`,
                fix: staleFix,
            });
        }
    }
    const charges = new Map<string, ReturnType<BundleConfig['chargeFile']>>();
    for (const file of files) {
        charges.set(
            file,
            config.chargeFile({ file, chunk: chunkByFile.get(file), asset: assetByFile.get(file), graph, buildDir }),
        );
    }
    for (const file of files) {
        const charge = charges.get(file);
        const inGraph = chunkByFile.has(file) || assetByFile.has(file);
        if (/^assets\/.*\.js$/.test(file) && !inGraph && charge && 'error' in charge) {
            problems.push({
                message: `stale ${BUNDLE_GRAPH_FILE}: ${file} is a script that is not in the graph`,
                fix: staleFix,
            });
        }
    }
    if (problems.length > 0) return report;

    // Which shipped modules live in which chunk, to explain a problem with a file or a module.
    const chunkOfModule = new Map<string, string>();
    for (const chunk of graph.chunks) {
        for (const id of shippedModules(chunk)) if (!chunkOfModule.has(id)) chunkOfModule.set(id, chunk.file);
    }

    // Sizes and charges per file.
    const sizes = new Map<string, number>();
    const bundleFiles = new Map<string, FileSize[]>();
    for (const file of files) {
        const charge = charges.get(file)!;
        if ('error' in charge) {
            const chunk = chunkByFile.get(file);
            const asset = assetByFile.get(file);
            const sources = chunk ? shippedModules(chunk) : (asset?.sources ?? []);
            const listed =
                sources.length > 0
                    ? ` Source modules in it: ${sources.slice(0, 8).join(', ')}${sources.length > 8 ? ', ...' : ''}.`
                    : '';
            problems.push({
                message: `${file} cannot be assigned to a bundle: ${charge.error}.${listed}`,
                fix: 'Give the file a rule in chargeFile (scripts/bundles/bundleMap.ts), or split the chunk so each part has one owner.',
            });
            continue;
        }
        const size = measure(buildDir, file);
        sizes.set(file, size);
        const list = bundleFiles.get(charge.bundle) ?? [];
        list.push({ file, size });
        bundleFiles.set(charge.bundle, list);
    }

    // Limits.
    const bundleException = (name: string) => budgets.exceptions.find((entry) => entry.bundle === name);
    const pageException = (name: string) => budgets.exceptions.find((entry) => entry.page === name);
    const limitOf = (
        name: string,
        fixed: Record<string, number>,
        defaults: DefaultLimit[],
        exception: { limit: number; reason: string } | undefined,
    ): Limit | null => {
        if (exception) return { limit: exception.limit, label: 'exception' };
        if (name in fixed) return { limit: fixed[name], label: 'fixed' };
        return defaultFor(name, defaults);
    };

    for (const [name, list] of [...bundleFiles.entries()].sort(([a], [b]) => a.localeCompare(b))) {
        const size = list.reduce((sum, entry) => sum + entry.size, 0);
        const found = limitOf(name, budgets.bundles, budgets.bundleDefaults, bundleException(name));
        const largest = [...list].sort((a, b) => b.size - a.size);
        report.bundles.push({
            name,
            size,
            limit: found?.limit ?? null,
            percent: percentOf(size, found?.limit ?? null),
            label: found?.label ?? 'none',
            files: largest,
        });
        if (!found) {
            problems.push({
                message: `bundle ${name} (${formatKb(size)}) has no limit`,
                fix: `Add a limit for ${name} to budgets.bundles in scripts/bundles/bundleBudgets.ts, or a default that matches it.`,
            });
        } else if (size > found.limit) {
            const top = largest
                .slice(0, 5)
                .map((entry) => `${entry.file} ${formatKb(entry.size)}`)
                .join(', ');
            problems.push({
                message: `bundle ${name} is ${formatKb(size)}, over its ${formatKb(found.limit)} limit by ${formatKb(size - found.limit)}. Largest files: ${top}`,
                fix: `Shrink ${name}, or raise its limit in scripts/bundles/bundleBudgets.ts in the same PR and say why in the description.`,
            });
        }
    }

    // Stale entries: a fixed bundle, exception, fixed page or default-less target that nothing in the build matches.
    for (const name of Object.keys(budgets.bundles)) {
        if (!bundleFiles.has(name)) {
            problems.push({
                message: `stale bundle limit: no file is charged to ${name}`,
                fix: `Remove ${name} from budgets.bundles in scripts/bundles/bundleBudgets.ts, or restore the code it budgeted.`,
            });
        }
    }
    for (const entry of budgets.exceptions) {
        const target = entry.bundle ?? entry.page ?? entry.file ?? '(none)';
        const kind = entry.bundle !== undefined ? 'bundle' : entry.page !== undefined ? 'page' : 'file';
        if (entry.reason.trim() === '') {
            problems.push({
                message: `exception for ${kind} ${target} has no reason`,
                fix: 'Write the reason this target needs a different limit, or delete the exception.',
            });
        }
        const matches =
            entry.bundle !== undefined
                ? bundleFiles.has(entry.bundle)
                : entry.file !== undefined
                  ? present.has(entry.file)
                  : entry.page !== undefined; // Pages are matched after they are computed, below.
        if (!matches) {
            problems.push({
                message: `stale exception: no ${kind} ${target} in the build`,
                fix: 'Delete the exception from scripts/bundles/bundleBudgets.ts, or correct its target.',
            });
        }
        if (entry.file !== undefined && present.has(entry.file)) {
            const size = sizes.get(entry.file);
            if (size !== undefined && size > entry.limit) {
                problems.push({
                    message: `file ${entry.file} is ${formatKb(size)}, over its ${formatKb(entry.limit)} file limit by ${formatKb(size - entry.limit)}`,
                    fix: 'Shrink the file, or raise its exception limit and say why.',
                });
            }
        }
    }

    // Ownership, dev-only code and boundaries over the shipped modules.
    const owners = new Map<string, string | null>();
    const used = new Set<number>();
    const matchKnown = (rule: 'boundary' | 'dev-only', from: string, to?: string): boolean => {
        let found = false;
        budgets.knownViolations.forEach((entry, index) => {
            if (entry.rule === rule && entry.from === from && (rule === 'dev-only' || entry.to === to)) {
                used.add(index);
                found = true;
            }
        });
        return found;
    };
    const importersOf = (id: string) => [
        ...new Set(graph.edges.filter((edge) => edge.to === id).map((edge) => edge.from)),
    ];
    for (const [id, file] of [...chunkOfModule.entries()].sort(([a], [b]) => a.localeCompare(b))) {
        const owner = config.ownerOf(id);
        owners.set(id, owner);
        if (owner === null) {
            problems.push({
                message: `unowned module ${id} ships in ${file}`,
                fix: 'Add a rule for this path to ownerOf in scripts/bundles/bundleMap.ts so it belongs to a bundle.',
            });
        } else if (owner !== NEUTRAL && config.isDevOnly(owner)) {
            if (matchKnown('dev-only', id)) continue;
            const importers = importersOf(id);
            problems.push({
                message: `dev-only module ${id} ships in ${file}${importers.length > 0 ? `, imported by ${importers.join(', ')}` : ''}`,
                fix: 'Keep dev-only code out of production: guard its use with import.meta.env.DEV so it is tree-shaken, or stop importing it.',
            });
        }
    }
    for (const edge of graph.edges) {
        const from = owners.get(edge.from);
        const to = owners.get(edge.to);
        if (!from || !to || from === to || from === NEUTRAL || to === NEUTRAL) continue;
        // A dev-only module is already reported by name above, with its importers.
        if (config.isDevOnly(from) || config.isDevOnly(to)) continue;
        if (config.mayImport(from, to, edge.dynamic, edge.from, edge.to)) continue;
        if (matchKnown('boundary', edge.from, edge.to)) continue;
        problems.push({
            message: `forbidden ${edge.dynamic ? 'dynamic ' : ''}import: ${edge.from} (${from}) imports ${edge.to} (${to})${edge.via ? ` through ${edge.via.join(' and ')}` : ''}`,
            fix: edge.via
                ? 'If the importer does not use that module, import what it needs from its own file instead of the re-export file. Otherwise move the shared code to a place both sides may import, or pass what it needs in.'
                : 'Move the shared code to a place both sides may import, or pass what it needs in. Do not allow-list a new violation.',
        });
    }
    budgets.knownViolations.forEach((entry, index) => {
        const target = entry.rule === 'boundary' ? `${entry.from} -> ${entry.to}` : entry.from;
        if (entry.reason.trim() === '') {
            problems.push({
                message: `known violation ${target} has no reason`,
                fix: 'Write why it is allowed for now, or delete it.',
            });
        }
        if (!used.has(index)) {
            problems.push({
                message: `stale known violation (${entry.rule}): ${target} no longer happens`,
                fix: `Delete it from knownViolations in scripts/bundles/bundleBudgets.ts (it was meant to go with ${entry.removedBy}).`,
            });
        }
    });

    // Pages: everything a route downloads up front, from the files it names plus their static import closure.
    let pages: Page[];
    try {
        pages = config.pagesOf(buildDir, graph);
    } catch (error) {
        // Without the pages, every page check below would report a misleading stale entry, so stop here.
        problems.push({
            message: `cannot list the pages: ${error instanceof Error ? error.message : String(error)}`,
            fix: 'Rebuild with `npm run build`, or fix pagesOf in scripts/bundles/bundleMap.ts.',
        });
        return report;
    }
    const pageNames = new Set(pages.map((page) => page.name));
    for (const entry of budgets.exceptions) {
        if (entry.page !== undefined && !pageNames.has(entry.page)) {
            problems.push({
                message: `stale exception: no page ${entry.page} in the build`,
                fix: 'Delete the exception from scripts/bundles/bundleBudgets.ts, or correct its target.',
            });
        }
    }
    for (const name of Object.keys(budgets.pages)) {
        if (!pageNames.has(name)) {
            problems.push({
                message: `stale page limit: no page ${name} in the build`,
                fix: `Remove ${name} from budgets.pages in scripts/bundles/bundleBudgets.ts.`,
            });
        }
    }
    for (const page of pages) {
        const closure = pageFiles(page, chunkByFile);
        const list: FileSize[] = [];
        for (const file of closure) {
            if (!fs.existsSync(path.join(buildDir, file))) {
                problems.push({
                    message: `page ${page.name} needs ${file}, which is not in the build`,
                    fix: 'Rebuild with `npm run build`, or fix pagesOf in scripts/bundles/bundleMap.ts.',
                });
                continue;
            }
            list.push({ file, size: sizes.get(file) ?? measure(buildDir, file) });
        }
        const size = list.reduce((sum, entry) => sum + entry.size, 0);
        const found = limitOf(page.name, budgets.pages, budgets.pageDefaults, pageException(page.name));
        report.pages.push({
            name: page.name,
            size,
            limit: found?.limit ?? null,
            percent: percentOf(size, found?.limit ?? null),
            label: found?.label ?? 'none',
            files: list.sort((a, b) => b.size - a.size),
        });
        if (!found) {
            problems.push({
                message: `page ${page.name} (${formatKb(size)}) has no limit`,
                fix: `Add a limit for ${page.name} to budgets.pages in scripts/bundles/bundleBudgets.ts, or a default that matches it.`,
            });
        } else if (size > found.limit) {
            const top = [...list]
                .sort((a, b) => b.size - a.size)
                .slice(0, 5)
                .map((entry) => `${entry.file} ${formatKb(entry.size)}`)
                .join(', ');
            problems.push({
                message: `page ${page.name} downloads ${formatKb(size)} up front, over its ${formatKb(found.limit)} limit by ${formatKb(size - found.limit)}. Largest files: ${top}`,
                fix: `Load less code up front on ${page.name}, or raise its limit in scripts/bundles/bundleBudgets.ts in the same PR and say why.`,
            });
        }
    }
    report.pages.sort((a, b) => a.name.localeCompare(b.name));

    return report;
}

// A page's own files, every chunk they import statically (cycles are safe) and the CSS of each of those chunks. Dynamic
// imports are not downloaded up front, so they are left out. Each file counts once.
function pageFiles(page: Page, chunkByFile: Map<string, GraphChunk>): string[] {
    const seen = new Set<string>();
    const visit = (file: string) => {
        if (seen.has(file)) return;
        seen.add(file);
        const chunk = chunkByFile.get(file);
        if (!chunk) return;
        for (const imported of chunk.imports) visit(imported);
        for (const css of chunk.css) visit(css);
    };
    for (const file of page.files) visit(file);
    return [...seen];
}

function limitCell(entry: { limit: number | null }): string {
    return entry.limit === null ? 'none' : formatKb(entry.limit);
}

function percentCell(entry: { percent: number | null }): string {
    return entry.percent === null ? '-' : `${entry.percent.toFixed(1)}%`;
}

// The same tables as Markdown, for the console and the GitHub job summary.
export function formatMarkdown(report: Report): string {
    const lines: string[] = [
        '## Bundle sizes',
        '',
        '| Bundle | Size (gzip) | Limit | Used | Limit from |',
        '| --- | ---: | ---: | ---: | --- |',
    ];
    for (const entry of report.bundles) {
        lines.push(
            `| ${entry.name} | ${formatKb(entry.size)} | ${limitCell(entry)} | ${percentCell(entry)} | ${entry.label} |`,
        );
    }
    lines.push(
        '',
        '## Pages (up-front code: JS and CSS)',
        '',
        '| Page | Size (gzip) | Limit | Used | Limit from |',
        '| --- | ---: | ---: | ---: | --- |',
    );
    for (const entry of report.pages) {
        lines.push(
            `| ${entry.name} | ${formatKb(entry.size)} | ${limitCell(entry)} | ${percentCell(entry)} | ${entry.label} |`,
        );
    }
    if (report.problems.length > 0) {
        lines.push('', '## Problems', '');
        for (const problem of report.problems) lines.push(`- ${problem.message}`, `  - Fix: ${problem.fix}`);
    }
    return `${lines.join('\n')}\n`;
}

// Plain aligned text for the terminal.
export function formatConsole(report: Report): string {
    const table = (title: string, rows: (BundleReport | PageReport)[]): string[] => {
        const head = [title, 'size', 'limit', 'used', 'limit from'];
        const body = rows.map((entry) => [
            entry.name,
            formatKb(entry.size),
            limitCell(entry),
            percentCell(entry),
            entry.label,
        ]);
        const widths = head.map((_, column) => Math.max(...[head, ...body].map((row) => row[column].length)));
        return [head, ...body].map((row) =>
            row
                .map((text, column) =>
                    column === 0 || column === 4 ? text.padEnd(widths[column]) : text.padStart(widths[column]),
                )
                .join('  ')
                .trimEnd(),
        );
    };
    const lines = [...table('bundle', report.bundles), '', ...table('page', report.pages)];
    if (report.problems.length > 0) {
        lines.push('', `${report.problems.length} problem${report.problems.length === 1 ? '' : 's'}:`);
        for (const problem of report.problems) lines.push(`- ${problem.message}`, `    fix: ${problem.fix}`);
    }
    return `${lines.join('\n')}\n`;
}

// Appends the Markdown report to the GitHub job summary file when the runner provides one.
export function writeStepSummary(report: Report, env: Record<string, string | undefined>): boolean {
    const target = env.GITHUB_STEP_SUMMARY;
    if (!target) return false;
    fs.appendFileSync(target, formatMarkdown(report));
    return true;
}
