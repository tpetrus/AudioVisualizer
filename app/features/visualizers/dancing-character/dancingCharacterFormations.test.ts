import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CLUB_CONE_SWEEP_ANGLE } from './dancingCharacterConfig';
import {
    distanceToBeam,
    nearCameraFade,
    SHOW_FORMATION,
    SHOW_FORMATION_COUNT,
    sweepOpening,
    writeBeamPose,
} from './dancingCharacterFormations';
import { createShowFrame } from './dancingCharacterShowFrame';

const pose = (show = createShowFrame(), index = 0, phase = 0) =>
    ({ ...writeBeamPose(show, index, 4, phase, { lean: 0, side: 0 }) }) as const;

describe('writeBeamPose', () => {
    it("is the club's own slow drift at rest", () => {
        for (let i = 0; i < 4; i++) {
            const { lean, side } = pose(undefined, i, 2.5);
            expect(lean).toBe(CLUB_CONE_SWEEP_ANGLE * Math.sin(2.5 + i * 1.7));
            expect(side).toBe(CLUB_CONE_SWEEP_ANGLE * Math.cos(2.5 * 0.8 + i * 2.3));
        }
    });

    it('moves smoothly in every formation and gives each one its own shape', () => {
        const shapes = new Set<string>();
        for (let formation = 0; formation < SHOW_FORMATION_COUNT; formation++) {
            const show = createShowFrame();
            show.formationFrom = show.formationTo = formation;
            const shape: string[] = [];
            for (let i = 0; i < 4; i++) {
                let last = pose(show, i, 0);
                for (let phase = 0.01; phase < 7; phase += 0.01) {
                    const next = pose(show, i, phase);
                    expect(Math.abs(next.lean - last.lean)).toBeLessThan(0.02 * show.sweepAngle);
                    expect(Math.abs(next.side - last.side)).toBeLessThan(0.02 * show.sweepAngle);
                    last = next;
                }
                shape.push(last.lean.toFixed(4), last.side.toFixed(4));
            }
            shapes.add(shape.join());
        }
        expect(shapes.size).toBe(SHOW_FORMATION_COUNT);
    });

    it('blends from one formation to the next without a step at either end', () => {
        const show = createShowFrame();
        show.formationFrom = SHOW_FORMATION.fan;
        show.formationTo = SHOW_FORMATION.cross;
        show.formationBlend = 0;
        const only = createShowFrame();
        only.formationFrom = only.formationTo = SHOW_FORMATION.fan;
        expect(pose(show, 1, 1)).toEqual(pose(only, 1, 1));
        only.formationFrom = only.formationTo = SHOW_FORMATION.cross;
        show.formationBlend = 0.999999;
        expect(pose(show, 1, 1).lean).toBeCloseTo(pose(only, 1, 1).lean, 4);
    });

    it('draws the beams together as it converges', () => {
        const show = createShowFrame();
        const free = pose(show, 1, 1);
        show.converge = 1;
        const drawn = pose(show, 1, 1);
        expect(Math.abs(drawn.lean)).toBeLessThan(Math.abs(free.lean) / 2);
        expect(Math.abs(drawn.side)).toBeLessThan(Math.abs(free.side) / 2);
    });
});

describe('near the camera', () => {
    it('fades between the two distances', () => {
        expect(nearCameraFade(0.5, 0.6, 1.6)).toBe(0);
        expect(nearCameraFade(1.1, 0.6, 1.6)).toBeCloseTo(0.5);
        expect(nearCameraFade(2, 0.6, 1.6)).toBe(1);
    });

    it('starts to matter only once the sweep opens beyond its resting swing', () => {
        expect(sweepOpening(CLUB_CONE_SWEEP_ANGLE)).toBe(0);
        expect(sweepOpening(CLUB_CONE_SWEEP_ANGLE * 1.5)).toBeCloseTo(0.5);
        expect(sweepOpening(CLUB_CONE_SWEEP_ANGLE * 5)).toBe(1);
    });

    it('measures to the closest point of the beam, its ends included', () => {
        const origin = new THREE.Vector3(0, 5, 0);
        const down = new THREE.Vector3(0, -1, 0);
        expect(distanceToBeam(new THREE.Vector3(2, 3, 0), origin, down, 4)).toBeCloseTo(2);
        expect(distanceToBeam(new THREE.Vector3(0, 8, 0), origin, down, 4)).toBeCloseTo(3);
        expect(distanceToBeam(new THREE.Vector3(0, 0, 0), origin, down, 4)).toBeCloseTo(1);
    });
});
