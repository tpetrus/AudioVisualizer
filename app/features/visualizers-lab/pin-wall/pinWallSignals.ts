import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { beatSecondsFor, sectionState, type SectionState } from './pinWallSection';

// Seconds the snare scan line takes to cross the wall, and the seconds a kick ring stays alive.
export const SCAN_SECONDS = 0.7;
export const RING_SECONDS = 1;
// Wall units are half-heights: y runs -1 (bottom) to 1 (top). The scan starts above the top and ends below the bottom.
export const SCAN_START_Y = 1.15;
export const SCAN_END_Y = -1.25;
// How fast the kick ring expands, in wall units per second.
export const RING_SPEED = 2.6;
// Fixed lighting; only `flash` may raise the key light (AC9).
export const KEY_BASE = 2.6;
export const KEY_FLASH_GAIN = 1.4;
export const RIM_BASE = 1.4;

export interface PinWallFrame extends SectionState {
    // Travelling relief waves: amplitude from bass and sub, spatial frequency from the brightness.
    waveAmp: number;
    waveFreq: number;
    // Wave phases in turns, locked to the bar and the beat count.
    wavePhase: Float64Array;
    // Kick ring: strength and radius in wall units.
    ringStrength: number;
    ringRadius: number;
    // Snare scan line: strength and the wall y it sits at.
    scanStrength: number;
    scanY: number;
    // Hat glints: probability per top-row pin and the time slot that seeds them.
    glint: number;
    glintSlot: number;
    // Lead contour: strength, the height level it follows and its hue.
    contour: number;
    contourLevel: number;
    leadHue: number;
    // Key light intensity, the one scene-wide brightness, driven by flash only.
    keyIntensity: number;
}

export function createPinWallFrame(): PinWallFrame {
    return {
        pattern: 0,
        amount: 1,
        waveAmp: 0,
        waveFreq: 1,
        wavePhase: new Float64Array(3),
        ringStrength: 0,
        ringRadius: 0,
        scanStrength: 0,
        scanY: SCAN_START_Y,
        glint: 0,
        glintSlot: 0,
        contour: 0,
        contourLevel: 0.5,
        leadHue: 0,
        keyIntensity: KEY_BASE,
    };
}

// Wires every music channel into the wall's own values, in place. The dominant motion is the ungated bass; the gated
// layers each drive one separate accent.
export function mapSignalsToFrame(signals: Readonly<HubSignals>, out: PinWallFrame): PinWallFrame {
    // Dominant motion: sub and bass set how tall the relief waves are, brightness how tight they are, and the bar and
    // beat counts set where they are, so they travel in step with the music.
    out.waveAmp = 0.04 + 0.3 * signals.bass + 0.2 * signals.sub;
    out.waveFreq = 0.9 + 1.2 * signals.brightness;
    out.wavePhase[0] = signals.barPhase;
    out.wavePhase[1] = signals.beatPosition / 8;
    out.wavePhase[2] = -signals.beatPosition / 4;

    // Kick: a ring expanding from the wall center with the hit's age.
    const ringAlive = signals.kickAge < RING_SECONDS;
    out.ringStrength = ringAlive ? signals.kickStrength : 0;
    out.ringRadius = signals.kickAge * RING_SPEED;

    // Snare: a scan line sweeping down the wall.
    const scanAlive = signals.snareAge < SCAN_SECONDS;
    out.scanStrength = scanAlive ? signals.snareStrength : 0;
    out.scanY = SCAN_START_Y + (SCAN_END_Y - SCAN_START_Y) * Math.min(1, signals.snareAge / SCAN_SECONDS);

    // Hats: sparse glints, reseeded about 16 times a second.
    out.glint = 0.18 * signals.hats;
    out.glintSlot = Math.floor(signals.time * 16);

    // Lead: a contour line in the lead hue that drifts slowly through the heights.
    out.contour = signals.lead;
    out.contourLevel = 0.42 + 0.18 * Math.sin(signals.time * 0.35);
    out.leadHue = signals.leadHue;

    // Section change: the pattern and how far it is raised.
    sectionState(signals.sectionCount, signals.sectionAge, beatSecondsFor(signals.tempo), out);

    // Flash is the only scene-wide brightness change.
    out.keyIntensity = KEY_BASE + KEY_FLASH_GAIN * signals.flash;
    return out;
}
