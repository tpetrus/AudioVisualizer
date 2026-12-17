// Contracts C1a (BassFrame) and C5 (BassSource) of docs/plans/bass-isolation-r3/contracts.md. Frozen by the
// orchestrator: a change is an escalation. C1a is provisional until slice S6d exits; S8 then adds the tracker's fields
// (bassNoteOnset, bassPitchHz, bassConfidence, the reserved stretch slots and two spare slots) without changing these.

// The bass as every bass reader sees it. One caller-owned object, filled in place by `BassSourceReader.read` once per
// animation frame. Every field describes the same render time: renderTime(audioNow, timing) from timingModel.ts, the
// rule the hub snapshot uses (display delay plus the user's sync offset). Every field reads 0 at rest, in silence and
// with no source.
export interface BassFrame {
    // 1 on the read whose render time first reaches a new kick, 0 otherwise: the BassTracker's cumulative kick count
    // advanced since the previous read time.
    kickOnset: number;
    // 0..1 strength of the kick now, decaying after each kick (the BassTracker's).
    kickStrength: number;
    // 0..1 envelope of the sustained bassline (the BassTracker's harmonic bass level, kicks held out).
    bassEnv: number;
    // 0..1 how much of the music is bass now, independent of overall loudness: the hub's BassPresence ratio (S5).
    presence: number;
    // 0..1 the louder of the hub's normalized sub and kick bands: `hubLowEnd(snapshot.bands)`.
    lowEnd: number;
    // >= 0 linear RMS of the music below 120 Hz, the dancer's gate input: `snapshot.gateBass.pulse`, which the hub reads
    // unshifted; BassSource holds its recent values and reads the one at the render time.
    gateInput: number;
}

export function createBassFrame(): BassFrame {
    return { kickOnset: 0, kickStrength: 0, bassEnv: 0, presence: 0, lowEnd: 0, gateInput: 0 };
}

// The bass readers of decision D5.
export const BASS_READERS = [
    'bass-ink',
    'cubes',
    'dancing-character',
    // Added by the pin wall (its bass ripple reads the gate input and presence as bass ink's swell does).
    'pin-wall',
    'trio-color-wave',
    'band-levels',
    'rhythm-stats',
] as const;
export type BassReaderId = (typeof BASS_READERS)[number];

// C5: the bass source as readers see it. Obtained from the hub hook (`useBassSource`), never constructed by a reader.
export interface BassSourceReader {
    // Fills `target` in place with the frame at renderTime(audioNow, timing). Without `audioNow` it uses the bound
    // source's audio clock; with no source it fills the rest values. Reading again at the same render time gives the
    // same values (kickOnset included), so any number of readers may read once per frame. It allocates nothing.
    read(target: BassFrame, audioNow?: number): void;
}
