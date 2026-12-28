import type { HubLayers } from '~/features/audio/hub/layers/types';
import { followLevel } from '~/features/visualizers/shared/reactions/energyEnvelope';
import { hash01 } from '~/features/visualizers/shared/reactions/hash01';
import { CUBE_MATERIAL, type CubeMaterialVariant } from './cubesMaterialVariant';

// The focused cubes' glints, bass-ink's stars on the grid: each resting cube may belong to one texture layer (the hats,
// the high band, the mid band or the lead), and twinkles while that layer plays. They only add light to resting cubes, so
// the detail of the music shows in the background and never moves a height.

export type GlintLayers = Pick<HubLayers, 'hats' | 'high' | 'mid' | 'lead'>;

export const GLINT_GROUPS = 4;
// A group's level follows its layer this fast up and this slowly down: a hat reads as a tick, not as a strobe.
const ATTACK_SECONDS = 0.03;
const RELEASE_SECONDS = 0.3;
// The most linear luminance a glint adds to one cube, and to the grid on average.
export const GLINT_PEAK = 0.15;
export const GLINT_MEAN_MAX = 0.03;
// In the enhanced look the material also emits the instance color (fxEmissive in cubesEnhancedShaders.ts), so a glint
// shows more than once over. These scales keep color plus emission inside the caps above for each cube material, the
// opaque one emitting far more than the glass; a spec checks them against the look's own numbers, which are not imported
// here because they load lazily with it.
export const ENHANCED_GLINT_SCALES: Readonly<Record<CubeMaterialVariant, number>> = {
    glass: 0.8,
    opaqueEmissive: 0.5,
};
export const ENHANCED_GLINT_SCALE = ENHANCED_GLINT_SCALES[CUBE_MATERIAL];
// The share of cubes that can glint; the rest never do, so the glints read as points and not as a lit grid.
const GLINT_SHARE = 0.6;
// Twinkles a second at a quiet and at a full layer.
const TWINKLE_SPEED = 0.5;
const TWINKLE_SPEED_GAIN = 1.5;
// Seed of the deterministic choice of groups and phases.
const SEED = 23;
// Below this a group counts as dark, so a quiet grid is drawn with no glints at all.
const DARK = 1e-3;

// The longest step a frame may take.
const MAX_STEP_SECONDS = 0.1;

function clamp01(value: number): number {
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

// The glints of one grid. `light` is the luminance to add to each cube, in the grid's instance order. Built once per
// grid size; a frame allocates nothing.
export class CubesGlints {
    readonly light: Float32Array;
    readonly levels = new Float32Array(GLINT_GROUPS);
    // Each cube's group, or -1 for a cube that never glints, and its place in the twinkle (0..1).
    readonly groups: Int8Array;
    private readonly phases: Float32Array;
    private readonly clocks = new Float64Array(GLINT_GROUPS);
    private readonly targets = new Float32Array(GLINT_GROUPS);

    constructor(count: number) {
        this.light = new Float32Array(count);
        this.groups = new Int8Array(count);
        this.phases = new Float32Array(count);
        for (let i = 0; i < count; i++) {
            this.groups[i] = hash01(i, SEED, 1) < GLINT_SHARE ? Math.floor(hash01(i, SEED, 2) * GLINT_GROUPS) : -1;
            this.phases[i] = hash01(i, SEED, 3);
        }
    }

    // Advances the glints by one frame and returns the light per cube, or undefined while every group is dark. `scale`
    // dims them all (ENHANCED_GLINT_SCALE in the enhanced look).
    step(layers: Readonly<GlintLayers>, seconds: number, scale = 1): Float32Array | undefined {
        const { levels, targets, clocks, groups, phases, light } = this;
        const dt = Number.isFinite(seconds) ? Math.min(MAX_STEP_SECONDS, Math.max(0, seconds)) : 0;
        targets[0] = clamp01(layers.hats);
        targets[1] = clamp01(layers.high);
        targets[2] = clamp01(layers.mid);
        targets[3] = clamp01(layers.lead);
        let loudest = 0;
        for (let group = 0; group < GLINT_GROUPS; group++) {
            levels[group] = followLevel(levels[group], targets[group], ATTACK_SECONDS, RELEASE_SECONDS, dt);
            clocks[group] = (clocks[group] + dt * (TWINKLE_SPEED + TWINKLE_SPEED_GAIN * levels[group])) % 1;
            loudest = Math.max(loudest, levels[group]);
        }
        if (loudest < DARK) return undefined;

        let sum = 0;
        for (let i = 0; i < light.length; i++) {
            const group = groups[i];
            if (group < 0) continue;
            // Lit for half of each twinkle, with a smooth rise and fall; the random phases keep the total steady.
            const wave = Math.max(0, Math.sin(2 * Math.PI * (phases[i] + clocks[group])));
            light[i] = GLINT_PEAK * scale * levels[group] * wave * wave;
            sum += light[i];
        }
        // The phases keep the mean near 0.02 with every layer full; this makes the bound certain on any grid.
        const meanMax = GLINT_MEAN_MAX * scale;
        const mean = sum / light.length;
        if (mean > meanMax) {
            const dim = meanMax / mean;
            for (let i = 0; i < light.length; i++) light[i] *= dim;
        }
        return light;
    }

    // Takes over the levels and twinkle clocks of the glints of another grid size, so a resize neither blinks them out
    // nor restarts their twinkles.
    carryFrom(previous: CubesGlints): void {
        this.levels.set(previous.levels);
        this.clocks.set(previous.clocks);
    }

    // Puts every glint out at once.
    reset(): void {
        this.levels.fill(0);
        this.light.fill(0);
    }
}
