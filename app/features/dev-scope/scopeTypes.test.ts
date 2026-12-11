import { describe, expect, it } from 'vitest';
import { bassSource } from '~/features/audio/hub/bassSource';
import { audioHubLayers } from '~/features/audio/hub/layers/layerReader';
import {
    defaultScopeLayout,
    isWellFormedSignalId,
    SCOPE_WINDOW_DEFAULT_SECONDS,
    type ScopeBassSource,
    type ScopeLayersReader,
} from './scopeTypes';

describe('isWellFormedSignalId', () => {
    it('accepts a source followed by dot-separated name parts', () => {
        expect(isWellFormedSignalId('hub.bands.kick')).toBe(true);
        expect(isWellFormedSignalId('probe.cubes.out')).toBe(true);
        expect(isWellFormedSignalId('layers.bassline')).toBe(true);
    });

    it('rejects other sources, empty parts, non-strings and very long ids', () => {
        expect(isWellFormedSignalId('other.bands')).toBe(false);
        expect(isWellFormedSignalId('hub')).toBe(false);
        expect(isWellFormedSignalId('hub..kick')).toBe(false);
        expect(isWellFormedSignalId('hub.bands kick')).toBe(false);
        expect(isWellFormedSignalId(42)).toBe(false);
        expect(isWellFormedSignalId(`hub.${'a'.repeat(200)}`)).toBe(false);
    });
});

describe('defaultScopeLayout', () => {
    it('is closed, empty and at the default window, and a fresh object each call', () => {
        const layout = defaultScopeLayout();
        expect(layout).toMatchObject({ lanes: [], windowSec: SCOPE_WINDOW_DEFAULT_SECONDS, open: false });
        expect(defaultScopeLayout()).not.toBe(layout);
    });
});

describe('reader contracts (C4)', () => {
    it('are met by the app singletons', () => {
        // A compile-time check: the sampler's narrow interfaces must accept the real readers DevScope passes in.
        const layers: ScopeLayersReader = audioHubLayers;
        const bass: ScopeBassSource = bassSource;
        expect(layers.holders).toBeGreaterThanOrEqual(0);
        expect(bass.holders).toBeGreaterThanOrEqual(0);
    });
});
