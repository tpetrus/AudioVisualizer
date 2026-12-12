import type { SectionEnergyConfig } from '../../app/features/rhythm/sectionEnergy';
import { PHASE_NAMES, pct, type Summary, type SpanStudy, type TrackScore } from './scoring';
import { acceptanceFailures } from './scoring';

export interface TrackReport {
    score: TrackScore;
    spans: SpanStudy[];
}

function pad(text: string, width: number): string {
    return text.length >= width ? text : text + ' '.repeat(width - text.length);
}

// The text report: per-span means, per-track scores, then the summary and the verdict.
export function formatReport(
    reports: readonly TrackReport[],
    summary: Summary,
    overrides: Readonly<Record<string, number>>,
    config?: SectionEnergyConfig,
): string {
    const lines: string[] = [];
    const set = Object.entries(overrides).map(([name, value]) => `${name}=${value}`);
    if (set.length > 0) lines.push(`overrides: ${set.join(' ')}`, '');
    if (config) lines.push(`config: ${JSON.stringify(config)}`, '');
    for (const { score, spans } of reports) {
        lines.push(`== ${score.track}: agreement ${pct(score.agreement)} over ${score.labelledTicks} labelled ticks`);
        lines.push('   span (s)         label      level  trend  hiTrnd onsets presence high   start-latency');
        spans.forEach((span, i) => {
            const latency = score.startLatencies[i];
            lines.push(
                `   ${pad(`${span.start.toFixed(1)}-${span.end.toFixed(1)}`, 15)}  ${pad(PHASE_NAMES[span.phase], 9)}  ` +
                    `${span.level.toFixed(2)}  ${span.trend.toFixed(2).padStart(5)}  ${span.highTrend.toFixed(2).padStart(5)}  ` +
                    `${span.onsetRate.toFixed(2)}   ${span.presence.toFixed(2)}     ${span.high.toFixed(2)}   ` +
                    `${latency.detected ? `${latency.seconds.toFixed(1)} s` : 'missed'}`,
            );
        });
        for (const drop of score.dropLatencies) {
            lines.push(
                `   drop at ${drop.start.toFixed(1)} s: peak after ${drop.seconds === null ? 'never' : `${drop.seconds.toFixed(1)} s`}`,
            );
        }
        lines.push('');
    }
    lines.push('== summary');
    lines.push(
        `   agreement overall ${pct(summary.overall)}; ${summary.perTrack.map((t) => `${t.track} ${pct(t.agreement)}`).join(', ')}`,
    );
    lines.push(`   recall ${PHASE_NAMES.map((name, i) => `${name} ${pct(summary.recall[i])}`).join(', ')}`);
    lines.push(
        `   median phase-start latency ${summary.medianStartLatency.toFixed(1)} s; worst drop-to-peak ${summary.worstDropLatency.toFixed(1)} s`,
    );
    const failures = acceptanceFailures(summary);
    lines.push(failures.length === 0 ? '   AC2: PASS' : `   AC2: FAIL (${failures.join('; ')})`);
    return lines.join('\n');
}
