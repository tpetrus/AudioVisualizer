import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createBrickTexture, createRoomDarkness, darkenRoomMaterial } from './dancingCharacterRoomSurfaces';

type Shader = THREE.WebGLProgramParametersWithUniforms;

// The stock standard shader, run through the material's patch the way the renderer does before compiling.
function compile(material: THREE.MeshStandardMaterial): Shader {
    const shader = {
        uniforms: {},
        vertexShader: THREE.ShaderLib.standard.vertexShader,
        fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    } as unknown as Shader;
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    return shader;
}

const pixel = (texture: THREE.DataTexture, x: number, y: number): number[] => {
    const data = texture.image.data as Uint8Array;
    const o = (y * texture.image.width + x) * 4;
    return [data[o], data[o + 1], data[o + 2], data[o + 3]];
};

describe('createBrickTexture', () => {
    it('makes a repeating sRGB mipmapped texture, deterministic for a seed and different for another', () => {
        const a = createBrickTexture(64, 1, 4, 8, 1);
        const b = createBrickTexture(64, 1, 4, 8, 1);
        const c = createBrickTexture(64, 2, 4, 8, 1);
        expect(a.image.width).toBe(64);
        expect(a.wrapS).toBe(THREE.RepeatWrapping);
        expect(a.wrapT).toBe(THREE.RepeatWrapping);
        expect(a.colorSpace).toBe(THREE.SRGBColorSpace);
        expect(a.generateMipmaps).toBe(true);
        expect(Array.from(a.image.data as Uint8Array)).toEqual(Array.from(b.image.data as Uint8Array));
        expect(Array.from(a.image.data as Uint8Array)).not.toEqual(Array.from(c.image.data as Uint8Array));
    });

    it('draws red-brown bricks with darker mortar joints, opaque', () => {
        // 4 bricks of 16 px across, 8 courses of 8 px up, 1 px mortar on each brick's low edges.
        const texture = createBrickTexture(64, 3, 4, 8, 1);
        const brick = pixel(texture, 8, 4);
        const mortar = pixel(texture, 0, 4);
        expect(brick[0]).toBeGreaterThan(brick[1]);
        expect(brick[1]).toBeGreaterThan(brick[2]);
        expect(mortar[0] + mortar[1] + mortar[2]).toBeLessThan(brick[0] + brick[1] + brick[2]);
        expect(brick[3]).toBe(255);
        expect(mortar[3]).toBe(255);
    });

    it('shifts every other course by half a brick (running bond)', () => {
        const texture = createBrickTexture(64, 3, 4, 8, 1);
        // The first course has a joint at x = 0 and none at x = 8; the second course the other way round.
        const sum = (p: number[]): number => p[0] + p[1] + p[2];
        expect(sum(pixel(texture, 0, 4))).toBeLessThan(sum(pixel(texture, 1, 4)));
        expect(sum(pixel(texture, 8, 12))).toBeLessThan(sum(pixel(texture, 9, 12)));
        expect(sum(pixel(texture, 8, 4))).toBeGreaterThan(sum(pixel(texture, 8, 12)));
    });
});

describe('darkenRoomMaterial', () => {
    it('fades the light with distance from shared uniforms, without a wall map', () => {
        const darkness = createRoomDarkness(3, 10, 0.2, 1.5, 0.4);
        expect(darkness.falloff.value.toArray()).toEqual([3, 10, 0.2, 1.5]);
        expect(darkness.wallFloor.value).toBe(0.4);
        const material = new THREE.MeshStandardMaterial();
        darkenRoomMaterial(material, darkness);
        const shader = compile(material);
        // The uniforms are the shared objects, so moving the center later reaches every compiled program.
        expect(shader.uniforms.roomCenter).toBe(darkness.center);
        expect(shader.uniforms.roomFalloff).toBe(darkness.falloff);
        expect(shader.uniforms.roomWallFloor).toBe(darkness.wallFloor);
        expect(shader.uniforms.roomWallMap).toBeUndefined();
        expect(shader.vertexShader).toContain('vRoomWorld = ( modelMatrix * roomWorld ).xyz;');
        expect(shader.vertexShader).toContain('roomWorld = instanceMatrix * roomWorld;');
        expect(shader.fragmentShader).toContain('outgoingLight *= mix( 1.0, roomFloor');
        // The stock chunks stay, with the darkening right before the output.
        expect(shader.fragmentShader).toContain('#include <map_fragment>');
        expect(shader.fragmentShader.indexOf('outgoingLight *=')).toBeLessThan(
            shader.fragmentShader.indexOf('#include <opaque_fragment>'),
        );
        expect(shader.fragmentShader).not.toContain('roomWallMap');
        expect(material.customProgramCacheKey()).toBe('boiler-room-dark');
        material.dispose();
    });

    it('samples the wall map on the walls when given one', () => {
        const darkness = createRoomDarkness(3, 10, 0.2, 1.5, 0.4);
        const wallMap = new THREE.Texture();
        const material = new THREE.MeshStandardMaterial();
        darkenRoomMaterial(material, darkness, wallMap);
        const shader = compile(material);
        expect((shader.uniforms.roomWallMap as { value: THREE.Texture }).value).toBe(wallMap);
        expect(shader.fragmentShader).toContain('uniform sampler2D roomWallMap;');
        expect(shader.fragmentShader).toContain('texture2D( roomWallMap, vMapUv )');
        expect(shader.fragmentShader).not.toContain('#include <map_fragment>');
        expect(material.customProgramCacheKey()).toBe('boiler-room-walls');
        material.dispose();
        wallMap.dispose();
    });
});
