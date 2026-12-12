import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { stubGltfImageElement } from './loadDancerGlb.testing';
import { CHARACTER_REGISTRY } from './characterRegistry';
import {
    DANCE_CLIP_BEATS,
    DANCE_CLOCK_SECONDS,
    DANCE_REQUIRED_BONES,
    DANCES,
    NATIVE_BPM,
} from './dancingCharacterConfig';

// Parses every registered character's model with GLTFLoader (the textures are decoded by a stand-in image element), so
// what the app reads from a model is checked against the real files.

// One bar of clip time in seconds (2 s), derived from the config constants.
const DANCE_CLIP_DURATION = (DANCE_CLIP_BEATS * 60) / NATIVE_BPM;

async function loadModel(url: string) {
    // GLTFLoader decodes textures through an <img> element, which the node environment lacks. This stand-in answers
    // "loaded", so the loader builds its Texture objects (setup.ts unstubs it after each test).
    stubGltfImageElement();
    const file = readFileSync(join(process.cwd(), url));
    const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
    const gltf = await new GLTFLoader().parseAsync(bytes, '');
    const skinned: THREE.SkinnedMesh[] = [];
    const materials = new Set<string>();
    gltf.scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if ((object as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(object as THREE.SkinnedMesh);
        if (mesh.isMesh) for (const material of [mesh.material].flat()) materials.add(material.name);
    });
    return { gltf, skinned, materials };
}

describe.each(CHARACTER_REGISTRY.map((entry) => [entry.id, entry] as const))('model of %s', (_, entry) => {
    it('has skinned meshes sharing one skeleton and no animation', async () => {
        const { gltf, skinned } = await loadModel(entry.urls.model);
        expect(gltf.animations).toHaveLength(0);
        expect(skinned.length).toBeGreaterThan(0);
        for (const mesh of skinned) expect(mesh.skeleton.bones).toEqual(skinned[0].skeleton.bones);
    });

    it('names the bones the dance drives the way GLTFLoader sanitizes them (no dots)', async () => {
        const { skinned } = await loadModel(entry.urls.model);
        const names = new Set(skinned[0].skeleton.bones.map((bone) => bone.name));
        for (const name of DANCE_REQUIRED_BONES) expect(names.has(name), name).toBe(true);
        expect(names.has('upperarm01.L')).toBe(false);
        // The bone literally called root exists; the clip's 'root.position' track relies on it.
        expect(names.has('root')).toBe(true);
    });

    it('has every material the body tint targets', async () => {
        const { materials } = await loadModel(entry.urls.model);
        for (const name of entry.bodyMaterialNames) expect(materials.has(name), name).toBe(true);
    });
});

describe('dance timing constants', () => {
    it('has a native tempo and bar length that agree: four beats at 120 BPM take two seconds', () => {
        expect(DANCE_CLIP_DURATION).toBe(2);
        expect(NATIVE_BPM).toBe(120);
    });

    it('has a shared dance clock that every clip length divides, so every bar line coincides', () => {
        expect(DANCE_CLOCK_SECONDS).toBe(4);
        for (const dance of DANCES) {
            const length = (dance.beats * 60) / NATIVE_BPM;
            expect(DANCE_CLOCK_SECONDS % length, dance.id).toBe(0);
            // A switch is possible on any bar line of the shortest clip, and every clip is whole bars.
            expect(length % DANCE_CLIP_DURATION, dance.id).toBe(0);
        }
    });
});
