import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REQUIRED_BONES } from '../../../../scripts/dancing-character-dances/build-args';
import { CHARACTER_REGISTRY } from './characterRegistry';

// Contract C4: every registered character's files, read from disk with no Blender and no three.js, so a character
// that would fail to load or to dance cannot merge. The registry's `?url` imports resolve to repo-root paths under
// Vitest ("/app/..."), which is what maps each entry to its files.

// The most a model.glb may weigh: the same 3 MB (MiB) default as scripts/blender-characters/convert.py --max-mb, so
// the roster can grow without the download growing with it.
const MAX_MODEL_BYTES = 3 * 1024 * 1024;

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;

interface GltfJson {
    nodes?: { name?: string }[];
    skins?: { joints: number[] }[];
    materials?: { name?: string }[];
}

// The glTF JSON chunk of a GLB, or a sentence saying why there is none.
export function readGlbJson(bytes: Uint8Array): GltfJson | string {
    if (bytes.length < 20) return 'is too short to be a GLB';
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(0, true) !== GLB_MAGIC) return 'is not a GLB';
    const length = view.getUint32(12, true);
    if (view.getUint32(16, true) !== JSON_CHUNK || 20 + length > bytes.length) return 'has no JSON chunk';
    return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length))) as GltfJson;
}

// A glTF node name as GLTFLoader gives it to three.js ("upperarm01.L" loads as "upperarm01L").
export function loadedName(name: string): string {
    return name.replace(/\s/g, '_').replace(/[[\].:/]/g, '');
}

// Every way a model's glTF JSON breaks the contract: a C-BONES bone that is no skin joint, or a body material the
// entry tints that the model does not have.
export function modelProblems(gltf: GltfJson, bodyMaterialNames: readonly string[]): string[] {
    const nodes = gltf.nodes ?? [];
    const joints = new Set(
        (gltf.skins ?? []).flatMap((skin) => skin.joints.map((index) => loadedName(nodes[index]?.name ?? ''))),
    );
    const materials = new Set((gltf.materials ?? []).map((material) => material.name));
    return [
        ...REQUIRED_BONES.filter((bone) => !joints.has(bone)).map((bone) => `has no ${bone} joint`),
        ...bodyMaterialNames.filter((name) => !materials.has(name)).map((name) => `has no ${name} material`),
    ];
}

// A GLB holding just the given JSON, for the specs of the checks themselves.
function glb(json: unknown): Uint8Array {
    const text = new TextEncoder().encode(JSON.stringify(json));
    const bytes = new Uint8Array(20 + text.length);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, GLB_MAGIC, true);
    view.setUint32(4, 2, true);
    view.setUint32(8, bytes.length, true);
    view.setUint32(12, text.length, true);
    view.setUint32(16, JSON_CHUNK, true);
    bytes.set(text, 20);
    return bytes;
}

const fromUrl = (url: string) => join(process.cwd(), url);

describe('the GLB contract checks', () => {
    const complete = {
        nodes: REQUIRED_BONES.map((name) => ({ name: name.replace(/([LR])$/, '.$1') })),
        skins: [{ joints: REQUIRED_BONES.map((_, index) => index) }],
        materials: [{ name: 'Skin' }],
    };

    it('reads the JSON of a GLB and accepts a complete model', () => {
        const gltf = readGlbJson(glb(complete));
        expect(typeof gltf).toBe('object');
        expect(modelProblems(gltf as GltfJson, ['Skin'])).toEqual([]);
        // A single-atlas character tints nothing, so it needs no Skin material.
        expect(modelProblems({ ...complete, materials: [] }, [])).toEqual([]);
    });

    it('rejects what is not a GLB with a JSON chunk', () => {
        expect(readGlbJson(new Uint8Array(4))).toBe('is too short to be a GLB');
        expect(readGlbJson(new Uint8Array(24))).toBe('is not a GLB');
        const truncated = glb(complete).subarray(0, 30);
        expect(readGlbJson(truncated)).toBe('has no JSON chunk');
    });

    it('names a missing joint and a missing body material', () => {
        const nodes = [...complete.nodes];
        const missing = { ...complete, skins: [{ joints: complete.skins[0].joints.slice(1) }], nodes };
        expect(modelProblems(missing, ['Skin', 'Face'])).toEqual(['has no root joint', 'has no Face material']);
        // A bone that is a node but not a joint of any skin does not count.
        expect(modelProblems({ nodes }, [])).toHaveLength(REQUIRED_BONES.length);
    });
});

describe.each(CHARACTER_REGISTRY.map((entry) => [entry.id, entry] as const))('character %s', (_, entry) => {
    it(`keeps model.glb within ${MAX_MODEL_BYTES / 1024 / 1024} MB`, () => {
        expect(statSync(fromUrl(entry.urls.model)).size).toBeLessThanOrEqual(MAX_MODEL_BYTES);
    });

    it('has every C-BONES joint and every body material it tints', () => {
        const gltf = readGlbJson(readFileSync(fromUrl(entry.urls.model)));
        expect(typeof gltf).toBe('object');
        expect(modelProblems(gltf as GltfJson, entry.bodyMaterialNames)).toEqual([]);
    });

    it('has a dances file', () => {
        expect(existsSync(fromUrl(entry.urls.dances))).toBe(true);
        expect(typeof readGlbJson(readFileSync(fromUrl(entry.urls.dances)))).toBe('object');
    });
});
