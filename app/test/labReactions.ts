import { describe, expect, it } from 'vitest';
import type { RangeControl } from '~/components/ControlPanel/controls';
import { restingLabFrame } from '~/features/visualizers-lab/core/labFrame';
import type { LabFrame } from '~/features/visualizers-lab/core/labTypes';
import { createHubSignals } from '~/features/visualizers/hub-signals/hubSignals';
import { SIGNAL_NEVER, type HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import {
    createReactionSignals,
    DETAIL,
    type MutableReactionSignals,
} from '~/features/visualizers/shared/reactions/rig/reactionSignals';

// The specs every lab concept shares (AC3, AC5 and AC10 of docs/plans/lab-bass-ink-data): each shared reaction moves
// something, in both modes; nothing follows the hub fields a concept must not read; no reaction lights the whole scene;
// and the concept settles when the music stops. A concept describes its numbers once and passes them to
// describeLabReactions.
//
// Two things they cannot see, so a reviewer has to: whether the ranges a concept states are what the eye sees as its full
// movement, and whether its numbers reach the scene (its prototype spec checks that).

export const LAB_INPUTS = ['swell', 'kick', 'high', 'phase', 'cue'] as const;
export type LabInput = (typeof LAB_INPUTS)[number];

// The numbers a concept hands its shaders and objects on the last frame, by name.
export type LabOutputs = Readonly<Record<string, number>>;

export interface LabReactionSubject {
    controls?: readonly RangeControl[];
    // A new concept (or its mapper) in its initial state: `step` plays one frame, `read` gives the outputs after it.
    create(): {
        step(signals: Readonly<HubSignals>, dtSeconds: number, frame: Readonly<LabFrame>): void;
        read(): LabOutputs;
    };
    // The output that shows each input best, how far it can move at the default sliders, and which way it must go.
    moves: Readonly<Record<LabInput, { output: string; range: number; direction: 1 | -1 }>>;
    // The outputs that change the light of the whole scene. Only the flash may move them, always.
    sceneLight: readonly string[];
    // The outputs that are high-band light, which must rest at intensity 0 while the highs play. The rest of the concept
    // must not change with the intensity at all: the host has already applied it to the glint and the flash.
    glints: readonly string[];
    // The outputs that shake quickly, which reduced motion must hold still however busy the highs and a build are.
    wobbles: readonly string[];
    // Outputs that need not come back to rest: a distance traveled, or the shape a transition left.
    keeps?: readonly string[];
}

const DT = 1 / 60;
const seconds = (count: number) => Math.round(count / DT);

type MutableFrame = { -readonly [K in keyof LabFrame]: LabFrame[K] };

// A scripted host: rest signals on a 120 BPM beat clock, and reactions a spec sets by hand.
export class LabScript {
    readonly signals: HubSignals = createHubSignals();
    readonly reactions: MutableReactionSignals = createReactionSignals();
    readonly frame: MutableFrame;
    // The intensity the host scales the glint by. Apart from `frame.settings`, so a spec can tell a concept that reads
    // the setting itself, and so scales twice, from one that uses what the host scaled.
    hostIntensity = 1;

    constructor(focused: boolean, controls?: readonly RangeControl[]) {
        this.frame = {
            ...restingLabFrame(controls),
            reactions: this.reactions,
            shape: this.reactions.shape,
            settings: { focused, intensity: 1 },
        };
        // A set starts in warm-up, where the rig's phase scale has settled.
        this.reactions.phaseScale = 0.5;
    }

    // Moves the clocks on by one frame, as the host's readers would.
    advance(): void {
        const { signals, reactions, frame } = this;
        signals.time += DT;
        signals.beatPosition += 2 * DT;
        signals.beatPhase = signals.beatPosition % 1;
        signals.barPhase = (signals.beatPosition / 4) % 1;
        if (reactions.kickAge < SIGNAL_NEVER && !reactions.kickFired) reactions.kickAge += DT;
        if (reactions.shape.cue.transitionCount > 0) reactions.shape.transitionAge += DT;
        frame.glint = reactions.high * this.hostIntensity;
    }

    kick(strength = 1): void {
        this.reactions.kickFired = true;
        this.reactions.kickCount++;
        this.reactions.kickStrength = strength;
        this.reactions.kickAge = 0;
    }

    transition(): void {
        const { shape } = this.reactions;
        const cue = shape.cue as { -readonly [K in keyof typeof shape.cue]: (typeof shape.cue)[K] };
        cue.phase = 'drop';
        cue.transitionCount++;
        cue.transitionStart = this.signals.time;
        cue.dropAt = this.signals.time;
        cue.nextFormationIndex = (cue.formationIndex + 1) % 4;
        shape.transitionAge = 0;
    }

    // What the host leaves after a source change: every level at rest, with the kick count, the shape and the clocks kept.
    rest(): void {
        const { signals, reactions } = this;
        const { time, beatPosition, sectionCount } = signals;
        Object.assign(signals, createHubSignals(), { time, beatPosition, sectionCount });
        const { kickCount, phaseScale, bands, detail, spectrum, energy, section, shape } = reactions;
        const own = { bands, detail, spectrum, energy, section, shape };
        const resting = createReactionSignals();
        Object.assign(bands, resting.bands);
        Object.assign(energy, resting.energy);
        Object.assign(section, resting.section);
        detail.fill(0);
        spectrum.fill(0);
        const cue = shape.cue as { phase: string; tension: number };
        cue.phase = 'groove';
        cue.tension = 0;
        Object.assign(reactions, resting, own, { kickCount, phaseScale });
    }

    // Sets one input from rest to full and nothing else.
    drive(input: LabInput): void {
        const { reactions, frame } = this;
        if (input === 'swell') {
            reactions.swell = reactions.shellSwell = reactions.glow = reactions.rawSwell = 1;
        } else if (input === 'kick') {
            this.kick();
        } else if (input === 'high') {
            reactions.high = 1;
            // The focused mode sees the same hats in the detail; the full-spectrum one has none.
            if (frame.settings.focused) reactions.detail[DETAIL.hats] = reactions.detail[DETAIL.high] = 1;
        } else if (input === 'phase') {
            reactions.section.phase = 2;
            reactions.section.level = 1;
            reactions.phaseScale = 1;
        } else {
            this.transition();
        }
    }
}

type Subject = ReturnType<LabReactionSubject['create']>;

// Plays frames, calling `before` ahead of each one and `after` with what the concept showed.
function play(
    subject: Subject,
    script: LabScript,
    frames: number,
    { before, after }: { before?: (frame: number) => void; after?: (outputs: LabOutputs, frame: number) => void } = {},
): void {
    for (let i = 0; i < frames; i++) {
        script.advance();
        before?.(i);
        subject.step(script.signals, DT, script.frame);
        after?.(subject.read(), i);
        script.reactions.kickFired = false;
    }
}

// Everything the concept showed over the frames.
function record(
    subject: Subject,
    script: LabScript,
    frames: number,
    before?: (frame: number) => void,
): Record<string, number>[] {
    const shown: Record<string, number>[] = [];
    play(subject, script, frames, { before, after: (outputs) => shown.push({ ...outputs }) });
    return shown;
}

// Loud, busy music with every input a concept may read moving, apart from the flash.
function busy(script: LabScript, i: number): void {
    const { signals, reactions, frame } = script;
    const { focused } = frame.settings;
    const pulse = i % 10 < 5 ? 1 : 0;
    if (i % 15 === 0) script.kick();
    if (i === 0) for (const input of ['swell', 'high', 'phase'] as const) script.drive(input);
    if (i === 40) {
        script.transition();
        signals.sectionCount++;
    }
    signals.sectionAge = i >= 40 ? (i - 40) * DT : signals.sectionAge;
    signals.snareAge = (i % 20) * DT;
    signals.snareStrength = Math.exp(-signals.snareAge * 8);
    signals.lead = signals.brightness = pulse;
    signals.leadHue = (i % 60) / 60;
    signals.locked = i % 90 < 45;
    signals.tempo = 120;
    reactions.presence = reactions.mid = 1;
    reactions.glow = reactions.rawSwell = reactions.corePulse = reactions.beatPunch = pulse;
    reactions.coreGate = true;
    reactions.breath = (i % 120) / 120;
    Object.assign(reactions.bands, { bass: pulse, mids: 1, highs: pulse, combined: 1 });
    Object.assign(reactions.energy, { fast: 0.5, slow: 0.3, ratio: 1 + pulse });
    (reactions.shape.cue as { tension: number }).tension = i < 40 ? i / 40 : 0;
    // As the rig does: the detail is the focused mode's and the spectrum the other one's, and the preference holds both.
    reactions.detail.fill(focused && !frame.reducedMotion ? 1 : 0);
    reactions.spectrum.fill(focused ? 0 : 1);
}

// The checks by name, each throwing when the concept breaks its rule. Apart from describeLabReactions so that a spec can
// show they reject a broken concept.
export function labReactionChecks(subject: LabReactionSubject, focused: boolean): Record<string, () => void> {
    const { controls, moves, sceneLight, glints, wobbles, keeps = [] } = subject;
    // Two of the same concept, played the same way until one of them is given something the other is not.
    const pair = () => {
        const make = () => ({ concept: subject.create(), script: new LabScript(focused, controls) });
        const [driven, calm] = [make(), make()];
        for (const { concept, script } of [driven, calm]) play(concept, script, seconds(3));
        return { driven, calm };
    };
    const playBusy = ({ concept, script }: ReturnType<typeof pair>['driven'], frames: number, forbidden = false) =>
        record(concept, script, frames, (i) => {
            busy(script, i);
            const level = i % 30 < 15 ? 1 : 0.3;
            if (!forbidden) return;
            Object.assign(script.signals, { sub: level, bass: level, bassline: level, hats: level });
            Object.assign(script.signals, { kickStrength: level, kickAge: (i % 30) * DT });
        });

    const checks: Record<string, () => void> = {};
    for (const input of LAB_INPUTS) {
        checks[`${input} alone moves its output by at least a tenth of its range`] = () => {
            const { driven, calm } = pair();
            const { output, range, direction } = moves[input];
            const shown = record(driven.concept, driven.script, seconds(2), (i) => {
                if (i === 0) driven.script.drive(input);
            });
            const rest = record(calm.concept, calm.script, seconds(2));
            expect(rest[0]).toHaveProperty([output]);
            const moved = Math.max(...shown.map((outputs, i) => direction * (outputs[output] - rest[i][output])));
            expect(moved, `${output} for ${input}`).toBeGreaterThanOrEqual(0.1 * range);
            // One input cannot move an output further than all of its range.
            expect(moved, `the range stated for ${output}`).toBeLessThanOrEqual(1.1 * range);
        };
    }

    // Played over busy music, not silence: a hub field multiplied into a reaction shows only while the reaction moves.
    checks['ignores the hub fields whose place the reactions take'] = () => {
        const { driven, calm } = pair();
        expect(playBusy(driven, seconds(3), true)).toEqual(playBusy(calm, seconds(3)));
    };

    // Held against one resting value and not against a calm twin: a light that follows the beat, a section or a scene
    // change would move both.
    checks['lights the whole scene with the flash alone'] = () => {
        const { driven } = pair();
        const { concept, script } = driven;
        const rest = { ...concept.read() };
        for (const [i, outputs] of [
            ...record(concept, script, seconds(3)),
            ...playBusy(driven, seconds(3)),
        ].entries()) {
            for (const output of sceneLight) {
                expect(outputs[output], `${output} at frame ${i}`).toBeCloseTo(rest[output], 6);
            }
        }
        script.signals.flash = 1;
        const [flashed] = record(concept, script, 1);
        for (const output of sceneLight) expect(flashed[output], output).not.toBeCloseTo(rest[output], 3);
    };

    checks['settles to rest, and stays finite, once the source is gone'] = () => {
        const { driven, calm } = pair();
        const loud = playBusy(driven, seconds(4));
        for (const outputs of loud) {
            for (const [output, value] of Object.entries(outputs)) expect(value, output).toSatisfy(Number.isFinite);
        }
        const { script } = driven;
        script.rest();
        calm.script.reactions.phaseScale = script.reactions.phaseScale;
        const quiet = record(calm.concept, calm.script, seconds(12));
        const settled = record(driven.concept, script, seconds(8)).at(-1)!;
        const rest = quiet.at(-1)!;
        for (const [output, value] of Object.entries(settled)) {
            if (keeps.includes(output)) continue;
            // Against how far this output went, which for the ones in `moves` is about their range.
            const span = Math.max(...loud.map((outputs) => Math.abs(outputs[output] - quiet[0][output])));
            expect(Math.abs(value - rest[output]), output).toBeLessThanOrEqual(0.02 * span + 1e-6);
        }
    };

    checks['uses the glint and the flash as the host scaled them'] = () => {
        // The same glint and flash with another setting: a difference means the concept scaled something itself.
        const { driven, calm } = pair();
        driven.script.frame.settings = { focused, intensity: 0.3 };
        driven.script.signals.flash = calm.script.signals.flash = 0.5;
        expect(playBusy(driven, seconds(1))).toEqual(playBusy(calm, seconds(1)));

        const highs = (hostIntensity: number) => {
            const { concept, script } = pair().driven;
            script.hostIntensity = hostIntensity;
            const before = { ...concept.read() };
            const shown = record(concept, script, seconds(1), (i) => {
                if (i === 0) script.drive('high');
            });
            return { before, shown };
        };
        const off = highs(0);
        for (const output of glints) {
            for (const outputs of off.shown) expect(outputs[output], output).toBeCloseTo(off.before[output], 6);
            expect(highs(1).shown.at(-1)![output], output).not.toBeCloseTo(off.before[output], 3);
        }
    };

    checks['holds the spectrum and the quick shakes under reduced motion'] = () => {
        const { driven, calm } = pair();
        driven.script.frame.reducedMotion = calm.script.frame.reducedMotion = true;
        const shown = record(driven.concept, driven.script, seconds(2), () => {
            driven.script.reactions.spectrum.fill(1);
        });
        expect(shown).toEqual(record(calm.concept, calm.script, seconds(2)));

        const { driven: shaken, calm: still } = pair();
        shaken.script.frame.reducedMotion = still.script.frame.reducedMotion = true;
        const highs = record(shaken.concept, shaken.script, seconds(2), () => {
            shaken.script.reactions.high = 1;
            (shaken.script.reactions.shape.cue as { tension: number }).tension = 1;
        });
        const rest = record(still.concept, still.script, seconds(2));
        for (const output of wobbles) {
            for (const [i, outputs] of highs.entries()) expect(outputs[output], output).toBeCloseTo(rest[i][output], 6);
        }
    };
    return checks;
}

export function describeLabReactions(name: string, subject: LabReactionSubject): void {
    describe(`${name}: the shared reactions`, () => {
        describe.each([
            ['focused', true],
            ['full spectrum', false],
        ] as const)('%s', (_mode, focused) => {
            for (const [rule, check] of Object.entries(labReactionChecks(subject, focused))) it(rule, check);
        });
    });
}
