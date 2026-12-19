import {
    createOnsetRate,
    createSectionEnergyTracker,
    SECTION_PHASE,
    sectionEnergyConfig,
    type OnsetRate,
    type SectionEnergyInput,
    type SectionEnergyTracker,
} from '~/features/rhythm/sectionEnergy';
import { SIGNAL_MAX_DT, SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import {
    auroraDriftRate,
    createAuroraDriveState,
    stepAuroraDrive,
    type AuroraDriveOutput,
    type AuroraDriveState,
} from '~/features/visualizers/shared/auroraDrift';
import { REDUCED_MOTION_DAMPING } from './pinWallConfig';
import type { PinWallLevels } from './pinWallLevels';
import { PIN_WALL_SHAPE_COUNT } from './pinWallShapes';
import type { PinWallDriveFrame } from './pinWallTypes';

// The wall's one conductor (contract C1 of docs/plans/pin-wall-energy/contracts.md): how intense the music is, where in
// the set it is, how fast everything moves, and when a big moment lands. Travel, color, light, camera, shapes and the
// enhanced look all read the frame this writes, so they swell and settle together. Pure and allocation-free per step.

export const pinWallDriveConfig = {
    // The section level (sectionEnergy.ts) that reads as calm and as full. A bassline alone holds the level at about a
    // third in a quiet verse and a dense chorus reaches about 0.8, so this range puts the two at the ends.
    levelLo: 0.35,
    levelHi: 0.8,
    // Added to the level while the tracker says peak: its level is smoothed over seconds and tops out below the range
    // on a real track, and the phase has its own hysteresis, so this is the drop's last stretch.
    peakLift: 0.06,
    // The least seconds a full swing of the intensity takes, up and down. Anything faster belongs to the capped flash.
    riseSeconds: 1.2,
    fallSeconds: 3,
    // A build-up is often quiet (the bass is out), so its level says calm while the set is rising. The intensity climbs
    // to this over the build instead, bass ink's tension in a smaller dose, and the drop still has the rest to jump.
    buildIntensity: 0.55,
    buildSeconds: 14,
    buildReleaseSeconds: 1.5,
    // What the wall holds with the Intensity control at 0: a medium level that does not follow the music.
    steadyIntensity: 0.6,
    // Below this weighted level there is no sound (the tracker's own noise floor), and the pace glides to a stop.
    noiseFloor: sectionEnergyConfig.noiseFloor,
    paceGateSeconds: 0.4,
    // Shapes morph once every this much pace (cycles of the shared drift, about 5 s each at a full peak).
    shapesPerCycle: 0.8,
    // The share of each shape's turn spent turning into the next one.
    morphShare: 0.45,
    // How far the shapes press out: through a peak, during a moment, and late in a build-up once the music is loud.
    shapePeak: 0.55,
    shapeBuild: 0.35,
    shapeBuildLo: 0.35,
    shapeBuildHi: 0.55,
    // The least seconds the shape weight takes over a full swing.
    shapeRampSeconds: 1.2,
} as const;

// The drop detector, bass ink's set director rules (bassInkConfig.director) on the absolute bass level. The fast
// follower is quicker than bass ink's 0.4 s, so the first kick after a cut already counts.
export const pinWallDropConfig = {
    fastSeconds: 0.15,
    slowSeconds: 8,
    silenceFloor: 0.005,
    cutRatio: 0.7,
    cutSeconds: 1,
    softCutRatio: 0.85,
    softCutSeconds: 3,
    cutMaxSeconds: 40,
    dropRatio: 1.05,
    dropRise: 0.4,
    // The bass must also be back near where it was before the cut. The slow follower sinks through a long breakdown, so
    // the ratio alone calls every stray low note in it a drop. On the two labeled reference tracks 0.85 to 0.95 finds
    // every drop and nothing else in the breakdowns.
    returnShare: 0.88,
    kickLevel: 0.4,
    // A kick onset decays within a few frames, so one seen this recently still counts while the follower catches up;
    // shorter, and the first kick expires just before it does and the moment waits a whole beat for the second.
    kickHoldSeconds: 0.35,
} as const;

export const pinWallMomentConfig = {
    // No moment in the first seconds of sound after a mount, a source change or a silence this long: the tracker is
    // still finding the track's range, and the climb would read as a peak entry.
    graceSeconds: 8,
    silenceSeconds: sectionEnergyConfig.silenceSeconds,
    // The least seconds between two moments, longer than one lasts, so they never overlap.
    spacingSeconds: 8,
    lastsSeconds: 6,
    // Inside a peak a smaller moment recurs after this much pace: about 20 to 30 s at a full peak, more often when the
    // set is faster and louder.
    repeatPace: 5,
    repeatStrength: 0.6,
    // The camera push: a quick ease in and a long release.
    pushInSeconds: 0.5,
    pushOutSeconds: 4,
    // The glow envelope's rise and its e-folding fall.
    swellSeconds: 0.25,
    fadeSeconds: 1.4,
} as const;

export interface PinWallDriveInput {
    // The analyser's absolute levels, or undefined while there is no source: the wall then settles to calm.
    levels: Readonly<PinWallLevels> | undefined;
    // The bass source's presence, 0..1.
    bassPresence: number;
    // From the rhythm tracker's state.
    bandOnsets: ArrayLike<number>;
    songChangeCount: number;
    bpm: number;
    tempoConfidence: number;
    // The Intensity control, 0..1.
    follow: number;
    reducedMotion: boolean;
}

export function createPinWallDriveInput(reducedMotion: boolean): PinWallDriveInput {
    return {
        levels: undefined,
        bassPresence: 0,
        bandOnsets: [],
        songChangeCount: 0,
        bpm: 0,
        tempoConfidence: 0,
        follow: 1,
        reducedMotion,
    };
}

// The wall at rest, as before any sound.
export function createPinWallDriveFrame(): PinWallDriveFrame {
    return {
        intensity: 0,
        phase: undefined,
        pace: 0,
        momentAge: SIGNAL_NEVER,
        momentStrength: 0,
        momentSwell: 0,
        shapeWeight: 0,
        shapeIndex: 0,
        shapeBlend: 0,
        push: 0,
    };
}

function finite(value: number): number {
    return Number.isFinite(value) ? value : 0;
}

function clamp01(value: number): number {
    return value > 0 ? (value < 1 ? value : 1) : 0;
}

function smoothstep(lo: number, hi: number, value: number): number {
    const t = clamp01((value - lo) / (hi - lo));
    return t * t * (3 - 2 * t);
}

// Moves toward a target by at most `down` or `up`.
function slew(current: number, target: number, up: number, down: number): number {
    return current + Math.max(-down, Math.min(up, target - current));
}

export interface DropState {
    fast: number;
    slow: number;
    ratio: number;
    // Seconds of signal heard, for the slow follower's running-mean start.
    heard: number;
    deepHeld: number;
    softHeld: number;
    // The lowest ratio since the cut started, and how long ago it was recognized; cutAge is -1 without one.
    cutMin: number;
    cutAge: number;
    // The slow level when the cut began: what the bass has to come back to.
    cutFrom: number;
    sinceKick: number;
}

export function createDropState(): DropState {
    return {
        fast: 0,
        slow: 0,
        ratio: 1,
        heard: 0,
        deepHeld: 0,
        softHeld: 0,
        cutMin: Infinity,
        cutAge: -1,
        cutFrom: 0,
        sinceKick: SIGNAL_NEVER,
    };
}

function resetDrop(state: DropState): void {
    state.fast = 0;
    state.slow = 0;
    state.ratio = 1;
    state.heard = 0;
    state.deepHeld = 0;
    state.softHeld = 0;
    state.cutMin = Infinity;
    state.cutAge = -1;
    state.cutFrom = 0;
    state.sinceKick = SIGNAL_NEVER;
}

// True on the frame the bass comes back with a kick after a clear cut. It reads the absolute bass level, not the hub's
// bass presence, which can still be near 0 on the first kick after a long cut. Only call it while there is sound.
export function stepDrop(state: DropState, bass: number, kick: number, dt: number): boolean {
    const c = pinWallDropConfig;
    if (state.heard === 0) {
        // The first sound seeds both followers; a slow one starting at 0 would read the music itself as a surge.
        if (bass <= c.silenceFloor) return false;
        state.fast = bass;
        state.slow = bass;
    }
    state.heard += dt;
    state.fast += (bass - state.fast) * (1 - Math.exp(-dt / c.fastSeconds));
    // A plain running mean until a full time constant has been heard, so a fade-in does not read as a surge either.
    const slowStep = Math.max(1 - Math.exp(-dt / c.slowSeconds), state.heard > 0 ? dt / state.heard : 0);
    state.slow += (bass - state.slow) * Math.min(1, slowStep);
    state.ratio = state.slow > c.silenceFloor ? state.fast / state.slow : 1;
    state.sinceKick = kick >= c.kickLevel ? 0 : state.sinceKick + dt;

    const { ratio } = state;
    if (state.cutAge < 0) {
        state.deepHeld = ratio <= c.cutRatio ? state.deepHeld + dt : 0;
        state.softHeld = ratio <= c.softCutRatio ? state.softHeld + dt : 0;
        if (state.softHeld > 0) {
            state.cutMin = Math.min(state.cutMin, ratio);
        } else {
            state.cutMin = Infinity;
            state.cutFrom = state.slow;
        }
        if (state.deepHeld >= c.cutSeconds || state.softHeld >= c.softCutSeconds) state.cutAge = 0;
        return false;
    }
    state.cutAge += dt;
    state.cutMin = Math.min(state.cutMin, ratio);
    const dropped =
        ratio >= c.dropRatio &&
        ratio - state.cutMin >= c.dropRise &&
        state.fast >= c.returnShare * state.cutFrom &&
        state.sinceKick <= c.kickHoldSeconds;
    if (dropped || state.cutAge >= c.cutMaxSeconds) {
        state.cutAge = -1;
        state.deepHeld = 0;
        state.softHeld = 0;
        state.cutMin = Infinity;
    }
    return dropped;
}

// The camera push of a moment `age` seconds old, 0..1: a quick smooth ease in, then a long smooth release.
export function momentPush(age: number): number {
    const { pushInSeconds, pushOutSeconds } = pinWallMomentConfig;
    if (!(age >= 0)) return 0;
    if (age < pushInSeconds) return smoothstep(0, pushInSeconds, age);
    return 1 - smoothstep(0, pushOutSeconds, age - pushInSeconds);
}

// The light a moment adds at `age` seconds, 0..1: up within a quarter second, then fading, gone when the moment is over.
export function momentSwell(age: number): number {
    const { swellSeconds, fadeSeconds, lastsSeconds } = pinWallMomentConfig;
    if (!(age >= 0) || age >= lastsSeconds) return 0;
    if (age < swellSeconds) return smoothstep(0, swellSeconds, age);
    return Math.exp(-(age - swellSeconds) / fadeSeconds) * (1 - smoothstep(lastsSeconds - 1, lastsSeconds, age));
}

export interface PinWallDriveState {
    readonly tracker: SectionEnergyTracker;
    readonly onsetRate: OnsetRate;
    readonly sectionInput: SectionEnergyInput;
    readonly aurora: AuroraDriveState;
    readonly auroraOut: AuroraDriveOutput;
    readonly drop: DropState;
    // The followed intensity before the Intensity control blends it, slew-limited.
    followed: number;
    // 0..1: how far the current build-up has come.
    tension: number;
    // 0..1: opens while there is sound, so the pace glides to a stop in silence instead of freezing.
    gate: number;
    hadSource: boolean;
    soundSeconds: number;
    silentSeconds: number;
    sinceLaunch: number;
    launchStrength: number;
    // The pace at the last moment or peak entry; the next repeat is measured from it.
    markPace: number;
}

export function createPinWallDriveState(): PinWallDriveState {
    return {
        tracker: createSectionEnergyTracker(),
        onsetRate: createOnsetRate(),
        sectionInput: { bassLevel: 0, mid: 0, high: 0, bassPresent: 0, onsetRate: 0, songChangeCount: 0, drop: false },
        aurora: createAuroraDriveState(),
        auroraOut: { energy: 0, tempoRate: 0.5, phaseTarget: 0, phaseWeight: 0 },
        drop: createDropState(),
        followed: 0,
        tension: 0,
        gate: 0,
        hadSource: false,
        soundSeconds: 0,
        silentSeconds: 0,
        sinceLaunch: SIGNAL_NEVER,
        launchStrength: 0,
        markPace: 0,
    };
}

// Forgets the source: its history must not seed whatever comes next. A moment already under way plays out.
function forgetSource(state: PinWallDriveState): void {
    state.tracker.reset();
    state.onsetRate.reset();
    resetDrop(state.drop);
    state.soundSeconds = 0;
    state.silentSeconds = 0;
    state.hadSource = false;
}

// Forces a cold start, for a swapped audio source.
export function resetPinWallDrive(state: PinWallDriveState): void {
    forgetSource(state);
}

// One frame: reads the levels and the tracker, writes the whole drive frame into `out`.
export function stepPinWallDrive(
    state: PinWallDriveState,
    input: Readonly<PinWallDriveInput>,
    dtSeconds: number,
    out: PinWallDriveFrame,
): PinWallDriveFrame {
    const c = pinWallDriveConfig;
    const m = pinWallMomentConfig;
    const dt = Math.min(SIGNAL_MAX_DT, Math.max(0, finite(dtSeconds)));
    const { levels } = input;
    if (levels) state.hadSource = true;
    else if (state.hadSource) forgetSource(state);

    const bass = levels ? clamp01(levels.bass) : 0;
    const mid = levels ? clamp01(levels.mid) : 0;
    const high = levels ? clamp01(levels.high) : 0;
    const { bassWeight, midWeight, highWeight } = sectionEnergyConfig;
    const sounding =
        bassWeight * bass + midWeight * mid + highWeight * high >= c.noiseFloor * (bassWeight + midWeight + highWeight);

    const before = state.tracker.state.phase;
    let dropped = false;
    if (levels) {
        if (sounding) {
            state.soundSeconds += dt;
            state.silentSeconds = 0;
            dropped = stepDrop(state.drop, bass, finite(input.bandOnsets[0] ?? 0), dt);
        } else {
            state.silentSeconds += dt;
            if (state.silentSeconds >= m.silenceSeconds) {
                state.soundSeconds = 0;
                resetDrop(state.drop);
            }
        }
        const section = state.sectionInput;
        section.bassLevel = bass;
        section.mid = mid;
        section.high = high;
        section.bassPresent = clamp01(input.bassPresence);
        section.onsetRate = state.onsetRate.step(input.bandOnsets, dt);
        section.songChangeCount = finite(input.songChangeCount);
        section.drop = dropped;
        state.tracker.step(section, dt);
    }
    const { phase, level } = state.tracker.state;
    const atPeak = phase === SECTION_PHASE.peak;
    out.phase = state.hadSource ? phase : undefined;

    // Intensity: the gain-free section level over its useful range, at a bounded pace, then blended with the steady
    // level as far as the visitor turned the Intensity control down.
    const building = sounding && state.hadSource && phase === SECTION_PHASE.buildUp;
    state.tension = clamp01(state.tension + (building ? dt / c.buildSeconds : -dt / c.buildReleaseSeconds));
    const heard = smoothstep(c.levelLo, c.levelHi, level + (atPeak ? c.peakLift : 0));
    const target = sounding ? Math.max(heard, c.buildIntensity * state.tension) : 0;
    state.followed = slew(state.followed, target, dt / c.riseSeconds, dt / c.fallSeconds);
    const follow = clamp01(input.follow);
    out.intensity = c.steadyIntensity + (state.followed - c.steadyIntensity) * follow;

    // Pace: the drift bass ink's hyperspeed and spinning vortex move at, from the same data.
    stepAuroraDrive(mid, high, input.bpm, input.tempoConfidence, dt, state.aurora, state.auroraOut, out.phase);
    state.gate += ((sounding ? 1 : 0) - state.gate) * (1 - Math.exp(-dt / c.paceGateSeconds));
    if (!sounding && state.gate < 0.001) state.gate = 0;
    const { energy, tempoRate, phaseTarget, phaseWeight } = state.auroraOut;
    out.pace += auroraDriftRate(energy, tempoRate, phaseTarget, phaseWeight) * state.gate * dt;

    // Moments. A drop, or a build-up that breaks into the peak, launches a full one; through the peak smaller ones
    // recur as the pace adds up.
    state.sinceLaunch = Math.min(SIGNAL_NEVER, state.sinceLaunch + dt);
    const entered = atPeak && before !== SECTION_PHASE.peak;
    if (entered) state.markPace = out.pace;
    if (sounding && state.soundSeconds >= m.graceSeconds && state.sinceLaunch >= m.spacingSeconds) {
        let strength = 0;
        if (dropped || (entered && before === SECTION_PHASE.buildUp)) strength = 1;
        else if (atPeak && out.pace - state.markPace >= m.repeatPace) strength = m.repeatStrength;
        if (strength > 0) {
            state.sinceLaunch = 0;
            state.launchStrength = strength;
            state.markPace = out.pace;
        }
    }
    const damping = input.reducedMotion ? REDUCED_MOTION_DAMPING : 1;
    const age = state.sinceLaunch;
    const strength = age < m.lastsSeconds ? state.launchStrength : 0;
    const push = strength * momentPush(age);
    out.momentAge = age;
    out.momentStrength = strength * damping;
    out.momentSwell = strength * momentSwell(age) * damping;
    out.push = push * damping;

    // Shapes: pressed out through the peak, more during a moment, and faintly once a build-up is loud.
    let shape = 0;
    if (atPeak) {
        shape = c.shapePeak + (1 - c.shapePeak) * push;
    } else if (building) {
        shape = c.shapeBuild * smoothstep(c.shapeBuildLo, c.shapeBuildHi, state.followed);
    }
    if (!sounding) shape = 0;
    const ramp = dt / c.shapeRampSeconds;
    out.shapeWeight = slew(out.shapeWeight, shape * damping, ramp, ramp);
    const turn = out.pace * c.shapesPerCycle;
    const whole = Math.floor(turn);
    out.shapeIndex = whole % PIN_WALL_SHAPE_COUNT;
    out.shapeBlend = smoothstep(1 - c.morphShare, 1, turn - whole);
    return out;
}
