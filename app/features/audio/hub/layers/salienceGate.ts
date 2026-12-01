import { SALIENCE_GATE_MAX_DT, SALIENCE_GATE_REST, type SalienceGateConfig } from './layerConfig';

// An adaptive gate that turns a 0..1 input into an event signal: 0 while the input is about what it has been, rising
// fast when it stands out above its own recent history and falling slowly after. It keeps a running mean and mean
// absolute deviation, so the same level that was loud a moment ago is ordinary a few seconds later.
//
// Pure and allocation-free: all state is numbers. The first step after construction or `reset` only learns the input
// and outputs 0, so a restart in the middle of a loud passage does not flash.
export class SalienceGate {
    // The output of the last step, 0..1.
    public value = 0;
    private mean = 0;
    private deviation = 0;
    private primed = false;
    private readonly config: SalienceGateConfig;

    constructor(config: SalienceGateConfig) {
        this.config = config;
    }

    public reset(): void {
        this.value = 0;
        this.mean = 0;
        this.deviation = 0;
        this.primed = false;
    }

    // `dt` is clamped to a finite 0..SALIENCE_GATE_MAX_DT so a stall or a bad value cannot jump the state.
    public step(input: number, dt: number): number {
        const config = this.config;
        const x = Number.isFinite(input) && input > 0 ? input : 0;
        const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, SALIENCE_GATE_MAX_DT) : 0;
        if (!this.primed) {
            this.primed = true;
            this.mean = x;
            this.deviation = 0;
            this.value = 0;
            return 0;
        }

        // The threshold uses the history from before this input, so the event itself does not raise its own bar.
        const threshold = this.mean + config.k * this.deviation + config.floor;
        const target = x > threshold ? Math.min(1, (x - threshold) / config.span) : 0;
        if (target > this.value) {
            this.value += (target - this.value) * (1 - Math.exp(-step / config.attackTau));
        } else {
            this.value *= Math.exp(-step / config.releaseTau);
        }
        if (this.value < SALIENCE_GATE_REST) {
            this.value = 0;
        }

        this.deviation += (Math.abs(x - this.mean) - this.deviation) * (1 - Math.exp(-step / config.deviationTau));
        this.mean += (x - this.mean) * (1 - Math.exp(-step / config.meanTau));
        return this.value;
    }
}
