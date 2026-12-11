import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { REQUIRED_BONES, missingBones, parseBuildArgs } from './build-args';

describe('REQUIRED_BONES', () => {
    it('lists the 44 contract bones once each', () => {
        expect(REQUIRED_BONES).toHaveLength(44);
        expect(new Set(REQUIRED_BONES).size).toBe(44);
        expect(REQUIRED_BONES).toContain('toe1-1R');
        expect(REQUIRED_BONES).toContain('finger5-1L');
    });
});

describe('missingBones', () => {
    it('is empty for a complete rig and names every absent bone otherwise', () => {
        expect(missingBones([...REQUIRED_BONES, 'extra'])).toEqual([]);
        const partial = REQUIRED_BONES.filter((n) => n !== 'head' && n !== 'wristL');
        expect(missingBones(partial)).toEqual(['head', 'wristL']);
        expect(missingBones([])).toEqual([...REQUIRED_BONES]);
    });
});

describe('parseBuildArgs', () => {
    it('requires a model', () => {
        expect(() => parseBuildArgs([])).toThrow('--model <character.glb> is required');
    });
    it('reads the input directory, --model and --out in any order', () => {
        expect(parseBuildArgs(['--out', 'o.glb', 'inputs', '--model', 'm.glb'])).toEqual({
            dir: resolve('inputs'),
            model: resolve('m.glb'),
            out: resolve('o.glb'),
        });
    });
    it('writes dances.glb next to the model unless --out says otherwise', () => {
        const a = parseBuildArgs(['--model', 'chars/ada/model.glb']);
        expect(a.dir).toBeUndefined();
        expect(a.out).toBe(resolve('chars/ada/dances.glb'));
    });
    it('rejects unknown options and options without a value', () => {
        expect(() => parseBuildArgs(['--nope'])).toThrow('unknown option --nope');
        expect(() => parseBuildArgs(['--approved', 'spike.glb', '--model', 'm.glb'])).toThrow(
            'unknown option --approved',
        );
        expect(() => parseBuildArgs(['--model'])).toThrow('--model needs a value');
        expect(() => parseBuildArgs(['--out', '--model', 'a.glb'])).toThrow('--out needs a value');
    });
});
