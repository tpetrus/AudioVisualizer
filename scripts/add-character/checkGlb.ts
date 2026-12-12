// Reads the report of scripts/blender-characters/check_glb.py. A character painted with one atlas has no material named
// Skin, which is expected when it is not tinted; any other failed check is a real problem.

const SKIN_CHECK = 'material names are unique and include Skin';

export interface CheckResult {
    ok: boolean;
    // The failed checks that count.
    problems: string[];
}

export function parseCheckOutput(output: string, tinted: boolean): CheckResult {
    const failures = output
        .split(/\r?\n/)
        .filter((line) => line.startsWith('FAIL'))
        .map((line) => line.replace(/^FAIL\s+/, '').trim());
    const listed = /^\s*materials \[(.*)\]\s*$/m.exec(output)?.[1];
    const names = listed === undefined ? [] : [...listed.matchAll(/'([^']*)'|"([^"]*)"/g)].map((m) => m[1] ?? m[2]);
    const unique = names.length === new Set(names).size;
    const problems = failures.filter((failure) => !(failure === SKIN_CHECK && !tinted && unique && names.length > 0));
    return { ok: problems.length === 0, problems };
}
