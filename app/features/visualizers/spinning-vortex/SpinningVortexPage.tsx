import { useRef } from 'react';
import { ControlPanel } from '~/components/ControlPanel/ControlPanel';
import { useControlValues } from '~/components/ControlPanel/useControlValues';
import { useAudioHubLayers } from '~/features/audio/hub/layers/useAudioHubLayers';
import { useAudioHub } from '~/features/audio/hub/useAudioHub';
import { FullscreenLayer } from '~/features/fullscreen/FullscreenLayer';
import { useFullscreen } from '~/hooks/useFullscreen';
import { spinningVortexControls } from './spinningVortexControls';
import { useSpinningVortexScene } from './useSpinningVortexScene';

export function SpinningVortexPage() {
    const containerRef = useRef<HTMLDivElement>(null);
    const fullscreenRef = useRef<HTMLDivElement>(null);
    const fullscreen = useFullscreen(fullscreenRef);
    const hub = useAudioHub();
    const layersReader = useAudioHubLayers();
    const { values, valuesRef, setValue, resetAll } = useControlValues(spinningVortexControls);

    useSpinningVortexScene(containerRef, { hub, layersReader, valuesRef });

    return (
        <>
            {/* The wrapper is the fullscreen target, so the browser hides every overlay outside it. It is React-owned and its
                className must stay a static string (useFullscreen adds the idle-cursor classes to it). The canvas host
                stays a separate child because useThreeScene appends and removes the canvas imperatively. */}
            <div ref={fullscreenRef} className="fixed inset-0 bg-black">
                <div ref={containerRef} className="absolute inset-0" />
                <FullscreenLayer active={fullscreen.active} hint={fullscreen.hint} onExit={() => fullscreen.exit()} />
            </div>
            {/* No camera props: the camera is part of the picture, so the panel shows no lock or Reset view. */}
            <ControlPanel
                definitions={spinningVortexControls}
                values={values}
                onChange={setValue}
                onResetAll={resetAll}
                fullscreenActive={fullscreen.active}
                onToggleFullscreen={() => fullscreen.toggle()}
            />
        </>
    );
}
