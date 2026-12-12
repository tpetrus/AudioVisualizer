import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { stubGltfImageElement } from './loadDancerGlb.testing';
import { CHARACTER_REGISTRY } from './characterRegistry';
import { DANCE_REQUIRED_BONES, DANCES } from './dancingCharacterConfig';

// Loads every registered character's committed dances.glb with GLTFLoader and checks the hard rules of the dance clips
// (C2 and Amendments 3 and 4 of the natural-dance contracts) on the file the app will ship. The contracts are now only
// in history: `git show 41d8b8a:docs/plans/natural-dance/contracts.md`.

async function load(url: string) {
    // The loader decodes embedded textures through an <img> element, which the node environment lacks; the garment
    // file needs this stand-in and the dance file does not hurt by having it (setup.ts unstubs it after each test).
    stubGltfImageElement();
    const bytes = readFileSync(join(process.cwd(), url));
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    return new GLTFLoader().parseAsync(buffer, '');
}

const track = (clip: THREE.AnimationClip, name: string): THREE.KeyframeTrack => {
    const found = clip.tracks.find((t) => t.name === name);
    if (!found) throw new Error(`no track ${name} in ${clip.name}`);
    return found;
};

describe.each(CHARACTER_REGISTRY.map((entry) => [entry.id, entry] as const))('dances of %s', (_, entry) => {
    it('has exactly the dance clips of the registry, each beats * 0.5 s long', async () => {
        const { animations } = await load(entry.urls.dances);
        expect(animations.map((clip) => clip.name).sort()).toEqual(DANCES.map((d) => d.id).sort());
        for (const { id, beats } of DANCES) {
            const clip = animations.find((c) => c.name === id) as THREE.AnimationClip;
            expect(Math.abs(clip.duration - beats * 0.5), id).toBeLessThan(1e-6);
        }
    });

    it('drives every required bone with a quaternion track plus the root position, with finite unit values', async () => {
        const { animations } = await load(entry.urls.dances);
        for (const clip of animations) {
            for (const bone of DANCE_REQUIRED_BONES)
                expect(() => track(clip, `${bone}.quaternion`), clip.name).not.toThrow();
            expect(() => track(clip, 'root.position'), clip.name).not.toThrow();
            for (const t of clip.tracks) {
                for (const value of t.values) expect(Number.isFinite(value), `${clip.name}/${t.name}`).toBe(true);
                if (!t.name.endsWith('.quaternion')) continue;
                for (let i = 0; i < t.values.length; i += 4) {
                    const length = Math.hypot(t.values[i], t.values[i + 1], t.values[i + 2], t.values[i + 3]);
                    expect(Math.abs(length - 1), `${clip.name}/${t.name}`).toBeLessThan(1e-3);
                }
            }
        }
    });

    it('closes every loop: the last key is the first within 0.5 degrees and 1 mm', async () => {
        const { animations } = await load(entry.urls.dances);
        for (const clip of animations) {
            for (const t of clip.tracks) {
                const keys = t.times.length;
                const first = t.values.slice(0, t.getValueSize());
                const last = t.values.slice((keys - 1) * t.getValueSize());
                if (t.name.endsWith('.quaternion')) {
                    const dot = Math.abs(
                        first[0] * last[0] + first[1] * last[1] + first[2] * last[2] + first[3] * last[3],
                    );
                    const degrees = (2 * Math.acos(Math.min(1, dot)) * 180) / Math.PI;
                    expect(degrees, `${clip.name}/${t.name}`).toBeLessThanOrEqual(0.5);
                } else {
                    for (let i = 0; i < 3; i++)
                        expect(Math.abs(first[i] - last[i]), `${clip.name}/${t.name}`).toBeLessThan(1e-3);
                }
            }
        }
    });

    it("keeps the root X/Z within 0.10 m of the rig's root rest position", async () => {
        const { animations } = await load(entry.urls.dances);
        const { scene } = await load(entry.urls.model);
        scene.updateMatrixWorld(true);
        const rootBone = scene.getObjectByName('root') as THREE.Object3D;
        const rest = rootBone.getWorldPosition(new THREE.Vector3());
        for (const clip of animations) {
            const values = track(clip, 'root.position').values;
            let worst = 0;
            for (let i = 0; i < values.length; i += 3)
                worst = Math.max(worst, Math.hypot(values[i] - rest.x, values[i + 2] - rest.z));
            expect(worst, clip.name).toBeLessThanOrEqual(0.1);
        }
    });
});
