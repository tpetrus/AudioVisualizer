import { auroraTunnelConfig } from './auroraTunnelConfig';

// The warp's shape over a formation transition (contract C8), from the fade's progress 0..1: 0 at both ends and
// smooth, so the jump starts and lands with the shape and never steps. The progress is bent (p^warpSkew) so the peak
// comes a little before the middle of the fade: the streaks surge as the old shape dissolves and then calm while the
// new one settles, which reads as jumping to it. Anything outside 0..1 or not finite is 0.
export function tunnelWarpEnvelope(progress: number): number {
    if (!(progress > 0 && progress < 1)) return 0;
    const s = Math.sin(Math.PI * progress ** auroraTunnelConfig.warpSkew);
    return s * s;
}

// Steps the warp each frame from the cloud's fade (contract C8). `level` (0..1) is what the tunnel shows: the envelope
// while a fade runs and the warp is allowed, otherwise it eases to 0 over warpReleaseSeconds, so a fade that is cut off
// (a restart bakes the picture) or a warp switched off mid-jump never snaps. `phase` is the extra drift the warp adds,
// wrapped to 0..1: the tunnel's speeds are whole numbers per drift cycle, so any phase shift keeps the lattice seamless.
export class TunnelWarp {
    level = 0;
    phase = 0;

    step(transitioning: boolean, progress: number, dt: number, allowed: boolean): void {
        const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
        if (transitioning && allowed) {
            this.level = tunnelWarpEnvelope(progress);
        } else {
            this.level = Math.max(0, this.level - step / auroraTunnelConfig.warpReleaseSeconds);
        }
        const advanced = this.phase + auroraTunnelConfig.warpBoost * this.level * step;
        this.phase = advanced - Math.floor(advanced);
    }
}
