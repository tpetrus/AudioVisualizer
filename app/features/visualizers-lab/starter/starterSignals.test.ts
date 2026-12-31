import { describe, expect, it } from 'vitest';
import { describeLabReactions, LabScript } from '~/test/labReactions';
import { starterControls } from './starterControls';
import { createStarterValues, mapStarterSignals } from './starterSignals';

// Every concept's spec has this block: which output shows each reaction, how far it moves, and what lights the scene.
describeLabReactions('Lab Starter', {
    controls: starterControls,
    create() {
        const values = createStarterValues();
        return {
            step: (signals, dt, frame) => void mapStarterSignals(signals, dt, frame, values),
            read: () => ({ ...values }),
        };
    },
    moves: {
        swell: { output: 'body', range: 0.5, direction: 1 },
        kick: { output: 'ring', range: 0.35, direction: 1 },
        high: { output: 'beads', range: 0.25, direction: 1 },
        phase: { output: 'speed', range: 0.6, direction: 1 },
        cue: { output: 'flip', range: Math.PI * 2, direction: 1 },
    },
    sceneLight: ['background'],
});

describe('mapStarterSignals', () => {
    it('grows the core with the pulse, and the body with its slider', () => {
        const { signals, reactions, frame } = new LabScript(true, starterControls);
        reactions.corePulse = 1;
        reactions.swell = 1;
        const { core, body } = { ...mapStarterSignals(signals, 0, frame, createStarterValues()) };
        expect(core).toBeGreaterThan(createStarterValues().core);
        frame.params = { swell: 2 };
        expect(mapStarterSignals(signals, 0, frame, createStarterValues()).body).toBeGreaterThan(body);
    });
});
