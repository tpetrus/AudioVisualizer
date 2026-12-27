import fs from 'node:fs';
import path from 'node:path';
import { checkBundles, formatConsole, writeStepSummary } from './checkBundles';
import { bundleConfig } from './bundleMap';

// `npm run size`: checks the existing production build against the bundle budgets (contract C4 of
// docs/plans/bundle-budgets). It never builds; run `npm run build` first.
//
//   npm run size -- [--build-dir build/client] [--json <file>]

function parseArgs(args: string[]): { buildDir: string; json: string | null } {
    let buildDir = 'build/client';
    let json: string | null = null;
    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        const value = args[index + 1];
        if ((arg === '--build-dir' || arg === '--json') && value === undefined) {
            console.error(`${arg} needs a value`);
            process.exit(2);
        }
        if (arg === '--build-dir') buildDir = args[++index];
        else if (arg === '--json') json = args[++index];
        else {
            console.error(`unknown argument ${arg}\nusage: npm run size -- [--build-dir build/client] [--json <file>]`);
            process.exit(2);
        }
    }
    return { buildDir, json };
}

const { buildDir, json } = parseArgs(process.argv.slice(2));
const report = checkBundles(path.resolve(buildDir), bundleConfig);
process.stdout.write(formatConsole(report));
writeStepSummary(report, process.env);
if (json) fs.writeFileSync(json, `${JSON.stringify(report, null, 2)}\n`);
if (report.problems.length > 0) process.exit(1);
