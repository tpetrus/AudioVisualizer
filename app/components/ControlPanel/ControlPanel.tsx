import { type ReactNode, useMemo, useState } from 'react';
import { Badge, Button, Checkbox, IconButton, SettingRow, SettingsDisclosure, SettingsGroup } from '~/components/ui';
import { ControlInput } from './ControlInput';
import { type ControlDefinition, type ControlValue, groupBySection, isModified, isShown } from './controls';
import styles from './ControlPanel.module.css';
import { PerformanceStats } from '~/components/PerformanceStats/PerformanceStats';
import { RhythmStats } from '~/components/RhythmStats/RhythmStats';
import { AudioSourceDialog } from '~/features/audio/components/AudioSourceDialog';
import { FULLSCREEN_STRINGS } from '~/features/fullscreen/strings';
import { FULLSCREEN_TOGGLE_ATTRIBUTE } from '~/features/fullscreen/types';

interface ControlPanelProps {
    definitions: readonly ControlDefinition[];
    values: Readonly<Record<string, ControlValue>>;
    onChange: (key: string, value: ControlValue) => void;
    onResetAll: () => void;
    cameraLocked: boolean;
    onCameraLockedChange: (locked: boolean) => void;
    viewChanged: boolean;
    onResetView: () => void;
    fullscreenActive?: boolean;
    // The fullscreen button only exists when the page passes this.
    onToggleFullscreen?: () => void;
    // Extra content at the top of the open panel, above the first section and outside the control table.
    header?: ReactNode;
}

export function ControlPanel({
    definitions,
    values,
    onChange,
    onResetAll,
    cameraLocked,
    onCameraLockedChange,
    viewChanged,
    onResetView,
    fullscreenActive = false,
    onToggleFullscreen,
    header,
}: ControlPanelProps) {
    const [collapsed, setCollapsed] = useState(true);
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
            {/* Hidden rather than unmounted while fullscreen, so the open sections, stats toggles and dialog state
                survive and come back as they were. */}
            <div className={collapsed ? styles.panel : `${styles.panel} ${styles.open}`} hidden={fullscreenActive}>
                <div className={styles.bar}>
                    <IconButton
                        className={styles.iconButton}
                        onClick={() => onCameraLockedChange(!cameraLocked)}
                        aria-pressed={cameraLocked}
                        aria-label={cameraLocked ? 'Camera locked. Click to unlock' : 'Camera unlocked. Click to lock'}
                        title={
                            cameraLocked
                                ? 'View locked: the picture cannot be dragged, rotated or zoomed. Click to unlock it.'
                                : 'View unlocked: drag to rotate, right-drag to pan, scroll to zoom. Click to lock the view in place.'
                        }
                    >
                        {cameraLocked ? '🔒' : '🔓'}
                    </IconButton>
                    {viewChanged && (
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
                    <Button size="sm" className={styles.toggle} onClick={() => setCollapsed((current) => !current)}>
                        {collapsed ? '☰ Settings' : '✕ Close'}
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

                {!collapsed && (
                    <div>
                        {header}
                        <SettingsGroup
                            variant="flush"
                            title="Settings"
                            hideTitle
                            className={styles.settings}
                            footer={
                                <>
                                    <Button size="sm" className={styles.reset} onClick={onResetAll}>
                                        Reset all
                                    </Button>
                                    <Button size="sm" className={styles.reset} onClick={() => setAudioDialogOpen(true)}>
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
                                        summaryExtra={
                                            modifiedCount > 0 && (
                                                <span title="Settings changed from their defaults">
                                                    <Badge tone="warning">{modifiedCount} changed</Badge>
                                                </span>
                                            )
                                        }
                                        open={openSections.has(section.name)}
                                        onToggle={(open) => onSectionToggle(section.name, open)}
                                    >
                                        {section.controls
                                            .filter((definition) => isShown(definition, values))
                                            .map((definition) => {
                                                const value = values[definition.key];
                                                return (
                                                    <SettingRow
                                                        key={definition.key}
                                                        label={definition.label}
                                                        controlId={definition.key}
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
                                    </SettingsDisclosure>
                                );
                            })}
                        </SettingsGroup>
                    </div>
                )}
            </div>

            {!fullscreenActive && showStats && <PerformanceStats />}
            {!fullscreenActive && showRhythm && <RhythmStats />}
            {!fullscreenActive && audioDialogOpen && <AudioSourceDialog onClose={() => setAudioDialogOpen(false)} />}
        </>
    );
}
