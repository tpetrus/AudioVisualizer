import { defaultValues, type RangeControl } from '~/components/ControlPanel/controls';
import { createReactionSignals } from '~/features/visualizers/shared/reactions/rig/reactionSignals';
import { LAB_SETTING_DEFAULTS } from './labSettings';
import type { LabFrame } from './labTypes';

// The frame a prototype sees when nothing was tuned, nothing plays and no shape change ever happened: its sliders'
// defaults and the reactions at rest. Instances use it when update() gets no frame.
export function restingLabFrame(controls: readonly RangeControl[] = []): LabFrame {
    const reactions = createReactionSignals();
    return {
        params: defaultValues(controls),
        shape: reactions.shape,
        reactions,
        settings: LAB_SETTING_DEFAULTS,
        reducedMotion: false,
        glint: 0,
    };
}
