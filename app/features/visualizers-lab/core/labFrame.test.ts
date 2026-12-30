import { describe, expect, it } from 'vitest';
import type { RangeControl } from '~/components/ControlPanel/controls';
import { SIGNAL_NEVER } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { restingLabFrame } from './labFrame';

describe('restingLabFrame', () => {
    it('holds the defaults of the controls and a resting shape', () => {
        const controls: readonly RangeControl[] = [
            { type: 'range', key: 'sag', label: 'Sag', section: 'Cat', min: 0, max: 2, step: 0.1, default: 1.2 },
        ];
        const frame = restingLabFrame(controls);
        expect(frame.params).toEqual({ sag: 1.2 });
        expect(frame.shape.transitionAge).toBe(SIGNAL_NEVER);
    });

    it('has no params without controls', () => {
        expect(restingLabFrame().params).toEqual({});
    });
});
