import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { followLevel } from '~/features/visualizers/shared/reactions/energyEnvelope';
import type { ShapeChangeState } from '~/features/visualizers/shared/reactions/shapeChanges';
import { beatFraction, clamp01, idleSway, smooth01, transitionEnvelope } from '../core/cat/catMotion';

// The five singers in signal order: the fat tom (sub), the tall one (bass), the scruffy one (snare), the sleek one (lead)
// and the kitten (hats).
export const ALLEY_CHOIR_SIZE = 5;

export interface AlleyChoirCatValues {
    // Mouth opening: 0 closed, 1 a full note, up to about 2.6 with the slider at its maximum.
    open: number;
    // Chest swell, 0 at rest.
    chest: number;
    // How far the head is thrown back, 0..1.
    tilt: number;
    // Tail swing (-1..1 at the default slider) and the slight lean of the body that goes with it.
    swing: number;
    lean: number;
    // Height of the kick hop in world units, and the stretch (positive) or squash (negative) that goes with it.
    hop: number;
    stretch: number;
    // Ear flick, 0..1.
    flick: number;
    // True while the cat sings with its eyes shut.
    happy: boolean;
    // Eyelid openness 0..1 and pupil position -1..1 while the eyes are open.
    lids: number;
    look: number;
    // 0..1, the shared howl of a shape change.
    howl: number;
    // Smoothing and timer state.
    level: number;
    hopAge: number;
    hopSize: number;
    flickAge: number;
}

export interface AlleyChoirValues {
    readonly cats: readonly AlleyChoirCatValues[];
    // 0..1, lifts the moon's halo: the only scene-wide brightness, and only flash moves it.
    halo: number;
    lastKickAge: number;
    hatsArmed: boolean;
}

// Each cat's place in the beat, so the hums do not move in unison.
const HUM_OFFSET = [0, 0.5, 0.25, 0.75, 0.125];
const SWAY_OFFSET = [0, 0.3, -0.25, 0.18, 0.4];
// The hop and the ear flick start a few milliseconds apart from cat to cat.
const HOP_DELAY = [0, 0.018, 0.036, 0.012, 0.028];
const FLICK_DELAY = [0.04, 0.02, 0, 0.03, 0.01];
const HOWL_ATTACK = 0.35;
const HOWL_HOLD = 1.5;
// The kitten does not know when to stop.
const KITTEN_HOWL_HOLD = 3.2;
const HOWL_RELEASE = 0.7;
// The fastest a howl dies, just above the steepest part of its own release.
const HOWL_FALL_PER_SECOND = 2.2;
const KITTEN = 4;

const ATTACK_SECONDS = 0.035;
const RELEASE_SECONDS = 0.22;
const HOP_SECONDS = 0.27;
const HOP_HEIGHT = 0.22;
const FLICK_SECONDS = 0.2;
const RESTING_TIMER = 10;

function createCatValues(): AlleyChoirCatValues {
    return {
        open: 0,
        chest: 0,
        tilt: 0,
        swing: 0,
        lean: 0,
        hop: 0,
        stretch: 0,
        flick: 0,
        happy: false,
        lids: 1,
        look: 0,
        howl: 0,
        level: 0,
        hopAge: RESTING_TIMER,
        hopSize: 0,
        flickAge: RESTING_TIMER,
    };
}

export function createAlleyChoirValues(): AlleyChoirValues {
    return {
        cats: Array.from({ length: ALLEY_CHOIR_SIZE }, createCatValues),
        halo: 0,
        lastKickAge: 0,
        hatsArmed: true,
    };
}

// A push on every beat that is 0 on the beat itself, peaks just after it and is back at 0 by the next one, so it never
// jumps.
export function alleyChoirBeatPulse(beatPosition: number): number {
    const phase = beatFraction(beatPosition);
    const rise = 0.14;
    return phase < rise ? smooth01(phase / rise) : smooth01(1 - (phase - rise) / (1 - rise));
}

function signalFor(signals: Readonly<HubSignals>, index: number): number {
    if (index === 0) return signals.sub;
    if (index === 1) return signals.bass;
    if (index === 2) return signals.snareStrength;
    if (index === 3) return signals.lead;
    return signals.hats;
}

// Writes the choir's poses for one frame into `out`.
export function mapAlleyChoirSignals(
    signals: Readonly<HubSignals>,
    dtSeconds: number,
    params: Readonly<Record<string, number>>,
    shape: Readonly<ShapeChangeState>,
    out: AlleyChoirValues,
): AlleyChoirValues {
    const dt = dtSeconds > 0 ? Math.min(0.1, dtSeconds) : 0;
    const mouth = Math.max(0, params.mouth);
    const chest = Math.max(0, params.chest);
    const sway = Math.max(0, params.sway);
    const beat = Number.isFinite(signals.beatPosition) ? signals.beatPosition : 0;
    const time = Number.isFinite(signals.time) ? signals.time : 0;
    const pulse = alleyChoirBeatPulse(beat);

    // A newer kick shows as an age that went down.
    const newKick = signals.kickAge < out.lastKickAge;
    out.lastKickAge = signals.kickAge;
    // The hats layer is re-armed only once it has fallen, so one hit flicks the ears once.
    const newHat = out.hatsArmed && signals.hats > 0.3;
    if (newHat) out.hatsArmed = false;
    else if (signals.hats < 0.18) out.hatsArmed = true;

    for (let i = 0; i < ALLEY_CHOIR_SIZE; i++) {
        const cat = out.cats[i];
        cat.level = followLevel(cat.level, clamp01(signalFor(signals, i)), ATTACK_SECONDS, RELEASE_SECONDS, dt);
        // Sub and bass stay up on a steady bassline, so their two cats attack again on every beat instead of hanging
        // open.
        const sustained = i < 2 ? 0.45 + 0.55 * pulse : 1;
        const sing = clamp01(cat.level * 1.35) * sustained;
        const humWave = 0.5 - 0.5 * Math.cos(Math.PI * 2 * (beatFraction(beat) + HUM_OFFSET[i]));
        const hum = 0.1 + 0.16 * humWave;
        // A drop can follow a song change while the kitten still howls, which restarts the envelope at 0. The floor lets
        // the old howl die at its own pace instead of snapping shut.
        cat.howl = Math.max(
            transitionEnvelope(
                shape.transitionAge,
                HOWL_ATTACK,
                i === KITTEN ? KITTEN_HOWL_HOLD : HOWL_HOLD,
                HOWL_RELEASE,
            ),
            cat.howl - HOWL_FALL_PER_SECOND * dt,
        );
        const sung = hum + (1 - hum) * sing;
        cat.open = (sung + (1.3 - sung) * cat.howl) * mouth;
        const swell = sing + 0.14 * humWave;
        cat.chest = (swell + (1.25 - swell) * cat.howl) * chest;
        const thrown = 0.75 * sing;
        cat.tilt = thrown + (1 - thrown) * cat.howl;

        // One whole swing every four beats.
        cat.swing = Math.sin((Math.PI / 2) * (beat % 4) + SWAY_OFFSET[i]) * sway;
        cat.lean = 0.5 * cat.swing;

        cat.hopAge = Math.min(RESTING_TIMER, cat.hopAge + dt);
        // A cat in the air finishes its hop before it starts another, so fast kicks never snap it back down.
        if (newKick && signals.kickStrength > 0.05 && cat.hopAge >= HOP_SECONDS) {
            cat.hopAge = -HOP_DELAY[i];
            cat.hopSize = clamp01(signals.kickStrength);
        }
        const flight = cat.hopAge > 0 && cat.hopAge < HOP_SECONDS ? cat.hopAge / HOP_SECONDS : 0;
        cat.hop = HOP_HEIGHT * cat.hopSize * Math.sin(Math.PI * flight);
        cat.stretch = cat.hopSize * Math.sin(Math.PI * 2 * flight);

        cat.flickAge = Math.min(RESTING_TIMER, cat.flickAge + dt);
        if (newHat && cat.flickAge >= FLICK_SECONDS) cat.flickAge = -FLICK_DELAY[i];
        const flicked = cat.flickAge > 0 && cat.flickAge < FLICK_SECONDS ? cat.flickAge / FLICK_SECONDS : 0;
        cat.flick = Math.sin(Math.PI * flicked);

        // Two thresholds, so the eyes do not flutter while the level hovers around one of them.
        const loud = Math.max(sing, cat.howl);
        cat.happy = cat.happy ? loud > 0.16 : loud > 0.3;
        const blinkCycle = (Math.max(0, time) * (0.21 + 0.03 * i) + 0.37 * i) % 1;
        cat.lids = blinkCycle < 0.045 ? 1 - Math.sin((Math.PI * blinkCycle) / 0.045) : 1;
        cat.look = Math.max(-1, Math.min(1, 1.5 * idleSway(time, i + 1)));
    }
    out.halo = clamp01(signals.flash);
    return out;
}
