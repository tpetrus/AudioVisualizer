import {
    BASS_ENV_BETWEEN_RELEASE_S,
    BASS_ENV_KICK_HOLD_S,
    BASS_ENV_NOTE_RISE,
    BASS_ENV_SUSTAIN_S,
    BASS_ENV_SUSTAIN_SHARE,
} from './bassConfig';

export interface KickHoldOptions {
    // Seconds after a kick during which the bass level may not rise above what played between kicks (0 turns it off).
    envKickHoldS?: number;
    // The release (seconds) of the level heard between kicks, which is the cap while a kick rings.
    envBetweenReleaseS?: number;
    // After the hold's level has fallen, a rise of this much over its lowest is a new bass note and ends the hold.
    envNoteRise?: number;
    // Past its peak, a level that stays at envSustainShare of the peak or more for this long is a held note and ends it.
    envSustainS?: number;
    envSustainShare?: number;
}

// Keeps a kick's ringing out of the bass level. A kick's low tail (an 808-style kick rings for 0.3 s or more) lasts longer
// than the harmonic split's median looks back, so it passes as harmonic, late, and with no bassline under it the level
// would rise with every kick. After each kick the level is capped at what was heard between kicks, until the level shows
// that a note is there: it rises again after falling, or it holds near its peak instead of falling, or the hold runs out.
// A ringing kick only falls. The cost is a later rise for a bass note that starts with a kick, by about its peak plus
// envSustainS. Allocation-free; all state is numbers.
// Durations here are sums of frame steps, so they are compared with this slack: ten steps of 0.01 s must make 0.1 s whatever
// the rounding of each step (which depends on how large the frame times are).
const SLACK_S = 1e-6;

export class KickHold {
    private readonly hold: number;
    private readonly release: number;
    private readonly noteRise: number;
    private readonly sustainS: number;
    private readonly sustainShare: number;
    private left = 0;
    private between = 0;
    private peak = 0;
    private low = 0;
    private falling = false;
    private sustained = 0;

    public constructor(options: KickHoldOptions = {}) {
        this.hold = options.envKickHoldS ?? BASS_ENV_KICK_HOLD_S;
        this.release = options.envBetweenReleaseS ?? BASS_ENV_BETWEEN_RELEASE_S;
        this.noteRise = options.envNoteRise ?? BASS_ENV_NOTE_RISE;
        this.sustainS = options.envSustainS ?? BASS_ENV_SUSTAIN_S;
        this.sustainShare = options.envSustainShare ?? BASS_ENV_SUSTAIN_SHARE;
    }

    public reset(): void {
        this.left = 0;
        this.between = 0;
        this.peak = 0;
        this.low = 0;
        this.falling = false;
        this.sustained = 0;
    }

    // One frame `dt` seconds after the last: `kicked` when this frame reports a kick, `level` the harmonic level (its shape
    // tells a note from a ringing kick) and `env` the bass level to cap. Returns the capped bass level.
    public step(dt: number, kicked: boolean, level: number, env: number): number {
        this.between *= Math.exp(-dt / this.release);
        if (kicked) {
            this.left = this.hold;
            this.peak = level;
            this.low = level;
            this.falling = false;
            this.sustained = 0;
        }
        if (this.left > SLACK_S) {
            this.left -= dt;
            if (level > this.peak) {
                // Still rising: the ringing reaches the harmonic level late.
                this.peak = level;
                this.sustained = 0;
                this.falling = false;
            } else if (!this.falling && level >= this.sustainShare * this.peak) {
                this.sustained += dt;
                if (this.sustained >= this.sustainS - SLACK_S) this.left = 0;
            } else {
                if (!this.falling || level < this.low) this.low = level;
                this.falling = true;
                if (level > this.low + this.noteRise) this.left = 0;
            }
        }
        if (this.left > SLACK_S) return env > this.between ? this.between : env;
        if (env > this.between) this.between = env;
        return env;
    }
}
