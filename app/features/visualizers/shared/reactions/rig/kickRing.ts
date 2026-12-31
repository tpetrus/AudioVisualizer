import type { BassGateState } from '~/features/rhythm/bassGate';

// How many recent kicks the shader sums as shockwaves.
export const KICK_SLOTS = 8;

// The kick ring as the scene and the cloud read it. Slots are written round-robin; an empty slot has a start time of
// -1e6 (so its wave is long gone) and strength 0.
export interface KickRingView {
    // KICK_SLOTS start times (scene seconds) and 0..1 strengths.
    readonly times: Float32Array;
    readonly strengths: Float32Array;
    // Monotonic count of recorded kicks.
    readonly count: number;
}

// Start time of an empty slot: so far in the past that its shockwave is long gone.
const EMPTY_TIME = -1e6;

// The parts of the shared bass gate a kick is read from.
export type KickSource = Pick<BassGateState, 'bumpCount' | 'bumpTarget' | 'weight'>;

// Turns a source's pulses into discrete kicks and remembers the latest KICK_SLOTS of them. The standard look's source is
// the bass gate, below; the focused look's is the hub's kick layer (LayerKicks in layerKicks.ts), which learns nothing
// about the beat.
//
// The raw kick onset also fires on syncopated bass notes, toms and claps, which made the cloud twitch off the beat
// people dance to (measured: 2.5 to 3 shockwaves a second at 135 BPM, and as many on a clip with no kick drum). The
// gate instead learns where in the beat the bassline's kick lands and pulses there on the beat clock, so a
// shockwave is always on the main pulse, and stray bass never makes one.
export class KickRing implements KickRingView {
    readonly times = new Float32Array(KICK_SLOTS).fill(EMPTY_TIME);
    readonly strengths = new Float32Array(KICK_SLOTS);
    count = 0;
    private seenBumps: number | undefined;

    // Takes `gate`'s pulse counter as seen, so moving the ring to another source (the focused look's LayerKicks and back)
    // does not count the difference between the two counters as a kick.
    resync(gate: KickSource): void {
        this.seenBumps = Number.isFinite(gate.bumpCount) ? gate.bumpCount : undefined;
    }

    // Forgets every recorded kick, for a new source. The count keeps rising, so a reader that compares counters never takes
    // the reset for a kick, and the source must be resynced by the caller.
    clear(): void {
        this.times.fill(EMPTY_TIME);
        this.strengths.fill(0);
    }

    // Raises the newest kick's strength to `strength` (0..1) if that is more, for a source whose strength follows its hit
    // up for a moment after it starts. Never lowers it, and does nothing before the first kick.
    raiseNewest(strength: number): void {
        if (this.count === 0 || !Number.isFinite(strength)) {
            return;
        }
        const slot = (this.count - 1) % KICK_SLOTS;
        this.strengths[slot] = Math.max(this.strengths[slot], Math.min(1, Math.max(0, strength)));
    }

    // Returns true when this frame recorded a kick: the gate started a new pulse since the previous call.
    update(gate: KickSource, nowSeconds: number): boolean {
        // A counter, not a level, so a pulse is never missed or counted twice whatever the frame rate. The first call
        // only records it, so a gate that has been running does not count as a kick.
        // A non-finite pulse counter or time would poison the slots, so such a frame records nothing.
        if (!Number.isFinite(gate.bumpCount) || !Number.isFinite(nowSeconds)) {
            return false;
        }
        const fresh = this.seenBumps !== undefined && gate.bumpCount !== this.seenBumps;
        this.seenBumps = gate.bumpCount;
        if (!fresh) {
            return false;
        }
        // The gate's weight eases in as it opens, so the first pulses of a newly found bassline are gentle.
        const slot = this.count % KICK_SLOTS;
        this.times[slot] = nowSeconds;
        const strength = gate.bumpTarget * gate.weight;
        this.strengths[slot] = Number.isFinite(strength) ? Math.min(1, Math.max(0, strength)) : 0;
        this.count++;
        return true;
    }
}
