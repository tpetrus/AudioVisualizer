import type { RefObject } from 'react';
import { registerTelemetryProbe, tickTelemetry } from '~/features/audio/devTelemetry';
import type { AudioHubLayersReader } from '~/features/audio/hub/layers/types';
import type { AudioHubReader } from '~/features/audio/hub/types';
import { HubSignalReader } from '~/features/visualizers/hub-signals/hubSignals';
import { SIGNAL_MAX_DT } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { useThreeScene } from '~/hooks/useThreeScene';
import { isSoftwareRenderer } from '~/lib/three/renderBudget';
import type { SpinningVortexControlValues } from './spinningVortexControls';
import { resolveTier } from './spinningVortexBudget';
import { createSpinningVortexValues, mapSpinningVortexSignals } from './spinningVortexSignals';
import { SpinningVortexView, type SpinningVortexSettings } from './spinningVortexView';

// The same cap useThreeScene puts on the renderer's pixel ratio, so the march target is sized like the canvas.
const MAX_PIXEL_RATIO = 2;

interface SpinningVortexSceneOptions {
    // The app-wide audio hub: a stable instance, so the scene reads its snapshot without a ref.
    hub: AudioHubReader;
    // The layer reader the hub signals read; updating it also updates the hub.
    layersReader: AudioHubLayersReader;
    // Read every frame, so a control change never rebuilds the scene.
    valuesRef: { readonly current: SpinningVortexControlValues };
}

// The Spinning Vortex rendered into `containerRef`. There is no orbit view: the camera is part of the picture (the
// shader flies it), so the page has no camera controls.
export function useSpinningVortexScene(
    containerRef: RefObject<HTMLElement | null>,
    { hub, layersReader, valuesRef }: SpinningVortexSceneOptions,
): void {
    useThreeScene(containerRef, ({ renderer, size }) => {
        const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
        const isSoftware = isSoftwareRenderer(renderer);
        const view = new SpinningVortexView(renderer, {
            width: size.width,
            height: size.height,
            pixelRatio,
            tier: resolveTier(valuesRef.current.quality, isSoftware),
        });
        const reader = new HubSignalReader();
        // Filled in place each frame from the control values.
        const settings: SpinningVortexSettings = { speed: 1, brightness: 1, glow: 1 };

        // DEV only: reports the reaction's latest values to the telemetry recorder.
        let unregisterProbe: (() => void) | undefined;
        if (import.meta.env.DEV) {
            const probed = createSpinningVortexValues();
            unregisterProbe = registerTelemetryProbe(
                'spinning-vortex',
                ['travel', 'wallHeave', 'kickGlow', 'strobe', 'mix'],
                (out) => {
                    mapSpinningVortexSignals(reader.signals, probed);
                    out[0] = probed.travel;
                    out[1] = probed.wallHeave;
                    out[2] = probed.kickGlow;
                    out[3] = probed.strobe;
                    out[4] = probed.variant.mix;
                },
            );
        }

        return {
            camera: view.camera,
            update: (_time, deltaMs) => {
                const dt = Math.min(SIGNAL_MAX_DT, Math.max(0, deltaMs / 1000));
                layersReader.update();
                reader.read(hub.snapshot, layersReader.layers, dt);
                const values = valuesRef.current;
                settings.speed = values.speed;
                settings.brightness = values.brightness;
                settings.glow = values.glow;
                view.setTier(resolveTier(values.quality, isSoftware));
                view.update(reader.signals, dt, settings);
                if (import.meta.env.DEV) {
                    tickTelemetry(dt);
                }
            },
            render: () => view.render(),
            resize: ({ width, height }) => view.resize(width, height, pixelRatio),
            dispose: () => {
                unregisterProbe?.();
                view.dispose();
            },
        };
    });
}
