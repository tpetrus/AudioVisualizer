import * as THREE from 'three';

// The boiler room's surfaces: the procedural concrete (floor and ceiling) and brick (walls) textures, the box UVs that
// map them by meters, and the shader patch that lets the room fall into darkness away from the dancer. All of it runs
// once at build; nothing here runs per frame.

// Fills the geometry's uv attribute so a texture tile covers `tile` meters on every face: each vertex takes the two
// world coordinates that lie in its face's plane (picked by the dominant axis of its normal), divided by the tile. The
// floor and the walls then share one texel density although the box is not a cube. Runs once at build.
export function mapWorldUvs(geometry: THREE.BufferGeometry, tile: number): void {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < position.count; i++) {
        const nx = Math.abs(normal.getX(i));
        const ny = Math.abs(normal.getY(i));
        const nz = Math.abs(normal.getZ(i));
        if (nx >= ny && nx >= nz) uv.setXY(i, position.getZ(i) / tile, position.getY(i) / tile);
        else if (nz >= ny) uv.setXY(i, position.getX(i) / tile, position.getY(i) / tile);
        else uv.setXY(i, position.getX(i) / tile, position.getZ(i) / tile);
    }
    uv.needsUpdate = true;
}

// A small deterministic PRNG (mulberry32), so the textures are the same every time.
function seededRandom(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Smooth value noise that tiles with period `cells`: a random lattice, wrapped, blended with a smoothstep.
function valueNoise(lattice: Float32Array, cells: number, x: number, y: number): number {
    const fx = x * cells;
    const fy = y * cells;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const at = (cx: number, cy: number): number => lattice[(cy % cells) * cells + (cx % cells)];
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
    const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return top + (bottom - top) * sy;
}

// Octaves of the concrete's noise: lattice cells per tile and how much each adds.
const CONCRETE_OCTAVES = [
    { cells: 4, weight: 0.35 },
    { cells: 8, weight: 0.25 },
    { cells: 16, weight: 0.2 },
    { cells: 32, weight: 0.12 },
    { cells: 64, weight: 0.08 },
] as const;
// Pixels either side of a panel joint that the joint darkens, and by how much.
const JOINT_HALF_WIDTH = 1;
const JOINT_DARKEN = 0.22;

// A square tileable sRGB texture from RGB bytes, repeating and mipmapped.
function tileTexture(data: Uint8Array, size: number): THREE.DataTexture {
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
}

const toByte = (value: number): number => Math.round(255 * Math.min(1, Math.max(0, value)));

// Mottled concrete with soft stains and faint panel joints, as a square tileable sRGB texture, from a seeded noise. Built
// once in the constructor, so nothing here runs per frame. A joint runs along each tile edge and one through the middle.
export function createConcreteTexture(size: number, seed: number): THREE.DataTexture {
    const random = seededRandom(seed);
    const lattices = CONCRETE_OCTAVES.map(({ cells }) => Float32Array.from({ length: cells * cells }, random));
    // One extra coarse layer for the stains.
    const stains = Float32Array.from({ length: 3 * 3 }, random);
    const half = size / 2;
    // Whether a pixel coordinate lies within a joint's width of a joint (at 0 and half a tile).
    const nearJoint = (p: number): boolean => Math.min(p % half, half - (p % half)) <= JOINT_HALF_WIDTH;
    const data = new Uint8Array(size * size * 4);
    for (let py = 0; py < size; py++) {
        for (let px = 0; px < size; px++) {
            const x = px / size;
            const y = py / size;
            let value = 0;
            for (let k = 0; k < CONCRETE_OCTAVES.length; k++) {
                const { cells, weight } = CONCRETE_OCTAVES[k];
                value += weight * valueNoise(lattices[k], cells, x, y);
            }
            // The noise averages about 0.5; map it to a mid gray (the material color darkens it) and let the stains
            // darken the low parts of a very slow noise.
            let shade = 0.75 + 0.9 * (value - 0.5);
            shade *= 1 - 0.7 * Math.max(0, 0.5 - valueNoise(stains, 3, x, y));
            if (nearJoint(px) || nearJoint(py)) shade *= 1 - JOINT_DARKEN;
            const byte = toByte(shade);
            const o = (py * size + px) * 4;
            data[o] = byte;
            data[o + 1] = byte;
            data[o + 2] = byte;
            data[o + 3] = 255;
        }
    }
    return tileTexture(data, size);
}

// The brick's look: a sooty red-brown (linear-ish multipliers of the material color), the per-brick tone spread, the
// darker mortar, and the slow grime noise that breaks up the repetition.
const BRICK_COLOR = [0.62, 0.34, 0.26] as const;
const BRICK_TONE_MIN = 0.55;
const BRICK_TONE_RANGE = 0.45;
const MORTAR_SHADE = 0.3;
const BRICK_GRIME_CELLS = 4;
const BRICK_GRAIN_CELLS = 64;

// Old warehouse brick in running bond, as a square tileable sRGB texture from a seeded noise: `columns` bricks across
// and `rows` courses up one tile, every other course shifted half a brick, each brick its own tone, with dark mortar
// joints `mortar` pixels wide, fine grain and slow grime. The walls take it so they read differently from the concrete
// floor. Built once, like the concrete.
export function createBrickTexture(
    size: number,
    seed: number,
    columns: number,
    rows: number,
    mortar: number,
): THREE.DataTexture {
    const random = seededRandom(seed);
    // One tone per brick (an odd course has the same count, shifted), so the wall is not one flat color.
    const tones = Float32Array.from({ length: columns * rows }, () => BRICK_TONE_MIN + BRICK_TONE_RANGE * random());
    const grime = Float32Array.from({ length: BRICK_GRIME_CELLS * BRICK_GRIME_CELLS }, random);
    const grain = Float32Array.from({ length: BRICK_GRAIN_CELLS * BRICK_GRAIN_CELLS }, random);
    const brickWidth = size / columns;
    const brickHeight = size / rows;
    const data = new Uint8Array(size * size * 4);
    for (let py = 0; py < size; py++) {
        const row = Math.floor(py / brickHeight);
        const inRow = py - row * brickHeight;
        const shift = row % 2 === 1 ? brickWidth / 2 : 0;
        for (let px = 0; px < size; px++) {
            // Wrapped, so the shifted course still tiles across the texture's edge.
            const along = (px + shift) % size;
            const column = Math.floor(along / brickWidth);
            const inBrick = along - column * brickWidth;
            const isMortar = inRow < mortar || inBrick < mortar;
            const x = px / size;
            const y = py / size;
            const dirt = 0.7 + 0.3 * valueNoise(grime, BRICK_GRIME_CELLS, x, y);
            const speckle = 0.85 + 0.3 * valueNoise(grain, BRICK_GRAIN_CELLS, x, y);
            const shade = (isMortar ? MORTAR_SHADE : tones[row * columns + column]) * dirt * speckle;
            const o = (py * size + px) * 4;
            data[o] = toByte(BRICK_COLOR[0] * shade);
            data[o + 1] = toByte(BRICK_COLOR[1] * shade);
            data[o + 2] = toByte(BRICK_COLOR[2] * shade);
            data[o + 3] = 255;
        }
    }
    return tileTexture(data, size);
}

// The darkness the room falls into, as shared uniforms: the dancer's feet in world space (setFloorY moves it) and the
// falloff (x: meters from the feet at which the room starts to darken, y: meters at which it reaches z, the darkest
// share of its light that remains on the ground and ceiling; w scales heights, so the ceiling darkens sooner than the floor
// at the same distance) and the darkest share the walls keep, a little more, so their brick still shows in the dark).
export interface RoomDarkness {
    readonly center: { value: THREE.Vector3 };
    readonly falloff: { value: THREE.Vector4 };
    readonly wallFloor: { value: number };
}

export function createRoomDarkness(
    near: number,
    far: number,
    floor: number,
    heightWeight: number,
    wallFloor: number,
): RoomDarkness {
    return {
        center: { value: new THREE.Vector3() },
        falloff: { value: new THREE.Vector4(near, far, floor, heightWeight) },
        wallFloor: { value: wallFloor },
    };
}

// Patches a lit room material so its light (emissive included) fades from full at the dancer to the darkness floor far
// away, which keeps the big room a dark silhouette lit by the club instead of an evenly lit hall: the key and hemisphere
// lights that model the dancer would otherwise light every wall the same. With a wall map, faces whose normal is
// horizontal (the walls) sample it instead of the material's map. Standard three shader chunks only; the cache key keeps
// the patched program apart from the stock one.
export function darkenRoomMaterial(
    material: THREE.MeshStandardMaterial,
    darkness: RoomDarkness,
    wallMap: THREE.Texture | null = null,
): void {
    material.onBeforeCompile = (shader) => {
        shader.uniforms.roomCenter = darkness.center;
        shader.uniforms.roomFalloff = darkness.falloff;
        shader.uniforms.roomWallFloor = darkness.wallFloor;
        if (wallMap) shader.uniforms.roomWallMap = { value: wallMap };
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vRoomWorld;\nvarying float vRoomWall;')
            .replace(
                '#include <project_vertex>',
                [
                    '#include <project_vertex>',
                    'vec4 roomWorld = vec4( transformed, 1.0 );',
                    '#ifdef USE_INSTANCING',
                    'roomWorld = instanceMatrix * roomWorld;',
                    '#endif',
                    'vRoomWorld = ( modelMatrix * roomWorld ).xyz;',
                    'vRoomWall = 1.0 - abs( normal.y );',
                ].join('\n'),
            );
        let fragment = shader.fragmentShader
            .replace(
                '#include <common>',
                [
                    '#include <common>',
                    'varying vec3 vRoomWorld;',
                    'varying float vRoomWall;',
                    'uniform vec3 roomCenter;',
                    'uniform vec4 roomFalloff;',
                    'uniform float roomWallFloor;',
                    wallMap ? 'uniform sampler2D roomWallMap;' : '',
                ].join('\n'),
            )
            .replace(
                '#include <opaque_fragment>',
                [
                    'vec3 roomOffset = vRoomWorld - roomCenter;',
                    'roomOffset.y *= roomFalloff.w;',
                    'float roomFloor = mix( roomFalloff.z, roomWallFloor, step( 0.5, vRoomWall ) );',
                    'outgoingLight *= mix( 1.0, roomFloor, smoothstep( roomFalloff.x, roomFalloff.y, length( roomOffset ) ) );',
                    '#include <opaque_fragment>',
                ].join('\n'),
            );
        if (wallMap) {
            fragment = fragment.replace(
                '#include <map_fragment>',
                [
                    '#ifdef USE_MAP',
                    'diffuseColor *= mix( texture2D( map, vMapUv ), texture2D( roomWallMap, vMapUv ), step( 0.5, vRoomWall ) );',
                    '#endif',
                ].join('\n'),
            );
        }
        shader.fragmentShader = fragment;
    };
    material.customProgramCacheKey = () => (wallMap ? 'boiler-room-walls' : 'boiler-room-dark');
}
