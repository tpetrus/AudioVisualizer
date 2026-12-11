import {
    BASS_GATE_MIN_WEIGHT,
    BASS_HPSS_WINDOW,
    BASS_KICK_STRENGTH_FLOOR,
    BASS_KICK_STRENGTH_TAU_S,
    BASS_LOW_BAND_HZ,
    BASS_LOW_RATE_HZ,
    BASS_PRESENCE_SUSTAIN_TAU_S,
} from './bassConfig';
import { LowBandFront } from './bassDsp';
import { HarmonicEnvelope } from './bassHarmonic';
import { KickMatcher, type KickMatcherOptions } from './bassKick';
import { BASS_SLOT_ENV, BASS_SLOT_KICK_ONSET, BASS_SLOT_KICK_STRENGTH, FRAME_BASS_COUNT } from '../rhythmConfig';
import { KickHold, type KickHoldOptions } from './bassKickHold';
import { BandPresence, presenceWeight } from './bassPresence';

// The slots live in rhythmConfig.ts (the one source of truth for the packed frame); re-exported under the tracker's names.
export const BASS_FRAME_COUNT = FRAME_BASS_COUNT;
export { BASS_SLOT_ENV, BASS_SLOT_KICK_ONSET, BASS_SLOT_KICK_STRENGTH };

// Contract C6: an optional stage that may rewrite the frame after the tracker has filled it (the stretch modules register
// themselves this way). The tracker does nothing with it by default.
export interface BassFrameStage {
    process(frame: Float32Array, time: number): void;
}

export interface BassTrackerOptions extends KickMatcherOptions, KickHoldOptions {
    // Applied to every frame after the tracker filled it; absent by default.
    stage?: BassFrameStage;
    // The presence weight under which a kick is dropped.
    gateMinWeight?: number;
}

// The sample magnitude beyond which the audio is clamped, so a broken input cannot make the followers non-finite.
const MAX_SAMPLE = 8;

// The tracker of the bass: the kick and the bassline's level, from the audio itself.
//
// `push` feeds blocks of the mono audio (any size) and may be called as often as the audio arrives; `step` is called once
// per extractor frame with that frame's band energies and fills `frame` (the C1 slots 0 to 2). A kick is found as the audio
// arrives and is reported by the first `step` after it, if the bass's presence then weighs at least the gate minimum. Events
// are visible on the frame that reports them and never back-dated. Causal, no allocation after construction, resettable,
// and finite for any input.
export class BassTracker {
    // The frame `step` fills: BASS_FRAME_COUNT slots, owned by the tracker and overwritten by every step.
    public readonly frame = new Float32Array(BASS_FRAME_COUNT);
    // The presence of the last step (0..1).
    public presence = 0;
    private readonly front: LowBandFront;
    private readonly low: Float32Array;
    private readonly scratch: Float32Array;
    private readonly ring: Float32Array;
    private readonly ringSize: number;
    private readonly kick: KickMatcher;
    private readonly harmonic: HarmonicEnvelope;
    private readonly kickHold: KickHold;
    private readonly bandPresence = new BandPresence();
    private readonly gateMin: number;
    private readonly stage: BassFrameStage | undefined;
    private writeAt = 0;
    private pendingStrength = 0;
    private sustained = 0;
    private strength = 0;
    private stepped = false;

    public constructor(
        sampleRate: number,
        frameRate: number,
        options: BassTrackerOptions = {},
        // The most samples one front-end call handles; longer blocks are split.
        private readonly maxBlock = 4096,
    ) {
        this.front = new LowBandFront(sampleRate, BASS_LOW_BAND_HZ, BASS_LOW_RATE_HZ);
        this.scratch = new Float32Array(maxBlock);
        this.low = new Float32Array(Math.ceil(maxBlock / this.front.factor) + 2);
        const lowRate = this.front.lowRate;
        this.ringSize = BASS_HPSS_WINDOW;
        this.ring = new Float32Array(this.ringSize * 2);
        this.kick = new KickMatcher(lowRate, options);
        this.harmonic = new HarmonicEnvelope(lowRate, frameRate);
        this.gateMin = options.gateMinWeight ?? BASS_GATE_MIN_WEIGHT;
        this.stage = options.stage;
        this.kickHold = new KickHold(options);
    }

    public reset(): void {
        this.front.reset();
        this.ring.fill(0);
        this.kick.reset();
        this.harmonic.reset();
        this.kickHold.reset();
        this.bandPresence.reset();
        this.frame.fill(0);
        this.presence = 0;
        this.writeAt = 0;
        this.pendingStrength = 0;
        this.sustained = 0;
        this.strength = 0;
        this.stepped = false;
    }

    // Feeds `count` samples of `block` from `start`.
    public push(block: Float32Array, start = 0, count = block.length - start): void {
        let done = 0;
        while (done < count) {
            const chunk = Math.min(this.maxBlock, count - done);
            const from = start + done;
            // A bad sample would stay in the filters' state for good, so it counts as silence and a huge one is clamped;
            // the caller's block is left as it is.
            for (let i = 0; i < chunk; i++) {
                const x = block[from + i];
                this.scratch[i] =
                    x >= -MAX_SAMPLE && x <= MAX_SAMPLE
                        ? x
                        : x > MAX_SAMPLE
                          ? MAX_SAMPLE
                          : x < -MAX_SAMPLE
                            ? -MAX_SAMPLE
                            : 0;
            }
            const written = this.front.process(this.scratch, 0, chunk, this.low);
            for (let i = 0; i < written; i++) {
                const x = this.low[i];
                this.ring[this.writeAt] = x;
                this.ring[this.writeAt + this.ringSize] = x;
                this.writeAt = (this.writeAt + 1) % this.ringSize;
                if (this.kick.step(x)) this.pendingStrength = Math.max(this.pendingStrength, this.kick.strength);
            }
            done += chunk;
        }
    }

    // One extractor frame at `time` (seconds): the band energies are `energy[offset ..]` as the hub's frames carry them.
    // Returns the filled `frame`.
    public step(energy: ArrayLike<number>, offset: number, bandCount: number, time: number): Float32Array {
        const frame = this.frame;
        this.presence = this.bandPresence.step(energy, offset, bandCount, time);
        const dt = this.bandPresence.lastDt;
        // The first frame seeds the sustained presence, so a start in the middle of a bassline is not read as one that has not begun.
        if (!this.stepped) {
            this.stepped = true;
            this.sustained = this.presence;
        }
        this.sustained += (this.presence - this.sustained) * (1 - Math.exp(-dt / BASS_PRESENCE_SUSTAIN_TAU_S));
        const kickWeight = presenceWeight(this.presence);
        const bassWeight = presenceWeight(this.sustained);

        this.strength *= Math.exp(-dt / BASS_KICK_STRENGTH_TAU_S);
        let kickOnset = 0;
        // Every kick the matcher found holds the bass level, reported or not: a kick dropped by the gate still rings.
        const kicked = this.pendingStrength > 0;
        if (this.pendingStrength > 0 && kickWeight >= this.gateMin) {
            kickOnset = 1;
            this.strength = Math.max(BASS_KICK_STRENGTH_FLOOR, Math.min(1, this.pendingStrength));
        }
        this.pendingStrength = 0;

        const level = this.harmonic.step(this.ring, this.writeAt);
        const env = this.kickHold.step(dt, kicked, level, level * bassWeight);

        frame.fill(0);
        frame[BASS_SLOT_KICK_ONSET] = kickOnset;
        frame[BASS_SLOT_KICK_STRENGTH] = this.strength;
        frame[BASS_SLOT_ENV] = Math.min(1, env);
        this.stage?.process(frame, time);
        return frame;
    }
}
