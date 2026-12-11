import { createBassFrame } from '~/features/audio/hub/bassTypes';
import type { BassFrame } from '~/features/audio/hub/bassTypes';
import { PROBE_STALE_MS, SCOPE_RING_CAPACITY } from './scopeTypes';
import type {
    RingView,
    ScopeSamplerApi,
    ScopeSamplerDeps,
    SignalDef,
    SignalReadContext,
    SignalSource,
} from './scopeTypes';

// DEV only: samples the hub, the layer reader, the bass source and the recorder's probe row once per animation frame into
// fixed rings the scope panel draws from. See the C2 comment in scopeTypes.ts for the rules; the ones that are easy to
// get wrong are repeated next to the code that enforces them.

// A RingView whose head and length the sampler moves in place, so a caller can keep the object and read it every frame.
interface MutableRing {
    readonly data: Float32Array;
    readonly times: Float64Array;
    head: number;
    length: number;
}

// Everything one enabled id needs per tick. Kept in an array so tick() walks it with an index loop.
interface Entry {
    readonly id: string;
    def: SignalDef | undefined;
    source: SignalSource | undefined;
    readonly ring: MutableRing;
    // The previous raw count of a counter signal; `hasPrev` is false at the start and after a gap, so the next sample
    // stores 0 rather than a jump from an unrelated count.
    prev: number;
    hasPrev: boolean;
}

// The readonly fields of the read context are the contract's promise to signals; the sampler itself fills them in.
type MutableContext = {
    -readonly [K in keyof SignalReadContext]: SignalReadContext[K];
};

const EMPTY_ROWS = new Float32Array(0);

export class ScopeSampler implements ScopeSamplerApi {
    private readonly deps: ScopeSamplerDeps;
    private readonly now: () => number;
    private readonly times = new Float64Array(SCOPE_RING_CAPACITY).fill(NaN);
    private readonly marks: MutableRing;
    private readonly entries: Entry[] = [];
    private readonly byId = new Map<string, Entry>();
    private readonly ctx: MutableContext;
    private readonly bassFrame: BassFrame = createBassFrame();
    private head = 0;
    private length = 0;

    private releaseLayers: (() => void) | undefined;
    private releaseBass: (() => void) | undefined;
    private wantBass = false;

    // The hub time at the end of the previous tick, after the scope's own drive, so the scope's update never counts as
    // someone else's. Seeded with the snapshot time in the constructor, so a stale snapshot never reads as advanced.
    private lastHubTime: number;

    private hasPrevKick = false;
    private prevKickCount = 0;

    private hasPrevBeat = false;
    private prevBeatCount = 0;
    private prevDownbeatCount = 0;

    private lastRowCount = -1;
    private lastRows: Float32Array | undefined;
    private lastGrowMs = 0;

    // The recorder's columns when probe ids were last resolved (setEnabled): the array, and a copy of its names. The
    // recorder builds a new array whenever a probe registers or unregisters. With different names the resolved column
    // indexes may be wrong, so probe lanes show nothing until the next setEnabled. With the same names (a visualizer that
    // unregistered and registered again, as StrictMode's double mount does) the indexes still hold and the new array is
    // adopted, because the scope only calls setEnabled again when the names change.
    private resolvedColumns: readonly string[] | undefined;
    private resolvedNames: readonly string[] = [];

    private disposed = false;

    constructor(deps: ScopeSamplerDeps) {
        this.deps = deps;
        this.now = deps.now ?? (() => performance.now());
        this.marks = this.createRing();
        this.lastHubTime = deps.hub.snapshot.time;
        this.ctx = {
            hub: deps.hub.snapshot,
            layers: deps.layers.layers,
            bass: this.bassFrame,
            probeRows: EMPTY_ROWS,
            probeRowStart: -1,
        };
    }

    setEnabled(ids: readonly string[]): void {
        if (this.disposed) {
            return;
        }
        // Keep the rings of ids that stay, so a lane does not lose its history when another is added.
        const keep = new Set<string>(ids);
        for (let i = this.entries.length - 1; i >= 0; i--) {
            if (!keep.has(this.entries[i].id)) {
                this.byId.delete(this.entries[i].id);
                this.entries.splice(i, 1);
            }
        }
        for (const id of ids) {
            let entry = this.byId.get(id);
            if (!entry) {
                entry = {
                    id,
                    def: undefined,
                    source: undefined,
                    ring: this.createRing(),
                    prev: 0,
                    hasPrev: false,
                };
                this.byId.set(id, entry);
                this.entries.push(entry);
            }
        }
        // Probe ids become resolvable later (when a visualizer registers its columns), so every id is looked up again.
        for (let i = 0; i < this.entries.length; i++) {
            const entry = this.entries[i];
            entry.def = this.deps.resolve(entry.id);
            entry.source = entry.def?.source;
        }
        const view = this.deps.telemetry();
        this.resolvedColumns = view?.columns;
        this.resolvedNames = view ? view.columns.slice() : [];
        this.updateLeases();
    }

    tick(): void {
        if (this.disposed) {
            return;
        }
        const { hub, layers, bass } = this.deps;
        const nowMs = this.now();
        this.updateLeases();

        const ownLayers = this.releaseLayers ? 1 : 0;
        const ownBass = this.releaseBass ? 1 : 0;
        const advanced = hub.snapshot.time !== this.lastHubTime;

        let layersValid = false;
        let bassValid = false;
        if (advanced) {
            // A visualizer drives the hub. Stepping an owned layer reader at the hub's own time leaves the hub alone; the
            // bass source cannot be filled without moving the hub to another time, so its lanes read NaN.
            if (ownLayers) {
                layers.update(hub.snapshot.time);
                layersValid = true;
            }
        } else if (ownBass && bass.fill(this.bassFrame)) {
            // fill() steps the layers and the hub at one render time.
            bassValid = true;
            layersValid = true;
        } else if (ownLayers) {
            layers.update();
            layersValid = true;
        } else {
            hub.update();
        }
        if (!layersValid && layers.holders > ownLayers) {
            layersValid = true;
        }
        if (!bassValid && this.wantBass && bass.holders > ownBass) {
            // Someone else computes the frame; read what they left without computing another.
            this.copyBassFrame();
            bassValid = true;
        }
        if (bassValid) {
            const count = bass.kickCount;
            this.bassFrame.kickOnset = this.hasPrevKick && count > this.prevKickCount ? 1 : 0;
            this.prevKickCount = count;
            this.hasPrevKick = true;
        } else {
            // Kicks during a gap are not onsets: the first valid read afterwards writes 0.
            this.hasPrevKick = false;
        }
        this.lastHubTime = hub.snapshot.time;

        this.readProbeRow(nowMs);

        const slot = this.head;
        this.times[slot] = nowMs / 1000;
        for (let i = 0; i < this.entries.length; i++) {
            this.writeEntry(this.entries[i], slot, layersValid, bassValid);
        }
        this.writeMark(slot);

        this.head = (slot + 1) % SCOPE_RING_CAPACITY;
        if (this.length < SCOPE_RING_CAPACITY) {
            this.length++;
        }
        for (let i = 0; i < this.entries.length; i++) {
            this.entries[i].ring.head = this.head;
            this.entries[i].ring.length = this.length;
        }
        this.marks.head = this.head;
        this.marks.length = this.length;
    }

    view(id: string): RingView | undefined {
        return this.byId.get(id)?.ring;
    }

    beatMarks(): RingView {
        return this.marks;
    }

    dispose(): void {
        if (this.disposed) {
            return;
        }
        this.disposed = true;
        this.releaseLayers?.();
        this.releaseLayers = undefined;
        this.releaseBass?.();
        this.releaseBass = undefined;
        this.entries.length = 0;
        this.byId.clear();
    }

    private createRing(): MutableRing {
        return {
            data: new Float32Array(SCOPE_RING_CAPACITY).fill(NaN),
            times: this.times,
            head: this.head,
            length: this.length,
        };
    }

    // Acquires a reader only while a lane needs it and nobody else holds it (acquiring restarts the layer gates, which
    // would disturb a visualizer that is running), and lets it go as soon as someone else holds it too.
    private updateLeases(): void {
        let wantLayers = false;
        let wantBass = false;
        for (let i = 0; i < this.entries.length; i++) {
            const source = this.entries[i].source;
            if (source === 'layers') {
                wantLayers = true;
            } else if (source === 'bass') {
                wantBass = true;
            }
        }
        this.wantBass = wantBass;
        const { layers, bass, tracker } = this.deps;

        if (this.releaseLayers) {
            if (!wantLayers || layers.holders > 1) {
                this.releaseLayers();
                this.releaseLayers = undefined;
            }
        } else if (wantLayers && layers.holders === 0) {
            this.releaseLayers = layers.acquire(tracker);
        }

        if (this.releaseBass) {
            if (!wantBass || bass.holders > 1) {
                this.releaseBass();
                this.releaseBass = undefined;
            }
        } else if (wantBass && bass.holders === 0) {
            this.releaseBass = bass.acquire(tracker);
        }
    }

    private copyBassFrame(): void {
        const from = this.deps.bass.current;
        const to = this.bassFrame;
        to.kickStrength = from.kickStrength;
        to.bassEnv = from.bassEnv;
        to.presence = from.presence;
        to.lowEnd = from.lowEnd;
        to.gateInput = from.gateInput;
    }

    // A probe row is shown only while the recorder is still writing: its row count must have grown within
    // PROBE_STALE_MS, otherwise the last row belongs to a visualizer that is gone or paused.
    private readProbeRow(nowMs: number): void {
        const view = this.deps.telemetry();
        if (!view) {
            this.lastRowCount = -1;
            this.lastRows = undefined;
            this.ctx.probeRows = EMPTY_ROWS;
            this.ctx.probeRowStart = -1;
            return;
        }
        if (view.rowCount !== this.lastRowCount || view.rows !== this.lastRows) {
            this.lastRowCount = view.rowCount;
            this.lastRows = view.rows;
            this.lastGrowMs = nowMs;
        }
        const columnsChanged = !this.columnsMatch(view.columns);
        if (!columnsChanged && view.rowCount > 0 && nowMs - this.lastGrowMs <= PROBE_STALE_MS) {
            this.ctx.probeRows = view.rows;
            this.ctx.probeRowStart = (view.rowCount - 1) * view.columns.length;
        } else {
            this.ctx.probeRows = EMPTY_ROWS;
            this.ctx.probeRowStart = -1;
        }
    }

    // True when `columns` has the names probe ids were resolved against; adopts a new array with the same names. Compares
    // only when the array changed, which happens when a probe registers or unregisters, not per frame.
    private columnsMatch(columns: readonly string[]): boolean {
        const names = this.resolvedNames;
        if (names.length !== columns.length) {
            return false;
        }
        if (columns === this.resolvedColumns) {
            return true;
        }
        for (let i = 0; i < names.length; i++) {
            if (names[i] !== columns[i]) {
                return false;
            }
        }
        this.resolvedColumns = columns;
        return true;
    }

    private writeEntry(entry: Entry, slot: number, layersValid: boolean, bassValid: boolean): void {
        const def = entry.def;
        let usable = def !== undefined;
        if (def) {
            switch (def.source) {
                case 'layers':
                    usable = layersValid;
                    break;
                case 'bass':
                    usable = bassValid;
                    break;
                case 'probe':
                    usable = this.ctx.probeRowStart >= 0;
                    break;
                default:
                    break;
            }
        }
        if (!def || !usable) {
            entry.ring.data[slot] = NaN;
            entry.hasPrev = false;
            return;
        }
        const raw = def.read(this.ctx);
        if (def.kind !== 'counter') {
            entry.ring.data[slot] = raw;
            return;
        }
        if (Number.isNaN(raw)) {
            entry.ring.data[slot] = NaN;
            entry.hasPrev = false;
            return;
        }
        entry.ring.data[slot] = entry.hasPrev ? Math.max(0, raw - entry.prev) : 0;
        entry.prev = raw;
        entry.hasPrev = true;
    }

    // 2 for a downbeat, 1 for a beat, NaN for neither; nothing on the first tick, which has no earlier count to compare.
    private writeMark(slot: number): void {
        const beat = this.deps.hub.snapshot.beat;
        let mark = NaN;
        if (this.hasPrevBeat) {
            if (beat.downbeatCount !== this.prevDownbeatCount) {
                mark = 2;
            } else if (beat.beatCount !== this.prevBeatCount) {
                mark = 1;
            }
        }
        this.marks.data[slot] = mark;
        this.prevBeatCount = beat.beatCount;
        this.prevDownbeatCount = beat.downbeatCount;
        this.hasPrevBeat = true;
    }
}
