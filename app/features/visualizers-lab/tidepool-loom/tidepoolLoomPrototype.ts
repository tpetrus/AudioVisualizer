import * as THREE from 'three';
import { restingLabFrame } from '~/features/visualizers-lab/core/labFrame';
import type { LabContext, LabInstance, LabPrototype } from '~/features/visualizers-lab/core/labTypes';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { tidepoolLoomBudget } from './tidepoolLoomBudget';
import { createTidepoolLoomValues, mapTidepoolLoomSignals } from './tidepoolLoomSignals';
import { TidepoolLoomSim } from './tidepoolLoomSim';

// Tidepool Loom: a pool of oil on water seen from above. The bass turns a big gyre and the tempo sloshes it, the kick
// sends a shock ring out, the snare cracks thin streaks, the core pulse swells a drop in the middle, the highs ripple
// and glint, the lead draws a colored filament, and a drop or a song change flushes the pool into the other palette.
//
// The instance draws its own frames (render), so nothing goes into context.scene; the sim owns everything it creates.
export const tidepoolLoomPrototype: LabPrototype = {
    id: 'tidepool-loom',
    label: 'Tidepool Loom',
    // The host never creates this without half-float targets, and there is no 8-bit fallback.
    needsFloatTargets: true,
    create(context: LabContext): LabInstance {
        // Float32 targets are filtered linearly only with this extension, so without it the half floats are used.
        const floatLinear = context.renderer.getContext().getExtension('OES_texture_float_linear') !== null;
        const sim = new TidepoolLoomSim(
            context.renderer,
            tidepoolLoomBudget(context.budget, floatLinear),
            context.width,
            context.height,
        );
        const values = createTidepoolLoomValues();
        const resting = restingLabFrame();
        // The host needs a camera for its aspect bookkeeping even though the sim draws the picture itself.
        const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 10);

        return {
            camera,
            update(signals: Readonly<HubSignals>, dtSeconds: number, frame = resting) {
                mapTidepoolLoomSignals(signals, dtSeconds, frame, values);
            },
            render() {
                sim.render(values);
            },
            resize(width, height) {
                sim.resize(width, height);
            },
            dispose() {
                sim.dispose();
            },
        };
    },
};
