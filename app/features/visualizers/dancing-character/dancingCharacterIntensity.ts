import {
    createOnsetRate,
    createSectionEnergyTracker,
    SECTION_PHASE,
    sectionEnergyConfig,
    type SectionEnergyInput,
    type SectionPhase,
} from '~/features/rhythm/sectionEnergy';
import type { SectionLevels } from '~/features/visualizers/shared/sectionLevels';
import {
    DROP_ARMED_SECONDS,
    DROP_BACK_PRESENCE,
    DROP_BUILD_CUT_SECONDS,
    DROP_BUILD_MIN,
    DROP_CONFIRM_SECONDS,
    DROP_CUE_SECONDS,
    DROP_CUT_SECONDS,
    DROP_CUT_PRESENCE,
    DROP_CUT_TOLERANCE_SECONDS,
    DROP_INTRO_SECONDS,
    DROP_LOCKOUT_SECONDS,
    DROP_MIN_GAP_SECONDS,
    INTENSITY_BUILD_FALL_SECONDS,
    INTENSITY_BUILD_RAMP_SECONDS,
    INTENSITY_FALL_SECONDS,
    INTENSITY_PEAK_LIFT,
    INTENSITY_RISE_SECONDS,
    INTENSITY_SILENCE_SECONDS,
} from './dancingCharacterConfig';

// Contract C1 of docs/plans/dancing-character-intensity: how intense the music is and when a drop lands.

export interface IntensityInput {
    // The absolute levels of the section energy tracker's own analyser, or undefined while there is none.
    levels: Readonly<SectionLevels> | undefined;
    // From the BassFrame at the render time: the bass's share of the music, and 1 on the frame a new kick is reached.
    presence: number;
    kickOnset: number;
    // `rhythm.state.bandOnsets` and `rhythm.state.songChangeCount`.
    bandOnsets: ArrayLike<number>;
    songChangeCount: number;
}

// What the choreography reads.
export interface IntensityReading {
    // 0..1, easing: how intense the music is against its own recent range.
    readonly level: number;
    readonly phase: SectionPhase;
    // 0..1: how far a build-up has come.
    readonly build: number;
    // Counts drops, and only ever grows; the seconds since the last one, Infinity before the first, after a reset and
    // once the music has gone silent.
    readonly dropCount: number;
    readonly dropAge: number;
}

export interface IntensitySignal extends IntensityReading {
    // Mutates the reading in place; allocates nothing.
    step(input: Readonly<IntensityInput>, dtSeconds: number): void;
    // A new source, or none: everything but the drop count is forgotten.
    reset(): void;
}

function clamp01(value: number): number {
    return value > 0 ? Math.min(1, value) : 0;
}

// The energy below which the section tracker hears silence, from the same weights it uses.
function energyOf(levels: Readonly<SectionLevels>): number {
    const { bassWeight, midWeight, highWeight } = sectionEnergyConfig;
    const sum = bassWeight * levels.bass + midWeight * levels.mid + highWeight * levels.high;
    return sum / (bassWeight + midWeight + highWeight);
}

class IntensitySignalImpl implements IntensitySignal {
    level = 0;
    build = 0;
    dropCount = 0;
    dropAge = Infinity;

    private readonly tracker = createSectionEnergyTracker();
    private readonly onsetRate = createOnsetRate();
    private readonly sectionInput: SectionEnergyInput = {
        bassLevel: 0,
        mid: 0,
        high: 0,
        bassPresent: 0,
        onsetRate: 0,
        songChangeCount: 0,
        drop: false,
    };
    // Seconds of sound since the source was chosen, and seconds of silence now.
    private heard = 0;
    private silent = 0;
    // How long the bass has been cut, and how long it has been back since. A long enough cut arms the detector.
    private cut = 0;
    private back = 0;
    // Whether this source has had a kick with bass yet.
    private metBass = false;
    // Seconds left for the bass to confirm a kick, and seconds since the last drop.
    private confirm = 0;
    private sinceDrop = Infinity;

    get phase(): SectionPhase {
        return this.tracker.state.phase;
    }

    reset(): void {
        this.tracker.reset();
        this.onsetRate.reset();
        this.build = 0;
        this.dropAge = Infinity;
        this.heard = 0;
        this.silent = 0;
        this.disarm();
        this.metBass = false;
        this.sinceDrop = Infinity;
        // The level is left to ease to rest, so nothing it drives jumps when a source goes away.
    }

    step(input: Readonly<IntensityInput>, dtSeconds: number): void {
        const dt = dtSeconds > 0 ? Math.min(dtSeconds, sectionEnergyConfig.maxDt) : 0;
        const { levels } = input;
        const presence = clamp01(input.presence);
        const kick = input.kickOnset > 0;
        this.dropAge += dt;
        this.sinceDrop += dt;

        const loud = presence > 0 || (levels !== undefined && energyOf(levels) >= sectionEnergyConfig.noiseFloor);
        if (loud) {
            this.heard += dt;
            this.silent = 0;
        } else {
            this.silent += dt;
            // Nothing is left to celebrate once the music has stopped.
            if (this.silent >= INTENSITY_SILENCE_SECONDS) this.dropAge = Infinity;
        }

        if (this.dropped(presence, kick, dt)) {
            this.dropCount++;
            this.dropAge = 0;
            this.sinceDrop = 0;
            this.build = 0;
        }

        let target = 0;
        if (levels) {
            const section = this.sectionInput;
            section.bassLevel = levels.bass;
            section.mid = levels.mid;
            section.high = levels.high;
            section.bassPresent = presence;
            section.onsetRate = this.onsetRate.step(input.bandOnsets, dt);
            section.songChangeCount = input.songChangeCount;
            // The tracker alone reaches peak seconds after a drop, because its level is smoothed. The cue is held for a
            // moment because the analyser's own smoothing delays the energy the tracker wants to see with it.
            section.drop = this.dropAge < DROP_CUE_SECONDS && this.phase !== SECTION_PHASE.peak;
            this.tracker.step(section, dt);
            target = clamp01(this.tracker.state.level + (this.phase === SECTION_PHASE.peak ? INTENSITY_PEAK_LIFT : 0));
        } else {
            this.tracker.reset();
            this.onsetRate.reset();
        }

        const change = target - this.level;
        this.level = clamp01(
            this.level + Math.max(-dt / INTENSITY_FALL_SECONDS, Math.min(dt / INTENSITY_RISE_SECONDS, change)),
        );
        const building = this.phase === SECTION_PHASE.buildUp;
        this.build = clamp01(
            this.build + (building ? dt / INTENSITY_BUILD_RAMP_SECONDS : -dt / INTENSITY_BUILD_FALL_SECONDS),
        );
    }

    // A drop is the kick and the bass coming back together after the bass was cut for a while. It reads the kick events
    // and the presence, which are timed to the audio, and not the spectrum, whose smoothing would answer late. Kicks that
    // merely pause leave the bass present, so they never arm it.
    private dropped(presence: number, kick: boolean, dt: number): boolean {
        let needed = this.build >= DROP_BUILD_MIN ? DROP_BUILD_CUT_SECONDS : DROP_CUT_SECONDS;
        if (!this.metBass) needed = DROP_INTRO_SECONDS;
        const armed = this.cut >= needed;
        if (presence < DROP_CUT_PRESENCE) {
            this.cut += dt;
            this.back = 0;
        } else if (presence >= DROP_BACK_PRESENCE) {
            this.back += dt;
        }
        if (kick) this.confirm = DROP_CONFIRM_SECONDS;
        else this.confirm = Math.max(0, this.confirm - dt);

        if (this.confirm > 0 && presence >= DROP_BACK_PRESENCE) {
            // The kick and the bass are both here, so this cut is over whether or not it counted.
            this.disarm();
            this.metBass = true;
            return armed && this.heard >= DROP_LOCKOUT_SECONDS && this.sinceDrop >= DROP_MIN_GAP_SECONDS;
        }
        // The bass alone: a short wobble ends a cut that is still too short, while a long cut waits for its kick.
        if (this.back > (armed ? DROP_ARMED_SECONDS : DROP_CUT_TOLERANCE_SECONDS)) this.disarm();
        return false;
    }

    private disarm(): void {
        this.cut = 0;
        this.back = 0;
        this.confirm = 0;
    }
}

export function createIntensitySignal(): IntensitySignal {
    return new IntensitySignalImpl();
}
