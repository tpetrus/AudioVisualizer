import * as THREE from 'three';
import { createRhythmState, type RhythmState } from '~/features/rhythm/types';
import { defaultValues } from '~/components/ControlPanel/controls';
import { DANCE_REQUIRED_BONES, DANCES, type DanceId } from './dancingCharacterConfig';
import { dancingCharacterControls, type DancingCharacterSettings } from './dancingCharacterControls';
import { DancingCharacterScene, type DancingCharacterFrame } from './dancingCharacterScene';

// A scripted run of the whole scene, reduced to numbers, for dancingCharacterGolden.test.ts. The recording it compares
// with was made from the code as it was before the intensity reactions, so this script must keep producing the same
// inputs: changing it makes the recording worthless.

const FPS = 60;
const SECONDS = 24;
const FRAMES_PER_BEAT = 30;
// Every this many frames a sample is taken: prime, so the samples fall on every part of the beat.
const SAMPLE_EVERY = 37;

// A rig the dances can drive: one skinned box on a flat skeleton.
export function makeGoldenModel(): THREE.Group {
    const bones = DANCE_REQUIRED_BONES.map((name) => {
        const bone = new THREE.Bone();
        bone.name = name;
        return bone;
    });
    for (const bone of bones.slice(1)) bones[0].add(bone);
    const geometry = new THREE.BoxGeometry(1, 1.7, 1);
    const count = geometry.getAttribute('position').count;
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(count * 4), 4));
    const weights = Array.from({ length: count * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
    const body = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial({ name: 'Skin' }));
    body.add(bones[0]);
    body.bind(new THREE.Skeleton(bones));
    const model = new THREE.Group();
    model.add(body);
    return model;
}

export function makeGoldenDances(): Map<DanceId, THREE.AnimationClip> {
    return new Map(
        DANCES.map((dance) => {
            const seconds = dance.beats * 0.5;
            const track = new THREE.VectorKeyframeTrack('root.position', [0, seconds], [0, 0, 0, 0, 0, 0]);
            return [dance.id, new THREE.AnimationClip(dance.id, seconds, [track])];
        }),
    );
}

// 120 BPM in 4/4, with the tempo found after two seconds, so the calm and the locked club are both recorded.
export function writeGoldenRhythm(rhythm: RhythmState, frame: number): void {
    const beats = frame / FRAMES_PER_BEAT;
    const known = frame >= 2 * FPS;
    rhythm.bpm = known ? 120 : 0;
    rhythm.tempoConfidence = known ? 0.6 : 0;
    rhythm.beatsPerBar = known ? 4 : undefined;
    rhythm.meterConfidence = known ? 0.9 : 0;
    rhythm.beatPhase = known ? beats % 1 : undefined;
    rhythm.barPhase = known ? (beats / 4) % 1 : undefined;
    rhythm.beatCount = Math.floor(beats);
    rhythm.downbeatCount = Math.floor(beats / 4);
}

// Kicks on the beat, except for a four second break near the end.
export function goldenBass(frame: number): number {
    const seconds = frame / FPS;
    return (seconds < 16 || seconds >= 20) && frame % FRAMES_PER_BEAT < 4 ? 1 : 0;
}

function round(value: number): number {
    return Math.round(value * 1e5) / 1e5;
}

// Everything the music moves: the camera, the rim light, every beam, the spill lights, the floor and the room.
function sample(scene: THREE.Scene, camera: THREE.PerspectiveCamera, dancing: DancingCharacterScene): number[] {
    const out: number[] = [...camera.position.toArray(), ...camera.quaternion.toArray()];
    const club = dancing.clubSet;
    for (const child of scene.children) {
        const light = child as THREE.PointLight;
        if (light.isPointLight) out.push(light.intensity, light.color.r, light.color.g, light.color.b);
    }
    for (const material of club.materials.cones) {
        const cone = scene.children.find((child) => (child as THREE.Mesh).material === material) as THREE.Mesh;
        out.push(cone.rotation.x, cone.rotation.y, cone.rotation.z, material.opacity);
    }
    const tiles = scene.children.find((child) => (child as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh;
    for (const mesh of [tiles, club.room.tubes]) {
        const colors = mesh.instanceColor!.array;
        let sum = 0;
        for (let i = 0; i < mesh.count * 3; i++) sum += colors[i];
        out.push(sum / mesh.count, colors[0], colors[1], colors[2], colors[132], colors[133], colors[134]);
    }
    out.push(club.room.meanLevel, club.flashLevel);
    return out.map(round);
}

export interface GoldenOptions {
    settings?: Partial<DancingCharacterSettings>;
    // Adds whatever else a frame carries (the intensity signal), which a run at Intensity 0 must ignore.
    decorate?: (frame: DancingCharacterFrame, index: number) => void;
}

export function runGolden({ settings = {}, decorate }: GoldenOptions = {}): number[][] {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 200);
    const values = { ...defaultValues(dancingCharacterControls), ...settings };
    const dancing = new DancingCharacterScene(scene, camera, values);
    dancing.setCharacter(makeGoldenModel(), makeGoldenDances());
    const rhythm = createRhythmState();
    const frame: DancingCharacterFrame = {
        dt: 1 / FPS,
        gateDt: 1 / FPS,
        rhythm,
        bass: 0,
        settings: values,
        cameraLocked: true,
    };
    const samples: number[][] = [];
    for (let i = 0; i < SECONDS * FPS; i++) {
        writeGoldenRhythm(rhythm, i);
        frame.bass = goldenBass(i);
        decorate?.(frame, i);
        dancing.update(frame);
        if (i % SAMPLE_EVERY === 0) samples.push(sample(scene, camera, dancing));
    }
    dancing.dispose();
    return samples;
}
