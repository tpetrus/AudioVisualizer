import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
    animates,
    Badge,
    Button,
    Checkbox,
    IconButton,
    SettingRow,
    SettingsDisclosure,
    SettingsGroup,
} from '~/components/ui';
import { ControlInput } from './ControlInput';
import { type ControlDefinition, type ControlValue, groupBySection, isModified, isShown } from './controls';
import styles from './ControlPanel.module.css';
import { PerformanceStats } from '~/components/PerformanceStats/PerformanceStats';
import { RhythmStats } from '~/components/RhythmStats/RhythmStats';
import { AudioSourceDialog } from '~/features/audio/components/AudioSourceDialog';
import { FULLSCREEN_STRINGS } from '~/features/fullscreen/strings';
import { FULLSCREEN_TOGGLE_ATTRIBUTE } from '~/features/fullscreen/types';

// The panel's open and close steps; see the comment in ControlPanel.
type PanelPhase = 'closed' | 'pinning' | 'widening' | 'open' | 'fading' | 'narrowing';

interface ControlPanelProps {
    definitions: readonly ControlDefinition[];
    values: Readonly<Record<string, ControlValue>>;
    onChange: (key: string, value: ControlValue) => void;
    onResetAll: () => void;
    // The camera lock and reset-view buttons exist only when the page passes onCameraLockedChange and onResetView. A
    // scene whose view cannot be moved (spinning-vortex flies a fixed path) leaves all four out.
    cameraLocked?: boolean;
    onCameraLockedChange?: (locked: boolean) => void;
    viewChanged?: boolean;
    onResetView?: () => void;
    fullscreenActive?: boolean;
    // The fullscreen button only exists when the page passes this.
    onToggleFullscreen?: () => void;
    // Extra content at the top of the open panel, above the first section and outside the control table.
    header?: ReactNode;
    // A page's own readout, shown above the rhythm stats while "Show rhythm stats" is on (and not in fullscreen).
    rhythmExtra?: ReactNode;
}

export function ControlPanel({
    definitions,
    values,
    onChange,
    onResetAll,
    cameraLocked = true,
    onCameraLockedChange,
    viewChanged = false,
    onResetView,
    fullscreenActive = false,
    onToggleFullscreen,
    header,
    rhythmExtra,
}: ControlPanelProps) {
    // Opening and closing run in steps, so the width animates between two pixel widths. A width transition from or to
    // "auto" keeps re-measuring auto against the contents being added or removed: the panel overshot, then shrank.
    //   closed -> pinning: the bar's width is pinned in pixels with transitions off, and remembered.
    //   pinning -> widening (next frame): the open width (360px) applies and the width animates to it.
    //   widening -> open (next frame): the contents mount, unroll from no height and fade in.
    //   open -> fading: the contents fade out and fold up to no height (200 ms).
    //   fading -> narrowing: the contents unmount and the width animates back to the remembered pixel width (200 ms).
    //   narrowing -> closed: the pinned width is released.
    const [phase, setPhase] = useState<PanelPhase>('closed');
    const [barWidth, setBarWidth] = useState(0);
    const panelRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (phase === 'pinning' || phase === 'widening') {
            const frame = window.requestAnimationFrame(() => setPhase(phase === 'pinning' ? 'widening' : 'open'));
            return () => window.cancelAnimationFrame(frame);
        }
        if (phase === 'fading' || phase === 'narrowing') {
            const timer = window.setTimeout(() => setPhase(phase === 'fading' ? 'narrowing' : 'closed'), 200);
            return () => window.clearTimeout(timer);
        }
    }, [phase]);

    // A click while it opens closes it again, and a click while it closes opens it again.
    const toggleOpen = () => {
        if (!animates()) {
            setPhase((current) => (current === 'open' ? 'closed' : 'open'));
        } else if (phase === 'closed') {
            // Rounded up from the exact width: offsetWidth rounds down, and even a fraction of a pixel too narrow
            // wraps the Settings label onto two lines.
            setBarWidth(Math.ceil(panelRef.current?.getBoundingClientRect().width ?? 0));
            setPhase('pinning');
        } else if (phase === 'open') {
            setPhase('fading');
        } else if (phase === 'fading' || phase === 'narrowing') {
            setPhase(phase === 'fading' ? 'open' : 'widening');
        } else {
            setPhase('closed');
        }
    };

    const wide = phase === 'widening' || phase === 'open' || phase === 'fading';
    const contentShown = phase === 'open' || phase === 'fading';
    const panelStyle =
        phase === 'pinning'
            ? { width: barWidth, transition: 'none' }
            : phase === 'narrowing'
              ? { width: barWidth }
              : undefined;
    const [showStats, setShowStats] = useState(false);
    const [showRhythm, setShowRhythm] = useState(false);
    const [audioDialogOpen, setAudioDialogOpen] = useState(false);
    const sections = useMemo(() => groupBySection(definitions), [definitions]);
    // Start with just the first section open so the panel stays short.
    const [openSections, setOpenSections] = useState<ReadonlySet<string>>(
        () => new Set(sections.slice(0, 1).map((section) => section.name)),
    );

    const onSectionToggle = (name: string, open: boolean) => {
        setOpenSections((current) => {
            if (current.has(name) === open) {
                return current;
            }
            const next = new Set(current);
            if (open) {
                next.add(name);
            } else {
                next.delete(name);
            }
            return next;
        });
    };

    const fullscreenLabel = fullscreenActive ? FULLSCREEN_STRINGS.exit : FULLSCREEN_STRINGS.enter;
    const fullscreenToggleAttribute = { [FULLSCREEN_TOGGLE_ATTRIBUTE]: '' };

    return (
        <>
            {/* The way back to the landing page, top left. Its box has the panel's padding and button size, so it lines
                up with the panel's bar on the right. Gone in fullscreen, like the panel. */}
            {!fullscreenActive && (
                <div className="fixed top-3 left-3 z-10 rounded-ui bg-surface-1/90 p-3">
                    <Link
                        to="/"
                        aria-label="Back to home"
                        title="Back to home"
                        className="inline-flex size-8 items-center justify-center rounded-ui text-text-muted transition-colors hover:bg-border hover:text-text motion-reduce:transition-none"
                    >
                        <svg
                            viewBox="0 0 16 16"
                            width="16"
                            height="16"
                            aria-hidden="true"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        >
                            <path d="M13 8H3M7.5 3.5 3 8l4.5 4.5" />
                        </svg>
                    </Link>
                </div>
            )}
            {/* Hidden rather than unmounted while fullscreen, so the open sections, stats toggles and dialog state
                survive and come back as they were. */}
            <div
                ref={panelRef}
                className={wide ? `${styles.panel} ${styles.open}` : styles.panel}
                style={panelStyle}
                hidden={fullscreenActive}
            >
                <div className={styles.bar}>
                    {onCameraLockedChange && (
                        <IconButton
                            className={styles.iconButton}
                            onClick={() => onCameraLockedChange(!cameraLocked)}
                            aria-pressed={cameraLocked}
                            aria-label={
                                cameraLocked ? 'Camera locked. Click to unlock' : 'Camera unlocked. Click to lock'
                            }
                            title={
                                cameraLocked
                                    ? 'View locked: the picture cannot be dragged, rotated or zoomed. Click to unlock it.'
                                    : 'View unlocked: drag to rotate, right-drag to pan, scroll to zoom. Click to lock the view in place.'
                            }
                        >
                            {cameraLocked ? '🔒' : '🔓'}
                        </IconButton>
                    )}
                    {viewChanged && onResetView && (
                        <IconButton
                            className={styles.iconButton}
                            onClick={onResetView}
                            title="Reset view: put the picture back where it started"
                            aria-label="Reset view"
                        >
                            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                                <circle cx="8" cy="8" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
                                <path d="M8 0v3M8 13v3M0 8h3M13 8h3" stroke="currentColor" strokeWidth="1.5" />
                            </svg>
                        </IconButton>
                    )}
                    <Button size="sm" className={styles.toggle} onClick={toggleOpen}>
                        {phase === 'open' ? '✕ Close' : '☰ Settings'}
                    </Button>
                    {onToggleFullscreen && (
                        <IconButton
                            className={styles.iconButton}
                            onClick={onToggleFullscreen}
                            aria-label={fullscreenLabel}
                            title={fullscreenLabel}
                            {...fullscreenToggleAttribute}
                        >
                            <svg
                                viewBox="0 0 16 16"
                                width="16"
                                height="16"
                                aria-hidden="true"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.5"
                            >
                                {fullscreenActive ? (
                                    <path d="M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4" />
                                ) : (
                                    <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
                                )}
                            </svg>
                        </IconButton>
                    )}
                </div>

                {contentShown && (
                    // The outer box grows from no height as it mounts and folds back to none while fading, so the
                    // menu unrolls and rolls up; the inner one fades.
                    <div className={phase === 'fading' ? `${styles.contents} ${styles.folding}` : styles.contents}>
                        <div
                            className={`mt-3 flex flex-col gap-3 motion-reduce:animate-none ${
                                phase === 'fading' ? 'animate-dialog-out' : 'animate-dialog-in'
                            }`}
                        >
                            {/* The page's header (the Graphics toggle) gets a card like the sections, so the panel reads as
                            one stack of blocks with room between them, as the audio source dialog does. */}
                            {header && <div className="rounded-ui bg-surface-2/40 p-3">{header}</div>}
                            <SettingsGroup
                                variant="flush"
                                title="Settings"
                                hideTitle
                                footer={
                                    <>
                                        <Button className={styles.reset} onClick={onResetAll}>
                                            Reset all
                                        </Button>
                                        <Button className={styles.reset} onClick={() => setAudioDialogOpen(true)}>
                                            Audio settings
                                        </Button>
                                        <Checkbox
                                            className={styles.statsToggle}
                                            checked={showStats}
                                            onCheckedChange={setShowStats}
                                            label="Show performance stats"
                                        />
                                        <Checkbox
                                            className={styles.statsToggle}
                                            checked={showRhythm}
                                            onCheckedChange={setShowRhythm}
                                            label="Show rhythm stats"
                                        />
                                    </>
                                }
                            >
                                {sections.map((section) => {
                                    const modifiedCount = section.controls.filter((definition) =>
                                        isModified(definition, values[definition.key]),
                                    ).length;
                                    return (
                                        <SettingsDisclosure
                                            key={section.name}
                                            kind="section"
                                            summary={section.name}
                                            badge={
                                                modifiedCount > 0 && (
                                                    <span title="Settings changed from their defaults">
                                                        <Badge tone="warning">{modifiedCount} changed</Badge>
                                                    </span>
                                                )
                                            }
                                            open={openSections.has(section.name)}
                                            onToggle={(open) => onSectionToggle(section.name, open)}
                                        >
                                            {/* A rule between settings, so each label, control and value read as one unit. */}
                                            <div className="divide-y divide-border/40">
                                                {section.controls
                                                    .filter((definition) => isShown(definition, values))
                                                    .map((definition) => {
                                                        const value = values[definition.key];
                                                        return (
                                                            <SettingRow
                                                                key={definition.key}
                                                                className="py-2"
                                                                label={definition.label}
                                                                controlId={definition.key}
                                                                hint={definition.hint}
                                                                value={definition.type === 'range' ? value : undefined}
                                                                action={
                                                                    // Hidden rather than removed, so the row keeps its width
                                                                    // when the reset button appears.
                                                                    <IconButton
                                                                        size="sm"
                                                                        className={styles.fieldReset}
                                                                        title="Reset to default"
                                                                        aria-label={`Reset ${definition.label} to default`}
                                                                        style={{
                                                                            visibility: isModified(definition, value)
                                                                                ? 'visible'
                                                                                : 'hidden',
                                                                        }}
                                                                        onClick={() =>
                                                                            onChange(definition.key, definition.default)
                                                                        }
                                                                    >
                                                                        ↺
                                                                    </IconButton>
                                                                }
                                                            >
                                                                <ControlInput
                                                                    definition={definition}
                                                                    value={value}
                                                                    onChange={(next) => onChange(definition.key, next)}
                                                                />
                                                            </SettingRow>
                                                        );
                                                    })}
                                            </div>
                                        </SettingsDisclosure>
                                    );
                                })}
                            </SettingsGroup>
                        </div>
                    </div>
                )}
            </div>

            {!fullscreenActive && showStats && <PerformanceStats />}
            {!fullscreenActive && showRhythm && rhythmExtra && (
                // Its own fixed box directly above the rhythm stats (bottom-3 plus their height and a gap).
                <div className="pointer-events-none fixed bottom-48 right-3 z-10 w-56">{rhythmExtra}</div>
            )}
            {!fullscreenActive && showRhythm && <RhythmStats />}
            {!fullscreenActive && audioDialogOpen && <AudioSourceDialog onClose={() => setAudioDialogOpen(false)} />}
        </>
    );
}
