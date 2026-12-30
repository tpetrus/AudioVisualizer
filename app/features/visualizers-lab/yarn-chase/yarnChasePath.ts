import { clamp01, smooth01 } from '../core/cat/catMotion';
import { YARN_CHASE_PAW_X } from './yarnChaseLayout';

// The yarn's shape as a function of the position along the thread, 0 at the left end and 1 at the right. The vertex
// shader in yarnChaseShaders.ts is a line-by-line mirror of this file that gets the same constants, so the paw and the
// eyes can find the drawn thread on the CPU. Change both together.

export const YARN_PATH = {
    // The loose thread runs well past both edges, even of a very wide window.
    xStart: -13,
    xEnd: 13,
    y: -0.98,
    curlRadius: 0.24,
    curlLength: 3.1,
    swellLength: 4.6,
    rippleLength: 2.7,
    // Radius and x-wavelength of the two sets of loops a build knots into the middle.
    loopRadius: 0.5,
    loopLength: 1.15,
    knotRadius: 0.07,
    knotLength: 0.83,
    tangleSpread: 2.6,
    jitterFrequency: 11,
    dentSpeed: 5,
    dentDecay: 3.6,
    dentWidth: 0.5,
    ballX: -0.15,
    ballY: -1.45,
    ballRadius: 1.08,
    ballWraps: 13,
    // The share of the thread wound into the ball: before it is tucked inside, after it hangs out as the loose end.
    woundFrom: 0.06,
    woundTo: 0.89,
} as const;

// The number of kick waves that can travel along the thread at once.
export const YARN_DENTS = 3;

export interface YarnPathState {
    // Height of the big bass waves, and their phases in radians.
    wave: number;
    phaseA: number;
    phaseB: number;
    // Height of the fine hat jitter and its phase.
    jitter: number;
    phaseJitter: number;
    // 0 is a loose curl, 1 a full tangle.
    tangle: number;
    // 0 is the loose thread, 1 the wound ball.
    wind: number;
    // The ball's hop above its resting height and its roll in radians.
    bounce: number;
    roll: number;
    // (age in seconds, height) per kick wave.
    dents: Float32Array;
}

export interface YarnPoint {
    x: number;
    y: number;
    z: number;
}

export function createYarnPathState(): YarnPathState {
    const dents = new Float32Array(YARN_DENTS * 2);
    for (let i = 0; i < YARN_DENTS; i++) dents[2 * i] = 100;
    return {
        wave: 0.1,
        phaseA: 0,
        phaseB: 0,
        jitter: 0,
        phaseJitter: 0,
        tangle: 0,
        wind: 0,
        bounce: 0,
        roll: 0,
        dents,
    };
}

const TAU = Math.PI * 2;

function loosePoint(u: number, s: YarnPathState, out: YarnPoint): void {
    const P = YARN_PATH;
    const x0 = P.xStart + (P.xEnd - P.xStart) * u;
    const curl = (x0 * TAU) / P.curlLength + s.phaseB;
    let x = x0 + P.curlRadius * Math.sin(curl);
    let y = P.y + P.curlRadius * Math.cos(curl);

    y +=
        s.wave *
        (Math.sin((x0 * TAU) / P.swellLength - s.phaseA) + 0.45 * Math.sin((x0 * TAU) / P.rippleLength + s.phaseB));
    y +=
        s.jitter *
        (Math.sin(x0 * P.jitterFrequency - s.phaseJitter) +
            0.3 * Math.sin(x0 * P.jitterFrequency * 1.55 + s.phaseJitter));

    const near = Math.exp(-((x0 / P.tangleSpread) ** 2));
    const loop = P.loopRadius * s.tangle * near * (1 + 0.3 * Math.sin(x0 * 2.1));
    const q1 = (x0 * TAU) / P.loopLength + s.phaseB;
    x += loop * Math.sin(q1);
    y += loop * Math.cos(q1);
    const knot = P.knotRadius * s.tangle * near;
    const q2 = (x0 * TAU) / P.knotLength - s.phaseA;
    x += knot * Math.cos(q2);
    // The tangle hangs under its own weight, which keeps the knots off the face.
    y += knot * 1.6 * Math.sin(q2) - 0.18 * s.tangle * near;

    const away = Math.abs(x0 - YARN_CHASE_PAW_X);
    for (let i = 0; i < YARN_DENTS; i++) {
        const age = s.dents[2 * i];
        const front = (away - P.dentSpeed * age) / P.dentWidth;
        y += s.dents[2 * i + 1] * clamp01(age / 0.05) * Math.exp(-age * P.dentDecay - front * front);
    }

    out.x = x;
    out.y = y;
    out.z = 0;
}

// The wound ball: one great circle that keeps tipping over, so the strands cross at many angles.
function ballPoint(v: number, s: YarnPathState, out: YarnPoint): void {
    const P = YARN_PATH;
    const turn = TAU * P.ballWraps * v + s.roll;
    const tip = 0.1 + 1.25 * Math.sin(TAU * 2.3 * v);
    const spin = TAU * 1.6 * v + s.roll;
    const radius = P.ballRadius * (0.93 + 0.07 * v);
    const across = Math.cos(turn) * Math.cos(tip);
    const up = Math.sin(turn);
    out.x = P.ballX + radius * (across * Math.cos(spin) - up * Math.sin(spin));
    out.y = P.ballY + s.bounce + radius * (across * Math.sin(spin) + up * Math.cos(spin));
    out.z = -radius * Math.cos(turn) * Math.sin(tip);
}

function woundPoint(u: number, s: YarnPathState, out: YarnPoint): void {
    const P = YARN_PATH;
    const v = (u - P.woundFrom) / (P.woundTo - P.woundFrom);
    ballPoint(clamp01(v), s, out);
    if (v <= 1) return;
    // The loose end drops off the ball and trails along to the right.
    const t = (u - P.woundTo) / (1 - P.woundTo);
    const drop = smooth01(t * 2);
    out.x += 2.3 * t + 0.14 * Math.sin(9 * t);
    out.y += (P.ballY + s.bounce - 1.05 - out.y) * drop + 0.16 * Math.sin(13 * t) * t;
    out.z *= 1 - drop;
}

// How far the piece of thread at `u` has been wound: the left end goes first and the rest trails into the ball.
export function yarnWindAt(u: number, wind: number): number {
    return smooth01(wind * 1.5 - u * 0.5);
}

const loose: YarnPoint = { x: 0, y: 0, z: 0 };

export function yarnChasePath(u: number, s: YarnPathState, out: YarnPoint): YarnPoint {
    const at = clamp01(u);
    const wound = yarnWindAt(at, s.wind);
    woundPoint(at, s, out);
    loosePoint(at, s, loose);
    out.x = loose.x + (out.x - loose.x) * wound;
    out.y = loose.y + (out.y - loose.y) * wound;
    out.z *= wound;
    return out;
}
