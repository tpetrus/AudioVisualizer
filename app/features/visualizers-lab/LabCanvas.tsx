import { useRef, type RefObject } from 'react';
import { PerspectiveCamera } from 'three';
import { useAudioHub } from '~/features/audio/hub/useAudioHub';
import { useAudioHubLayers } from '~/features/audio/hub/layers/useAudioHubLayers';
import { useLatestRef } from '~/hooks/useLatestRef';
import { useThreeScene } from '~/hooks/useThreeScene';
import { labBudgetFor } from './core/labBudget';
import { LabSignalReader } from './core/labSignals';
import { LAB_MAX_DT, type LabBudget, type LabPrototype, type LabSignals } from './core/labTypes';

// The same cap useThreeScene puts on the renderer's pixel ratio, so a prototype sizes its targets like the canvas.
const MAX_PIXEL_RATIO = 2;

export interface LabCanvasProps {
    prototype: LabPrototype;
    // Set to the canvas's signals while it is mounted, for the readout; null after it unmounts.
    signalsRef?: RefObject<LabSignals | null>;
    // Told once per mount what the GPU can do.
    onBudget?: (budget: LabBudget) => void;
}

// Hosts one prototype in one canvas. The page keys it by prototype id, so a switch unmounts it (useThreeScene disposes
// the instance, the scene and the renderer) before the next one mounts: one live WebGL context at a time.
//
// Contract C2's host side: once per frame it updates the layer reader (which updates the hub), turns the frame delta
// into seconds clamped to LAB_MAX_DT, fills the shared LabSignals and hands them to the instance.
export function LabCanvas({ prototype, signalsRef, onBudget }: LabCanvasProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const hub = useAudioHub();
    const layersReader = useAudioHubLayers();
    const onBudgetRef = useLatestRef(onBudget);

    useThreeScene(containerRef, ({ scene, renderer, size }) => {
        const budget = labBudgetFor(renderer);
        onBudgetRef.current?.(budget);

        const reader = new LabSignalReader();
        if (signalsRef) signalsRef.current = reader.signals;

        const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
        // Without float targets a prototype that needs them is not created; the page shows a notice over an empty scene.
        const instance =
            prototype.needsFloatTargets && !budget.halfFloat
                ? undefined
                : prototype.create({ scene, renderer, budget, width: size.width, height: size.height, pixelRatio });
        const camera = instance?.camera ?? new PerspectiveCamera(50, 1, 0.1, 10);

        return {
            camera,
            update: (_time, deltaMs) => {
                const dt = Math.min(LAB_MAX_DT, Math.max(0, deltaMs / 1000));
                layersReader.update();
                reader.read(hub.snapshot, layersReader.layers, dt);
                instance?.update(reader.signals, dt);
            },
            render: instance?.render ? () => instance.render?.() : undefined,
            resize: ({ width, height }) => instance?.resize(width, height, pixelRatio),
            dispose: () => {
                instance?.dispose();
                if (signalsRef && signalsRef.current === reader.signals) signalsRef.current = null;
            },
        };
    });

    return <div ref={containerRef} className="absolute inset-0" />;
}
