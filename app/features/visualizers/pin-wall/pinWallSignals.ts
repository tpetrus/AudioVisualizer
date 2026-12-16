import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { beatSecondsFor, sectionState, type SectionState } from './pinWallSection';

// Fixed lighting. The flash no longer raises the key light: it lights the raised pins' tips instead (tipFlash).
export const KEY_BASE = 2.6;
export const RIM_BASE = 1.4;
// The tip flash: the shared flash, plus a pulse on every beat that is strongest on the beat and gone by its middle
// (the cube of the distance from it). This is the pulse the seam lines used to carry.
export const TIP_FLASH_GAIN = 1;
export const TIP_BEAT_GAIN = 0.35;

export interface PinWallFrame extends SectionState {
    // Travelling relief waves under the zones: amplitude from bass and sub, spatial frequency from the brightness.
    waveAmp: number;
    waveFreq: number;
    // Wave phases in turns, locked to the bar and the beat count.
    wavePhase: Float64Array;
    // In turns: how far the variation along each square ring has drifted, one ring side every four beats.
    alongPhase: number;
    // 0..1+: how brightly the raised pins' tips flash this frame.
    tipFlash: number;
    // Lead contour: strength, the height level it follows and its hue.
    contour: number;
    contourLevel: number;
    leadHue: number;
    // Key light intensity, constant.
    keyIntensity: number;
}

export function createPinWallFrame(): PinWallFrame {
    return {
        pattern: 0,
        amount: 1,
        waveAmp: 0,
        waveFreq: 1,
        wavePhase: new Float64Array(3),
        alongPhase: 0,
        tipFlash: 0,
        contour: 0,
        contourLevel: 0.5,
        leadHue: 0,
        keyIntensity: KEY_BASE,
    };
}

// Wires the hub signals into the wall's own values, in place. The zones (pinWallZones.ts) carry the dominant motion from
// the band energies; this maps the beat-locked texture, the tip flash and the lead's color.
export function mapSignalsToFrame(signals: Readonly<HubSignals>, out: PinWallFrame): PinWallFrame {
    // Dominant motion: sub and bass set how tall the relief waves are, brightness how tight they are, and the bar and
    // beat counts set where they are, so they travel in step with the music.
    out.waveAmp = 0.04 + 0.3 * signals.bass + 0.2 * signals.sub;
    out.waveFreq = 0.9 + 1.2 * signals.brightness;
    out.wavePhase[0] = signals.barPhase;
    out.wavePhase[1] = signals.beatPosition / 8;
    out.wavePhase[2] = -signals.beatPosition / 4;

    out.alongPhase = signals.beatPosition / 4;

    // Flashes land on the raised tips: the shared flash plus a beat pulse.
    const beat = 1 - signals.beatPhase;
    out.tipFlash = TIP_FLASH_GAIN * signals.flash + TIP_BEAT_GAIN * beat * beat * beat;

    // Lead: a contour line in the lead hue that drifts slowly through the heights.
    out.contour = signals.lead;
    out.contourLevel = 0.42 + 0.18 * Math.sin(signals.time * 0.35);
    out.leadHue = signals.leadHue;

    // Section change: the pattern and how far it is raised.
    sectionState(signals.sectionCount, signals.sectionAge, beatSecondsFor(signals.tempo), out);

    // No scene-wide brightness change: the flash is on the tips.
    out.keyIntensity = KEY_BASE;
    return out;
}
