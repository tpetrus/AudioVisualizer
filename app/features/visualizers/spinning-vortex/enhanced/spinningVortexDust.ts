import {
    AdditiveBlending,
    BufferGeometry,
    Float32BufferAttribute,
    Points,
    Scene,
    ShaderMaterial,
    type IUniform,
} from 'three';
import { CLEARANCE_RADIUS, RIB_SPACING } from '../spinningVortexConfig';

// Drift speed factor under reduced motion (AC9).
export const DUST_REDUCED_MOTION_SPEED = 0.25;

// How many rib spacings deep the motes reach.
const DUST_SLABS = 10;

// How far the motes' depth span reaches. The travel (uRibTravel) wraps at RIB_SPACING, so when it does every mote's
// depth jumps by one spacing. The field repeats every spacing to hide that: it is DUST_SLABS identical slabs, and mote i
// is mote i - DUST_SLABS one slab further out, so the jump lands each mote exactly where its neighbor was.
export const DUST_DEPTH = RIB_SPACING * DUST_SLABS;

// The target height the point sizes in the shader are written for. The motes are drawn into the march target, whose
// height changes with the window and the tier, so the size follows it and a mote covers the same part of the picture.
export const DUST_REFERENCE_HEIGHT = 720;

// The brightest any mote's linear color may be, so dust never reads as a flash and the bloom has nothing to clip.
export const DUST_MAX_BRIGHTNESS = 0.6;

// Motes stay well inside the clearance tube, with room left for the swirl, so no wall can ever hide one.
const MAX_MOTE_RADIUS = CLEARANCE_RADIUS * 0.8;
const MIN_MOTE_RADIUS = CLEARANCE_RADIUS * 0.15;

export interface SpinningVortexDustOptions {
    maxCount: number;
    reducedMotion: boolean;
    uniforms: Record<'uTan' | 'uRibTravel' | 'uTimePhase' | 'uIntensity' | 'uSway', IUniform>;
}

// A small integer hash mapped to [0, 1). Attributes come from the mote's index and a salt, never Math.random, so two
// runs and two instances look the same.
function hash01(index: number, salt: number): number {
    let h = Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
}

// Vertex work is all here: the motes are fixed in the buffers and only the shared uniforms move them. The camera is
// the march's: it sits on the nave's axis looking down +z, so a point at camera-relative (x, y, z) projects to
// (x, y) / uTan with w = z. The swirl uses whole-number multiples of uTimePhase inside periodic functions, because
// uTimePhase wraps at 2pi and anything else would jump at the wrap. Reduced motion shrinks the swirl's reach and the
// travel stays the music's own. uSway is shared but unused: the tube is centered on the camera line, which is where
// the march puts the camera.
const VERTEX_SHADER = /* glsl */ `
uniform vec2 uTan;
uniform float uRibTravel;
uniform float uTimePhase;
uniform float uIntensity;
uniform float uDrift;
uniform float uPointScale;
uniform float uFade;

attribute vec3 aMote;   // angle, radius, start depth
attribute vec2 aLook;   // size, hue seed

varying vec3 vColor;
varying float vFade;

const float DEPTH_SPAN = ${DUST_DEPTH.toFixed(1)};
const float NEAR_LIMIT = 0.15;
const float NEAR_FADE_END = 0.7;
const float MAX_BRIGHTNESS = ${DUST_MAX_BRIGHTNESS.toFixed(2)};
// Sizes are for a ${DUST_REFERENCE_HEIGHT}-pixel-high target and scale with uPointScale (target height over that).
const float PIXELS_AT_UNIT = 220.0;
const float MAX_POINT_PIXELS = 18.0;

void main() {
    float z = mod(aMote.z - uRibTravel, DEPTH_SPAN);

    // A slow orbit around the mote's own spot; two different whole multiples keep the paths from looking circular.
    float swirl = uDrift * 0.06;
    vec2 base = aMote.y * vec2(cos(aMote.x), sin(aMote.x));
    // The phases come from the mote's slab-shared attributes, never its depth, so the slabs stay identical.
    vec2 rel = base + swirl * vec2(sin(uTimePhase + aMote.x * 3.0), cos(2.0 * uTimePhase + aLook.y * 6.2832));

    if (z < NEAR_LIMIT) {
        // Behind the near limit: park it outside the clip volume.
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        gl_PointSize = 0.0;
        vFade = 0.0;
        vColor = vec3(0.0);
        return;
    }

    // z / w is 0, so the point is never clipped by depth; nothing is depth tested anyway.
    gl_Position = vec4(rel / uTan, 0.0, z);
    // min then max, not clamp: on a tiny target the upper bound drops under 1 px, and clamp with min > max is undefined.
    gl_PointSize = max(1.0, min(aLook.x * PIXELS_AT_UNIT * uPointScale / (z * uTan.y), MAX_POINT_PIXELS * uPointScale));

    // The same falloff as the march's fog, and a fade in toward the near limit so motes never pop in front of the lens.
    vFade = exp(-z * 0.035) * smoothstep(NEAR_LIMIT, NEAR_FADE_END, z);

    // Pale amber or pale cyan by the hue seed. The lift from uIntensity is slow and bounded by MAX_BRIGHTNESS.
    vec3 warm = vec3(1.0, 0.72, 0.4);
    vec3 cool = vec3(0.45, 0.85, 1.0);
    vec3 tint = mix(warm, cool, step(0.5, aLook.y));
    float lift = 0.75 + 0.25 * clamp(uIntensity, 0.0, 1.0);
    // uFade follows the look's fade in, so the motes appear with the rest of the enhanced picture instead of at once.
    vColor = tint * (MAX_BRIGHTNESS * lift * uFade);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
varying vec3 vColor;
varying float vFade;

void main() {
    // A soft round sprite: full in the middle, nothing at the edge.
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float soft = 1.0 - smoothstep(0.0, 1.0, r);
    gl_FragColor = vec4(vColor * soft * vFade, 1.0);
}
`;

export class SpinningVortexDust {
    readonly scene = new Scene();
    readonly driftScale: number;

    private readonly maxCount: number;
    private readonly geometry = new BufferGeometry();
    private readonly material: ShaderMaterial;
    private readonly points: Points;
    private current: number;
    private disposed = false;

    constructor(options: SpinningVortexDustOptions) {
        this.maxCount = Math.max(0, Math.floor(options.maxCount));
        this.driftScale = options.reducedMotion ? DUST_REDUCED_MOTION_SPEED : 1;

        const mote = new Float32Array(this.maxCount * 3);
        const look = new Float32Array(this.maxCount * 2);
        for (let i = 0; i < this.maxCount; i++) {
            // Every attribute but the slab comes from the base index, so the DUST_SLABS motes of one base are the same
            // mote one spacing apart (see DUST_DEPTH). Consecutive indices fill the slabs in turn, so any count spreads
            // evenly over the depth.
            const base = Math.floor(i / DUST_SLABS);
            const slab = i % DUST_SLABS;
            mote[i * 3] = hash01(base, 0) * Math.PI * 2;
            // Square root keeps the motes evenly spread over the tube's cross-section rather than bunched at its axis.
            mote[i * 3 + 1] = MIN_MOTE_RADIUS + (MAX_MOTE_RADIUS - MIN_MOTE_RADIUS) * Math.sqrt(hash01(base, 1));
            mote[i * 3 + 2] = (slab + hash01(base, 2)) * RIB_SPACING;
            look[i * 2] = 0.02 + 0.03 * hash01(base, 3);
            look[i * 2 + 1] = hash01(base, 4);
        }
        // The first attribute is named position so three sizes the draw from it; the shader reads it as aMote.
        this.geometry.setAttribute('position', new Float32BufferAttribute(mote, 3));
        this.geometry.setAttribute('aMote', new Float32BufferAttribute(mote, 3));
        this.geometry.setAttribute('aLook', new Float32BufferAttribute(look, 2));

        this.material = new ShaderMaterial({
            // The march's own uniform objects go in by reference, so the dust moves with the very same values.
            uniforms: {
                uTan: options.uniforms.uTan,
                uRibTravel: options.uniforms.uRibTravel,
                uTimePhase: options.uniforms.uTimePhase,
                uIntensity: options.uniforms.uIntensity,
                uSway: options.uniforms.uSway,
                uDrift: { value: this.driftScale },
                uPointScale: { value: 1 },
                uFade: { value: 1 },
            },
            vertexShader: VERTEX_SHADER,
            fragmentShader: FRAGMENT_SHADER,
            blending: AdditiveBlending,
            transparent: true,
            depthTest: false,
            depthWrite: false,
        });

        this.points = new Points(this.geometry, this.material);
        // The positions are in a private space the vertex shader remaps, so the CPU bounds mean nothing.
        this.points.frustumCulled = false;
        this.scene.add(this.points);
        this.current = this.maxCount;
    }

    get count(): number {
        return this.current;
    }

    // Sizes the motes for a target this many pixels high.
    // How far the look has faded in, 0 to 1; the motes' brightness follows it.
    setFade(fade: number): void {
        this.material.uniforms.uFade.value = Number.isFinite(fade) ? Math.min(1, Math.max(0, fade)) : 0;
    }

    setTargetHeight(height: number): void {
        const scale = Number.isFinite(height) ? Math.max(0, height) / DUST_REFERENCE_HEIGHT : 1;
        this.material.uniforms.uPointScale.value = scale;
    }

    // Only the draw range changes; the buffers stay as allocated.
    setCount(count: number): void {
        const clamped = Number.isFinite(count) ? Math.min(this.maxCount, Math.max(0, Math.floor(count))) : 0;
        this.current = clamped;
        this.geometry.setDrawRange(0, clamped);
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.scene.remove(this.points);
        this.geometry.dispose();
        this.material.dispose();
    }
}
