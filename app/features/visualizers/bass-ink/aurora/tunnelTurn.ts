import { AURORA_DRIFT_MAX } from '../../shared/auroraDriftConfig';
import { hash01 } from '~/features/visualizers/shared/reactions/hash01';
import { auroraTunnelConfig as config } from './auroraTunnelConfig';

const TAU = Math.PI * 2;

function smoothstep(edge0: number, edge1: number, x: number): number {
    const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
}

// Intermittent turns of the hyperspeed tunnel (contract C9). Every so often, while the tunnel moves fast, the flight
// banks into a gentle turn: the cone rolls around its axis and its near end swings a few degrees across the camera,
// pivoting about the far end behind the ink, so the streaks sweep in from the screen edges like steering. The scene
// applies `pitch`, `yaw` and `roll` (radians) with turnTunnel (auroraTunnelPose.ts) after poseTunnel.
//
// Speed is read from the drift the tunnel shows (the mapper's plus the warp's), so a loud passage or a warp both count
// as fast. `fastness` (0..1) follows it smoothly and scales every turn, and the wait for the next turn only runs while
// fast, so a quiet passage never turns and a turn that starts as the music calms fades with it. Each turn's wait,
// length, direction and size come from a seeded hash, so a run is repeatable. All three outputs are continuous: the
// turn's shape is 0 at both ends and the fastness is smoothed, so nothing steps. The roll a turn leaves stays (the lane
// lattice is the same all the way around, so any angle looks right) and the bend returns to 0.
export class TunnelTurn {
    roll = 0;
    yaw = 0;
    pitch = 0;
    fastness = 0;

    private lastDrift = Number.NaN;
    private turns = 0;
    private wait: number;
    // Seconds into the current turn, or -1 between turns.
    private elapsed = -1;
    private length = 1;
    private direction = 1;
    private heading = 0;
    private size = 1;

    constructor(private readonly seed: number) {
        this.wait = this.nextWait();
    }

    // `drift` is the tunnel's shown drift phase (0..1, wrapping). `allowed` is false under reduced motion or with the
    // aurora off: the fastness then falls to 0, which eases any bend out and stops the roll where it is.
    step(dt: number, drift: number, allowed: boolean): void {
        if (!(dt > 0) || !Number.isFinite(dt)) return;
        let speed = 0;
        if (Number.isFinite(drift)) {
            if (Number.isFinite(this.lastDrift)) {
                // The drift wraps 1 to 0, so the shorter way around is the step it took.
                const delta = drift - this.lastDrift;
                speed = Math.abs(delta - Math.round(delta)) / dt;
            }
            this.lastDrift = drift;
        }
        const target = allowed ? smoothstep(config.turnFastFloor, config.turnFastFull, speed / AURORA_DRIFT_MAX) : 0;
        this.fastness += (target - this.fastness) * (1 - Math.exp(-dt / config.turnFastSeconds));

        if (this.elapsed < 0) {
            this.wait -= dt * this.fastness;
            if (this.wait <= 0) this.startTurn();
        } else {
            this.elapsed += dt;
            if (this.elapsed >= this.length) {
                this.elapsed = -1;
                this.wait = this.nextWait();
            }
        }

        const shape = this.elapsed < 0 ? 0 : Math.sin((Math.PI * this.elapsed) / this.length) ** 2;
        const amount = shape * this.fastness * this.size;
        // Banking: the roll turns with the swing, as a craft leans into its turn.
        const rolled = this.roll + this.direction * config.turnRollRate * amount * dt;
        this.roll = rolled - TAU * Math.floor(rolled / TAU);
        const bend = config.turnBend * amount;
        this.yaw = this.direction * Math.cos(this.heading) * bend;
        this.pitch = Math.sin(this.heading) * bend;
    }

    private startTurn(): void {
        const i = this.turns++;
        this.elapsed = 0;
        this.length = config.turnLengthMin + (config.turnLengthMax - config.turnLengthMin) * hash01(i, this.seed, 71);
        this.direction = hash01(i, this.seed, 72) < 0.5 ? -1 : 1;
        // Mostly sideways, a little up or down: a level turn reads as steering, a steep one as tumbling.
        this.heading = (hash01(i, this.seed, 73) - 0.5) * 2 * config.turnMaxHeading;
        this.size = config.turnSizeMin + (1 - config.turnSizeMin) * hash01(i, this.seed, 74);
    }

    private nextWait(): number {
        return config.turnWaitMin + (config.turnWaitMax - config.turnWaitMin) * hash01(this.turns, this.seed, 70);
    }
}
