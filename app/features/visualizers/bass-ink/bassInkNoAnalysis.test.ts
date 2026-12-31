import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const folder = import.meta.dirname;
// The rig holds the steps that read the audio for bass ink (and the lab), so the same rules cover it.
const rigFolder = join(folder, '../shared/reactions/rig');

// The gate's bass comes only from the shared audio hub, so neither this folder nor the rig's must grow a private filter chain
// or a time domain read of its own. `getByteFrequencyData` stays allowed: the spectrum field and the energy level read the
// scene's owned analyser, because a fine spectrum is not something the hub provides.
const BANNED = [
    'createBiquadFilter',
    'createAnalyser',
    'getFloatTimeDomainData',
    'getByteTimeDomainData',
    'BassPulse',
    'GateBassTap',
    "bassPulse'",
];

function sourceFiles(): string[] {
    return [folder, rigFolder].flatMap((root) =>
        (readdirSync(root, { recursive: true }) as string[])
            .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
            .map((name) => join(root, name)),
    );
}

describe('bass ink analysis', () => {
    it('finds source files to scan', () => {
        expect(sourceFiles().length).toBeGreaterThan(5);
    });

    it.each(BANNED)('has no %s in any source file', (banned) => {
        const offenders = sourceFiles().filter((name) => readFileSync(name, 'utf8').includes(banned));
        expect(offenders).toEqual([]);
    });

    it('reads the gate bass from the bass source in the rig the scene steps', () => {
        expect(readFileSync(join(folder, 'useBassInkScene.ts'), 'utf8')).toContain('new ReactionRig(');
        expect(readFileSync(join(rigFolder, 'reactionRig.ts'), 'utf8')).toContain('bassFrame.gateInput');
    });
});
