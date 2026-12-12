import { describe, expect, it } from 'vitest';
import { generateBoneMap, isMixamoRig, presetName, type Preset } from './boneMap';

const preset: Preset = {
    id: 'mixamo',
    source: 'preset',
    map: {
        root: 'dummy',
        spine05: 'Hips',
        wristL: ['LeftHand', '?LeftHandThumb1', '?LeftHandThumb2'],
        'finger5-1L': ['LeftHandPinky1', '?LeftHandPinky2', '?LeftHandRing1', '?LeftHandRing2'],
        head: ['Head', '?HeadTop_End'],
    },
};
const rig = (names: string[]) => names.map((name) => ({ name }));
const full = ['mixamorig:Hips_01', 'mixamorig:LeftHand_010', 'mixamorig:LeftHandThumb1_011', 'mixamorig:Head_05'];

describe('presetName', () => {
    it('removes the prefix and one trailing numeric suffix', () => {
        expect(presetName('mixamorig:LeftToe_End_051')).toBe('LeftToe_End');
        expect(presetName('mixamorigHips')).toBe('Hips');
        expect(presetName('Spine1')).toBe('Spine1');
        expect(isMixamoRig(rig(full))).toBe(true);
        expect(isMixamoRig(rig(['Bone']))).toBe(false);
    });
});

describe('generateBoneMap', () => {
    it('uses exact names, drops absent optional bones and keeps dummies', () => {
        const ring = ['mixamorig:LeftHandRing1_023', 'mixamorig:LeftHandRing2_024'];
        const map = generateBoneMap(preset, rig([...full, ...ring]), 'x', 'src', 'Body').map;
        expect(map.root).toBe('dummy');
        expect(map.spine05).toBe('mixamorig:Hips_01');
        expect(map.wristL).toEqual(['mixamorig:LeftHand_010', 'mixamorig:LeftHandThumb1_011']);
        expect(map.head).toEqual(['mixamorig:Head_05']);
        // No pinky: the ring chain stands in, required first.
        expect(map['finger5-1L']).toEqual(ring);
    });
    it('keeps the preset shape when the rig has the pinky and records the skin material', () => {
        const result = generateBoneMap(preset, rig([...full, 'LeftHandPinky1', 'LeftHandRing1']), 'x', 'src', 'Body');
        expect(result.map['finger5-1L']).toEqual(['LeftHandPinky1', 'LeftHandRing1']);
        expect(result.skin_material).toBe('Body');
        expect(generateBoneMap(preset, rig([...full, 'LeftHandPinky1']), 'x', 's').skin_material).toBeUndefined();
    });
    it('fails with a hint when the rig is not Mixamo-style', () => {
        expect(() => generateBoneMap(preset, rig(['root', 'spine']), 'x', 's')).toThrow(/--map/);
    });
    it('fails listing missing required bones, including a hand with neither pinky nor ring', () => {
        expect(() => generateBoneMap(preset, rig(['Hips']), 'x', 's')).toThrow(/wristL: the rig has no bone LeftHand/);
    });
    it('fails when two bones fit one name', () => {
        expect(() => generateBoneMap(preset, rig([...full, 'a:LeftHand_1']), 'x', 's')).toThrow(/fits 2 bones/);
    });
});
