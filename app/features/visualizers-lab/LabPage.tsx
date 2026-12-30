import { useEffect, useRef, useState, type RefObject } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '~/components/ui';
import { LabCanvas } from './LabCanvas';
import { LabControls } from './LabControls';
import { useLabParams } from './useLabParams';
import { useLabSettings } from './useLabSettings';
import { innerPulse } from './core/labReactions';
import { findPrototype, LAB_PROTOTYPES } from './core/prototypes';
import type { LabBudget, LabPrototype } from './core/labTypes';
import { SECTION_PHASE_LABELS } from '~/features/rhythm/sectionEnergy';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import type { ReactionSignals } from '~/features/visualizers/shared/reactions/rig/reactionSignals';

// DEV only (docs/plans/visualizer-lab): a page to compare the concept prototypes on the current audio source. The /lab
// route reaches it only through an `import.meta.env.DEV`-guarded lazy import, so production has none of it; e2e/lab.spec.ts
// checks the build for this value and the prototype labels.
export const LAB_DATA_VALUE = 'visualizer-lab';

// How often the readout redraws its meters. Slower than the frame rate on purpose: it is for reading, not watching.
const READOUT_INTERVAL_MS = 100;

export interface LabPageProps {
    // The concepts to offer; specs pass their own.
    prototypes?: readonly LabPrototype[];
}

export function LabPage({ prototypes = LAB_PROTOTYPES }: LabPageProps) {
    const [searchParams, setSearchParams] = useSearchParams();
    const selected = findPrototype(prototypes, searchParams.get('p'));
    const [budget, setBudget] = useState<LabBudget | undefined>(undefined);
    const signalsRef = useRef<HubSignals | null>(null);
    const reactionsRef = useRef<ReactionSignals | null>(null);
    const { settings, settingsRef, setSetting, resetSettings } = useLabSettings();
    const { values, paramsRef, setValue, reset } = useLabParams(selected);
    const unsupported = selected?.needsFloatTargets === true && budget !== undefined && !budget.halfFloat;

    return (
        <div data-lab={LAB_DATA_VALUE} className="fixed inset-0 bg-black">
            {selected && (
                <LabCanvas
                    key={selected.id}
                    prototype={selected}
                    signalsRef={signalsRef}
                    reactionsRef={reactionsRef}
                    onBudget={setBudget}
                    paramsRef={paramsRef}
                    settingsRef={settingsRef}
                />
            )}
            {/* The width leaves room for the sliders on the right; under `sm` they sit at the bottom instead. */}
            <div className="absolute left-3 top-3 flex flex-col gap-2 pr-3 sm:max-w-[calc(100%-20rem)]">
                {/* On its own dark plate, so the labels stay readable over a bright scene. */}
                <nav aria-label="Prototypes" className="flex w-fit flex-wrap gap-2 rounded-ui bg-surface-1/80 p-1">
                    {prototypes.map((prototype) => (
                        <Button
                            key={prototype.id}
                            size="sm"
                            variant="ghost"
                            aria-pressed={prototype.id === selected?.id}
                            onClick={() => setSearchParams({ p: prototype.id }, { replace: true })}
                        >
                            {prototype.label}
                        </Button>
                    ))}
                </nav>
                <LabReadout signalsRef={signalsRef} reactionsRef={reactionsRef} />
            </div>
            {selected && (
                <LabControls
                    settings={settings}
                    onSettingChange={setSetting}
                    controls={selected.controls}
                    values={values}
                    onChange={setValue}
                    onReset={() => {
                        resetSettings();
                        reset();
                    }}
                />
            )}
            {/* Always rendered, so a screen reader announces the notice when it appears. */}
            <div role="status" className="absolute inset-x-0 bottom-6 text-center text-sm text-text">
                {unsupported && `${selected.label} needs float render targets on this GPU`}
            </div>
        </div>
    );
}

// The meters of the readout: a label and how to read the value from the signals.
const READOUT_ROWS: ReadonlyArray<{ label: string; read: (signals: HubSignals) => number }> = [
    { label: 'Bass', read: (s) => Math.max(s.sub, s.bass) },
    { label: 'Bassline', read: (s) => s.bassline },
    { label: 'Kick', read: (s) => s.kickStrength },
    { label: 'Snare', read: (s) => s.snareStrength },
    { label: 'Hats', read: (s) => s.hats },
    { label: 'Lead', read: (s) => s.lead },
    // Full right after a song change, empty a second later.
    { label: 'Section', read: (s) => Math.max(0, 1 - s.sectionAge) },
    { label: 'Flash', read: (s) => s.flash },
];

// The meters of what the shared reactions make of them.
const REACTION_ROWS: ReadonlyArray<{ label: string; read: (reactions: ReactionSignals) => number }> = [
    { label: 'Swell', read: (r) => r.swell },
    { label: 'Core pulse', read: innerPulse },
];

// Shows whether each signal fired, so a quiet channel reads as a fact about the music rather than the prototype (risk
// K6). It writes the meters directly from a timer: per-frame values never go into React state.
function LabReadout({
    signalsRef,
    reactionsRef,
}: {
    signalsRef: RefObject<HubSignals | null>;
    reactionsRef: RefObject<ReactionSignals | null>;
}) {
    const metersRef = useRef<Array<HTMLMeterElement | null>>([]);
    const tempoRef = useRef<HTMLParagraphElement>(null);
    const phaseRef = useRef<HTMLParagraphElement>(null);

    useEffect(() => {
        const timer = window.setInterval(() => {
            const signals = signalsRef.current;
            const reactions = reactionsRef.current;
            READOUT_ROWS.forEach((row, index) => {
                const meter = metersRef.current[index];
                if (meter) meter.value = signals ? row.read(signals) : 0;
            });
            REACTION_ROWS.forEach((row, index) => {
                const meter = metersRef.current[READOUT_ROWS.length + index];
                if (meter) meter.value = reactions ? row.read(reactions) : 0;
            });
            if (phaseRef.current) {
                phaseRef.current.textContent = describePhase(reactions);
            }
            if (tempoRef.current) {
                tempoRef.current.textContent = describeTempo(signals);
            }
        }, READOUT_INTERVAL_MS);
        return () => window.clearInterval(timer);
    }, [signalsRef, reactionsRef]);

    return (
        <div className="flex w-48 flex-col gap-1 rounded-ui bg-surface-1/80 p-2 text-xs text-text-muted">
            {[...READOUT_ROWS, ...REACTION_ROWS].map((row, index) => (
                <label key={row.label} className="flex items-center justify-between gap-2">
                    {row.label}
                    <meter
                        ref={(element) => {
                            metersRef.current[index] = element;
                        }}
                        min={0}
                        max={1}
                        defaultValue={0}
                        className="w-24"
                    />
                </label>
            ))}
            <p ref={phaseRef}>{describePhase(null)}</p>
            <p ref={tempoRef}>{describeTempo(null)}</p>
        </div>
    );
}

export function describeTempo(signals: Readonly<HubSignals> | null): string {
    if (!signals || signals.tempo <= 0) return 'Tempo: unknown';
    return `Tempo: ${Math.round(signals.tempo)} BPM${signals.locked ? ', locked' : ''}`;
}

// Where the set is, as the shared reactions see it.
export function describePhase(reactions: ReactionSignals | null): string {
    return `Section phase: ${reactions ? SECTION_PHASE_LABELS[reactions.section.phase] : 'unknown'}`;
}
