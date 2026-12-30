import { useRef, useState } from 'react';
import { LoadingOrb } from '~/components/LoadingOrb/LoadingOrb';
import {
    EnhancedGraphicsToggle,
    type EnhancedGraphicsStatus,
} from '~/components/EnhancedGraphicsToggle/EnhancedGraphicsToggle';
import { isSlowNoticeDismissed } from '~/features/settings/frameRateMonitor';
import { SlowFrameNotice } from '~/features/settings/SlowFrameNotice';
import { useEnhancedGraphics } from '~/features/settings/useEnhancedGraphics';
import { ControlPanel } from '~/components/ControlPanel/ControlPanel';
import { useControlValues } from '~/components/ControlPanel/useControlValues';
import { useAudioHubLayers } from '~/features/audio/hub/layers/useAudioHubLayers';
import { useAudioHub } from '~/features/audio/hub/useAudioHub';
import { useBassSource } from '~/features/audio/hub/useBassSource';
import { useAnalyser } from '~/features/audio/useAudioState';
import { FullscreenLayer } from '~/features/fullscreen/FullscreenLayer';
import { useRhythm } from '~/features/rhythm/rhythmTrackerContext';
import { useFullscreen } from '~/hooks/useFullscreen';
import { pinWallControls, pinWallEnhancedControls } from './pinWallControls';
import { PIN_WALL_ENHANCED_STRINGS } from './pinWallEnhancedStrings';
import { PIN_WALL_ANALYSER } from './pinWallLevels';
import { usePinWallScene } from './usePinWallScene';

export function PinWallPage() {
    const containerRef = useRef<HTMLDivElement>(null);
    const fullscreenRef = useRef<HTMLDivElement>(null);
    const fullscreen = useFullscreen(fullscreenRef);
    const hub = useAudioHub();
    const layersReader = useAudioHubLayers();
    const enhanced = useEnhancedGraphics();
    // Holds the superset of values (the Enhanced controls too), so toggling never loses a setting; the panel shows the
    // Enhanced section only while the flag is on.
    const { values, valuesRef, setValue, resetAll } = useControlValues(pinWallEnhancedControls);
    // The enhanced look's progress, undefined in standard mode. It changes a few times per toggle, never per frame.
    const [enhancedStatus, setEnhancedStatus] = useState<EnhancedGraphicsStatus | undefined>(undefined);
    const [slowNoticeShown, setSlowNoticeShown] = useState(false);

    const bassSource = useBassSource('pin-wall');
    // The wall's own analyser node, for the music's intensity; undefined until the engine has a source.
    const analyser = useAnalyser(PIN_WALL_ANALYSER);
    const rhythm = useRhythm();
    usePinWallScene(containerRef, {
        hub,
        layersReader,
        bassSource,
        analyser,
        rhythm,
        valuesRef,
        enhanced,
        onEnhancedStatus: (next) => {
            setEnhancedStatus(next);
            // Back to the standard look: forget the notice, so turning enhanced on again waits for the monitor to fire.
            if (next === undefined) setSlowNoticeShown(false);
        },
        // A dismissed notice stays dismissed for the page visit, however often the scene is rebuilt.
        onSlowFrames: () => setSlowNoticeShown(!isSlowNoticeDismissed()),
    });

    // While the enhanced look loads, the scene is hidden behind the loading orb, so a brief shader compile never looks
    // like a frozen page.
    const loading = enhancedStatus === 'loading';

    return (
        <>
            {/* The wrapper is the fullscreen target, so the browser hides every overlay outside it. It is React-owned and its
                className must stay a static string (useFullscreen adds the idle-cursor classes to it). The canvas host
                stays a separate child because useThreeScene appends and removes the canvas imperatively. */}
            <div ref={fullscreenRef} className="fixed inset-0 bg-black">
                <div ref={containerRef} className={loading ? 'absolute inset-0 invisible' : 'absolute inset-0'} />
                {loading && <LoadingOrb label={'Loading enhanced graphics'} />}
                <FullscreenLayer active={fullscreen.active} hint={fullscreen.hint} onExit={() => fullscreen.exit()} />
                {/* Inside the wrapper so it is also visible in fullscreen. The live region is always rendered, because
                    screen readers announce changes to a region that already exists, not one inserted with its text. */}
                <div role="status">
                    {slowNoticeShown && enhancedStatus !== undefined && (
                        <SlowFrameNotice onClose={() => setSlowNoticeShown(false)} />
                    )}
                </div>
            </div>
            {/* No camera props: the camera is part of the picture, so the panel shows no lock or Reset view. */}
            <ControlPanel
                definitions={enhanced ? pinWallEnhancedControls : pinWallControls}
                values={values}
                onChange={setValue}
                onResetAll={resetAll}
                fullscreenActive={fullscreen.active}
                onToggleFullscreen={() => fullscreen.toggle()}
                header={
                    <EnhancedGraphicsToggle
                        status={enhancedStatus}
                        description={PIN_WALL_ENHANCED_STRINGS.description}
                    />
                }
            />
        </>
    );
}
