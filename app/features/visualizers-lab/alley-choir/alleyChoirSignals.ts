import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { followLevel } from '~/features/visualizers/shared/reactions/energyEnvelope';
import { beatFraction, clamp01, idleSway, smooth01, transitionEnvelope } from '../core/cat/catMotion';
import { bodySwell, fineMotion, innerPulse, liveliness } from '../core/labReactions';
import type { LabFrame } from '../core/labTypes';

// The five singers in voice order: the fat tom (the bass swell), the tall one (the quicker bass glow), the scruffy one
// (the snare), the sleek one (the lead) and the kitten (the fine layers).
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
    // The count of the kick this hop answers.
    hopKick: number;
    flickAge: number;
}

export interface AlleyChoirValues {
    readonly cats: readonly AlleyChoirCatValues[];
    // 0..1, lifts the moon's halo: the only scene-wide brightness, and only flash moves it.
    halo: number;
    // 0..1, how much the stars glint on the highs: small local light.
    glint: number;
    // 0.75 in a warm-up to 1 at the set's peak: how big the hums, the swings and the hops get.
    liveliness: number;
    // What the ear flicks remember between frames.
    flickArmed: boolean;
    halfBeat: number;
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
const SHAPED_RELEASE_SECONDS = 0.1;
const HOP_SECONDS = 0.27;
const HOP_HEIGHT = 0.22;
const FLICK_SECONDS = 0.2;
// A kick's strength follows its hit up for a moment, so a hop keeps growing this long.
const KICK_RISE_SECONDS = 0.1;
// How much further the core pulse swells the chests.
const PULSE_CHEST = 0.3;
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
        hopKick: 0,
        flickAge: RESTING_TIMER,
    };
}

export function createAlleyChoirValues(): AlleyChoirValues {
    return {
        cats: Array.from({ length: ALLEY_CHOIR_SIZE }, createCatValues),
        halo: 0,
        glint: 0,
        liveliness: 1,
        flickArmed: true,
        halfBeat: 0,
    };
}

// A push on every beat that is 0 on the beat itself, peaks just after it and is back at 0 by the next one, so it never
// jumps.
export function alleyChoirBeatPulse(beatPosition: number): number {
    const phase = beatFraction(beatPosition);
    const rise = 0.14;
    return phase < rise ? smooth01(phase / rise) : smooth01(1 - (phase - rise) / (1 - rise));
}

// The level that drives one voice. The rig already shapes its own values, so only the raw snare and lead are followed
// here, to give those two mouths the same soft attack and release.
function voiceLevel(
    signals: Readonly<HubSignals>,
    frame: Readonly<LabFrame>,
    cat: Readonly<AlleyChoirCatValues>,
    index: number,
    dt: number,
): number {
    if (index < 2 || index === KITTEN) {
        let shaped = fineMotion(frame.reactions);
        if (index === 0) shaped = bodySwell(frame);
        else if (index === 1) shaped = frame.reactions.glow;
        // These end at once when the source goes away; the mouths close instead of snapping shut.
        return followLevel(cat.level, clamp01(shaped), 0, SHAPED_RELEASE_SECONDS, dt);
    }
    const raw = index === 2 ? signals.snareStrength : signals.lead;
    return followLevel(cat.level, clamp01(raw), ATTACK_SECONDS, RELEASE_SECONDS, dt);
}

// Writes the choir's poses for one frame into `out`.
export function mapAlleyChoirSignals(
    signals: Readonly<HubSignals>,
    dtSeconds: number,
    frame: Readonly<LabFrame>,
    out: AlleyChoirValues,
): AlleyChoirValues {
    const { params, reactions, shape } = frame;
    const dt = dtSeconds > 0 ? Math.min(0.1, dtSeconds) : 0;
    const mouth = Math.max(0, params.mouth);
    const chest = Math.max(0, params.chest);
    const sway = Math.max(0, params.sway);
    const beat = Number.isFinite(signals.beatPosition) ? signals.beatPosition : 0;
    const time = Number.isFinite(signals.time) ? signals.time : 0;
    const pulse = alleyChoirBeatPulse(beat);

    out.liveliness = clamp01(liveliness(reactions));
    const inner = clamp01(innerPulse(reactions));

    // The ears flick as the fine layers come up, and again on every half beat while they stay busy: in the
    // full-spectrum mode the highs are followed too slowly to fall between one hit and the next.
    const fine = fineMotion(reactions);
    const halfBeat = Math.floor(beat * 2);
    // A flick is a quick shake, which reduced motion holds still.
    const newFlick = !frame.reducedMotion && fine > 0.3 && (out.flickArmed || halfBeat !== out.halfBeat);
    out.halfBeat = halfBeat;
    if (fine > 0.3) out.flickArmed = false;
    else if (fine < 0.18) out.flickArmed = true;

    for (let i = 0; i < ALLEY_CHOIR_SIZE; i++) {
        const cat = out.cats[i];
        cat.level = voiceLevel(signals, frame, cat, i, dt);
        // The swell and the glow stay up on a steady bassline, so their two cats attack again on every beat instead of
        // hanging open.
        const sustained = i < 2 ? 0.45 + 0.55 * pulse : 1;
        const sing = clamp01(cat.level * 1.35) * sustained;
        const humWave = 0.5 - 0.5 * Math.cos(Math.PI * 2 * (beatFraction(beat) + HUM_OFFSET[i]));
        const hum = 0.1 + 0.16 * humWave * out.liveliness;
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
        cat.chest = (swell + (1.25 - swell) * cat.howl + PULSE_CHEST * inner * (1 - cat.howl)) * chest;
        const thrown = 0.75 * sing;
        cat.tilt = thrown + (1 - thrown) * cat.howl;

        // One whole swing every four beats.
        cat.swing = Math.sin((Math.PI / 2) * (beat % 4) + SWAY_OFFSET[i]) * sway * out.liveliness;
        cat.lean = 0.5 * cat.swing;

        cat.hopAge = Math.min(RESTING_TIMER, cat.hopAge + dt);
        // A cat in the air finishes its hop before it starts another, so fast kicks never snap it back down.
        if (reactions.kickFired && cat.hopAge >= HOP_SECONDS) {
            cat.hopAge = -HOP_DELAY[i];
            cat.hopSize = 0;
            cat.hopKick = reactions.kickCount;
        }
        if (cat.hopKick === reactions.kickCount && reactions.kickAge < KICK_RISE_SECONDS) {
            cat.hopSize = Math.max(cat.hopSize, clamp01(reactions.kickStrength));
        }
        const flight = cat.hopAge > 0 && cat.hopAge < HOP_SECONDS ? cat.hopAge / HOP_SECONDS : 0;
        cat.hop = HOP_HEIGHT * cat.hopSize * out.liveliness * Math.sin(Math.PI * flight);
        cat.stretch = cat.hopSize * Math.sin(Math.PI * 2 * flight);

        cat.flickAge = Math.min(RESTING_TIMER, cat.flickAge + dt);
        if (newFlick && cat.flickAge >= FLICK_SECONDS) cat.flickAge = -FLICK_DELAY[i];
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
    out.glint = clamp01(frame.glint);
    return out;
}
