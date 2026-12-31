// What debug:viz can record: the landing page's visualizers and the DEV-only lab's concepts. Both lists are read from
// the app, so a new visualizer or concept is recordable without editing the script. Kept apart from run.ts so the rules
// can be tested without a browser. Not part of the app bundle.

import type { TelemetryTable } from '../../app/features/audio/devTelemetrySummary';
import { VISUALIZATIONS } from '../../app/features/landing/visualizations';
import { LAB_PROTOTYPES } from '../../app/features/visualizers-lab/core/prototypes';

export type TargetKind = 'landing' | 'lab';

export interface Target {
    name: string;
    kind: TargetKind;
    // The URL path, with its query, that shows it.
    path: string;
}

// A name in both groups would silently record the landing one; the spec fails when that happens.
export const TARGETS: readonly Target[] = [
    ...VISUALIZATIONS.map(({ to }): Target => ({ name: to.replace(/^\//, ''), kind: 'landing', path: to })),
    ...LAB_PROTOTYPES.map(({ id }): Target => ({ name: id, kind: 'lab', path: `/lab?p=${id}` })),
];

export function findTarget(name: string): Target | undefined {
    return TARGETS.find((target) => target.name === name);
}

export function unknownTargetMessage(name: string): string {
    const names = TARGETS.map((target) => (target.kind === 'lab' ? `${target.name} (lab)` : target.name));
    return `Unknown visualizer "${name}". Valid names: ${names.join(', ')}`;
}

export interface TargetRequest {
    viz: string;
    then: string | undefined;
    reselect: number;
    character: string | undefined;
}

// The target of --viz, or the one-line reason the request cannot run. Checked before a server or browser starts.
export function resolveRequest({ viz, then, reselect, character }: TargetRequest): Target | string {
    const target = findTarget(viz);
    if (!target) return unknownTargetMessage(viz);
    const next = then === undefined ? undefined : findTarget(then);
    if (then !== undefined && !next) return unknownTargetMessage(then);

    // All three drive the page through things only the landing visualizers have.
    if (then !== undefined && (target.kind === 'lab' || next?.kind === 'lab')) {
        return '--then cannot be used with a lab concept: it moves between visualizers through the landing page cards, which the lab does not have. Record each one in a separate run.';
    }
    if (target.kind === 'lab' && reselect > 1) {
        return '--reselect above 1 cannot be used with a lab concept: choosing the track again needs the full settings panel, which the lab does not have. Use separate runs.';
    }
    if (target.kind === 'lab' && character !== undefined) {
        return '--character cannot be used with a lab concept: it needs the settings panel of dancing-character. Record that visualizer in a separate run.';
    }
    return target;
}

// The lab probe's columns that show the shared reactions reached the concept at all.
const LAB_REACTION_COLUMNS = ['lab.swell', 'lab.kicks'];

// One warning for each reaction column that is missing or never rose. A constant value counts as dead even above zero:
// kicks is a running count, so a count that never moves means no kick arrived during this recording.
export function deadColumnWarnings(table: TelemetryTable): string[] {
    const warnings: string[] = [];
    for (const name of LAB_REACTION_COLUMNS) {
        const column = table.columns.indexOf(name);
        if (column < 0) {
            warnings.push(`Warning: ${name} is missing from the recording.`);
            continue;
        }
        const rose = table.rows.some((row, index) => index > 0 && row[column] > table.rows[index - 1][column]);
        if (!rose) {
            const first = table.rows[0]?.[column] ?? 0;
            warnings.push(`Warning: ${name} never rose during the recording (it starts at ${first}).`);
        }
    }
    return warnings;
}
