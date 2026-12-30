import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NEUTRAL } from './checkerTypes';
import { BUNDLE_GRAPH_VERSION } from './graphTypes';
import { main } from './run';

// The real config reads this app's routes manifest, so the specs run the CLI against a tiny config of their own.
vi.mock('./bundleMap', () => ({
    bundleConfig: {
        ownerOf: () => null,
        isDevOnly: () => false,
        mayImport: () => true,
        chargeFile: () => ({ bundle: NEUTRAL }),
        pagesOf: () => [],
        budgets: {
            bundles: {},
            bundleDefaults: [],
            pages: {},
            pageDefaults: [],
            exceptions: [],
            knownViolations: [],
            unbudgeted: ['bundle-graph.json'],
        },
    },
}));

// A build directory with a graph of the wrong version is the smallest build that fails; one with no files at all
// except an empty current-version graph is the smallest that passes.

const temp: string[] = [];

afterEach(() => {
    vi.restoreAllMocks();
    for (const dir of temp.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-run-'));
    temp.push(dir);
    return dir;
}

function buildWith(version: number): string {
    const dir = tempDir();
    fs.writeFileSync(
        path.join(dir, 'bundle-graph.json'),
        JSON.stringify({ version, chunks: [], assets: [], edges: [] }),
    );
    return dir;
}

function quiet(): void {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
}

describe('main', () => {
    it('exits 0 for a passing build and 1 for a failing one', () => {
        quiet();
        expect(main(['--build-dir', buildWith(BUNDLE_GRAPH_VERSION)], {})).toBe(0);
        expect(main(['--build-dir', buildWith(0)], {})).toBe(1);
    });

    it('exits 2 on bad arguments', () => {
        quiet();
        expect(main(['--nope'], {})).toBe(2);
        expect(main(['--json'], {})).toBe(2);
        expect(main(['--build-dir'], {})).toBe(2);
    });

    it('writes the report with --json and appends the step summary', () => {
        quiet();
        const out = tempDir();
        const json = path.join(out, 'report.json');
        const summary = path.join(out, 'summary.md');
        fs.writeFileSync(summary, 'before\n');
        expect(
            main(['--build-dir', buildWith(BUNDLE_GRAPH_VERSION), '--json', json], { GITHUB_STEP_SUMMARY: summary }),
        ).toBe(0);
        expect(JSON.parse(fs.readFileSync(json, 'utf8'))).toEqual(expect.objectContaining({ problems: [] }));
        expect(fs.readFileSync(summary, 'utf8').startsWith('before\n')).toBe(true);
        expect(fs.readFileSync(summary, 'utf8').length).toBeGreaterThan('before\n'.length);
    });
});
