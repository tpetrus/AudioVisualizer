import { LoadingOrb } from '~/components/LoadingOrb/LoadingOrb';
import { useCallback, useRef, useState } from 'react';
import { CharacterAttribution } from './CharacterAttribution';
import { DEFAULT_CHARACTER_ID, findCharacter } from './characterRegistry';
import { controlsForMotionPreference, dancingCharacterControls } from './dancingCharacterControls';
import { StrobePrompt } from './StrobePrompt';
import { getStrobePreference, setStrobePreference, shouldAskAboutStrobe } from './strobePreference';
import { useDancingCharacterScene, type DancingCharacterLoadStatus } from './useDancingCharacterScene';
import { FullscreenLayer } from '~/features/fullscreen/FullscreenLayer';
import { useFullscreen } from '~/hooks/useFullscreen';
import { ControlPanel } from '~/components/ControlPanel/ControlPanel';
import type { ControlValue } from '~/components/ControlPanel/controls';
import { useControlValues } from '~/components/ControlPanel/useControlValues';
import {
    EnhancedGraphicsToggle,
    type EnhancedGraphicsStatus,
} from '~/components/EnhancedGraphicsToggle/EnhancedGraphicsToggle';
import { isSlowNoticeDismissed } from '~/features/settings/frameRateMonitor';
import { SlowFrameNotice } from '~/features/settings/SlowFrameNotice';
import { useAudioDialogOpen } from '~/features/audio/audioDialogOpenContext';
import { useAnalyser } from '~/features/audio/useAudioState';
import { SECTION_LEVELS_ANALYSER } from '~/features/visualizers/shared/sectionLevels';
import { useRhythm } from '~/features/rhythm/rhythmTrackerContext';

export function DancingCharacterPage() {
    const containerRef = useRef<HTMLDivElement>(null);
    const fullscreenRef = useRef<HTMLDivElement>(null);
    const fullscreen = useFullscreen(fullscreenRef);
    const analyser = useAnalyser();
    // The scene's own node for the music's intensity; undefined until the engine has a source.
    const levelsAnalyser = useAnalyser(SECTION_LEVELS_ANALYSER);
    const rhythm = useRhythm();
    // The control table is chosen once on mount (reduced motion gets calmer defaults); useControlValues needs it stable.
    const [controls] = useState(() => controlsForMotionPreference());
    const { values, valuesRef, setValue, resetAll } = useControlValues(controls, () => ({
        strobe: getStrobePreference(),
    }));
    // Asked once, over the first visit. Not under reduced motion, which keeps the strobe off whatever the answer.
    const [askStrobe, setAskStrobe] = useState(() => controls === dancingCharacterControls && shouldAskAboutStrobe());
    const audioDialogOpen = useAudioDialogOpen();
    // Locked by default: the picture can't be dragged, rotated or zoomed until the lock button is clicked.
    const [cameraLocked, setCameraLocked] = useState(true);
    // True once the view has been moved away from its starting position (shows the reset-view button).
    const [viewChanged, setViewChanged] = useState(false);
    const [status, setStatus] = useState<DancingCharacterLoadStatus>('loading');
    const [characterProblem, setCharacterProblem] = useState<string | null>(null);
    // The enhanced look's progress, undefined in standard mode. It changes a few times per toggle, never per frame.
    const [enhancedStatus, setEnhancedStatus] = useState<EnhancedGraphicsStatus | undefined>(undefined);
    const [slowNoticeShown, setSlowNoticeShown] = useState(false);

    const { resetView } = useDancingCharacterScene(containerRef, {
        analyser,
        levelsAnalyser,
        rhythm,
        valuesRef,
        cameraLocked,
        // The reduced-motion table is the one that was chosen; the scene follows a later change of the preference itself.
        reducedMotion: controls !== dancingCharacterControls,
        onViewChanged: setViewChanged,
        onStatus: setStatus,
        onEnhancedStatus: (next) => {
            setEnhancedStatus(next);
            // Back to the standard look: forget the notice, so turning enhanced on again waits for the monitor to fire.
            if (next === undefined) setSlowNoticeShown(false);
        },
        // A dismissed notice stays dismissed for the page visit, however often the scene is rebuilt.
        onSlowFrames: () => setSlowNoticeShown(!isSlowNoticeDismissed()),
        // A failed choice puts the default back in the select and says why; a good load clears the message.
        onCharacterProblem: (message) => {
            setCharacterProblem(message);
            if (message !== null) setValue('character', DEFAULT_CHARACTER_ID);
        },
    });

    // The checkbox and the prompt write the same remembered choice.
    const changeControl = useCallback(
        (key: string, value: ControlValue) => {
            if (key === 'strobe') setStrobePreference(value === true);
            setValue(key, value);
        },
        [setValue],
    );

    // Resetting turns a strobe that was on off for good, but is no answer from someone who was never asked.
    const resetControls = useCallback(() => {
        if (getStrobePreference()) setStrobePreference(false);
        resetAll();
    }, [resetAll]);

    // Every character is credited, the default too: it is CC BY, so its credit must show wherever it does.
    const selected = findCharacter(values.character);

    // While the scene or its enhanced look loads, the scene is hidden behind the loading orb: switching the look on can
    // freeze the page for a moment while its shaders compile, and a frozen frame looks broken; the orb keeps pulsing.
    const loading = status === 'loading' || enhancedStatus === 'loading';

    return (
        <>
            {/* The wrapper is the fullscreen target, so the browser hides every overlay outside it. It is React-owned and its
                className must stay a static string (useFullscreen adds the idle-cursor classes to it). The canvas host
                stays a separate child because useThreeScene appends and removes the canvas imperatively. */}
            <div ref={fullscreenRef} className="fixed inset-0 bg-black">
                <div ref={containerRef} className={loading ? 'absolute inset-0 invisible' : 'absolute inset-0'} />
                {loading && (
                    <LoadingOrb label={status === 'loading' ? 'Loading the dancer' : 'Loading enhanced graphics'} />
                )}
                <FullscreenLayer active={fullscreen.active} hint={fullscreen.hint} onExit={() => fullscreen.exit()} />
                {/* Inside the wrapper so it is also visible in fullscreen. The live region is always rendered, because
                    screen readers announce changes to a region that already exists, not one inserted with its text.
                    It never takes focus. */}
                <div role="status">
                    {slowNoticeShown && enhancedStatus !== undefined && (
                        <SlowFrameNotice onClose={() => setSlowNoticeShown(false)} />
                    )}
                </div>
            </div>
            {!fullscreen.active && status === 'modelFailed' && (
                <p
                    role="status"
                    className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-ui bg-surface-0/70 px-4 py-2 text-center text-text"
                >
                    The dancer couldn&apos;t be loaded. Try reloading the page.
                </p>
            )}
            {!fullscreen.active && characterProblem !== null && (
                <p
                    role="status"
                    className="fixed top-4 left-1/2 -translate-x-1/2 rounded-ui bg-surface-0/70 px-4 py-2 text-center text-text"
                >
                    {characterProblem}
                </p>
            )}
            {!fullscreen.active && selected && <CharacterAttribution character={selected} />}
            <ControlPanel
                definitions={controls}
                values={values}
                onChange={changeControl}
                onResetAll={resetControls}
                cameraLocked={cameraLocked}
                onCameraLockedChange={setCameraLocked}
                viewChanged={viewChanged}
                onResetView={resetView}
                fullscreenActive={fullscreen.active}
                onToggleFullscreen={() => fullscreen.toggle()}
                header={<EnhancedGraphicsToggle status={enhancedStatus} />}
            />
            {askStrobe && !audioDialogOpen && (
                <StrobePrompt
                    onAnswer={(on) => {
                        changeControl('strobe', on);
                        setAskStrobe(false);
                    }}
                />
            )}
        </>
    );
}
