import { useEffect, useState } from 'react';
import { SECTION_PHASE_LABELS } from '~/features/rhythm/sectionEnergy';
import type { SectionReadout } from './bassInkBounce';

// How often the readout updates; the scene changes the values every frame, a readout needs no more than this.
const SAMPLE_INTERVAL_MS = 100;
const BOUNCE_MODE_LABELS = ['beats', 'phase', 'swell'] as const;

interface Reading {
    level: number;
    trend: number;
    phase: number;
    bounceMode: number;
}

// Debug readout of bass ink's section energy: the section phase, the energy level and trend, and which bounce mode is
// leading. Read-only; it copies the scene's mutated readout into state a few times a second.
export function SectionStats({ section }: { section: SectionReadout }) {
    const [reading, setReading] = useState<Reading>(() => ({ ...section }));

    useEffect(() => {
        const timer = window.setInterval(() => {
            setReading({
                level: section.level,
                trend: section.trend,
                phase: section.phase,
                bounceMode: section.bounceMode,
            });
        }, SAMPLE_INTERVAL_MS);
        return () => window.clearInterval(timer);
    }, [section]);

    const trend = `${reading.trend >= 0 ? '+' : '-'}${Math.abs(reading.trend).toFixed(2)}`;
    return (
        <div className="rounded-ui bg-surface-0/80 px-2.5 py-2 font-mono text-xs text-success">
            <div>
                <b>Section</b> · {SECTION_PHASE_LABELS[reading.phase]}
            </div>
            <div className="mt-1 flex items-center gap-1.5">
                <span className="w-8">level</span>
                <div className="h-1.5 flex-1 rounded-ui bg-surface-2">
                    <div className="h-full rounded-ui bg-success" style={{ width: percent(reading.level) }} />
                </div>
                <span>{percent(reading.level)}</span>
            </div>
            <div>trend {trend}</div>
            <div>bounce: {BOUNCE_MODE_LABELS[reading.bounceMode]}</div>
        </div>
    );
}

function percent(fraction: number): string {
    return `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`;
}
