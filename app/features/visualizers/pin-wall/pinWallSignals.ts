import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import type { PinWallDriveFrame } from './pinWallTypes';
import { beatSecondsFor, sectionState, type SectionState } from './pinWallSection';

// The key light's strength in a calm part and at full intensity. It follows the slow, slew-limited intensity only; the
// flash never raises it, it lights the raised pins' tips instead (tipFlash).
export const KEY_CALM = 1.7;
export const KEY_PEAK = 2.9;
export const RIM_BASE = 1.4;
// Where the key light stands, in radians: the azimuth around the view axis (from +x toward +y) and the elevation above
// the wall's plane. The base is the lab's direction, up and to the left. The azimuth sweeps either way at the drive's
// pace and the elevation breathes a little, always low enough to rake across the relief.
export const KEY_AZIMUTH = Math.atan2(4, -6);
export const KEY_ELEVATION = Math.asin(3 / Math.hypot(6, 4, 3));
export const KEY_AZIMUTH_SWEEP = (60 * Math.PI) / 180;
export const KEY_ELEVATION_SWEEP = (5 * Math.PI) / 180;
// Sweep cycles per unit of pace.
const KEY_AZIMUTH_PER_PACE = 0.3;
const KEY_ELEVATION_PER_PACE = 0.19;
// Turns the relief waves travel per unit of pace: at a full peak about what one wave per eight and per four beats was.
const WAVE_TURNS_PER_PACE = 1.2;
const CROSS_WAVE_TURNS_PER_PACE = 2.2;
const ALONG_TURNS_PER_PACE = 2.2;
// The tip flash: the shared flash, plus a pulse on every beat that is strongest on the beat and gone by its middle
// (the cube of the distance from it). This is the pulse the seam lines used to carry.
export const TIP_FLASH_GAIN = 1;
export const TIP_BEAT_GAIN = 0.35;

const TWO_PI = Math.PI * 2;

export interface PinWallFrame extends SectionState {
    // Travelling relief waves under the zones: amplitude from bass and sub, spatial frequency from the brightness.
    waveAmp: number;
    waveFreq: number;
    // Wave phases in turns: the first locked to the bar, the others travelling at the drive's pace.
    wavePhase: Float64Array;
    // In turns: how far the variation along each square ring has drifted, at the drive's pace.
    alongPhase: number;
    // 0..1+: how brightly the raised pins' tips flash this frame.
    tipFlash: number;
    // Lead contour: strength, the height level it follows and its hue.
    contour: number;
    contourLevel: number;
    leadHue: number;
    // The key light: its strength and where it stands (radians).
    keyIntensity: number;
    keyAzimuth: number;
    keyElevation: number;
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
        keyIntensity: KEY_CALM,
        keyAzimuth: KEY_AZIMUTH,
        keyElevation: KEY_ELEVATION,
    };
}

// Wires the hub signals into the wall's own values, in place. The zones (pinWallZones.ts) carry the dominant motion from
// the band energies; this maps the texture, the tip flash, the lead's color and the key light.
export function mapSignalsToFrame(
    signals: Readonly<HubSignals>,
    drive: Readonly<PinWallDriveFrame>,
    out: PinWallFrame,
): PinWallFrame {
    // Sub and bass set how tall the relief waves are and brightness how tight they are. One wave runs with the bar, so
    // the texture keeps a foot in the beat; the others travel at the set's shared pace.
    out.waveAmp = 0.04 + 0.3 * signals.bass + 0.2 * signals.sub;
    out.waveFreq = 0.9 + 1.2 * signals.brightness;
    out.wavePhase[0] = signals.barPhase;
    out.wavePhase[1] = drive.pace * WAVE_TURNS_PER_PACE;
    out.wavePhase[2] = -drive.pace * CROSS_WAVE_TURNS_PER_PACE;

    out.alongPhase = drive.pace * ALONG_TURNS_PER_PACE;

    // Flashes land on the raised tips: the shared flash plus a beat pulse.
    const beat = 1 - signals.beatPhase;
    out.tipFlash = TIP_FLASH_GAIN * signals.flash + TIP_BEAT_GAIN * beat * beat * beat;

    // Lead: a contour line in the lead hue that drifts slowly through the heights.
    out.contour = signals.lead;
    out.contourLevel = 0.42 + 0.18 * Math.sin(signals.time * 0.35);
    out.leadHue = signals.leadHue;

    // Section change: the pattern and how far it is raised.
    sectionState(signals.sectionCount, signals.sectionAge, beatSecondsFor(signals.tempo), out);

    // The key light brightens with the intensity and sweeps with the pace, both slow. Anything fast stays on the tips.
    out.keyIntensity = KEY_CALM + (KEY_PEAK - KEY_CALM) * drive.intensity;
    out.keyAzimuth = KEY_AZIMUTH + KEY_AZIMUTH_SWEEP * Math.sin(TWO_PI * KEY_AZIMUTH_PER_PACE * drive.pace);
    out.keyElevation = KEY_ELEVATION + KEY_ELEVATION_SWEEP * Math.sin(TWO_PI * KEY_ELEVATION_PER_PACE * drive.pace);
    return out;
}
