import { describe, expect, it } from 'vitest';
import { CLEARANCE_RADIUS, CLEARANCE_SOFTNESS } from './spinningVortexConfig';
import { BLIT_FRAGMENT, FULLSCREEN_VERTEX, glslFloat, MARCH_FRAGMENT } from './spinningVortexShaders';

// GLSL leaves smoothstep undefined when edge0 >= edge1, so every site is read from the source and its first two
// arguments, when they are literals or declared float constants, are compared.
function smoothstepSites(source: string): { text: string; edge0: number; edge1: number }[] {
    const constants = new Map<string, number>();
    for (const m of source.matchAll(/(?:const\s+)?float\s+(\w+)\s*=\s*(-?[\d.]+)\s*;/g)) {
        constants.set(m[1], Number(m[2]));
    }
    const resolve = (arg: string): number | undefined => {
        const value = /^-?[\d.]+$/.test(arg) ? Number(arg) : constants.get(arg);
        return value;
    };
    const sites: { text: string; edge0: number; edge1: number }[] = [];
    for (const m of source.matchAll(/smoothstep\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*,/g)) {
        const edge0 = resolve(m[1]);
        const edge1 = resolve(m[2]);
        if (edge0 !== undefined && edge1 !== undefined) {
            sites.push({ text: m[0], edge0, edge1 });
        }
    }
    return sites;
}

describe('MARCH_FRAGMENT smoothstep edges', () => {
    const sites = smoothstepSites(MARCH_FRAGMENT);

    it('finds the sites it is meant to check, including the one through the ribW constant', () => {
        expect(sites.map((s) => s.text)).toEqual(
            expect.arrayContaining(['smoothstep(0.0, ribW,', 'smoothstep(0.1, 0.34,', 'smoothstep(0.0, 0.06,']),
        );
        expect(sites.length).toBe((MARCH_FRAGMENT.match(/smoothstep\(/g) ?? []).length);
    });

    it('has no smoothstep with edge0 >= edge1', () => {
        const bad = sites.filter((s) => s.edge0 >= s.edge1).map((s) => s.text);
        expect(bad).toEqual([]);
    });

    it('detects a reversed site when one is written (the scan bites)', () => {
        const reversed = smoothstepSites('float ribW = 0.28; float x = smoothstep(ribW, 0.0, y);');
        expect(reversed).toHaveLength(1);
        expect(reversed[0].edge0).toBeGreaterThanOrEqual(reversed[0].edge1);
    });
});

describe('MARCH_FRAGMENT uniforms and constants', () => {
    it('receives wrapped phases and no raw travel or time', () => {
        expect(MARCH_FRAGMENT).not.toMatch(/\buTravel\b/);
        expect(MARCH_FRAGMENT).not.toMatch(/\buTime\b/);
        for (const name of ['uRibTravel', 'uBeamPhase', 'uTimePhase', 'uGlintTick']) {
            expect(MARCH_FRAGMENT).toContain(`uniform float ${name};`);
        }
    });

    it('carries the clearance constants from the config', () => {
        expect(MARCH_FRAGMENT).toContain(`const float CLEARANCE_RADIUS = ${CLEARANCE_RADIUS.toFixed(1)};`);
        expect(MARCH_FRAGMENT).toContain(`const float CLEARANCE_SOFTNESS = ${CLEARANCE_SOFTNESS};`);
        expect(MARCH_FRAGMENT).toContain(
            'd = smax(d, CLEARANCE_RADIUS - length(p.xy - twist * uSway), CLEARANCE_SOFTNESS);',
        );
    });

    it('keeps the other programs and the HDR switch', () => {
        expect(FULLSCREEN_VERTEX).toContain('gl_Position');
        expect(BLIT_FRAGMENT).toContain('tMarch');
        expect(MARCH_FRAGMENT).toContain('#ifdef HDR_OUTPUT');
    });
});

describe('glslFloat', () => {
    it('always writes a decimal point', () => {
        expect(glslFloat(1)).toBe('1.0');
        expect(glslFloat(0.25)).toBe('0.25');
    });
});
