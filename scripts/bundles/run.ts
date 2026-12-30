import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkBundles, formatConsole, writeStepSummary } from './checkBundles';
import { bundleConfig } from './bundleMap';

// `npm run size`: checks the existing production build against the bundle budgets (contract C4 of
// docs/plans/bundle-budgets). It never builds; run `npm run build` first.
//
//   npm run size -- [--build-dir build/client] [--json <file>]

const USAGE_ERROR = 2;

function parseArgs(args: string[]): { buildDir: string; json: string | null } | string {
    let buildDir = 'build/client';
    let json: string | null = null;
    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        const value = args[index + 1];
        if ((arg === '--build-dir' || arg === '--json') && value === undefined) return `${arg} needs a value`;
        if (arg === '--build-dir') buildDir = args[++index];
        else if (arg === '--json') json = args[++index];
        else return `unknown argument ${arg}\nusage: npm run size -- [--build-dir build/client] [--json <file>]`;
    }
    return { buildDir, json };
}

// Returns the exit code instead of exiting, so a spec can run it.
export function main(argv: string[], env: NodeJS.ProcessEnv): number {
    const parsed = parseArgs(argv);
    if (typeof parsed === 'string') {
        console.error(parsed);
        return USAGE_ERROR;
    }
    const report = checkBundles(path.resolve(parsed.buildDir), bundleConfig);
    process.stdout.write(formatConsole(report));
    writeStepSummary(report, env);
    if (parsed.json) fs.writeFileSync(parsed.json, `${JSON.stringify(report, null, 2)}\n`);
    return report.problems.length > 0 ? 1 : 0;
}

// Run only as the program, not when a spec imports it.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
    process.exitCode = main(process.argv.slice(2), process.env);
}
