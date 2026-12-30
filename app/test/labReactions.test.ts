import { describe, expect, it } from 'vitest';
import { bodySwell, fineMotion, kickLevel } from '~/features/visualizers-lab/core/labReactions';
import type { LabFrame } from '~/features/visualizers-lab/core/labTypes';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { labReactionChecks, type LabReactionSubject } from './labReactions';

type Values = Record<string, number>;
type Break = (signals: Readonly<HubSignals>, frame: Readonly<LabFrame>, values: Values) => void;

// A concept that follows every rule, with `broken` applied on top of what it computed.
function concept(broken: Break = () => {}, extra: Partial<LabReactionSubject> = {}): LabReactionSubject {
    return {
        create() {
            const values: Values = {
                body: 0,
                ring: 0,
                beads: 0,
                speed: 0,
                flip: 0,
                light: 1,
                glint: 0,
                shake: 0,
                extra: 0,
            };
            return {
                step(signals, _dt, frame) {
                    const { reactions } = frame;
                    values.body = bodySwell(frame);
                    values.ring = kickLevel(reactions, 6);
                    values.beads = fineMotion(reactions);
                    values.speed = reactions.phaseScale;
                    values.flip = Math.max(0, 1 - reactions.shape.transitionAge);
                    values.light = 1 + signals.flash;
                    values.glint = frame.glint;
                    values.shake = frame.reducedMotion ? 0 : reactions.high;
                    broken(signals, frame, values);
                },
                read: () => values,
            };
        },
        moves: {
            swell: { output: 'body', range: 1, direction: 1 },
            kick: { output: 'ring', range: 1, direction: 1 },
            high: { output: 'beads', range: 1, direction: 1 },
            phase: { output: 'speed', range: 1, direction: 1 },
            cue: { output: 'flip', range: 1, direction: 1 },
        },
        sceneLight: ['light'],
        glints: ['glint'],
        wobbles: ['shake'],
        ...extra,
    };
}

// The rules a concept breaks, by the start of their names.
function broken(subject: LabReactionSubject, focused: boolean): string[] {
    return Object.entries(labReactionChecks(subject, focused))
        .filter(([, check]) => {
            try {
                check();
                return false;
            } catch {
                return true;
            }
        })
        .map(([name]) => name.split(' ')[0]);
}

describe.each([true, false])('labReactionChecks (focused %s)', (focused) => {
    it('accept a concept that follows the rules', () => {
        expect(broken(concept(), focused)).toEqual([]);
    });

    const lights: [string, Break][] = [
        ['the beat', ({ beatPhase }, _, v) => void (v.light += beatPhase < 0.1 ? 1 : 0)],
        ['time', ({ time }, _, v) => void (v.light += 0.1 * Math.sin(time * 20))],
        ['the snare', ({ snareStrength }, _, v) => void (v.light += snareStrength)],
        ['the lead', ({ lead }, _, v) => void (v.light += lead)],
        ['a section', ({ sectionAge }, _, v) => void (v.light += sectionAge < 0.2 ? 1 : 0)],
        ['a scene change', (_, { reactions }, v) => void (v.light += reactions.shape.transitionAge < 0.2 ? 1 : 0)],
        ['the tension', (_, { reactions }, v) => void (v.light += reactions.shape.cue.tension)],
        ['a kick', (_, { reactions }, v) => void (v.light += kickLevel(reactions, 6))],
        ['the core pulse', (_, { reactions }, v) => void (v.light += reactions.corePulse)],
        ['the glow', (_, { reactions }, v) => void (v.light += reactions.glow)],
        ['the mids', (_, { reactions }, v) => void (v.light += reactions.mid)],
        ['the bands', (_, { reactions }, v) => void (v.light += reactions.bands.highs)],
        ['the beat punch', (_, { reactions }, v) => void (v.light += reactions.beatPunch)],
        ['the energy', (_, { reactions }, v) => void (v.light += reactions.energy.ratio - 1)],
    ];
    it.each(lights)('reject a scene light that follows %s', (_name, change) => {
        expect(broken(concept(change), focused)).toContain('lights');
    });

    it.each(['sub', 'bass', 'bassline', 'hats', 'kickStrength', 'kickAge'] as const)(
        'reject the hub field %s, also when it only scales a reaction',
        (field) => {
            expect(
                broken(
                    concept((s, _, v) => void (v.body *= 1 + s[field])),
                    focused,
                ),
            ).toContain('ignores');
        },
    );

    it('reject an input that moves nothing, or the wrong way, or past the stated range', () => {
        expect(
            broken(
                concept((_s, _f, v) => void (v.ring = 0)),
                focused,
            ),
        ).toEqual(['kick']);
        expect(
            broken(
                concept((_s, _f, v) => void (v.body *= -1)),
                focused,
            ),
        ).toEqual(['swell']);
        expect(
            broken(
                concept((_s, _f, v) => void (v.beads *= 2)),
                focused,
            ),
        ).toEqual(['high']);
    });

    it('reject any output that stays up after the music, unless it is named as kept', () => {
        const latch: Break = (_s, { reactions }, v) => void (v.extra = Math.max(v.extra, reactions.mid));
        expect(broken(concept(latch), focused)).toEqual(['settles']);
        expect(broken(concept(latch, { keeps: ['extra'] }), focused)).toEqual([]);
    });

    it('reject the intensity applied a second time, and a glint that ignores it', () => {
        const twice: Break = (signals, { settings }, v) => void (v.light = 1 + signals.flash * settings.intensity);
        expect(broken(concept(twice), focused)).toEqual(['uses']);
        expect(
            broken(
                concept((_s, { reactions }, v) => void (v.glint = reactions.high)),
                focused,
            ),
        ).toEqual(['uses']);
    });

    it('reject a quick shake under reduced motion', () => {
        const high: Break = (_s, { reactions }, v) => void (v.shake = reactions.high);
        const build: Break = (_s, { reactions }, v) => void (v.shake = reactions.shape.cue.tension);
        expect(broken(concept(high), focused)).toEqual(['holds']);
        expect(broken(concept(build), focused)).toEqual(['holds']);
    });

    it('reject motion on the spectrum under reduced motion', () => {
        const spectrum: Break = (_s, { reactions }, v) => void (v.extra = reactions.spectrum[3]);
        expect(broken(concept(spectrum), focused)).toEqual(['holds']);
    });
});
