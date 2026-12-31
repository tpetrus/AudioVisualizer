import { describe, expect, it } from 'vitest';
import { VISUALIZATIONS } from '../../app/features/landing/visualizations';
import { LAB_PROTOTYPES } from '../../app/features/visualizers-lab/core/prototypes';
import { playFolderName } from './args';
import { deadColumnWarnings, findTarget, resolveRequest, TARGETS, type TargetRequest } from './targets';

const LAB = LAB_PROTOTYPES[0].id;

function request(overrides: Partial<TargetRequest> = {}): TargetRequest {
    return { viz: 'bass-ink', then: undefined, reselect: 1, character: undefined, ...overrides };
}

describe('TARGETS', () => {
    it('holds every landing visualizer and every lab concept', () => {
        expect(TARGETS.map((target) => target.name)).toEqual([
            ...VISUALIZATIONS.map((visualization) => visualization.to.slice(1)),
            ...LAB_PROTOTYPES.map((prototype) => prototype.id),
        ]);
    });

    it('has no name in both groups', () => {
        const names = TARGETS.map((target) => target.name);
        expect(new Set(names).size).toBe(names.length);
    });

    it('only has names that are safe in a folder name', () => {
        for (const { name } of TARGETS) {
            expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
            expect(playFolderName(name, 'a.wav', 'S', 1, 1)).toBe(`${name}-a-S`);
        }
    });

    it('opens a landing visualizer at its route and a lab concept through ?p=', () => {
        expect(findTarget('bass-ink')).toEqual({ name: 'bass-ink', kind: 'landing', path: '/bass-ink' });
        expect(findTarget(LAB)).toEqual({ name: LAB, kind: 'lab', path: `/lab?p=${LAB}` });
        expect(findTarget('lab')).toBeUndefined();
    });
});

describe('resolveRequest', () => {
    it('returns the target of --viz', () => {
        expect(resolveRequest(request())).toBe(findTarget('bass-ink'));
        expect(resolveRequest(request({ viz: LAB }))).toBe(findTarget(LAB));
    });

    it.each([request({ viz: 'nope' }), request({ then: 'nope' })])(
        'lists every name on one line for an unknown one (%j)',
        (unknown) => {
            const message = resolveRequest(unknown);
            expect(message).toContain('Unknown visualizer "nope". Valid names: cubes, ');
            expect(message).toContain(`${LAB} (lab)`);
            expect(message).not.toContain('bass-ink (lab)');
            expect(message).not.toContain('\n');
            for (const { name } of TARGETS) expect(message).toContain(name);
        },
    );

    it.each([
        ['--then from a lab concept', request({ viz: LAB, then: 'cubes' }), '--then'],
        ['--then to a lab concept', request({ then: LAB }), '--then'],
        ['--then between lab concepts', request({ viz: LAB, then: LAB }), '--then'],
        ['--reselect above 1', request({ viz: LAB, reselect: 2 }), '--reselect'],
        ['--character', request({ viz: LAB, character: 'detective' }), '--character'],
    ])('rejects %s and says to use separate runs', (_label, rejected, flag) => {
        const message = resolveRequest(rejected);
        expect(message).toContain(`${flag} `);
        expect(message).toContain('lab concept: ');
        expect(message).toMatch(/separate run/);
    });

    it('leaves the same options alone for landing visualizers', () => {
        expect(resolveRequest(request({ then: 'cubes' }))).toBe(findTarget('bass-ink'));
        expect(resolveRequest(request({ reselect: 3 }))).toBe(findTarget('bass-ink'));
        expect(resolveRequest(request({ character: 'detective' }))).toBe(findTarget('bass-ink'));
    });
});

describe('deadColumnWarnings', () => {
    const table = (rows: number[][]) => ({ columns: ['t', 'lab.swell', 'lab.kicks'], rows });

    it('is quiet when both columns rise', () => {
        const active = table([
            [0, 0, 0],
            [1, 0.5, 1],
            [2, 0.2, 1],
        ]);
        expect(deadColumnWarnings(active)).toEqual([]);
    });

    it('names each missing column', () => {
        expect(deadColumnWarnings({ columns: ['t', 'layers.kick'], rows: [[0, 1]] })).toEqual([
            'Warning: lab.swell is missing from the recording.',
            'Warning: lab.kicks is missing from the recording.',
        ]);
    });

    it('warns for columns that stay at zero', () => {
        const zero = table([
            [0, 0, 0],
            [1, 0, 0],
        ]);
        expect(deadColumnWarnings(zero)).toEqual([
            'Warning: lab.swell never rose during the recording (it starts at 0).',
            'Warning: lab.kicks never rose during the recording (it starts at 0).',
        ]);
    });

    it('counts a column that is above zero but never rises as dead', () => {
        const stuck = table([
            [0, 0.9, 7],
            [1, 0.4, 7],
        ]);
        expect(deadColumnWarnings(stuck)).toEqual([
            'Warning: lab.swell never rose during the recording (it starts at 0.9).',
            'Warning: lab.kicks never rose during the recording (it starts at 7).',
        ]);
    });
});
