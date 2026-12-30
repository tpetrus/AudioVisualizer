import type { HubLayers } from '~/features/audio/hub/layers/types';
import type { AudioHubSnapshot } from '~/features/audio/hub/types';
import { FlashCap } from './flashCap';
import { SIGNAL_MAX_DT, MAX_FLASHES_PER_SECOND, SIGNAL_NEVER, type HubSignals } from './hubSignalTypes';

// Index of each band in AudioHubSnapshot.bands (HUB_BANDS order).
const SUB_BAND = 0;
const BASS_BAND = 2;
// Band smoothing: quick to rise so a bass note lands on time, slower to fall so the motion does not chatter.
const BAND_ATTACK_SECONDS = 0.03;
const BAND_RELEASE_SECONDS = 0.15;
// The tempo assumed while the tracker has none, so beat-locked motion still moves.
const FALLBACK_BPM = 120;
// How fast beatPosition is pulled toward the tracker's phase while locked (per second).
const PHASE_PULL_PER_SECOND = 6;
// A kick or snare onset asks for a scene-wide flash only when its gated layer is at least this strong, so the flash
// follows the hits that stand out rather than every onset.
const KICK_FLASH_MIN = 0.35;
const SNARE_FLASH_MIN = 0.35;
// The flash level decays with this time constant: gone within about a quarter second.
const FLASH_DECAY_SECONDS = 0.08;
// leadHue's slow walk, in hue turns per second, at rest and at full lead.
const HUE_WALK_REST = 0.01;
const HUE_WALK_LEAD = 0.04;
// How far the spectral brightness shifts the hue.
const HUE_BRIGHTNESS_SHIFT = 0.25;

// A fresh signals object at rest. The host makes one per canvas.
export function createHubSignals(): HubSignals {
    return {
        sub: 0,
        bass: 0,
        bassline: 0,
        kickStrength: 0,
        snareStrength: 0,
        kickAge: SIGNAL_NEVER,
        snareAge: SIGNAL_NEVER,
        hats: 0,
        lead: 0,
        leadHue: 0,
        brightness: 0,
        beatPhase: 0,
        barPhase: 0,
        tempo: 0,
        locked: false,
        beatPosition: 0,
        sectionCount: 0,
        sectionAge: SIGNAL_NEVER,
        flash: 0,
        flashBudget: MAX_FLASHES_PER_SECOND,
        time: 0,
    };
}

// The reader: fills one HubSignals from the hub snapshot and the layers, once per frame, after
// AudioHubLayersReader.update() (which updates the hub too). Allocates nothing per frame.
export class HubSignalReader {
    readonly signals: HubSignals = createHubSignals();
    private readonly cap = new FlashCap(MAX_FLASHES_PER_SECOND);
    private started = false;
    private kickCount = 0;
    private snareCount = 0;
    private hueWalk = 0;

    read(snapshot: Readonly<AudioHubSnapshot>, layers: Readonly<HubLayers>, dtSeconds: number): void {
        const s = this.signals;
        const dt = Number.isFinite(dtSeconds) ? Math.min(SIGNAL_MAX_DT, Math.max(0, dtSeconds)) : 0;
        s.time += dt;

        s.sub = follow(s.sub, unit(snapshot.bands[SUB_BAND]), dt);
        s.bass = follow(s.bass, unit(snapshot.bands[BASS_BAND]), dt);
        s.bassline = unit(layers.bassline);
        s.kickStrength = unit(layers.kick);
        s.snareStrength = unit(layers.snare);
        s.hats = unit(layers.hats);
        s.lead = unit(layers.lead);
        s.brightness = unit(layers.brightness);
        s.kickAge = age(snapshot.onsets.kick.sinceSeconds);
        s.snareAge = age(snapshot.onsets.snare.sinceSeconds);

        this.readBeat(snapshot, dt);

        this.hueWalk = fract(this.hueWalk + dt * (HUE_WALK_REST + HUE_WALK_LEAD * s.lead));
        s.leadHue = fract(this.hueWalk + HUE_BRIGHTNESS_SHIFT * s.brightness);

        this.readFlashes(snapshot, dt);
    }

    // Back to rest, as a new reader would be.
    reset(): void {
        Object.assign(this.signals, createHubSignals());
        this.cap.reset();
        this.started = false;
        this.kickCount = 0;
        this.snareCount = 0;
        this.hueWalk = 0;
    }

    // Back to rest for a new source in a scene that goes on: the clock and the beat travel continue, because scenes draw
    // slow motion from them, and so does the flash limit, because the visitor has just seen the old source's flashes.
    forgetSource(): void {
        const { time, beatPosition } = this.signals;
        Object.assign(this.signals, createHubSignals(), { time, beatPosition });
        this.started = false;
        this.hueWalk = 0;
    }

    private readBeat(snapshot: Readonly<AudioHubSnapshot>, dt: number): void {
        const s = this.signals;
        const { beat } = snapshot;
        s.tempo = Number.isFinite(beat.tempo) && beat.tempo > 0 ? beat.tempo : 0;
        s.locked = beat.locked && beat.phase !== undefined;

        const bpm = s.tempo > 0 ? s.tempo : FALLBACK_BPM;
        let position = s.beatPosition + (dt * bpm) / 60;
        if (s.locked && beat.phase !== undefined) {
            // The shortest way round the beat to the tracker's phase, applied gradually and never backwards.
            const error = wrapHalf(beat.phase - fract(position));
            position += error * Math.min(1, dt * PHASE_PULL_PER_SECOND);
        }
        s.beatPosition = Math.max(s.beatPosition, position);
        s.beatPhase = s.locked && beat.phase !== undefined ? unit(beat.phase) : fract(s.beatPosition);
        s.barPhase =
            beat.barPhase !== undefined && Number.isFinite(beat.barPhase)
                ? unit(beat.barPhase)
                : fract(s.beatPosition / 4);
    }

    private readFlashes(snapshot: Readonly<AudioHubSnapshot>, dt: number): void {
        const s = this.signals;
        const kickCount = snapshot.onsets.kick.count;
        const snareCount = snapshot.onsets.snare.count;
        const sectionCount = snapshot.section.changeCount;

        s.flash *= Math.exp(-dt / FLASH_DECAY_SECONDS);

        if (!this.started) {
            // The counters only ever increase, so the first frame only takes their values: mounting mid-song must not
            // replay a hit or a section change.
            this.started = true;
            this.kickCount = kickCount;
            this.snareCount = snareCount;
            s.sectionCount = sectionCount;
            s.sectionAge = SIGNAL_NEVER;
        } else {
            if (sectionCount !== s.sectionCount) {
                s.sectionCount = sectionCount;
                s.sectionAge = 0;
                this.flashTo(1);
            } else {
                s.sectionAge = Math.min(SIGNAL_NEVER, s.sectionAge + dt);
            }
            if (kickCount > this.kickCount && s.kickStrength >= KICK_FLASH_MIN) {
                this.flashTo(s.kickStrength);
            }
            if (snareCount > this.snareCount && s.snareStrength >= SNARE_FLASH_MIN) {
                this.flashTo(s.snareStrength);
            }
            this.kickCount = kickCount;
            this.snareCount = snareCount;
        }
        s.flashBudget = this.cap.remaining(s.time);
    }

    private flashTo(strength: number): void {
        const granted = this.cap.request(strength, this.signals.time);
        if (granted > this.signals.flash) {
            this.signals.flash = granted;
        }
    }
}

// One step of an attack/release follower toward `target`.
function follow(current: number, target: number, dt: number): number {
    const tau = target > current ? BAND_ATTACK_SECONDS : BAND_RELEASE_SECONDS;
    return current + (target - current) * (1 - Math.exp(-dt / tau));
}

// Clamps to 0..1; anything not finite reads 0.
function unit(value: number | undefined): number {
    return value !== undefined && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

function age(seconds: number): number {
    return Number.isFinite(seconds) ? Math.min(SIGNAL_NEVER, Math.max(0, seconds)) : SIGNAL_NEVER;
}

function fract(value: number): number {
    return value - Math.floor(value);
}

// Maps a phase difference to -0.5..0.5.
function wrapHalf(value: number): number {
    return value - Math.round(value);
}
