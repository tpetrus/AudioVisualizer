import { describe, expect, it } from 'vitest';
import {
    CLEARANCE_RADIUS,
    CLEARANCE_SOFTNESS,
    HELIX_PITCH,
    HELIX_RIB_COUNT,
    HELIX_RIB_INSET,
    HELIX_RIB_RADIUS,
    HELIX_SCALE,
    TWO_PI,
} from './spinningVortexConfig';
import {
    BLIT_FRAGMENT,
    ENHANCED_SHADING_MARKER,
    FULLSCREEN_VERTEX,
    glslFloat,
    MARCH_FRAGMENT,
    RIB_PULSE_SPEED,
} from './spinningVortexShaders';
import { VORTEX_PALETTE_GLSL } from './spinningVortexPalette';
import * as config from './spinningVortexConfig';
import shaderSource from './spinningVortexShaders.ts?raw';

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

// The one line where the capped flash reaches the end light's flare.
const FLARE_PULSE = 'float flarePulse = 1.0 + 0.2 * uStrobe;';

describe('MARCH_FRAGMENT smoothstep edges', () => {
    const sites = smoothstepSites(MARCH_FRAGMENT);

    it('finds the sites it is meant to check', () => {
        expect(sites.map((s) => s.text)).toEqual(
            expect.arrayContaining(['smoothstep(-0.03, 0.03,', 'smoothstep(1.5, 5.0,']),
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

describe('MARCH_FRAGMENT architecture (contract C4)', () => {
    it('has no spire and no wandering crack line left', () => {
        expect(MARCH_FRAGMENT).not.toMatch(/spire/i);
        expect(MARCH_FRAGMENT).not.toContain('sin(p.z * 1.7');
        expect(MARCH_FRAGMENT).not.toContain('smoothstep(0.1, 0.34');
    });

    it('pins the lines the CPU port relies on', () => {
        for (const line of [
            'return max(max(abs(v.x), abs(v.y)), (abs(v.x) + abs(v.y)) * 0.70710678);',
            'void variantParts(vec3 p, float cz, int id, out float wall, out float rib) {',
            'wall = (radius - len) * 0.7;',
            'float depth = 0.55 + uRibPush;',
            'vec2 box = abs(vec2(cz, len - (radius - 0.5 * depth))) - vec2(RING_RIB_HALF_WIDTH, 0.5 * depth);',
            'rib = (length(max(box, 0.0)) + min(max(box.x, box.y), 0.0)) * 0.7;',
            'rib = min(rib, helix);',
            'float recess = min(slot, radius + WINDOW_DEPTH - len) * 0.7;',
            'wall = max(wall, recess);',
            'return min(wall, rib);',
            'float amount = 1.0 - smoothstep(-0.03, 0.03, rib - wall);',
            'float ribAmt = surfaceRib(p);',
            'float ribMask = ribAmt;',
        ]) {
            expect(MARCH_FRAGMENT).toContain(line);
        }
    });

    it('carries the architecture constants from the config', () => {
        for (const name of [
            'RING_RIB_HALF_WIDTH',
            'WINDOW_DEPTH',
            'WINDOW_ARC_RADIUS',
            'WINDOW_ARC_OFFSET',
            'WINDOW_SECTOR',
            'RIB_SPACING',
            'WALL_TAU',
            'RIB_PULSE_SPEED',
        ]) {
            expect(MARCH_FRAGMENT).toMatch(new RegExp(`const float ${name} = [\\d.]+;`));
        }
    });

    it('keeps ribAmt, tp and panelMask in scope before the shading marker', () => {
        const marker = MARCH_FRAGMENT.indexOf(ENHANCED_SHADING_MARKER);
        for (const decl of ['float ribAmt = surfaceRib(p);', 'vec3 tp = twistedFrame(p);', 'float panelMask = ']) {
            const at = MARCH_FRAGMENT.indexOf(decl);
            expect(at).toBeGreaterThan(0);
            expect(marker).toBeGreaterThan(at);
        }
        expect(MARCH_FRAGMENT.slice(marker)).toContain('col += vortexEmission(');
    });
});

describe('MARCH_FRAGMENT fractures, embers and sparkles (contract C5)', () => {
    it('has no grid, no joints and no square glint left', () => {
        expect(MARCH_FRAGMENT).not.toContain('floor(p * 14.0)');
        expect(MARCH_FRAGMENT).not.toMatch(/BLOCK_|JOINT_|\bjoint\b|mortar/);
    });

    it('has no crack network or ember left', () => {
        // The palette chunk keeps its frozen slot names (contract C1); the march's own source has none of the old cracks.
        expect(MARCH_FRAGMENT.replace(VORTEX_PALETTE_GLSL, '')).not.toMatch(/crack|voronoi|ember/i);
    });

    it('has no thin-line wall pattern left', () => {
        // The march renders at half resolution, so thin lines on the walls showed their pixels.
        expect(MARCH_FRAGMENT).not.toMatch(/caustic|ridge/i);
    });

    // The panels must land on themselves when the travel wraps at RIB_SPACING: every bay between two ribs is the same,
    // and the facet comes from the angle alone.
    it('lays the panels out per facet and bay in the traveling twisted frame', () => {
        expect(MARCH_FRAGMENT).toContain('vec3 tp = twistedFrame(p);\n        tp.z += uRibTravel;');
        expect(MARCH_FRAGMENT).toContain('return vec2(a, mod(tp.z, RIB_SPACING) / RIB_SPACING);');
        expect(MARCH_FRAGMENT).toContain('float panelMask = wallPanel(wallUv, facet) * (1.0 - ribAmt);');
        const fn = MARCH_FRAGMENT.slice(MARCH_FRAGMENT.indexOf('float wallPanel('));
        const body = fn.slice(0, fn.indexOf('\n}\n'));
        expect(body).toContain('float u = (wallUv.x - 0.5) * 8.0;');
        expect(body).toContain('facet = mod(floor(u + 0.5), 8.0);');
        expect(body).not.toMatch(/uTime|uRibTravel|uFissure|uSnareAge/);
    });

    // A wide soft falloff stays smooth at the march's half resolution; anything narrower would show pixels.
    it('keeps the panel falloff wide', () => {
        expect(MARCH_FRAGMENT).toContain('1.0 - smoothstep(0.05, 0.38, abs(u - floor(u + 0.5)))');
        expect(MARCH_FRAGMENT).toContain('smoothstep(0.05, 0.35, wallUv.y) * (1.0 - smoothstep(0.65, 0.95, wallUv.y))');
        expect(MARCH_FRAGMENT).toContain('vec3 slate = vec3(0.04, 0.0, 0.16) + pal * pal * 0.05;');
    });

    it('drives the snare wave by the snare within the contract bounds', () => {
        expect(MARCH_FRAGMENT).toContain('float snare = uFissure * (1.0 + 1.5 * uIntensity);');
        // 1 + 1.5 is the 2.5 times the snare-only level the contract allows.
        expect(1 + 1.5).toBeLessThanOrEqual(2.5);
        // Each part is at most 1, and the walls (at most 0.35) and the ribs split one weight: at most the 2.0 bound.
        expect(MARCH_FRAGMENT).toContain('float wallSnare = (1.0 - exp(-snare * 2.5)) * exp(');
        expect(MARCH_FRAGMENT).toContain('* (0.35 + 0.65 * panelMask);');
        expect(MARCH_FRAGMENT).toContain('float ribSnare = clamp(1.5 * uFissure, 0.0, 1.0) * exp(');
        expect(MARCH_FRAGMENT).toContain('* clamp(0.15 + outline, 0.0, 1.0);');
        expect(MARCH_FRAGMENT).toContain(
            'float snareWeight = mix(0.35 * wallSnare * (1.0 - ribAmt), ribSnare, ribAmt);',
        );
        expect(MARCH_FRAGMENT).toContain('snareColor, snareWeight,');
    });

    it('runs the walls and the ribs on one wave front from the newest snare at a fixed speed', () => {
        expect(MARCH_FRAGMENT).toContain('uniform float uSnareAge;');
        expect(MARCH_FRAGMENT).toContain('float pulseFront = 1.0 + RIB_PULSE_SPEED * uSnareAge;');
        expect(MARCH_FRAGMENT).toContain('float pulseOffset = dist - pulseFront;');
        expect(MARCH_FRAGMENT.match(/pulseOffset \* pulseOffset/g)).toHaveLength(2);
        expect(MARCH_FRAGMENT).toContain(`const float RIB_PULSE_SPEED = ${glslFloat(RIB_PULSE_SPEED)};`);
        // Past the fog (about 30 units) within a second, so one hit is one sweep and a wave never lingers.
        expect(30 / RIB_PULSE_SPEED).toBeLessThan(1);
    });

    it('keeps the resting panel glow slow', () => {
        const veins = MARCH_FRAGMENT.slice(
            MARCH_FRAGMENT.indexOf('float veinWeight = '),
            MARCH_FRAGMENT.indexOf('col += vortexEmission('),
        );
        expect(veins).toContain('panelMask * (0.06 + 0.16 * uIntensity)');
    });

    it('adds the rib inner glow within +0.2 and scales the shafts by at most 1.6, and 1.2 more on a full flash', () => {
        expect(MARCH_FRAGMENT).toContain('col += ribColor * (0.03 + 0.97 * rim) * 0.2 * uIntensity * uGlow * ribMask;');
        expect(MARCH_FRAGMENT).toContain('float shaft = rays * reach * (1.0 + 0.6 * uIntensity) * flarePulse;');
        expect(MARCH_FRAGMENT).toContain(FLARE_PULSE);
    });

    it('draws round sparkles that stay inside their cell, mostly on the ribs', () => {
        expect(MARCH_FRAGMENT).toContain('length(p - frostPoint) / sparkleRadius');
        expect(MARCH_FRAGMENT).toContain('sparkleLight / 4.5 * lit * mix(0.25, 1.0, ribAmt)');
        // The jitter margin (0.15 of a 0.5 cell) is wider than the largest radius, so no sparkle meets a cell edge.
        expect(MARCH_FRAGMENT).toContain('float sparkleRadius = clamp(0.03 + 0.008 * t, 0.04, 0.14);');
        expect(MARCH_FRAGMENT).toContain('(frostCell + 0.3 + 0.4 * vec3(');
        expect(0.3 * 0.5).toBeGreaterThan(0.14);
        expect(MARCH_FRAGMENT).toContain('hash31(frostCell + uGlintTick)');
    });
});

describe('MARCH_FRAGMENT helical ribs', () => {
    it('has no pillar line left', () => {
        expect(MARCH_FRAGMENT).not.toContain('- 0.38');
        expect(MARCH_FRAGMENT).not.toContain('radius - 0.9');
        expect(MARCH_FRAGMENT).not.toMatch(/\bpil\b/);
    });

    it('carries the helix constants from the config', () => {
        expect(MARCH_FRAGMENT).toContain(`const float HELIX_PITCH = ${glslFloat(HELIX_PITCH)};`);
        expect(MARCH_FRAGMENT).toContain(`const float HELIX_RIB_RADIUS = ${glslFloat(HELIX_RIB_RADIUS)};`);
        expect(MARCH_FRAGMENT).toContain(`const float HELIX_RIB_INSET = ${glslFloat(HELIX_RIB_INSET)};`);
        expect(MARCH_FRAGMENT).toContain(`const float HELIX_SECTOR = ${glslFloat(TWO_PI / HELIX_RIB_COUNT)};`);
        expect(MARCH_FRAGMENT).toContain(`const float HELIX_SCALE = ${glslFloat(HELIX_SCALE)};`);
    });

    // The CPU port (helixDistance in spinningVortexClearance.ts) lists the same operations in the same order.
    it('lists the same operations as the CPU port, in the id == 0 branch', () => {
        const start = MARCH_FRAGMENT.indexOf('if (id == 0) {');
        const end = MARCH_FRAGMENT.indexOf('} else if (id == 1)');
        const branch = MARCH_FRAGMENT.slice(start, end);
        const lines = branch
            .split('\n')
            .map((l) => l.trim())
            .filter((l) => l !== '' && !l.startsWith('//'));
        expect(lines).toEqual([
            'if (id == 0) {',
            'float ringRadius = radius - HELIX_RIB_INSET;',
            'float phase = HELIX_PITCH * (p.z + uRibTravel);',
            'float ang = atan(p.y, dot(p.xy, p.xy) > 1e-12 ? p.x : 1e-6) - phase;',
            'ang = mod(ang + 0.5 * HELIX_SECTOR, HELIX_SECTOR) - 0.5 * HELIX_SECTOR;',
            'float along = ang * min(len, ringRadius) / sqrt(1.0 + ringRadius * ringRadius * HELIX_PITCH * HELIX_PITCH);',
            'float helix = (length(vec2(len - ringRadius, along)) - HELIX_RIB_RADIUS) * HELIX_SCALE;',
            'rib = min(rib, helix);',
        ]);
    });

    // Any change to the basic program is deliberate: update the snapshot with `vitest -u` when it is.
    it('matches the basic shader snapshot', () => {
        expect(MARCH_FRAGMENT).toMatchSnapshot();
    });
});

// Occurrences of "map(" in the program (declaration, normal taps, march loop, contact shadow and one comment), the same as before the shafts.
const MAP_CALLS = 8;

describe('MARCH_FRAGMENT emissive palette (contract C1)', () => {
    it('includes the palette chunk before main and keeps the ribs dark glass in the variant hue', () => {
        expect(MARCH_FRAGMENT).toContain(VORTEX_PALETTE_GLSL);
        expect(MARCH_FRAGMENT.indexOf(VORTEX_PALETTE_GLSL)).toBeLessThan(MARCH_FRAGMENT.indexOf('void main()'));
        expect(MARCH_FRAGMENT).toContain('vec3 ribColor = vortexUnit(vividTint * vividTint * vividTint);');
        expect(MARCH_FRAGMENT).toContain('vec3 albedo = mix(slate, ribColor * 0.07, ribAmt);');
        expect(MARCH_FRAGMENT).not.toContain('tint * tint');
    });

    it('has one shaft term, from the end light, scaled by uShaftStrength and driven only by slow inputs and the lead', () => {
        expect(MARCH_FRAGMENT).toContain('uniform float uShaftStrength;');
        expect(MARCH_FRAGMENT).not.toContain('float beams');
        expect(MARCH_FRAGMENT.match(/\bshaft\b/g)).not.toBeNull();
        // The rays are built in the flare block just above the shafts, so the check covers both.
        const start = MARCH_FRAGMENT.indexOf('// The flare:');
        // The capped flash reaches the flare through one line only (FLARE_PULSE), so it is taken out before the check.
        const shafts = MARCH_FRAGMENT.slice(start, MARCH_FRAGMENT.indexOf('col *= uBrightness;')).replace(
            FLARE_PULSE,
            '',
        );
        expect(shafts.match(/\* uShaftStrength;/g)).toHaveLength(1);
        for (const name of ['uLead', 'uLeadHue', 'uBeamPhase', 'uTimePhase', 'uIntensity']) {
            expect(shafts).toContain(name);
        }
        for (const fast of ['uStrobe', 'uKickGlow', 'uFissure', 'uFrost']) {
            expect(shafts).not.toContain(fast);
        }
        // The lead's weight is no more than the old beams' 0.5, and the shafts add no march work.
        expect(shafts).toContain('(0.2 + 0.5 * uLead)');
        expect(shafts).not.toContain('map(');
        expect(MARCH_FRAGMENT.match(/\bmap\(/g)).toHaveLength(MAP_CALLS);
    });

    // Two ray sets turn in opposite directions from their own wrapped phases, weighted to at most 1 together, and the
    // halo takes the same spokes, dimmed by at most a fifth, so the flare never adds light it did not have.
    it('turns the flare with two counter-rotating ray sets that never brighten it', () => {
        const flare = MARCH_FRAGMENT.slice(
            MARCH_FRAGMENT.indexOf('// The flare:'),
            MARCH_FRAGMENT.indexOf('col *= uBrightness;'),
        ).replace(FLARE_PULSE, '');
        expect(flare).toContain('+ uTimePhase + uRayPhase), 4.0);');
        expect(flare).toContain('sin(rayAngle * 4.0 - uRayCounter + 1.3), 6.0);');
        expect(flare).toContain('float rays = 0.65 * rayMain + 0.35 * rayCounter;');
        expect(0.65 + 0.35).toBe(1);
        expect(flare).toContain('* (0.8 + 0.2 * rays) * flarePulse;');
        for (const fast of ['uStrobe', 'uFlash', 'uKickGlow', 'uFissure', 'uFrost', 'uSnareAge']) {
            expect(flare).not.toContain(fast);
        }
    });

    // The flare pulses with the rest of the end light: the enhanced bloom lifts the end light on the hub's flash, so the
    // halo and the rays take the same flash, by at most a fifth. It is the only fast input anywhere near the end light, it
    // is the capped scene-wide flash, and the core never takes it.
    it('pulses the halo and the rays with the capped flash and keeps the core steady', () => {
        expect(MARCH_FRAGMENT.split(FLARE_PULSE)).toHaveLength(2);
        expect(MARCH_FRAGMENT).toContain('* (0.8 + 0.2 * rays) * flarePulse;');
        expect(MARCH_FRAGMENT).toContain('float shaft = rays * reach * (1.0 + 0.6 * uIntensity) * flarePulse;');
        const core = MARCH_FRAGMENT.slice(
            MARCH_FRAGMENT.indexOf('float endCore = '),
            MARCH_FRAGMENT.indexOf('float endCore = ') + 200,
        );
        expect(core.split('\n')[0]).not.toMatch(/uStrobe|uFlash|uKickGlow|uFissure|uFrost|uSnareAge|flarePulse/);
    });

    it('takes the end light and the shafts from the lead hue, and lights the end only through the bounded core', () => {
        expect(MARCH_FRAGMENT).toContain(
            'vec3 endLight = vortexUnit(mix(vec3(1.0, 0.9, 0.75), vortexHue(uLeadHue), 0.8));',
        );
        expect(MARCH_FRAGMENT).toContain('endLight * endLight, endCore);');
    });

    it('drives the end light, the veins and the palette only by slow inputs', () => {
        const end = MARCH_FRAGMENT.slice(
            MARCH_FRAGMENT.indexOf('float farness'),
            MARCH_FRAGMENT.indexOf('// Light shafts:'),
        );
        const veins = MARCH_FRAGMENT.slice(
            MARCH_FRAGMENT.indexOf('float veinWeight = '),
            MARCH_FRAGMENT.indexOf('col += vortexEmission('),
        );
        const palette = MARCH_FRAGMENT.slice(
            MARCH_FRAGMENT.indexOf('vec3 pal = '),
            MARCH_FRAGMENT.indexOf('vec3 slate'),
        );
        for (const block of [end.replace(FLARE_PULSE, ''), veins, palette, VORTEX_PALETTE_GLSL]) {
            for (const fast of ['uStrobe', 'uFlash', 'uKickGlow', 'uFissure', 'uFrost']) {
                expect(block).not.toContain(fast);
            }
        }
        // Only whole multiples of the wrapped phase, so the rays never jump when it wraps.
        expect(end).not.toMatch(/\d\.\d+\s*\*\s*uTimePhase/);
    });

    it('keeps the strobe on the ribs, the kick glow local and the 8% frame lift', () => {
        expect(MARCH_FRAGMENT).toContain('ribColor, ribMask * uStrobe * uGlow,');
        expect(MARCH_FRAGMENT).toContain('col *= 1.0 + 0.08 * uStrobe;');
        expect(MARCH_FRAGMENT).toContain(
            '* uKickGlow * uGlow * 1.2 * exp(-dist * 0.35) * diff * mix(1.0, 0.35 + 0.65 * outline, ribAmt);',
        );
    });
});

// The tunnel's structure (contract C5 in docs/plans/spinning-vortex/enhance-contracts.md): from ribCell to the end of
// surfaceRib, which covers the rib cells, the cross section, every variant's walls and ribs, the clearance, map, the
// normal and the rib mask. The shading around it may change; this source may not, so it has a snapshot of its own.
function extractSdfSource(source: string): string {
    const start = source.indexOf('float ribCell(');
    const ribStart = source.indexOf('float surfaceRib(');
    const end = source.indexOf('\n}\n', ribStart);
    if (start < 0 || ribStart < start || end < 0) throw new Error('The SDF source could not be found.');
    return source.slice(start, end + 3);
}

describe('MARCH_FRAGMENT structure (contract C5)', () => {
    it('finds the whole SDF, from ribCell through surfaceRib', () => {
        const sdf = extractSdfSource(MARCH_FRAGMENT);
        for (const name of [
            'ribCell',
            'oct',
            'variantParts',
            'variantSdf',
            'smax',
            'map',
            'normalAt',
            'twistedFrame',
        ]) {
            expect(sdf).toMatch(new RegExp(`\\b${name}\\(`));
        }
        expect(sdf.trimEnd().endsWith('}')).toBe(true);
    });

    it('throws when the SDF is missing', () => {
        expect(() => extractSdfSource('void main() {}')).toThrow(/SDF/);
    });

    // Never update this snapshot as part of a look change: the structure and the music's motion live here.
    it('keeps the SDF source unchanged', () => {
        expect(extractSdfSource(MARCH_FRAGMENT)).toMatchSnapshot();
    });
});

describe('MARCH_FRAGMENT edges', () => {
    // The shading runs only where a ray hit, so derivatives are undefined across a silhouette and stair-step at the
    // march's reduced scale.
    it('uses no screen-space derivatives', () => {
        expect(MARCH_FRAGMENT).not.toMatch(/\b(fwidth|dFdx|dFdy)\s*\(/);
    });

    // The helix variant's round ribs are not ring boxes, so the box outline must vanish off the box's surface.
    it('outlines only hits that lie on the ring box', () => {
        const fn = MARCH_FRAGMENT.slice(MARCH_FRAGMENT.indexOf('float ribProfileEdgeFor('));
        const body = fn.slice(0, fn.indexOf('\n}\n'));
        expect(body).toMatch(/float onBox = clamp\(1\.0 - abs\(length\(max\(box, 0\.0\)\)/);
        expect(body).toMatch(/return e \* e \* \(3\.0 - 2\.0 \* e\) \* onBox;/);
    });
});

// The GLSL functions that have a TypeScript twin in spinningVortexClearance.ts. Their geometry numbers are read from the
// shader's source text, before injection, because a hard-coded number that happens to equal a config value would look
// the same in the finished GLSL.
const TWIN_FUNCTIONS = [
    'float ribCell(float z)',
    'float oct(vec2 v)',
    'void variantParts(',
    'float variantSdf(',
    'float map(vec3 p)',
];

// Numbers that are part of the code's shape and not tuning: halves and ones, and the three variant ids.
const STRUCTURAL = new Set(['0', '1', '2', '0.0', '0.5', '1.0', '2.0']);

// The literals in a piece of shader source that did not come from the config, and any placeholder that is not a config
// value written out by glslFloat or toExponential.
function strayNumbers(body: string): string[] {
    const code = body.replace(/\/\/.*$/gm, '');
    const stray: string[] = [];
    const rest = code.replace(/\$\{([^}]*)\}/g, (placeholder, inner: string) => {
        const name = /^(?:glslFloat\((\w+)\)|(\w+)\.toExponential\(\))$/.exec(inner);
        if (!name || typeof (config as Record<string, unknown>)[name[1] ?? name[2]] !== 'number') {
            stray.push(placeholder);
        }
        return ' ';
    });
    // Digits inside names such as vec2 or cz2 are not literals.
    for (const [literal] of rest.matchAll(/(?<![\w.])\d+(?:\.\d*)?(?:e[-+]?\d+)?/g)) {
        if (!STRUCTURAL.has(literal)) stray.push(literal);
    }
    return stray;
}

function functionSource(signature: string): string {
    const source = shaderSource.replaceAll('\r', '');
    const start = source.indexOf(`\n${signature}`);
    const end = source.indexOf('\n}\n', start);
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    return source.slice(start, end);
}

describe('MARCH_FRAGMENT and the CPU port share their numbers', () => {
    it.each(TWIN_FUNCTIONS)('takes every geometry number of %s from the config', (signature) => {
        expect(strayNumbers(functionSource(signature))).toEqual([]);
    });

    it('catches a hard-coded number, one equal to a config value, and a placeholder that is not from the config', () => {
        expect(strayNumbers('a * 0.7 + vec2(cz2, 1.0) // 0.9')).toEqual(['0.7']);
        expect(strayNumbers('x > 1e-12 ? 3.2 : ${glslFloat(NAVE_RADIUS)}')).toEqual(['1e-12', '3.2']);
        expect(strayNumbers('${glslFloat(3.3)} ${AXIS_OFFSET.toExponential()}')).toEqual(['${glslFloat(3.3)}']);
    });
});
