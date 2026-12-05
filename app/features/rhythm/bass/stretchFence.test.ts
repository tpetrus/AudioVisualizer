import { readdirSync, readFileSync } from 'node:fs';
import { join, posix, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stretchStages } from './stretch/register';

// Contract C6: the stretch modules (predicted kick, section, beat feed) sit behind one door, `stretch/register`. This
// scans every source file under app/ and scripts/ for imports, static, dynamic and side-effect ones, and fails on any
// that reaches into the stretch folder from outside it other than through the door, or that brings a script of the
// label tools (`scripts/bass-labels/`) into the app. The scanner is tested on in-memory examples so it cannot pass
// by finding nothing.

const STRETCH_DIR = 'app/features/rhythm/bass/stretch';
const REGISTER = `${STRETCH_DIR}/register`;
const LABELS_DIR = 'scripts/bass-labels';

const IMPORT_PATTERNS = [
    /\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\bimport\s+['"]([^'"]+)['"]/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
];

export function importSpecifiers(source: string): string[] {
    const found: string[] = [];
    for (const pattern of IMPORT_PATTERNS) {
        for (const match of source.matchAll(pattern)) {
            found.push(match[1]);
        }
    }
    return found;
}

// A specifier as a repo-relative path without its extension, or undefined for a package import.
export function resolveSpecifier(file: string, specifier: string): string | undefined {
    let target: string;
    if (specifier.startsWith('~/')) {
        target = posix.join('app', specifier.slice(2));
    } else if (specifier.startsWith('.')) {
        target = posix.join(posix.dirname(file), specifier);
    } else {
        return undefined;
    }
    return target.replace(/\.(tsx?|jsx?|mjs|cjs)$/, '');
}

const inside = (path: string, dir: string) => path === dir || path.startsWith(`${dir}/`);

export function fenceViolations(file: string, source: string): string[] {
    const problems: string[] = [];
    for (const specifier of importSpecifiers(source)) {
        const target = resolveSpecifier(file, specifier);
        if (target === undefined) continue;
        if (inside(target, STRETCH_DIR) && !inside(file, STRETCH_DIR) && target !== REGISTER) {
            problems.push(
                `${file} imports ${specifier}: only ${REGISTER} may be imported from outside the stretch folder`,
            );
        }
        if (inside(target, LABELS_DIR) && inside(file, 'app')) {
            problems.push(`${file} imports ${specifier}: the app must not import the label tools`);
        }
    }
    return problems;
}

function sourceFiles(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
        const path = join(dir, entry.name);
        if (entry.isDirectory()) {
            sourceFiles(path, out);
        } else if (/\.tsx?$/.test(entry.name)) {
            out.push(path);
        }
    }
    return out;
}

describe('the stretch fence', () => {
    it('finds no import of a stretch module except through register, and no app import of the label tools', () => {
        const root = process.cwd();
        const files = [...sourceFiles(join(root, 'app')), ...sourceFiles(join(root, 'scripts'))];
        // Guard against scanning nothing (a wrong working directory).
        expect(files.length).toBeGreaterThan(100);
        const problems: string[] = [];
        for (const absolute of files) {
            const file = relative(root, absolute).split(sep).join('/');
            // This file quotes bad imports as examples.
            if (file === 'app/features/rhythm/bass/stretchFence.test.ts') continue;
            problems.push(...fenceViolations(file, readFileSync(absolute, 'utf8')));
        }
        expect(problems).toEqual([]);
    });

    it('catches each way in, so it cannot pass vacuously', () => {
        const from = 'app/features/rhythm/bass/bassTracker.ts';
        expect(fenceViolations(from, "import { a } from './stretch/predictedKick';")).toHaveLength(1);
        expect(fenceViolations(from, "import { a } from '~/features/rhythm/bass/stretch/section.ts';")).toHaveLength(1);
        expect(fenceViolations(from, "const m = await import('./stretch/beatFeed');")).toHaveLength(1);
        expect(fenceViolations(from, "import './stretch/side';")).toHaveLength(1);
        expect(fenceViolations(from, "const m = require('./stretch');")).toHaveLength(1);
        expect(
            fenceViolations('scripts/x.ts', "import { a } from '../app/../app/features/rhythm/bass/stretch/a';"),
        ).toHaveLength(1);
        expect(
            fenceViolations('app/features/audio/x.ts', "import { a } from '~/../scripts/bass-labels/a';"),
        ).toHaveLength(1);
    });

    it('allows the door, the stretch folder itself, package imports and the label tools outside app', () => {
        const from = 'app/features/rhythm/bass/bassTracker.ts';
        expect(fenceViolations(from, "import { stretchStages } from './stretch/register';")).toEqual([]);
        expect(fenceViolations(from, "import { s } from '~/features/rhythm/bass/stretch/register.ts';")).toEqual([]);
        expect(fenceViolations(`${STRETCH_DIR}/section.ts`, "import { b } from './predictedKick';")).toEqual([]);
        expect(fenceViolations(from, "import { r } from 'react';")).toEqual([]);
        expect(fenceViolations('scripts/bass-labels/run.ts', "import { a } from './tap';")).toEqual([]);
    });

    it('resolves specifiers to repo paths', () => {
        expect(resolveSpecifier('app/a/b.ts', './c.ts')).toBe('app/a/c');
        expect(resolveSpecifier('app/a/b.ts', '../c')).toBe('app/c');
        expect(resolveSpecifier('app/a/b.ts', '~/d/e.tsx')).toBe('app/d/e');
        expect(resolveSpecifier('app/a/b.ts', 'three')).toBeUndefined();
    });
});

describe('stretch/register', () => {
    it('registers no stage yet', () => {
        expect(stretchStages()).toEqual([]);
    });
});
