import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { KICK_GLOW_MAX, RIB_SPACING } from './spinningVortexConfig';
import { createVariantBlend, pickVariants, type VariantBlend } from './spinningVortexVariants';

// The values the shader reads, in the concept's own terms.
export interface SpinningVortexValues {
    // Forward distance along the nave, beatPosition * RIB_SPACING. The view keeps its own, speed-scaled accumulator.
    travel: number;
    // Wall radius and vault height changes from the ungated low end (sub and bass), in world units.
    wallHeave: number;
    vaultHeave: number;
    // Twist of the nave per unit of distance, driven by the bar phase, and a slow camera sway from the same phase.
    twist: number;
    swayX: number;
    swayY: number;
    // Outward push of the ribs in world units (geometry only) and a glow close to the camera, 0..1.
    ribPush: number;
    kickGlow: number;
    // Scene-wide strobe of the ribs and a small lift of the whole frame. Only `flash` drives them (AC9).
    strobe: number;
    // 0..1 accents: the snare's wave of light down the walls and ribs (still named fissure), cyan frost glints,
    // stained-glass shafts and their hue.
    fissure: number;
    frost: number;
    lead: number;
    leadHue: number;
    time: number;
    variant: VariantBlend;
}

export function createSpinningVortexValues(): SpinningVortexValues {
    return {
        travel: 0,
        wallHeave: 0,
        vaultHeave: 0,
        twist: 0,
        swayX: 0,
        swayY: 0,
        ribPush: 0,
        kickGlow: 0,
        strobe: 0,
        fissure: 0,
        frost: 0,
        lead: 0,
        leadHue: 0,
        time: 0,
        variant: createVariantBlend(),
    };
}

// Turns one frame's signals into the shader values, in place. Dominant motion (travel, heave, twist) comes from the
// ungated beat position, sub, bass and bar phase; the gated layers are accents on their own channels.
export function mapSpinningVortexSignals(
    signals: Readonly<HubSignals>,
    out: SpinningVortexValues,
): SpinningVortexValues {
    out.travel = signals.beatPosition * RIB_SPACING;
    out.wallHeave = 0.9 * signals.sub + 0.5 * signals.bass;
    out.vaultHeave = 0.6 * signals.bass + 0.8 * signals.sub;
    // One swing per bar, counted from the beat position rather than the tracker's bar phase. The bar phase jumps when
    // the tracker loses its lock, relocks or moves the downbeat, and the twist and sway snapped with it, so the nave's
    // rotation looked like a loop restarting. The beat position never jumps (it only moves forward, pulled gently toward
    // the tracker), and the sine is periodic, so the angle needs no wrap.
    const barAngle = (signals.beatPosition / 4) * Math.PI * 2;
    out.twist = 0.06 * Math.sin(barAngle);
    out.swayX = 0.2 * Math.sin(barAngle);
    out.swayY = 0.1 * Math.cos(barAngle * 2);
    out.ribPush = 0.35 * signals.kickStrength;
    // The camera sits inside the nave, so the near walls this glow reaches fill much of the frame. Kicks are not
    // flash-capped, so the glow stays a faint local lift (well under a tenth of the lit wall's brightness); the rib
    // strobe across the frame comes from `flash` alone (AC9).
    out.kickGlow = KICK_GLOW_MAX * signals.kickStrength;
    out.strobe = signals.flash;
    out.fissure = signals.snareStrength;
    out.frost = signals.hats;
    out.lead = signals.lead;
    out.leadHue = signals.leadHue;
    out.time = signals.time;
    pickVariants(signals.sectionCount, signals.sectionAge, out.variant);
    return out;
}
