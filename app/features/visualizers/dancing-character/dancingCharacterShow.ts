import { SECTION_PHASE } from '~/features/rhythm/sectionEnergy';
import {
    CLUB_CONE_SWEEP_ANGLE,
    ROOM_MAX_LUMA_STEP,
    SHOW_BUILD_ANGLE,
    SHOW_BUILD_DIM,
    SHOW_BUILD_RATE,
    SHOW_BUILD_SECONDS,
    SHOW_BURST_ANGLE,
    SHOW_BURST_CLOSE_SECONDS,
    SHOW_BURST_OPEN_SECONDS,
    SHOW_CALM_DIM,
    SHOW_CAMERA_RETURN_SECONDS,
    SHOW_DIM_LEVEL,
    SHOW_DROP_OPEN_SECONDS,
    SHOW_DROP_PUSH,
    SHOW_DROP_PUSH_IN_SECONDS,
    SHOW_DROP_PUSH_OUT_SECONDS,
    SHOW_DROP_SECONDS,
    SHOW_ELEVATION,
    SHOW_FORMATION_BARS,
    SHOW_FORMATION_BLEND_SECONDS,
    SHOW_FORMATION_DROP_BLEND_SECONDS,
    SHOW_FORMATION_PEAK,
    SHOW_FORMATION_SECONDS,
    SHOW_LASER_PEAK,
    SHOW_MAX_GAIN_PER_SECOND,
    SHOW_MAX_INTENSITY,
    SHOW_ORBIT_GAIN,
    SHOW_PEAK_ANGLE,
    SHOW_PEAK_FALL_SECONDS,
    SHOW_PEAK_LEVEL_HIGH,
    SHOW_PEAK_LEVEL_LOW,
    SHOW_PEAK_MIN,
    SHOW_PEAK_PUSH,
    SHOW_PEAK_RATE,
    SHOW_PEAK_RISE_SECONDS,
    SHOW_RIG_BUILD_GAIN,
    SHOW_RIG_FALL_PER_SECOND,
} from './dancingCharacterConfig';
import { SHOW_FORMATION, SHOW_FORMATION_COUNT } from './dancingCharacterFormations';
import type { IntensityReading } from './dancingCharacterIntensity';
import { createShowFrame, type ShowFrame } from './dancingCharacterShowFrame';
import { StrobeGovernor } from './dancingCharacterStrobe';

export interface ShowInput {
    signal: IntensityReading;
    // The Intensity setting, 0..SHOW_MAX_INTENSITY, and the Strobe setting.
    intensity: number;
    strobe: boolean;
    // The visitor's reduced-motion preference now.
    reducedMotion: boolean;
    // The rhythm tracker's downbeat count, and whether it knows the bar.
    downbeatCount: number;
    barLocked: boolean;
    // How many flashes the club's limiter has started so far.
    flashCount: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
    const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
}

function approach(value: number, target: number, seconds: number, dt: number): number {
    return value + (target - value) * (1 - Math.exp(-dt / seconds));
}

// Turns the music's intensity into the show: a calm drift, a build-up that draws the beams together and dims the room,
// the drop, a peak with wide fast formations, and a slow cooling down. It is the only writer of its ShowFrame.
//
// Plain numbers only: no three.js and no music analysis. Allocates nothing per step.
export class ShowChoreography {
    private readonly out: ShowFrame = createShowFrame();
    private readonly strobe = new StrobeGovernor();
    // 0..1, eased: how much of the peak look and of the build-up look shows.
    private peak = 0;
    private build = 0;
    private seenDrops = 0;
    // The formation change: 0..1 of the way, before easing.
    private blend = 1;
    private blendSeconds = SHOW_FORMATION_BLEND_SECONDS;
    // The formation a peak shows next, and the bars and seconds the present one has been up.
    private nextFormation: number = SHOW_FORMATION.fan;
    private lastDownbeat = 0;
    private bars = 0;
    private seconds = 0;
    private changeAsked = false;
    // 0..1: the peak amount the camera follows, and how much of its part shows (from nothing after the view was reset).
    private cameraEase = 0;
    private cameraShare = 1;

    get frame(): Readonly<ShowFrame> {
        return this.out;
    }

    // A new source: a drop of the old one stops playing. The rest eases over as the signal does.
    reset(): void {
        this.out.dropAge = Infinity;
        this.out.burst = 0;
        this.resetCamera();
    }

    // The view went back to its start: the camera's offsets go at once and ease back in.
    resetCamera(): void {
        this.cameraShare = 0;
        this.out.orbitGain = 1;
        this.out.elevationOffset = 0;
        this.out.pushFraction = 0;
    }

    step(input: Readonly<ShowInput>, dt: number): void {
        const { signal } = input;
        const out = this.out;
        const intensity = input.intensity > 0 ? Math.min(input.intensity, SHOW_MAX_INTENSITY) : 0;
        const amount = Math.min(1, intensity);
        const moving = intensity > 0 && !input.reducedMotion;

        // A drop that lands while the show may not move is spent, so it does not go off late.
        const dropped = signal.dropCount > this.seenDrops && moving;
        this.seenDrops = signal.dropCount;
        out.burst = dropped ? 1 : 0;
        if (dropped) out.dropAge = 0;
        else if (!moving || out.dropAge + dt >= SHOW_DROP_SECONDS) out.dropAge = Infinity;
        else out.dropAge += dt;

        // The drop holds the peak look whatever the section tracker thinks of it, unless the music stops.
        const held = signal.dropAge < SHOW_DROP_SECONDS;
        const atPeak = held || signal.phase === SECTION_PHASE.peak;
        let peakTarget = 0;
        if (held) peakTarget = 1;
        else if (atPeak) {
            const loud = smoothstep(SHOW_PEAK_LEVEL_LOW, SHOW_PEAK_LEVEL_HIGH, signal.level);
            peakTarget = SHOW_PEAK_MIN + (1 - SHOW_PEAK_MIN) * loud;
        }
        const buildTarget = held ? 0 : signal.build;
        const rise = held ? SHOW_DROP_OPEN_SECONDS : SHOW_PEAK_RISE_SECONDS;
        this.peak = approach(this.peak, peakTarget, peakTarget > this.peak ? rise : SHOW_PEAK_FALL_SECONDS, dt);
        this.build = approach(this.build, buildTarget, held ? SHOW_DROP_OPEN_SECONDS : SHOW_BUILD_SECONDS, dt);

        const changed = this.stepFormation(input, moving, atPeak, dropped, intensity, dt);
        this.stepBeams(moving, intensity, amount);
        this.stepBrightness(signal, moving, amount, peakTarget, buildTarget, dt);
        this.stepCamera(moving, amount, dt);

        this.strobe.step(input.strobe && moving && atPeak, dropped || changed, input.flashCount, dt);
        out.strobe = this.strobe.level * amount;
        out.strobeActive = this.strobe.active;
    }

    private stepBeams(moving: boolean, intensity: number, amount: number): void {
        const out = this.out;
        if (!moving) {
            // At once, without a glide: a visitor who asked for less motion gets the calm drift on the next frame.
            out.sweepRate = 1;
            out.sweepAngle = CLUB_CONE_SWEEP_ANGLE;
            out.converge = 0;
            return;
        }
        const burst =
            out.dropAge === Infinity
                ? 0
                : (1 - Math.exp(-out.dropAge / SHOW_BURST_OPEN_SECONDS)) *
                  Math.exp(-out.dropAge / SHOW_BURST_CLOSE_SECONDS);
        out.sweepRate = 1 + intensity * (this.peak * SHOW_PEAK_RATE + this.build * SHOW_BUILD_RATE);
        out.sweepAngle =
            CLUB_CONE_SWEEP_ANGLE +
            amount * (this.peak * SHOW_PEAK_ANGLE + this.build * SHOW_BUILD_ANGLE + burst * SHOW_BURST_ANGLE);
        out.converge = amount * this.build;
    }

    // Runs the change under way and starts the next one when it is due. Returns true on the frame a peak's formation
    // starts to change.
    private stepFormation(
        input: Readonly<ShowInput>,
        moving: boolean,
        atPeak: boolean,
        dropped: boolean,
        intensity: number,
        dt: number,
    ): boolean {
        const out = this.out;
        // The count can jump (a reset tracker, a long frame), so any change counts as one bar.
        const downbeat = input.downbeatCount !== this.lastDownbeat;
        this.lastDownbeat = input.downbeatCount;
        if (downbeat) this.bars++;
        this.seconds += dt;

        if (!moving) {
            out.formationFrom = SHOW_FORMATION.sweep;
            out.formationTo = SHOW_FORMATION.sweep;
            out.formationBlend = 1;
            this.blend = 1;
            this.changeAsked = false;
            return false;
        }

        if (this.blend < 1) {
            this.blend = Math.min(1, this.blend + dt / this.blendSeconds);
            out.formationBlend = smoothstep(0, 1, this.blend);
            if (this.blend === 1) out.formationFrom = out.formationTo;
        }
        // A drop always brings a new formation. One that lands in the middle of a change first hurries that change along.
        if (dropped) {
            this.changeAsked = true;
            this.blendSeconds = SHOW_FORMATION_DROP_BLEND_SECONDS;
        }

        const inFormation = out.formationTo !== SHOW_FORMATION.sweep || this.peak >= SHOW_FORMATION_PEAK;
        if (!atPeak && !this.changeAsked) {
            // The peak is over: back to the calm drift, once.
            if (out.formationTo !== SHOW_FORMATION.sweep && this.blend === 1) this.startChange(SHOW_FORMATION.sweep);
            return false;
        }
        // A higher setting changes formation sooner, down to every third bar.
        const speed = Math.max(1, intensity);
        const due = input.barLocked
            ? downbeat && this.bars >= Math.round(SHOW_FORMATION_BARS / speed)
            : this.seconds >= SHOW_FORMATION_SECONDS / speed;
        const entering = out.formationTo === SHOW_FORMATION.sweep && inFormation;
        if (this.blend < 1 || !(due || entering || this.changeAsked)) return false;
        if (!this.changeAsked) this.blendSeconds = SHOW_FORMATION_BLEND_SECONDS;
        this.changeAsked = false;
        this.startChange(this.nextFormation);
        // The calm drift is not one of a peak's formations, so the cycle skips it.
        this.nextFormation = (this.nextFormation % (SHOW_FORMATION_COUNT - 1)) + 1;
        return true;
    }

    private startChange(formation: number): void {
        const out = this.out;
        out.formationFrom = out.formationTo;
        out.formationTo = formation;
        out.formationBlend = 0;
        this.blend = 0;
        this.bars = 0;
        this.seconds = 0;
        if (formation === SHOW_FORMATION.sweep) this.blendSeconds = SHOW_FORMATION_BLEND_SECONDS;
    }

    private stepBrightness(
        signal: IntensityReading,
        moving: boolean,
        amount: number,
        peakTarget: number,
        buildTarget: number,
        dt: number,
    ): void {
        const out = this.out;
        const step = Math.min(SHOW_MAX_GAIN_PER_SECOND * dt, ROOM_MAX_LUMA_STEP);
        const calm = SHOW_CALM_DIM * smoothstep(0, SHOW_DIM_LEVEL, signal.level);
        const dimming = (calm + (SHOW_BUILD_DIM - calm) * buildTarget) * (1 - peakTarget);
        // Dimming also slides when the setting changes: light coming back quickly is a flash whoever caused it.
        const dim = 1 - amount * dimming;
        out.dim += Math.max(-step, Math.min(step, dim - out.dim));

        if (!moving) {
            // The extra lights go out at once: going dark is no flash, and they may not be seen moving.
            out.rigGain = 0;
            out.laserGain = 0;
            return;
        }
        const fall = Math.min(SHOW_RIG_FALL_PER_SECOND * dt, step);
        const rig = amount * Math.max(peakTarget, buildTarget * SHOW_RIG_BUILD_GAIN);
        const laser = amount * smoothstep(SHOW_LASER_PEAK, 1, peakTarget);
        out.rigGain += Math.max(-fall, Math.min(step, rig - out.rigGain));
        out.laserGain += Math.max(-fall, Math.min(step, laser - out.laserGain));
    }

    private stepCamera(moving: boolean, amount: number, dt: number): void {
        const out = this.out;
        // The slow follower, not the snap of a drop: the push has its own ease-in and the tilt must not jerk.
        this.cameraEase = approach(this.cameraEase, this.peak, SHOW_CAMERA_RETURN_SECONDS, dt);
        if (!moving) {
            this.resetCamera();
            return;
        }
        this.cameraShare = approach(this.cameraShare, 1, SHOW_CAMERA_RETURN_SECONDS, dt);
        const share = amount * this.cameraShare;
        const push =
            out.dropAge === Infinity
                ? 0
                : smoothstep(0, SHOW_DROP_PUSH_IN_SECONDS, out.dropAge) *
                  Math.exp(-out.dropAge / SHOW_DROP_PUSH_OUT_SECONDS);
        out.orbitGain = 1 + share * this.cameraEase * SHOW_ORBIT_GAIN;
        // Subtracted from zero, so at rest it is a plain 0 and not -0.
        out.elevationOffset = 0 - share * this.cameraEase * SHOW_ELEVATION;
        out.pushFraction = share * (this.cameraEase * SHOW_PEAK_PUSH + push * SHOW_DROP_PUSH);
    }
}
