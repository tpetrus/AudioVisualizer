import { useRef, type RefObject } from 'react';
import { PerspectiveCamera } from 'three';
import { tickTelemetry } from '~/features/audio/devTelemetry';
import { useAudioHub } from '~/features/audio/hub/useAudioHub';
import { useAudioHubLayers } from '~/features/audio/hub/layers/useAudioHubLayers';
import { useBassSource } from '~/features/audio/hub/useBassSource';
import { useAnalyser } from '~/features/audio/useAudioState';
import { useRhythm } from '~/features/rhythm/rhythmTrackerContext';
import { useLatestRef } from '~/hooks/useLatestRef';
import { useThreeScene } from '~/hooks/useThreeScene';
import { labBudgetFor } from './core/labBudget';
import { restingLabFrame } from './core/labFrame';
import { registerLabTelemetry } from './labTelemetry';
import { createHubSignals, HubSignalReader } from '~/features/visualizers/hub-signals/hubSignals';
import { REACTION_ANALYSER } from '~/features/visualizers/shared/reactions/reactionAnalyser';
import { ReactionRig, type ReactionRigInput } from '~/features/visualizers/shared/reactions/rig/reactionRig';
import type { ReactionSignals } from '~/features/visualizers/shared/reactions/rig/reactionSignals';
import type { LabBudget, LabFrame, LabPrototype, LabSettings } from './core/labTypes';
import { SIGNAL_MAX_DT, type HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';

// The same cap useThreeScene puts on the renderer's pixel ratio, so a prototype sizes its targets like the canvas.
const MAX_PIXEL_RATIO = 2;

export interface LabCanvasProps {
    prototype: LabPrototype;
    // Set to the canvas's signals while it is mounted, for the readout; null after it unmounts.
    signalsRef?: RefObject<HubSignals | null>;
    // The same for the shared reactions.
    reactionsRef?: RefObject<ReactionSignals | null>;
    // Told once per mount what the GPU can do.
    onBudget?: (budget: LabBudget) => void;
    // The slider values the prototype reads each frame; its controls' defaults without it. A ref, so moving a slider
    // never rebuilds the scene.
    paramsRef?: { readonly current: Readonly<Record<string, number>> };
    // The settings all concepts share, also a ref; their defaults without it.
    settingsRef?: { readonly current: LabSettings };
}

// Hosts one prototype in one canvas. The page keys it by prototype id, so a switch unmounts it (useThreeScene disposes
// the instance, the scene and the renderer) before the next one mounts: one live WebGL context at a time.
//
// The host's side of the contracts, once per frame: step the shared reaction rig (which reads the bass, the layers, the
// spectrum, the rhythm and the hub in bass ink's order), then fill the shared HubSignals from the same snapshot with the
// frame delta clamped to SIGNAL_MAX_DT, scale the flash by the Flash intensity, and hand both to the instance.
export function LabCanvas({ prototype, signalsRef, reactionsRef, onBudget, paramsRef, settingsRef }: LabCanvasProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const hub = useAudioHub();
    const layersReader = useAudioHubLayers();
    // The lab reads the bass as bass ink does, and the two are never mounted together, so it shares its reader.
    const bassSource = useBassSource('bass-ink');
    const rhythm = useRhythm();
    // The spectrum the reactions were tuned on; undefined while nothing is captured.
    const analyserRef = useLatestRef(useAnalyser(REACTION_ANALYSER));
    const onBudgetRef = useLatestRef(onBudget);

    useThreeScene(containerRef, ({ scene, renderer, size }) => {
        const budget = labBudgetFor(renderer);
        onBudgetRef.current?.(budget);

        const rig = new ReactionRig({ hub, layers: layersReader, bassSource, rhythm });
        const reactions = rig.signals;
        const reader = new HubSignalReader();
        // What the instance sees: the reader's values with the flash scaled. A copy, because the reader decays its own
        // flash from frame to frame and scaling that one would compound.
        const signals = createHubSignals();
        if (signalsRef) signalsRef.current = signals;
        if (reactionsRef) reactionsRef.current = reactions;

        const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
        const rigInput: ReactionRigInput = {
            analyser: undefined,
            rawDeltaSeconds: 0,
            focused: true,
            reducedMotion: false,
            // The reader below takes the snare, the lead and the flash from the layers in both modes.
            layersWanted: true,
        };
        // One object for the scene's whole life; only its fields are swapped, for the latest settings.
        const frame: { -readonly [K in keyof LabFrame]: LabFrame[K] } = {
            ...restingLabFrame(prototype.controls),
            reactions,
            shape: reactions.shape,
        };
        // The source the reactions were learned from.
        let heard = analyserRef.current;

        // A lost or different source is other music: both readers forget the old one. The clock and the beat travel go on,
        // because concepts draw slow motion from them and both only ever increase.
        const forgetSource = () => {
            rig.resetSource();
            const { time, beatPosition } = reader.signals;
            reader.reset();
            reader.signals.time = time;
            reader.signals.beatPosition = beatPosition;
        };

        const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
        // Without float targets a prototype that needs them is not created; the page shows a notice over an empty scene.
        const instance =
            prototype.needsFloatTargets && !budget.halfFloat
                ? undefined
                : prototype.create({ scene, renderer, budget, width: size.width, height: size.height, pixelRatio });
        const camera = instance?.camera ?? new PerspectiveCamera(50, 1, 0.1, 10);
        const unregisterTelemetry = registerLabTelemetry(rig, signals, frame);

        return {
            camera,
            update: (_time, deltaMs) => {
                const settings = settingsRef?.current ?? frame.settings;
                const source = analyserRef.current;
                if (source !== heard) {
                    heard = source;
                    forgetSource();
                }
                rigInput.analyser = source;
                // The unclamped delta: the rig runs on real time, as in bass ink, and has its own limit for a stalled tab.
                rigInput.rawDeltaSeconds = deltaMs / 1000;
                rigInput.focused = settings.focused;
                // Read each frame, so a change of the preference is followed live without a listener to remove.
                rigInput.reducedMotion = motionQuery?.matches ?? false;
                rig.step(rigInput);

                const dt = Math.min(SIGNAL_MAX_DT, Math.max(0, deltaMs / 1000));
                reader.read(hub.snapshot, layersReader.layers, dt);
                Object.assign(signals, reader.signals);
                signals.flash *= settings.intensity;

                if (paramsRef) frame.params = paramsRef.current;
                frame.settings = settings;
                frame.reducedMotion = rigInput.reducedMotion;
                frame.glint = reactions.high * settings.intensity;
                instance?.update(signals, dt, frame);
                tickTelemetry(deltaMs / 1000);
            },
            render: instance?.render ? () => instance.render?.() : undefined,
            resize: ({ width, height }) => instance?.resize(width, height, pixelRatio),
            dispose: () => {
                instance?.dispose();
                unregisterTelemetry();
                if (signalsRef && signalsRef.current === signals) signalsRef.current = null;
                if (reactionsRef && reactionsRef.current === reactions) reactionsRef.current = null;
            },
        };
    });

    return <div ref={containerRef} className="absolute inset-0" />;
}
