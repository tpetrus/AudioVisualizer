// The filters of the bass stage lab: biquads, the decimating low-band front end and envelope followers. Per-sample,
// allocation-free after construction, and the same at any sample rate. Dev only.

// RBJ biquad, direct form II transposed.
export class Biquad {
    private b0 = 1;
    private b1 = 0;
    private b2 = 0;
    private a1 = 0;
    private a2 = 0;
    private z1 = 0;
    private z2 = 0;

    public setLowPass(hz: number, sampleRate: number, q: number): this {
        const w0 = (2 * Math.PI * Math.min(hz, sampleRate * 0.49)) / sampleRate;
        const alpha = Math.sin(w0) / (2 * q);
        const cos = Math.cos(w0);
        const a0 = 1 + alpha;
        this.b0 = (1 - cos) / 2 / a0;
        this.b1 = (1 - cos) / a0;
        this.b2 = this.b0;
        this.a1 = (-2 * cos) / a0;
        this.a2 = (1 - alpha) / a0;
        return this;
    }

    public reset(): void {
        this.z1 = 0;
        this.z2 = 0;
    }

    public process(x: number): number {
        const y = this.b0 * x + this.z1;
        this.z1 = this.b1 * x - this.a1 * y + this.z2;
        this.z2 = this.b2 * x - this.a2 * y;
        return y;
    }
}

// Linkwitz-Riley 4 low pass: two Butterworth biquads (Q 0.7071) in a row.
export class LowPass4 {
    private readonly first = new Biquad();
    private readonly second = new Biquad();

    public constructor(hz: number, sampleRate: number) {
        this.first.setLowPass(hz, sampleRate, Math.SQRT1_2);
        this.second.setLowPass(hz, sampleRate, Math.SQRT1_2);
    }

    public reset(): void {
        this.first.reset();
        this.second.reset();
    }

    public process(x: number): number {
        return this.second.process(this.first.process(x));
    }
}

// Group delay at DC of one RBJ low pass at Q 1/sqrt(2) (a 2nd-order Butterworth): sqrt(2) / (2 pi hz) seconds. Below the
// corner, which is where kick and bass energy sits, it is flat to within a few percent.
export function butterworth2DelayS(hz: number): number {
    return Math.SQRT2 / (2 * Math.PI * hz);
}

// The same for LowPass4 (two of them in a row, so twice the delay).
export function lowPass4DelayS(hz: number): number {
    return 2 * butterworth2DelayS(hz);
}

// The low band at a low rate: a 4th-order low pass at `bandHz` over the full-rate audio, then every `factor`-th sample.
// The count of a hop varies by one when the hop is not a multiple of the factor; the phase carries over between calls.
export class LowBandFront {
    public readonly factor: number;
    public readonly lowRate: number;
    private readonly filter: LowPass4;
    private phase = 0;

    public constructor(
        public readonly sampleRate: number,
        bandHz: number,
        targetRate: number,
    ) {
        this.factor = Math.max(1, Math.round(sampleRate / targetRate));
        this.lowRate = sampleRate / this.factor;
        this.filter = new LowPass4(bandHz, sampleRate);
    }

    public reset(): void {
        this.filter.reset();
        this.phase = 0;
    }

    // Returns how many low-rate samples were written to `out` (which must hold ceil(count / factor) of them).
    public process(input: Float32Array, start: number, count: number, out: Float32Array): number {
        let written = 0;
        const end = start + count;
        for (let i = start; i < end; i++) {
            const y = this.filter.process(input[i]);
            if (this.phase === 0) out[written++] = y;
            if (++this.phase === this.factor) this.phase = 0;
        }
        return written;
    }
}

// A follower with separate attack and release time constants; `rate` is the sample rate of the values it is fed.
export class Follower {
    public value = 0;
    private readonly attack: number;
    private readonly release: number;

    public constructor(attackS: number, releaseS: number, rate: number) {
        this.attack = 1 - Math.exp(-1 / (Math.max(attackS, 1e-6) * rate));
        this.release = 1 - Math.exp(-1 / (Math.max(releaseS, 1e-6) * rate));
    }

    public reset(): void {
        this.value = 0;
    }

    public step(x: number): number {
        this.value += (x - this.value) * (x > this.value ? this.attack : this.release);
        return this.value;
    }
}

// A running peak that decays with a time constant; the denominator the lab's envelopes are scaled by.
export class PeakFollower {
    public value = 0;
    private readonly decay: number;

    public constructor(tauS: number, rate: number) {
        this.decay = Math.exp(-1 / (tauS * rate));
    }

    public reset(): void {
        this.value = 0;
    }

    public step(x: number): number {
        this.value = Math.max(x, this.value * this.decay);
        return this.value;
    }
}

// The onset rule the envelope stages share: fires when the fast envelope passes `ratio` times the slow one and `floor`
// times the running peak, after a refractory time, and rearms when the fast envelope falls back near the slow one.
export class RiseDetector {
    private armed = true;
    private lastFire = -Infinity;

    public constructor(
        private readonly ratio: number,
        private readonly floor: number,
        private readonly refractoryS: number,
    ) {}

    public reset(): void {
        this.armed = true;
        this.lastFire = -Infinity;
    }

    public step(fast: number, slow: number, peak: number, time: number): boolean {
        if (!this.armed && fast < slow * 1.1) this.armed = true;
        if (
            this.armed &&
            fast > this.ratio * slow &&
            fast > this.floor * peak &&
            time - this.lastFire >= this.refractoryS
        ) {
            this.armed = false;
            this.lastFire = time;
            return true;
        }
        return false;
    }
}
