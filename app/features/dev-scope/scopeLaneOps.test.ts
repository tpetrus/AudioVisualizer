import { describe, expect, it } from 'vitest';
import {
    addId,
    addIds,
    flattenIds,
    moveLane,
    pinLane,
    removeId,
    removeIds,
    removeLane,
    splitLane,
} from './scopeLaneOps';
import { SCOPE_MAX_LANES } from './scopeTypes';

const lane = (...ids: string[]) => ({ ids });

describe('scopeLaneOps', () => {
    it('flattens ids in lane order', () => {
        expect(flattenIds([lane('a.b', 'a.c'), lane('a.d')])).toEqual(['a.b', 'a.c', 'a.d']);
    });

    it('adds a lane once and respects the cap', () => {
        const one = addId([], 'hub.a');
        expect(one).toEqual([lane('hub.a')]);
        expect(addId(one, 'hub.a')).toEqual(one);
        const full = Array.from({ length: SCOPE_MAX_LANES }, (_, i) => lane(`hub.x${i}`));
        expect(addId(full, 'hub.new')).toHaveLength(SCOPE_MAX_LANES);
    });

    it('removes an id from a one-id lane and a two-id lane', () => {
        const lanes = [lane('a.x', 'a.y'), lane('a.z')];
        expect(removeId(lanes, 'a.x')).toEqual([lane('a.y'), lane('a.z')]);
        expect(removeId(lanes, 'a.z')).toEqual([lane('a.x', 'a.y')]);
        expect(removeId(lanes, 'a.none')).toEqual(lanes);
    });

    it('adds and removes many ids', () => {
        expect(addIds([lane('a.x')], ['a.x', 'a.y'])).toEqual([lane('a.x'), lane('a.y')]);
        expect(removeIds([lane('a.x'), lane('a.y')], ['a.x', 'a.y'])).toEqual([]);
    });

    it('removes a lane by index', () => {
        expect(removeLane([lane('a.x'), lane('a.y')], 0)).toEqual([lane('a.y')]);
    });

    it('moves a lane and ignores moves past the ends', () => {
        const lanes = [lane('a.x'), lane('a.y'), lane('a.z')];
        expect(moveLane(lanes, 0, 1)).toEqual([lane('a.y'), lane('a.x'), lane('a.z')]);
        expect(moveLane(lanes, 2, -1)).toEqual([lane('a.x'), lane('a.z'), lane('a.y')]);
        expect(moveLane(lanes, 0, -1)).toEqual(lanes);
        expect(moveLane(lanes, 2, 1)).toEqual(lanes);
        expect(moveLane(lanes, 9, -1)).toEqual(lanes);
    });

    it('pins one one-id lane onto another and refuses anything else', () => {
        const lanes = [lane('a.x'), lane('a.y'), lane('a.z')];
        expect(pinLane(lanes, 2, 0)).toEqual([lane('a.x', 'a.z'), lane('a.y')]);
        expect(pinLane(lanes, 0, 2)).toEqual([lane('a.y'), lane('a.z', 'a.x')]);
        expect(pinLane(lanes, 1, 1)).toEqual(lanes);
        expect(pinLane(lanes, 1, 7)).toEqual(lanes);
        expect(pinLane([lane('a.x', 'a.y'), lane('a.z')], 1, 0)).toEqual([lane('a.x', 'a.y'), lane('a.z')]);
    });

    it('splits a two-id lane in place and leaves a one-id lane alone', () => {
        expect(splitLane([lane('a.w'), lane('a.x', 'a.y')], 1)).toEqual([lane('a.w'), lane('a.x'), lane('a.y')]);
        expect(splitLane([lane('a.w')], 0)).toEqual([lane('a.w')]);
        expect(splitLane([lane('a.w')], 5)).toEqual([lane('a.w')]);
    });
});
