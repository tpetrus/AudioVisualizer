import {
    BASS_PRESENCE_EXPONENT,
    BASS_PRESENCE_LOW_BAND_COUNT,
    BASS_PRESENCE_FULL,
    BASS_PRESENCE_LOW_TAU_S,
    BASS_PRESENCE_MAX_STEP_S,
    BASS_PRESENCE_REFERENCE_FLOOR,
    BASS_PRESENCE_REFERENCE_TAU_S,
    BASS_PRESENCE_SILENCE_POWER,
    BASS_PRESENCE_UPPER_FLOOR,
    BASS_PRESENCE_UPPER_TAU_S,
} from './bassConfig';

// The frames' band energies are means of log(1 + g * magnitude), which squeeze level differences: a 6 dB louder band
// reads only a little higher. The share of the bass has to compare levels, so each energy goes back to a linear-ish
// magnitude (expm1, which is g times the magnitude where the log is the mean of a steady one) and is squared into a power.
// An energy above MAX_ENERGY is clamped: expm1 of 355 or more squares to Infinity, which would make the followers NaN for
// good.
const MAX_ENERGY = 50;
const power = (energy: number): number => {
    if (!(energy > 0) || !Number.isFinite(energy)) return 0;
    const magnitude = Math.expm1(Math.min(energy, MAX_ENERGY));
    return magnitude * magnitude;
};

// The weight a consumer gives its signal for a presence: 0 at no presence, rising linearly to 1 at BASS_PRESENCE_FULL. A
// value that is not a number weighs 0, so a bad value can only silence a reaction, never fire one.
export function presenceWeight(presence: number): number {
    if (!(presence > 0)) return 0;
    return presence >= BASS_PRESENCE_FULL ? 1 : presence / BASS_PRESENCE_FULL;
}

// How much of the music the bass is (0..1), from the loudest low band and the loudest upper band of each frame (their
// energies as the hub's frames carry them). Strength is the low end's fast follower over a partial power of the upper
// bands' slow loudness; the presence is that strength over its own decaying peak (a long-term reference), so it reads 1
// at the bass's usual share and falls when the low end is quiet beside what plays above it. A gain on the whole signal
// moves the strength by gain^(2 (1 - p)) and the reference with it; a gain on the upper bands alone moves it by
// gain^(-2 p), which the small exponent keeps mild.
//
// Pure and allocation-free: all state is numbers. The first audible frame after construction or `reset` seeds the
// followers, so a restart in the middle of a loud passage does not read as a jump.
export class BassPresence {
    // The last step's result, 0..1.
    public value = 0;
    private low = 0;
    private upper = 0;
    private reference = 0;
    private primed = false;

    public reset(): void {
        this.value = 0;
        this.low = 0;
        this.upper = 0;
        this.reference = 0;
        this.primed = false;
    }

    // `lowEnergy` and `upperEnergy` are the loudest low band and the loudest upper band in the frames' energy units;
    // `dtSeconds` is the time since the previous frame (clamped to 0..BASS_PRESENCE_MAX_STEP_S).
    public step(lowEnergy: number, upperEnergy: number, dtSeconds: number): number {
        const lowPower = power(lowEnergy);
        const upperPower = power(upperEnergy);
        const dt = dtSeconds > 0 ? Math.min(dtSeconds, BASS_PRESENCE_MAX_STEP_S) : 0;
        if (!this.primed) {
            if (lowPower < BASS_PRESENCE_SILENCE_POWER && upperPower < BASS_PRESENCE_SILENCE_POWER) {
                this.value = 0;
                return 0;
            }
            this.primed = true;
            this.low = lowPower;
            this.upper = upperPower;
            this.reference = 0;
        } else {
            this.low += (lowPower - this.low) * (1 - Math.exp(-dt / BASS_PRESENCE_LOW_TAU_S));
            this.upper += (upperPower - this.upper) * (1 - Math.exp(-dt / BASS_PRESENCE_UPPER_TAU_S));
        }
        const strength = this.low / Math.pow(this.upper + BASS_PRESENCE_UPPER_FLOOR, BASS_PRESENCE_EXPONENT);
        this.reference = Math.max(
            BASS_PRESENCE_REFERENCE_FLOOR,
            strength,
            this.reference * Math.exp(-dt / BASS_PRESENCE_REFERENCE_TAU_S),
        );
        // A low end under the silence power is no bass at all, whatever the reference says.
        const value = this.low < BASS_PRESENCE_SILENCE_POWER ? 0 : Math.min(1, strength / this.reference);
        this.value = Number.isFinite(value) ? value : 0;
        return this.value;
    }
}

const finiteOrZero = (value: number): number => (Number.isFinite(value) ? value : 0);

// BassPresence stepped from a frame's band energies: the loudest of the first BASS_PRESENCE_LOW_BAND_COUNT bands against
// the loudest of the rest, with the time step taken from the frame times. The hub and the BassTracker share it, so the
// two read one presence from the same frames.
export class BandPresence {
    public readonly presence = new BassPresence();
    // The step, in seconds, the last `step` integrated (0 for the first frame or one that is not newer).
    public lastDt = 0;
    private lastTime = -Infinity;

    public reset(): void {
        this.presence.reset();
        this.lastTime = -Infinity;
        this.lastDt = 0;
    }

    public step(energy: ArrayLike<number>, offset: number, bandCount: number, time: number): number {
        let low = 0;
        let upper = 0;
        for (let b = 0; b < bandCount; b++) {
            const value = finiteOrZero(energy[offset + b]);
            if (b < BASS_PRESENCE_LOW_BAND_COUNT) {
                if (value > low) low = value;
            } else if (value > upper) {
                upper = value;
            }
        }
        const dt = time - this.lastTime;
        if (time > this.lastTime) this.lastTime = time;
        this.lastDt = dt > 0 && dt < Infinity ? dt : 0;
        return this.presence.step(low, upper, this.lastDt);
    }
}
