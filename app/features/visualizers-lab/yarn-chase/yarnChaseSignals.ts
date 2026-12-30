import { SIGNAL_NEVER, type HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { followLevel } from '~/features/visualizers/shared/reactions/energyEnvelope';
import { beatFraction, clamp01, idleSway, smooth01, transitionEnvelope } from '../core/cat/catMotion';
import { bodySwell, fineMotion, innerPulse, liveliness } from '../core/labReactions';
import type { LabFrame } from '../core/labTypes';
import { YARN_CHASE_EYE_LIFT, YARN_CHASE_HEAD, YARN_CHASE_PAW_X, YARN_CHASE_SHOULDER } from './yarnChaseLayout';
import { createYarnPathState, YARN_DENTS, YARN_PATH, yarnChasePath, type YarnPathState } from './yarnChasePath';

// Everything the shaders need for one frame.
export interface YarnChaseValues {
    path: YarnPathState;
    pawX: number;
    pawY: number;
    elbowX: number;
    elbowY: number;
    pawAngle: number;
    // Where the pupils sit, each -1..1.
    lookX: number;
    lookY: number;
    // 0 a slit, 1 round and wide.
    pupil: number;
    // Eyelids: 1 open, 0 shut.
    open: number;
    // Head roll in radians and its offset from rest.
    tilt: number;
    headX: number;
    headY: number;
    earLeft: number;
    earRight: number;
    // Sideways shift of the shoulders in the pre-pounce wiggle.
    wiggle: number;
    whisker: number;
    // The only scene-wide brightness (the backdrop); it follows flash alone.
    glow: number;
    // 0..1, how far the highs brighten the catch-lights in its eyes: small local light.
    glint: number;
    // 0.75 in a warm-up to 1 at the set's peak: how high the ball hops and the paw taps.
    liveliness: number;
}

const TAU = Math.PI * 2;
// Seconds between blinks and how long one lasts.
const BLINK_EVERY = 4.3;
const BLINK_SECONDS = 0.2;
// The fastest the ball unravels, a little above the steepest part of its own release.
const UNRAVEL_PER_SECOND = 0.65;
// The kick wave's height and the swing of the paw.
const DENT_HEIGHT = 0.6;
const BAT_WINDOW = 0.11;
// A kick's strength follows its hit up for a moment, so its wave and swing keep growing this long.
const KICK_RISE_SECONDS = 0.1;
const RELEASE_SECONDS = 0.1;
// How much further the core pulse widens the pupils.
const PULSE_PUPIL = 0.25;
// Places along the thread the cat considers when it looks for the piece nearest its paw.
const WATCHED = 24;

export const PAW_U = (YARN_CHASE_PAW_X - YARN_PATH.xStart) / (YARN_PATH.xEnd - YARN_PATH.xStart);

function level(value: number): number {
    return clamp01(value);
}

function slider(value: number | undefined): number {
    return value === undefined || !Number.isFinite(value) ? 1 : Math.min(2, Math.max(0, value));
}

export class YarnChaseMapper {
    readonly values: YarnChaseValues = {
        path: createYarnPathState(),
        pawX: YARN_CHASE_PAW_X + 0.15,
        pawY: -1.45,
        elbowX: 2.3,
        elbowY: -2.2,
        pawAngle: 0,
        lookX: 0,
        lookY: -0.5,
        pupil: 0.2,
        open: 1,
        tilt: 0,
        headX: 0,
        headY: 0,
        earLeft: 0,
        earRight: 0,
        wiggle: 0,
        whisker: 0,
        glow: 0,
        glint: 0,
        liveliness: 1,
    };

    private bass = 0;
    private tension = 0;
    private bat = 0;
    private batStrength = 0;
    private nextDent = 0;
    // The wave of the newest kick, -1 before the first.
    private newestDent = -1;
    // The paw's smoothed place before the taps and the bat are added.
    private restX = YARN_CHASE_PAW_X + 0.15;
    private restY = -1.45;
    private readonly point = { x: 0, y: 0, z: 0 };

    update(signals: Readonly<HubSignals>, dtSeconds: number, frame: Readonly<LabFrame>): YarnChaseValues {
        const { params, reactions, shape } = frame;
        const dt = Number.isFinite(dtSeconds) ? Math.min(0.1, Math.max(0, dtSeconds)) : 0;
        const beat = Number.isFinite(signals.beatPosition) ? signals.beatPosition : 0;
        const time = Number.isFinite(signals.time) ? signals.time : 0;
        const v = this.values;
        const path = v.path;

        // The swell ends at once when the source goes away; the thread sinks back instead of snapping flat.
        this.bass = followLevel(this.bass, level(bodySwell(frame)), 0, RELEASE_SECONDS, dt);
        const bass = this.bass;
        // The jitter, the ear flicks and the hunting wiggle are quick shakes, which reduced motion holds still.
        const fine = frame.reducedMotion ? 0 : level(fineMotion(reactions));
        v.liveliness = level(liveliness(reactions));
        this.tension = followLevel(this.tension, level(shape.cue.tension), 0.25, 0.4, dt);
        // A drop can follow a song change while the ball still unravels, which restarts the envelope at 0. The ball then
        // keeps unraveling at its own pace until the new winding catches it, instead of bursting apart.
        const wind = Math.max(
            transitionEnvelope(shape.transitionAge, 0.8, 1.2, 2.5),
            this.values.path.wind - UNRAVEL_PER_SECOND * dt,
        );

        path.wave = 0.07 + 0.34 * bass * slider(params.wave);
        path.phaseA = TAU * beatFraction(beat / 4);
        path.phaseB = TAU * beatFraction(beat / 6);
        path.jitter = 0.062 * fine * slider(params.jitter);
        path.phaseJitter = TAU * beatFraction(beat * 2);
        path.tangle = Math.min(1.5, this.tension * 1.15 * slider(params.tangle));
        path.wind = wind;
        // A hop on every beat, and a rocking roll that takes four beats.
        path.bounce = 0.2 * v.liveliness * Math.sin(Math.PI * beatFraction(beat));
        path.roll = 0.4 * v.liveliness * Math.sin(TAU * beatFraction(beat / 4));

        this.kicks(reactions, dt);
        this.paw(beat, time, dt);
        const pulse = level(innerPulse(reactions));
        this.face(beat, time, dt, wind, fine, 0.22 * bass + PULSE_PUPIL * pulse);
        if (frame.reducedMotion) v.headX = v.wiggle = 0;

        v.glow = level(signals.flash);
        v.glint = level(frame.glint);
        return v;
    }

    // A new kick starts a wave in the thread and a swing of the paw.
    private kicks(reactions: LabFrame['reactions'], dt: number): void {
        const age = Number.isFinite(reactions.kickAge) ? Math.max(0, reactions.kickAge) : SIGNAL_NEVER;
        const strength = level(reactions.kickStrength);
        const dents = this.values.path.dents;
        for (let i = 0; i < YARN_DENTS; i++) dents[2 * i] = Math.min(100, dents[2 * i] + dt);
        if (reactions.kickFired) {
            this.newestDent = this.nextDent;
            this.nextDent = (this.nextDent + 1) % YARN_DENTS;
            dents[2 * this.newestDent] = age;
            dents[2 * this.newestDent + 1] = 0;
            this.batStrength = 0;
        }
        if (this.newestDent >= 0 && age < KICK_RISE_SECONDS && strength > 0) {
            // Even a soft kick gets a swing that can be seen.
            this.batStrength = Math.max(this.batStrength, Math.min(1, 0.4 + strength));
            const at = 2 * this.newestDent + 1;
            dents[at] = Math.max(dents[at], DENT_HEIGHT * strength);
        }
        const swinging = age < BAT_WINDOW ? this.batStrength : 0;
        this.bat = followLevel(this.bat, swinging, 0.035, 0.17, dt);
    }

    private paw(beat: number, time: number, dt: number): void {
        const v = this.values;
        const thread = yarnChasePath(PAW_U, v.path, this.point);
        const wind = v.path.wind;
        // It hovers just under the thread, within reach; a wound ball is patted on its side.
        const wantX = Math.min(2.1, Math.max(0.7, thread.x + 0.2)) * (1 - wind) + 1.35 * wind;
        const wantY = (Math.min(-0.3, Math.max(-1.8, thread.y)) - 0.42) * (1 - wind) - 1.9 * wind;
        const follow = 1 - Math.exp(-dt / 0.14);
        this.restX += (wantX - this.restX) * follow;
        this.restY += (wantY - this.restY) * follow;

        // A small tap on every beat, so the paw keeps time without any kick.
        const tap = v.liveliness * (0.5 + 0.5 * Math.cos(TAU * beatFraction(beat))) ** 3;
        v.pawX = this.restX + 0.08 * idleSway(time, 7) - 0.85 * this.bat;
        v.pawY = this.restY + 0.17 * tap + 0.95 * this.bat;
        v.pawAngle = 0.12 + 0.2 * tap + 0.75 * this.bat + 0.1 * idleSway(time, 11);
        v.elbowX = (YARN_CHASE_SHOULDER.x + v.pawX) / 2 + 0.55 - 0.2 * this.bat;
        v.elbowY = (YARN_CHASE_SHOULDER.y + v.pawY) / 2 - 0.1;
    }

    // `widen` is how far the bass and the core pulse open the pupils.
    private face(beat: number, time: number, dt: number, wind: number, fine: number, widen: number): void {
        const v = this.values;
        // The piece of thread closest to the paw.
        let nearX = v.pawX;
        let nearY = v.pawY;
        let best = Infinity;
        for (let i = 0; i < WATCHED; i++) {
            const thread = yarnChasePath(PAW_U + (i / (WATCHED - 1) - 0.6) * 0.14, v.path, this.point);
            const distance = (thread.x - v.pawX) ** 2 + (thread.y - v.pawY) ** 2;
            if (distance < best) {
                best = distance;
                nearX = thread.x;
                nearY = thread.y;
            }
        }
        // A wound ball takes all of its attention.
        nearX += (YARN_PATH.ballX - nearX) * wind;
        nearY += (YARN_PATH.ballY + v.path.bounce - nearY) * wind;
        const eyeY = YARN_CHASE_HEAD.y + YARN_CHASE_EYE_LIFT;
        const lookX = Math.min(1, Math.max(-1, (nearX - YARN_CHASE_HEAD.x) / 1.6));
        const lookY = Math.min(1, Math.max(-1, (nearY - eyeY) / 2));
        const eyes = 1 - Math.exp(-dt / 0.09);
        v.lookX += (lookX - v.lookX) * eyes;
        v.lookY += (lookY - v.lookY) * eyes;

        v.pupil = clamp01(0.14 + widen + 0.6 * this.tension + wind);

        // The hunting wiggle: deep in a build the cat crouches and shakes its shoulders.
        const hunting = smooth01((this.tension - 0.3) / 0.4) * (1 - wind);
        v.wiggle = 0.16 * hunting * Math.sin(TAU * beatFraction(beat * 2));
        v.headX = 0.45 * v.wiggle;
        v.headY = 0.035 * Math.cos(TAU * beatFraction(beat)) - 0.2 * hunting;
        const curious = -0.11 * v.lookX + 0.07 * idleSway(time, 3);
        v.tilt += (curious - v.tilt) * (1 - Math.exp(-dt / 0.3));

        const flick = fine * Math.sin(TAU * beatFraction(beat * 2));
        v.earLeft = 0.08 * idleSway(time, 1) + 0.22 * flick;
        v.earRight = 0.08 * idleSway(time, 2) - 0.14 * flick;
        v.whisker = 0.03 * idleSway(time * 2, 5) + 0.06 * flick + 0.08 * this.bat;

        // Blinks, except while it stares at the ball.
        const since = (time + 1.7) % BLINK_EVERY;
        const shut = since < BLINK_SECONDS ? Math.sin((Math.PI * since) / BLINK_SECONDS) : 0;
        v.open = 1 - shut * (1 - wind);
    }
}
