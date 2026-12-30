import type { AudioHubLayersReader } from '~/features/audio/hub/layers/types';
import { createBassFrame, type BassSourceReader } from '~/features/audio/hub/bassTypes';
import type { AudioHubReader } from '~/features/audio/hub/types';
import { createBassGateState, stepBassGate } from '~/features/rhythm/bassGate';
import type { RhythmTracker } from '~/features/rhythm/rhythmTracker';
import { createOnsetRate, createSectionEnergyTracker, type SectionEnergyInput } from '~/features/rhythm/sectionEnergy';
import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { createBandLevelState, readBandLevels, type BandLevels } from '~/features/visualizers/shared/bandLevels';
import {
    createGateBump,
    createSwellBump,
    swellFromBump,
    type BassSwell,
} from '~/features/visualizers/shared/reactions/bassSwell';
import { createCorePulse } from '~/features/visualizers/shared/reactions/corePulse';
import {
    bassBinCount,
    bassLevel,
    EnergyTracker,
    followLevel,
} from '~/features/visualizers/shared/reactions/energyEnvelope';
import { glidePhaseScale, phaseScaleFor } from '~/features/visualizers/shared/reactions/phaseScale';
import { reactionConfig } from '~/features/visualizers/shared/reactions/reactionConfig';
import { SetDirector } from '~/features/visualizers/shared/reactions/setDirector';
import { stepFocusedBands, stepFocusedStars, stepFocusedTexture, type FocusedTexture } from './focusedLayers';
import { KickRing } from './kickRing';
import { LayerKicks } from './layerKicks';
import { advance, beatPunch, createMotionClock } from './motionClock';
import { createPresenceShaper } from './presenceShaper';
import { createReactionSignals, type MutableReactionSignals, type ReactionSignals } from './reactionSignals';
import { rigConfig } from './rigConfig';
import { SpectrumLevels } from './spectrumLevels';

// Everything the rig reads. All of them are stable instances, so a scene can build its rig once.
export interface ReactionRigSources {
    hub: AudioHubReader;
    layers: AudioHubLayersReader;
    bassSource: BassSourceReader;
    rhythm: Pick<RhythmTracker, 'state' | 'updatePhase'>;
    // A host that draws the levels itself passes its own (bass ink's SpectrumField) and then also writes them while
    // focused; the rig leaves them alone there. Without one the rig makes them and lets them settle to 0 while focused.
    spectrum?: SpectrumLevels;
}

export interface ReactionRigInput {
    // The page's analyser with the REACTION_ANALYSER settings; undefined while nothing is captured.
    analyser: AnalyserNode | undefined;
    // The real time since the last frame. The rig clamps it itself: the gate needs the real gap and the rest must not jump.
    rawDeltaSeconds: number;
    focused: boolean;
    reducedMotion: boolean;
    // True when the host reads the hub's layers in the full-spectrum mode too; the focused mode always updates them.
    layersWanted: boolean;
}

const finite = (value: number): number => (Number.isFinite(value) ? value : 0);
const clamp01 = (value: number): number => Math.min(1, Math.max(0, finite(value)));

// Contract C1 of docs/plans/lab-bass-ink-data (frozen by the orchestrator): the steps that turn the audio into bass ink's
// reactions, in bass ink's order, for every scene that reacts the way it does. Bass ink and the lab run this same class, so
// a change here changes them together; the per-frame golden in the bass-ink folder pins what it gives.
//
// The rig owns the whole read order: the bass source, the layers, the spectrum, the rhythm's phase, the hub, and then the
// reaction steps. A host steps it once per frame and reads the hub and the layers only after that.
export class ReactionRig {
    // The one object `step` returns, for hosts that hand it on.
    readonly signals: ReactionSignals;
    readonly spectrum: SpectrumLevels;
    // The latest kicks with their start times on `now`, the breathing clock and the set director, for hosts that draw or
    // record more of them than the signals say.
    readonly kickRing = new KickRing();
    readonly clock = createMotionClock();
    readonly director = new SetDirector();
    // The spectrum's absolute band levels in both modes, and 0 without a source: what the section energy hears.
    readonly absoluteBands: Readonly<BandLevels>;
    // The scene clock: seconds since the rig was built, summed from the clamped steps, and the latest step.
    now = 0;
    dt = 0;
    // The bass on its way to the swell, for the dev telemetry: the spectrum's bass level, the gate input before and after its
    // envelope, the swell's own envelope, and the smoothed presence.
    bassLevel = 0;
    gateRaw = 0;
    gateIn = 0;
    swellBump = 0;
    shapedPresence = 0;

    private readonly sources: ReactionRigSources;
    private readonly out: MutableReactionSignals;
    private readonly ownsSpectrum: boolean;

    // One frame, filled in place each animation frame; the envelopes read its presence from it.
    private readonly bassFrame = createBassFrame();
    // The bass envelope over the hub's gate-input bass, the same one the dancing character uses, and the swell's own over
    // the same input: it sizes the main body, so a quiet bass still moves it. A new source gets fresh ones so the old
    // source's levels are not carried over; they are replaced only then, never per frame.
    private bump = createGateBump(this.bassFrame);
    private swellEnvelope = createSwellBump(this.bassFrame);
    // True while a source feeds the envelopes, so one that goes away and comes back starts afresh too.
    private bumpHasSource = false;

    private readonly energy = new EnergyTracker();
    private readonly sectionTracker = createSectionEnergyTracker();
    private readonly onsetRate = createOnsetRate();
    private readonly corePulse = createCorePulse();
    private readonly presenceShaper = createPresenceShaper();
    // Learns where the bassline's kick sits in the beat and pulses there: the full-spectrum mode's kicks.
    private gate = createBassGateState();
    // The focused mode's kicks, from the hub's kick layer, and which source the ring last read.
    private layerKicks = new LayerKicks();
    private kicksFromLayer = false;

    private bandState = createBandLevelState(rigConfig.bands.columns);
    private absoluteState = createBandLevelState(rigConfig.bands.columns);
    private readonly absolute: BandLevels = { bass: 0, mids: 0, highs: 0, combined: 0 };
    private readonly texture: FocusedTexture = { mid: 0, high: 0 };
    private readonly swellOut: BassSwell = { swell: 0, glow: 0, raw: 0 };
    private readonly shellOut: BassSwell = { swell: 0, glow: 0, raw: 0 };
    private readonly sectionInput: SectionEnergyInput = {
        bassLevel: 0,
        mid: 0,
        high: 0,
        bassPresent: 0,
        onsetRate: 0,
        songChangeCount: 0,
        drop: false,
    };

    private boundAnalyser: AnalyserNode | undefined;
    private bytes = new Uint8Array(0);
    private bassBins = 1;

    // The mode of the last frame; undefined before the first one, which is no switch.
    private focusedMode: boolean | undefined;
    // The focused mode's breathing phase: free-running, so it never follows a tempo the tracker learned. In the
    // full-spectrum mode it follows the clock's, and focused puts the clock where it is, so a switch either way carries on
    // from where the breath was.
    private freeBreath = 0;
    // How much of the beat punch shows: 1 in the full-spectrum mode, 0 in the focused one, ramped over a switch's ease.
    private punchShare = 1;

    constructor(sources: ReactionRigSources) {
        this.sources = sources;
        this.ownsSpectrum = sources.spectrum === undefined;
        this.spectrum = sources.spectrum ?? new SpectrumLevels();
        this.absoluteBands = this.absolute;
        this.out = createReactionSignals();
        this.out.spectrum = this.spectrum.levels;
        // The envelopes and the section state are the trackers' own objects, so they need no copying.
        this.out.energy = this.energy;
        this.out.section = this.sectionTracker.state;
        this.out.shape.cue = this.director.cue;
        this.signals = this.out;
        // The snapshot is only refreshed by update(), so it may be stale (the hub started, or the page was left and
        // revisited). Catch up first so the first frame does not read an old gate bass.
        sources.hub.update();
    }

    // Whether the bass gate has found a bassline, for the dev telemetry.
    get gateOpen(): boolean {
        return this.gate.open;
    }

    // One frame. Allocates nothing except when the analyser changed.
    step(input: Readonly<ReactionRigInput>): ReactionSignals {
        const { out, bassFrame } = this;
        const { layers: layersReader, rhythm, hub, bassSource } = this.sources;
        const { analyser: source, focused } = input;
        // The gate keeps its own clock and needs the real gap, made finite and at least 0 (the dancer's rule). Everything
        // else sums clamped steps, so a stall cannot make the envelopes or the fades jump.
        const gateDt = Math.max(finite(input.rawDeltaSeconds), 0);
        const dt = Math.min(gateDt, rigConfig.maxFrameDeltaSeconds);
        this.dt = dt;
        this.now += dt;
        const now = this.now;

        // A switch seeds the spectrum's averages afresh; the levels carry over.
        if (focused !== this.focusedMode) {
            if (this.focusedMode !== undefined) this.spectrum.reset();
            this.focusedMode = focused;
        }

        // Every bass field describes the render time (the sync offset included); read it once, first. Updating the layers
        // also brings the hub up to this render time, so the bass and the layers share one snapshot and the later
        // hub.update() is a no-op. They are opt-in, so they are read only while something uses them.
        bassSource.read(bassFrame);
        if (focused || input.layersWanted) layersReader.update();

        if (source) {
            this.readSpectrum(source, focused, dt);
        } else {
            this.rest(dt);
        }
        this.energy.update(this.bassLevel, dt);

        rhythm.updatePhase();
        hub.update();
        const state = rhythm.state;
        const lockedBreath = advance(this.clock, state, dt);
        // Focused learns nothing about the beat: it breathes at the free rate, with no beat punch below and kicks from the
        // hub's kick layer. The clock is set to the shown breath (its only write outside advance), so back in the
        // full-spectrum mode it starts from there and its bounded correction brings it onto the beat over the next
        // breaths instead of jumping.
        if (focused) {
            this.freeBreath = (this.freeBreath + dt / rigConfig.motion.freeBreathingSeconds) % 1;
            this.clock.phase = this.freeBreath;
        } else {
            this.freeBreath = lockedBreath;
        }
        out.breath = this.freeBreath;

        const presence = source ? bassFrame.presence : 0;
        this.stepSwell(source !== undefined, presence, dt);

        // The section energy and the core pulse. The tracker hears the analyser's absolute levels only while there is a
        // source; the core pulse gets zeros without one, which closes its gate and lets it fall to rest.
        if (source) {
            const { sectionInput } = this;
            sectionInput.bassLevel = this.bassLevel;
            sectionInput.mid = this.absolute.mids;
            sectionInput.high = this.absolute.highs;
            sectionInput.bassPresent = presence;
            sectionInput.onsetRate = this.onsetRate.step(state.bandOnsets, dt);
            sectionInput.songChangeCount = state.songChangeCount;
            // The director steps at the end of the frame, so this is its cue of the frame before.
            sectionInput.drop = this.director.cue.phase === 'drop';
            this.sectionTracker.step(sectionInput, dt);
        }
        out.phaseScale = glidePhaseScale(
            out.phaseScale,
            phaseScaleFor(out.section.phase, reactionConfig.sectionPhase.enabled),
            dt,
        );
        // Stepped exactly once a frame: the full-spectrum mode lets the pulse follow the shell's swell loosely, while the
        // focused one keeps the swell on the main body and gives the pulse none, so the pulse only adds on top of it.
        out.corePulse = this.corePulse.step(
            dt,
            source ? state.bandOnsets[2] : 0,
            source ? this.absolute.highs : 0,
            source ? this.energy.fast : 0,
            focused ? 0 : out.shellSwell,
            input.reducedMotion,
        );
        out.coreGate = this.corePulse.gateOpen;

        // The gate trusts the beat exactly when the breathing clock does, so the two never disagree about the tempo. It
        // steps in both modes (its telemetry), but only the full-spectrum mode's kicks come from it.
        stepBassGate(this.gateIn, state, this.clock.locked, this.gate, gateDt);
        this.stepKicks(focused, now);

        const cue = this.director.update(state, this.energy, now);
        out.shape.transitionAge = cue.transitionStart < 0 ? SIGNAL_NEVER : now - cue.transitionStart;

        this.stepTexture(focused, state.bandOnsets, dt);
        const detailed = focused && !input.reducedMotion;
        if (detailed) stepFocusedStars(layersReader.layers, out.detail);
        else out.detail.fill(0);

        const punchStep = dt / rigConfig.switchEaseSeconds;
        this.punchShare = focused ? Math.max(0, this.punchShare - punchStep) : Math.min(1, this.punchShare + punchStep);
        // The punch fades with the bass, so a breakdown with the bass pulled out calms down with it.
        out.beatPunch =
            this.punchShare > 0 ? beatPunch(this.clock) * Math.min(1, this.energy.ratio) * this.punchShare : 0;
        return out;
    }

    // Forgets everything learned from the source and puts the signals at rest, for a host whose source went away or was
    // replaced. The director keeps the shape it shows and forgets only the build it was in, so picking a source again does
    // not force a shape change. The clock, the breath and the kick count go on, and the phase scale glides to the new
    // phase's as always, so nothing swells up as the music goes away.
    resetSource(): void {
        const { out } = this;
        this.boundAnalyser = undefined;
        this.forgetBass();
        this.bumpHasSource = false;
        this.energy.reset();
        this.director.resetSource();
        this.spectrum.clear();
        this.bandState = createBandLevelState(rigConfig.bands.columns);
        this.absoluteState = createBandLevelState(rigConfig.bands.columns);
        clearBands(out.bands);
        clearBands(this.absolute);
        this.gate = createBassGateState();
        this.layerKicks = new LayerKicks();
        this.kickRing.clear();
        this.kickRing.resync(this.kicksFromLayer ? this.layerKicks : this.gate);
        this.bassLevel = this.gateRaw = this.gateIn = this.swellBump = this.shapedPresence = 0;
        out.swell = out.shellSwell = out.glow = out.rawSwell = out.presence = 0;
        out.kickFired = false;
        out.kickStrength = 0;
        out.kickAge = SIGNAL_NEVER;
        out.corePulse = out.mid = out.high = out.beatPunch = 0;
        out.coreGate = false;
        out.detail.fill(0);
    }

    // The old source's levels must not seed the envelopes of whatever comes next.
    private forgetBass(): void {
        this.bump = createGateBump(this.bassFrame);
        this.swellEnvelope = createSwellBump(this.bassFrame);
        this.sectionTracker.reset();
        this.onsetRate.reset();
        this.corePulse.reset();
        this.presenceShaper.reset();
    }

    private bind(source: AnalyserNode): void {
        this.bytes = new Uint8Array(source.frequencyBinCount);
        this.bassBins = bassBinCount(source.context.sampleRate, source.fftSize, reactionConfig.energy.bassCutoffHz);
        // A different source is different music: forget the old loudness history.
        this.energy.reset();
        this.spectrum.reset();
        this.bump = createGateBump(this.bassFrame);
        this.swellEnvelope = createSwellBump(this.bassFrame);
        this.boundAnalyser = source;
    }

    private readSpectrum(source: AnalyserNode, focused: boolean, dt: number): void {
        if (source !== this.boundAnalyser) this.bind(source);
        const { bytes, out } = this;
        this.bumpHasSource = true;
        source.getByteFrequencyData(bytes);
        this.bassLevel = bassLevel(bytes, this.bassBins);
        const binHz = source.context.sampleRate / source.fftSize;
        // Both modes: the absolute mid and high levels feed the section energy and the core pulse.
        readBandLevels(bytes, binHz, rigConfig.bands.edges, this.absoluteState, this.absolute);
        if (focused) {
            stepFocusedBands(this.sources.layers.layers, out.bands, this.bassFrame.bassEnv);
            if (this.ownsSpectrum) this.spectrum.fade(dt);
        } else {
            this.spectrum.update(bytes, binHz, dt);
            readBandLevels(bytes, binHz, rigConfig.bands.edges, this.bandState, out.bands);
        }
    }

    private rest(dt: number): void {
        this.bassLevel = 0;
        clearBands(this.out.bands);
        clearBands(this.absolute);
        this.spectrum.fade(dt);
        if (this.bumpHasSource) {
            this.forgetBass();
            this.bumpHasSource = false;
        }
    }

    private stepSwell(hasSource: boolean, presence: number, dt: number): void {
        const { out, swellOut, shellOut } = this;
        this.gateRaw = hasSource ? finite(this.bassFrame.gateInput) : 0;
        this.gateIn = hasSource ? this.bump.step(this.gateRaw, dt) : 0;
        this.swellBump = hasSource ? this.swellEnvelope.step(this.gateRaw, dt) : 0;
        swellFromBump(this.gateIn, this.swellBump, presence, swellOut);
        this.shapedPresence = hasSource ? this.presenceShaper.step(presence, dt) : 0;
        swellFromBump(this.gateIn, this.swellBump, this.shapedPresence, shellOut);
        out.swell = swellOut.swell;
        out.shellSwell = shellOut.swell;
        out.glow = swellOut.glow;
        out.rawSwell = swellOut.raw;
        out.presence = clamp01(presence);
    }

    private stepKicks(focused: boolean, now: number): void {
        const { out, kickRing, layerKicks } = this;
        // The layers are read only when focused; the full-spectrum mode feeds 0, which re-arms the trigger.
        layerKicks.step(focused ? this.bassFrame.kickStrength : 0, now);
        const kicks = focused ? layerKicks : this.gate;
        if (focused !== this.kicksFromLayer) {
            this.kicksFromLayer = focused;
            kickRing.resync(kicks);
        }
        out.kickFired = kickRing.update(kicks, now);
        if (focused && !out.kickFired && layerKicks.following) {
            kickRing.raiseNewest(layerKicks.bumpTarget);
        }
        out.kickCount = kickRing.count;
        if (kickRing.count > 0) {
            const newest = (kickRing.count - 1) % kickRing.strengths.length;
            out.kickStrength = kickRing.strengths[newest];
            out.kickAge = Math.min(SIGNAL_NEVER, Math.max(0, now - kickRing.times[newest]));
        }
    }

    private stepTexture(focused: boolean, bandOnsets: ArrayLike<number>, dt: number): void {
        const { out, texture } = this;
        const { midAttackSeconds, midReleaseSeconds, highAttackSeconds, highReleaseSeconds } = rigConfig.texture;
        if (focused) stepFocusedTexture(this.sources.layers.layers, texture);
        const mid = focused ? texture.mid : finite(bandOnsets[1]);
        const high = focused ? texture.high : finite(bandOnsets[2]);
        out.mid = followLevel(out.mid, mid, midAttackSeconds, midReleaseSeconds, dt);
        out.high = followLevel(out.high, high, highAttackSeconds, highReleaseSeconds, dt);
    }
}

function clearBands(bands: BandLevels): void {
    bands.bass = 0;
    bands.mids = 0;
    bands.highs = 0;
    bands.combined = 0;
}
