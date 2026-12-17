import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { auroraFragmentFinish, auroraFragmentPrelude, auroraFragmentShader, auroraLayerSum } from './auroraShaders';

// Normalized to LF on the fixture only, so a checkout that converts line endings cannot fail the byte comparison.
const fixture = readFileSync(new URL('./__fixtures__/auroraFragment.pre.glsl', import.meta.url), 'utf8').replace(
    /\r\n/g,
    '\n',
);

describe('aurora shader chunks', () => {
    it('assembles the curtain fragment shader byte for byte as it was before the split', () => {
        expect(auroraFragmentShader).toBe(fixture);
    });

    it('substitutes the cell and height expressions into the layer loop', () => {
        const sum = auroraLayerSum('myCell(i, fi, period)', 'myY');
        expect(sum).toContain('float cell = myCell(i, fi, period);');
        expect(sum).toContain('sin(myY * ');
        expect(sum).toContain('float d = myY - ribbon;');
        expect(sum).not.toContain('vUv.y');
        expect(sum).not.toContain('ndc.x');
        for (const name of ['sway', 'rise', 'foldAmount', 'rayDensity', 'fineDensity']) {
            expect(sum).toContain(`float ${name} =`);
        }
        expect(sum).toContain('vec3 sum = vec3(0.0);');
    });

    it('keeps vUv.y reads when the curtain passes it', () => {
        expect(auroraLayerSum('x', 'vUv.y').match(/vUv\.y/g)).toHaveLength(2);
    });

    it('has the declarations before main and the tail after the sum', () => {
        expect(auroraFragmentPrelude).toContain('#define MAX_LAYERS');
        expect(auroraFragmentPrelude).toContain('varying vec2 vUv;');
        for (const name of ['hash21', 'periodicNoise', 'hueRotate', 'depthTint', 'layerPeriod', 'layerCells']) {
            expect(auroraFragmentPrelude).toContain(name);
        }
        expect(auroraFragmentPrelude).not.toContain('void main()');
        expect(auroraFragmentFinish).toContain('vec3 c = max(hueRotate(sum, uHueShift), 0.0)');
        expect(auroraFragmentFinish).toContain('mask');
        expect(auroraFragmentFinish.trimEnd().endsWith('#include <colorspace_fragment>')).toBe(true);
    });
});
