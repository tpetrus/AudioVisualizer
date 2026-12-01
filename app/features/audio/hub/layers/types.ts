import type { HubBeat } from '../types';

// Contracts C1, C2 and C5 of docs/plans/audio-hub-layers (frozen by the orchestrator: a change is an escalation).
// The layer reader is opt-in and separate from the hub: `AudioHubSnapshot` and `AudioHubReader` (hub/types.ts) are
// not touched, so the dancer and the scorecard cannot move because of it.

// The candidates of the dominant layer, in index order: `HubLayers.dominant` holds an index into this list or -1.
export const DOMINANT_LAYERS = ['drums', 'bassline', 'lead'] as const;
export type DominantLayerName = (typeof DOMINANT_LAYERS)[number];
// `HubLayers.dominant` when no layer stands out: no source, silence, or before the dominant layer is computed.
export const NO_DOMINANT_LAYER = -1;

// Contract C1: one preallocated object per reader, updated in place by `update`. Hold on to it; never copy it into
// React state.
//
// Every value is 0..1 and reads 0 at rest, in silence and with no source. Each value is salience-gated: it stays at 0
// until its layer clearly stands out from that layer's own recent history, then rises fast and falls slowly, so a
// consumer reacts to events rather than to every data point.
//
// Time basis: every value describes the hub's render time (`AudioHubSnapshot.time`, sync offset applied). `bassline`
// comes from the hub's sub and bass bands only, not from the unshifted `gateBass.pulse`; `kick`, `snare` and `hats`
// from the hub's onsets; `lead`, `percussive` and `brightness` from a ring of time-stamped analyser hops read at the
// render time.
//
// `lead`, `percussive` and `brightness` are slow shaping signals (color, shape, texture). They are heuristics and must
// never drive a primary pulse.
export interface HubLayers {
    // The sustained low end: the hub's sub and bass bands, gated.
    bassline: number;
    // Drum accents from the hub's onsets of that kind, decayed by their age and gated.
    kick: number;
    snare: number;
    hats: number;
    // The hub's bands grouped into three ranges, each gated: low (sub, kick, bass), mid (lowMid, mid), high (highs).
    low: number;
    mid: number;
    high: number;
    // Heuristic lead or vocal presence: harmonic energy between 300 Hz and 4 kHz with a low spectral flatness, held for
    // a while. Not source separation; pads and guitars can raise it.
    lead: number;
    // Percussive versus harmonic balance: 1 all percussive, 0 all harmonic, 0 also at rest.
    percussive: number;
    // Spectral centroid, normalized: 0 dark, 1 bright.
    brightness: number;
    // Index into DOMINANT_LAYERS of the layer that stands out most now, with hysteresis, or NO_DOMINANT_LAYER. Use it
    // for an accent's color or shape, never for a primary pulse.
    dominant: number;
    // The hub's own beat object (`AudioHubSnapshot.beat`), by reference: phase, barPhase, tempo, locked and the rest.
    readonly beat: Readonly<HubBeat>;
}

// The part of the rhythm tracker the reader needs while a consumer is mounted.
export interface LayerTracker {
    // The analyser of the bound source, or undefined with none. A different object means a different source.
    getSource(): AnalyserNode | undefined;
}

// Contract C2: the layer reader as visualizers see it.
export interface AudioHubLayersReader {
    readonly layers: HubLayers;
    // Updates the hub first (`AudioHubReader.update(now)`), then brings `layers` up to the hub's snapshot time. Calling
    // it again with the same time does nothing, so every consumer may call it once per frame. It allocates nothing.
    // The gates restart (every layer from 0, no flash) on a source change, on a consumer's mount, when the time moves
    // by more than 250 ms, and when the hub's time resets; every gate clamps its step.
    update(now?: number): void;
    // Called by `useAudioHubLayers` when a consumer mounts: binds the layer analyser to the tracker's source while at
    // least one consumer is mounted and restarts the gates. Returns the release, called on unmount. Calls nest.
    acquire(tracker?: LayerTracker): () => void;
}

// Contract C5: where the analysis hops behind `lead`, `percussive` and `brightness` come from. Live it is the layer
// analyser (an AnalyserNode with fftSize 2048 and smoothingTimeConstant 0 tapped from the source, read with
// getFloatFrequencyData and converted from dB to linear power); offline specs and replay scripts inject a synthetic or
// WAV-derived source, the way the hub accepts an injected gate-bass reader.
export interface LayerSpectrumSource {
    // Bins per hop and their width in Hz. Fixed for the life of the source.
    readonly binCount: number;
    readonly binHz: number;
    // Takes a new hop only when at least fftSize / 2 samples of audio time passed since the last one. Writes its
    // linear power spectrum (binCount values, >= 0) into `out` and returns the hop's audio time (AudioContext
    // seconds), or returns undefined and leaves `out` alone when no new hop is due. Allocates nothing.
    poll(out: Float32Array): number | undefined;
    dispose(): void;
}
