import { vi } from 'vitest';
import type { BassSourceProvider } from '~/features/audio/hub/bassSource';
import {
    createBassFrame,
    type BassFrame,
    type BassReaderId,
    type BassSourceKind,
    type BassSourceReader,
} from '~/features/audio/hub/bassTypes';

// A stand-in for the bass source, for specs of readers that call `useBassSource`. It does no analysis: the spec writes
// the frame the reader should see with `set`, and `read` copies it into the reader's target.
//
//   const bass = new FakeBassSource();
//   bass.set({ kickOnset: 1, bassEnv: 0.6 });
//   render(<BassSourceContext.Provider value={bass}>...</BassSourceContext.Provider>);

export class FakeBassSource implements BassSourceProvider {
    readonly frame: BassFrame = createBassFrame();
    readonly release = vi.fn();
    readonly acquire = vi.fn(() => this.release);
    // The kind every reader reports; set it to test a reader's handling of a backing.
    activeKind: BassSourceKind = 'legacy';
    readonly read = vi.fn((target: BassFrame, audioNow?: number) => {
        void audioNow;
        Object.assign(target, this.frame);
    });
    private readonly readers = new Map<BassReaderId, BassSourceReader>();

    reader(id: BassReaderId): BassSourceReader {
        let reader = this.readers.get(id);
        if (!reader) {
            const read = this.read;
            const kind = () => this.activeKind;
            reader = {
                read: (target, audioNow) => {
                    read(target, audioNow);
                },
                get activeKind() {
                    return kind();
                },
            };
            this.readers.set(id, reader);
        }
        return reader;
    }

    // Sets some fields of the frame; the others keep their values.
    set(values: Partial<BassFrame>): void {
        Object.assign(this.frame, values);
    }
}
