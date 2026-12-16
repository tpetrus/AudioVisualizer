import { LOW_TIER_PITCH_SCALE, PIN_PITCH } from './pinWallConfig';
import type { PinWallTier } from './pinWallTypes';

export interface PinWallBudget {
    // The distance between two pins in world units.
    pitch: number;
    // The most pins this tier draws; the layout widens its pitch when the lattice would keep more.
    cap: number;
    // Sides of each pin's cylinder.
    radialSegments: number;
}

// The caps are the pins kept at 21:9 (the widest aspect the wall is tuned for), rounded up to the next 100, so no
// common window is thinned. They are literals so a reader sees the budget; pinWallBudget.test.ts recomputes them from
// fitWall and buildQuadrants and fails when the pitch, the camera or the lattice rules change.
export const PIN_WALL_FULL_CAP = 8700;
export const PIN_WALL_LOW_CAP = 4000;

// The low tier is software WebGL (CI and e2e), so it gets a wider pitch and thinner pin geometry.
export function pinWallBudgetFor(tier: PinWallTier): PinWallBudget {
    if (tier === 'low') {
        return { pitch: PIN_PITCH * LOW_TIER_PITCH_SCALE, cap: PIN_WALL_LOW_CAP, radialSegments: 5 };
    }
    return { pitch: PIN_PITCH, cap: PIN_WALL_FULL_CAP, radialSegments: 6 };
}

// The Quality control's value to a tier: `auto` follows the device, `low` and `high` force it (`high` is the full tier).
export function resolvePinWallTier(quality: string, isSoftware: boolean): PinWallTier {
    if (quality === 'low') {
        return 'low';
    }
    if (quality === 'high') {
        return 'full';
    }
    return isSoftware ? 'low' : 'full';
}
