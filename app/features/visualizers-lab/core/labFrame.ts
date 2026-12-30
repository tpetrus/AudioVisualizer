import { defaultValues, type RangeControl } from '~/components/ControlPanel/controls';
import { createShapeChangeState } from '~/features/visualizers/shared/reactions/shapeChanges';
import type { LabFrame } from './labTypes';

// The frame a prototype sees when nothing was tuned and no shape change ever happened: its sliders' defaults and a
// resting director. Instances use it when update() gets no frame.
export function restingLabFrame(controls: readonly RangeControl[] = []): LabFrame {
    return { params: defaultValues(controls), shape: createShapeChangeState() };
}
