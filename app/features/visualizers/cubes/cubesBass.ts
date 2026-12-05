import { BassBump, GATE_BASS_BUMP } from '~/features/audio/hub/bassBump';
import type { BassFrame } from '~/features/audio/hub/bassTypes';
import type { HubGateBass } from '~/features/audio/hub/types';

// The cubes' bass trigger: the background flash and the backdrop lift on bass hits. It is a pure step over the hub's
// gate-input bass (contract C1) so the offline scorecard replays exactly what the scene runs (hub-regressions S4).

export interface CubesBassSettings {
    // The "bass bump" switch of the controls.
    bassBump: boolean;
    // How strongly a hit shows, 0..1.
    bgPulse: number;
}

// Whether the pulse's target is weighted by the bass's share of the music (BassFrame.presence, D12): a rise that comes
// from louder non-bass content then shows nothing. The one intended behavior change of moving the cubes onto
// BassSource; a spec runs it off to prove the rest is unchanged.
export const CUBES_BASS_PRESENCE = true;

// BassPulse's envelope over BassPulse's feature, as the cubes ran it before the hub; one per scene. With `frame` (the
// scene's BassFrame, filled once per animation frame before the step) and `weighted`, the target is weighted by the
// frame's presence; without a frame it is the plain envelope the offline scorecard replays.
export function createCubesBassEnvelope(
    frame?: Readonly<Pick<BassFrame, 'presence'>>,
    weighted: boolean = CUBES_BASS_PRESENCE,
): BassBump {
    return new BassBump(frame && weighted ? { ...GATE_BASS_BUMP, presence: () => frame.presence } : GATE_BASS_BUMP);
}

// Advances the envelope by one frame and returns the pulse the scene shows, 0..1 (0 while the switch is off; the
// envelope still follows the bass then, so turning it on shows the next hit and not a stale one). Allocates nothing.
export function stepCubesBassInput(
    envelope: BassBump,
    gateInput: number,
    deltaSeconds: number,
    settings: Readonly<CubesBassSettings>,
): number {
    const bump = envelope.step(gateInput, deltaSeconds);
    return settings.bassBump ? bump * settings.bgPulse : 0;
}

// The same step over the hub's gate-bass object, which the offline scorecard replay still passes.
export function stepCubesBass(
    envelope: BassBump,
    gateBass: Readonly<HubGateBass>,
    deltaSeconds: number,
    settings: Readonly<CubesBassSettings>,
): number {
    return stepCubesBassInput(envelope, gateBass.pulse, deltaSeconds, settings);
}
