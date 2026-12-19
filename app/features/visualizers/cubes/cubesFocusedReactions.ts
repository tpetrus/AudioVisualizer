import type { BassBump } from '~/features/audio/hub/bassBump';
import {
    createOnsetRate,
    createSectionEnergyTracker,
    type SectionEnergyInput,
    type SectionPhase,
} from '~/features/rhythm/sectionEnergy';
import { createSwellBump, swellFromBump, type BassSwell } from '~/features/visualizers/shared/reactions/bassSwell';
import { createCorePulse } from '~/features/visualizers/shared/reactions/corePulse';
import { EnergyTracker } from '~/features/visualizers/shared/reactions/energyEnvelope';
import { glidePhaseScale, phaseScaleFor } from '~/features/visualizers/shared/reactions/phaseScale';
import { reactionConfig } from '~/features/visualizers/shared/reactions/reactionConfig';
import type { ReactionRhythm } from '~/features/visualizers/shared/reactions/reactionTypes';
import { SetDirector } from '~/features/visualizers/shared/reactions/setDirector';
import { COLUMNS_PATTERN, PatternBlend } from './patternBlend';

// The focused cubes' reactions: the same steps focused bass-ink runs (the bass swell, the gated high-band pulse scaled by
// the section phase, the set director's builds, drops and song changes), composed into one frame the grid draws. The
// input has no beat, bar or tempo field on purpose: in a DJ set what the tracker learned can hold on to the wrong part of
// the music, so nothing here may follow it.

// One slow breath, as bass-ink's free breathing.
const BREATH_SECONDS = 4;
// How long the grid takes to go back to columns when Focused goes off, or starts over, while another pattern shows.
const RELEASE_SECONDS = 0.6;
// The longest step a frame may take, so a stalled tab does not jump the envelopes or a blend.
const MAX_STEP_SECONDS = 0.1;

export interface CubesReactionInput {
    // The bass source's gate-input bass and the bass's share of the music.
    gateInput: number;
    presence: number;
    // Absolute levels 0..1 of the spectrum read with REACTION_ANALYSER.
    bassLevel: number;
    mids: number;
    highs: number;
    // The tracker's state, narrowed to what it hears now (onsets, novelty, chroma, song changes).
    rhythm: ReactionRhythm;
    hasSource: boolean;
    reducedMotion: boolean;
}

// What the grid draws, one object written in place. Every value is finite and inside its range.
export interface CubesReactionFrame {
    // The bass swell, 0..1: exactly 0 with no bass present.
    swell: number;
    // The high-band pulse, 0..1, already scaled by the section phase.
    centerPulse: number;
    // The free breath, 0..1, 0 at the start.
    breath: number;
    // How far a build has tightened, 0..1.
    tension: number;
    // How much each grid pattern shows; they sum to 1.
    patternWeights: Float32Array;
    phase: SectionPhase;
}

// A level 0..1; anything that is not finite reads as 0, so one bad frame cannot stay in an envelope.
function clamp01(value: number): number {
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

function stepSeconds(seconds: number): number {
    return Number.isFinite(seconds) ? Math.min(MAX_STEP_SECONDS, Math.max(0, seconds)) : 0;
}

export class CubesFocusedReactions {
    readonly frame: CubesReactionFrame;
    private readonly patterns = new PatternBlend();
    private readonly presence = { presence: 0 };
    private readonly energy = new EnergyTracker();
    private readonly section = createSectionEnergyTracker();
    private readonly onsetRate = createOnsetRate();
    private readonly pulse = createCorePulse();
    private readonly swellOut: BassSwell = { swell: 0, glow: 0, raw: 0 };
    private readonly sectionInput: SectionEnergyInput = {
        bassLevel: 0,
        mid: 0,
        high: 0,
        bassPresent: 0,
        onsetRate: 0,
        songChangeCount: 0,
        drop: false,
    };
    private swellBump: BassBump;
    private director = new SetDirector();
    private seenTransitions = 0;
    private phaseScale = 1;
    private breathPhase = 0;
    // Seconds since the start, summed from clamped steps: the director's clock.
    private now = 0;

    constructor() {
        this.swellBump = createSwellBump(this.presence);
        this.frame = {
            swell: 0,
            centerPulse: 0,
            breath: 0,
            tension: 0,
            patternWeights: this.patterns.weights,
            phase: 0,
        };
    }

    // The index of the pattern that shows most, for telemetry.
    get leadingPattern(): number {
        return this.patterns.leading;
    }

    step(input: Readonly<CubesReactionInput>, seconds: number): CubesReactionFrame {
        const dt = stepSeconds(seconds);
        this.now += dt;
        const { hasSource, rhythm } = input;
        const { frame, sectionInput, swellOut } = this;
        const bassLevel = hasSource ? clamp01(input.bassLevel) : 0;
        const highs = hasSource ? clamp01(input.highs) : 0;
        const presence = hasSource ? clamp01(input.presence) : 0;

        this.energy.update(bassLevel, dt);

        // Only the shaped swell is used here, so the gate's own bump (glow and raw) is not stepped.
        this.presence.presence = presence;
        const bump = hasSource ? this.swellBump.step(Number.isFinite(input.gateInput) ? input.gateInput : 0, dt) : 0;
        swellFromBump(0, bump, presence, swellOut);
        frame.swell = swellOut.swell;

        if (hasSource) {
            sectionInput.bassLevel = bassLevel;
            sectionInput.mid = clamp01(input.mids);
            sectionInput.high = highs;
            sectionInput.bassPresent = presence;
            sectionInput.onsetRate = this.onsetRate.step(rhythm.bandOnsets, dt);
            sectionInput.songChangeCount = rhythm.songChangeCount;
            sectionInput.drop = this.director.cue.phase === 'drop';
            this.section.step(sectionInput, dt);
        }
        frame.phase = this.section.state.phase;
        this.phaseScale = glidePhaseScale(
            this.phaseScale,
            phaseScaleFor(frame.phase, reactionConfig.sectionPhase.enabled),
            dt,
        );

        // A bass swell of 0, as focused bass-ink passes: the mound already shows the bass, so the pulse is the highs'.
        const pulse = this.pulse.step(
            dt,
            hasSource ? rhythm.bandOnsets[2] : 0,
            highs,
            hasSource ? this.energy.fast : 0,
            0,
            input.reducedMotion,
        );
        frame.centerPulse = clamp01(pulse * this.phaseScale);

        const cue = this.director.update(rhythm, this.energy, this.now);
        frame.tension = clamp01(cue.tension);
        if (cue.transitionCount !== this.seenTransitions) {
            this.seenTransitions = cue.transitionCount;
            this.patterns.to(cue.nextFormationIndex, cue.transitionSeconds);
        }
        this.patterns.step(dt);

        // Under reduced motion the breath holds where it is.
        if (!input.reducedMotion) this.breathPhase = (this.breathPhase + dt / BREATH_SECONDS) % 1;
        frame.breath = 0.5 - 0.5 * Math.cos(2 * Math.PI * this.breathPhase);
        return frame;
    }

    // A lost or different source is other music: forgets the swell, the loudness, the section and the pulse. The director
    // and the pattern stay, so the grid does not change shape because a tab was picked again.
    resetSource(): void {
        this.swellBump = createSwellBump(this.presence);
        this.energy.reset();
        this.section.reset();
        this.onsetRate.reset();
        this.pulse.reset();
    }

    // Focused came on: everything starts cold, the director's warm-up included, and the grid heads for columns from
    // whatever it still shows.
    restart(): void {
        this.resetSource();
        this.director = new SetDirector();
        this.seenTransitions = 0;
        this.phaseScale = 1;
        this.breathPhase = 0;
        this.now = 0;
        this.headToColumns();
    }

    // Focused is off: eases the pattern back to columns. Returns the weights to draw with, or undefined once only the
    // columns show, which is the plain grid.
    release(seconds: number): Float32Array | undefined {
        this.headToColumns();
        this.patterns.step(stepSeconds(seconds));
        return this.patterns.settled ? undefined : this.patterns.weights;
    }

    private headToColumns(): void {
        if (!this.patterns.headsTo(COLUMNS_PATTERN)) this.patterns.to(COLUMNS_PATTERN, RELEASE_SECONDS);
    }
}
