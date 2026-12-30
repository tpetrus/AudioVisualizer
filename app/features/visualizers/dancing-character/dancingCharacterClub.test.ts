import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
    patternAt,
    ClubSet,
    createFlashLimiter,
    rippleAt,
    rippleEnvelope,
    stepFlashLimiter,
    shockwaveAt,
    type FlashLimiterState,
} from './dancingCharacterClub';
import { SHOW_FORMATION_COUNT } from './dancingCharacterFormations';
import { createShowFrame } from './dancingCharacterShowFrame';
import { BoilerRoom } from './dancingCharacterRoom';
import {
    CLUB_BACKGROUND,
    CLUB_CONE_FADE_END,
    CLUB_CONE_HEIGHT,
    CLUB_CONE_RADIUS,
    CLUB_CONE_SWEEP_ANGLE,
    CLUB_CONE_TILT,
    CLUB_FLASH_BASS_THRESHOLD,
    CLUB_MAX_FLASHES_PER_SECOND,
    CLUB_MIN_FLASH_INTERVAL_SECONDS,
    CLUB_REDUCED_MOTION_FLASH_STRENGTH,
    CLUB_FLOOR_HALF,
    CLUB_PATTERN_BEATS,
    CLUB_PATTERN_FADE_SECONDS,
    CLUB_TILE_GRID,
    FLASH_JUMP_THRESHOLD,
    ROOM_IDLE_MAX,
    ROOM_IDLE_MIN,
    ROOM_MAX_LUMA_STEP,
    ROOM_REDUCED_MOTION_MIN_RATIO,
    SHOCKWAVE_SECONDS,
    SHOW_BURST_ANGLE,
    SHOW_PEAK_ANGLE,
} from './dancingCharacterConfig';

// Counts the objects created through three's constructors, so a spec can prove a call allocates none. The subclasses
// behave exactly like the originals.
const constructed = vi.hoisted(() => ({ color: 0, vector: 0, matrix: 0 }));
vi.mock('three', async (importOriginal) => {
    const actual = await importOriginal<typeof import('three')>();
    return {
        ...actual,
        Color: class extends actual.Color {
            constructor(...args: ConstructorParameters<typeof actual.Color>) {
                super(...args);
                constructed.color++;
            }
        },
        Vector3: class extends actual.Vector3 {
            constructor(...args: ConstructorParameters<typeof actual.Vector3>) {
                super(...args);
                constructed.vector++;
            }
        },
        Matrix4: class extends actual.Matrix4 {
            constructor() {
                super();
                constructed.matrix++;
            }
        },
    };
});

const FRAME = 1 / 60;

function setup() {
    const scene = new THREE.Scene();
    const club = new ClubSet(scene);
    const floor = scene.children.find((child) => (child as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh<
        THREE.BufferGeometry,
        THREE.MeshBasicMaterial
    >;
    const cones = scene.children.filter(
        (child) => (child as THREE.Mesh).geometry?.type === 'ConeGeometry',
    ) as THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>[];
    return { scene, club, floor, cones };
}

// The color the tile at `index` will render with (linear channels).
function tileColor(floor: THREE.InstancedMesh, index: number): THREE.Color {
    return floor.getColorAt(index, new THREE.Color());
}

// Sum of all tile channels: a measure of how bright the floor is.
function floorBrightness(floor: THREE.InstancedMesh): number {
    let sum = 0;
    const color = new THREE.Color();
    for (let i = 0; i < floor.count; i++) {
        floor.getColorAt(i, color);
        sum += color.r + color.g + color.b;
    }
    return sum;
}

// The square distance from the center (the larger of |x| and |z|) of the tile with the highest value of a channel, i.e.
// the ripple's position.
function brightestRadius(floor: THREE.InstancedMesh, accent: 'r' | 'g' | 'b'): number {
    let best = -1;
    let bestValue = -Infinity;
    const color = new THREE.Color();
    for (let i = 0; i < floor.count; i++) {
        floor.getColorAt(i, color);
        if (color[accent] > bestValue) {
            bestValue = color[accent];
            best = i;
        }
    }
    const matrix = new THREE.Matrix4();
    floor.getMatrixAt(best, matrix);
    const position = new THREE.Vector3().setFromMatrixPosition(matrix);
    return Math.max(Math.abs(position.x), Math.abs(position.z));
}

// Settles the club (flash and idle) at the given inputs over a second.
function settle(club: ClubSet, beatPhase: number | undefined, bass: number, danceWeight: number, seconds = 1): void {
    for (let i = 0; i < seconds * 60; i++) club.update(beatPhase, bass, danceWeight, FRAME);
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('ClubSet construction', () => {
    it('sets a dark background color (no texture) and a light fog of the same color', () => {
        const { scene } = setup();
        const background = scene.background as THREE.Color;
        expect(background).toBeInstanceOf(THREE.Color);
        expect(background.getHexString()).toBe(new THREE.Color(CLUB_BACKGROUND).getHexString());
        // Dark: every channel is small.
        expect(Math.max(background.r, background.g, background.b)).toBeLessThan(0.05);
        const fog = scene.fog as THREE.Fog;
        expect(fog).toBeInstanceOf(THREE.Fog);
        expect(fog.color.getHexString()).toBe(background.getHexString());
        expect(fog.far).toBeGreaterThan(fog.near);
    });

    it('adds one instanced mesh of square tiles with a color per tile, four cones and two spill lights', () => {
        const { scene, club, floor, cones } = setup();
        expect(scene.children.filter((child) => (child as THREE.InstancedMesh).isInstancedMesh)).toHaveLength(1);
        expect(club.tileCount).toBe(floor.count);
        expect(floor.count).toBe(CLUB_TILE_GRID * CLUB_TILE_GRID);
        expect(floor.instanceColor).not.toBeNull();
        expect(floor.material.vertexColors).toBe(true);
        expect(cones).toHaveLength(4);
        for (const cone of cones) {
            expect(cone.material.blending).toBe(THREE.AdditiveBlending);
            expect(cone.material.transparent).toBe(true);
            expect(cone.material.depthWrite).toBe(false);
            expect(cone.castShadow).toBe(false);
        }
        expect(scene.children.filter((child) => (child as THREE.PointLight).isPointLight)).toHaveLength(2);
        expect(scene.children.filter((child) => (child as THREE.Light).isLight)).toHaveLength(2);
        // The tiles, the dark plane under their seams and the frame's four bars, plus the cones.
        expect(scene.children.filter((child) => (child as THREE.Mesh).isMesh)).toHaveLength(10);
    });

    it('lays the tiles out as a full square inside a raised frame', () => {
        const { floor, scene } = setup();
        const matrix = new THREE.Matrix4();
        const position = new THREE.Vector3();
        let outermost = 0;
        for (let i = 0; i < floor.count; i++) {
            floor.getMatrixAt(i, matrix);
            position.setFromMatrixPosition(matrix);
            outermost = Math.max(outermost, Math.abs(position.x), Math.abs(position.z));
        }
        expect(outermost).toBeLessThan(CLUB_FLOOR_HALF);
        expect(outermost).toBeGreaterThan(CLUB_FLOOR_HALF * 0.8);
        // The frame's bars surround the tiles on all four sides and stand on the floor.
        const bars = scene.children.filter((child) => (child as THREE.Mesh).geometry?.type === 'BoxGeometry');
        expect(bars).toHaveLength(4);
        const frame = new THREE.Box3();
        for (const bar of bars) frame.union(new THREE.Box3().setFromObject(bar));
        expect(frame.max.x).toBeGreaterThan(CLUB_FLOOR_HALF);
        expect(frame.min.x).toBeLessThan(-CLUB_FLOOR_HALF);
        expect(frame.max.z).toBeGreaterThan(CLUB_FLOOR_HALF);
        expect(frame.min.z).toBeLessThan(-CLUB_FLOOR_HALF);
        expect(frame.min.y).toBeCloseTo(0);
        expect(frame.max.y).toBeGreaterThan(0);
    });

    it('shades each tile as four facets that are brightest where they meet in the middle', () => {
        const { floor } = setup();
        const positions = floor.geometry.getAttribute('position');
        const colors = floor.geometry.getAttribute('color');
        expect(positions.count).toBe(12);
        for (let i = 0; i < positions.count; i++) {
            const atCenter = Math.hypot(positions.getX(i), positions.getZ(i)) < 1e-6;
            if (atCenter) expect(colors.getX(i)).toBe(1);
            else expect(colors.getX(i)).toBeLessThan(1);
            // Every vertex lies flat on the floor.
            expect(positions.getY(i)).toBeCloseTo(0);
        }
    });

    it('puts the floor and the lights relative to the floor height', () => {
        const { floor, cones, club } = setup();
        club.setFloorY(-0.8);
        expect(floor.position.y).toBeCloseTo(-0.79);
        for (const cone of cones) expect(cone.position.y).toBeGreaterThan(3);
    });

    it('shapes each spotlight as a slim beam that is brightest at the source and gone before its far end', () => {
        const { cones, club } = setup();
        const geometry = cones[0].geometry;
        const position = geometry.getAttribute('position');
        const color = geometry.getAttribute('color');
        expect(cones[0].material.vertexColors).toBe(true);
        // A point at the source, a slim disc at the far end.
        let widest = 0;
        let nearSource = 0;
        let beyondFade = 0;
        for (let i = 0; i < position.count; i++) {
            const along = -position.getY(i) / CLUB_CONE_HEIGHT;
            const radius = Math.hypot(position.getX(i), position.getZ(i));
            if (along < 1e-6) {
                expect(radius).toBeCloseTo(0, 5);
                nearSource = Math.max(nearSource, color.getX(i));
            }
            if (along >= CLUB_CONE_FADE_END - 1e-6) beyondFade = Math.max(beyondFade, color.getX(i));
            widest = Math.max(widest, radius);
        }
        expect(widest).toBeCloseTo(CLUB_CONE_RADIUS, 5);
        expect(CLUB_CONE_RADIUS).toBeLessThanOrEqual(0.35);
        expect(nearSource).toBeCloseTo(1, 6);
        expect(beyondFade).toBeCloseTo(0, 6);
        // The fade never brightens going away from the source.
        const byDepth = Array.from({ length: position.count }, (_, i) => [position.getY(i), color.getX(i)]);
        byDepth.sort((a, b) => b[0] - a[0]);
        for (let i = 1; i < byDepth.length; i++) expect(byDepth[i][1]).toBeLessThanOrEqual(byDepth[i - 1][1] + 1e-9);
        club.dispose();
    });

    it('keeps every visible part of every beam at least one unit from a camera orbiting the dancer', () => {
        const { cones, club } = setup();
        club.setFloorY(0);
        // A close orbit at about eye height (the default framing is farther out, and the bass dolly never pulls the
        // camera in past this).
        const cameraHeight = 1.4;
        const cameraRing = 3;
        const start = new THREE.Vector3();
        const direction = new THREE.Vector3();
        const point = new THREE.Vector3();
        const camera = new THREE.Vector3();
        let closest = Infinity;
        for (const cone of cones) {
            for (const tiltX of [-CLUB_CONE_SWEEP_ANGLE, 0, CLUB_CONE_SWEEP_ANGLE]) {
                for (const tiltZ of [-CLUB_CONE_SWEEP_ANGLE, 0, CLUB_CONE_SWEEP_ANGLE]) {
                    cone.rotation.x = CLUB_CONE_TILT + tiltX;
                    cone.rotation.z = tiltZ;
                    cone.updateMatrixWorld(true);
                    start.setFromMatrixPosition(cone.matrixWorld);
                    direction.set(0, -1, 0).transformDirection(cone.matrixWorld);
                    for (let step = 0; step <= 20; step++) {
                        point
                            .copy(start)
                            .addScaledVector(direction, (step / 20) * CLUB_CONE_FADE_END * CLUB_CONE_HEIGHT);
                        for (let azimuth = 0; azimuth < 72; azimuth++) {
                            const a = (azimuth / 72) * Math.PI * 2;
                            camera.set(Math.cos(a) * cameraRing, cameraHeight, Math.sin(a) * cameraRing);
                            closest = Math.min(closest, point.distanceTo(camera));
                        }
                    }
                }
            }
        }
        expect(closest).toBeGreaterThan(1);
        club.dispose();
    });
});

describe('floor response', () => {
    it('moves the ripple outward as the beat phase advances', () => {
        const { club, floor } = setup();
        // Black patterns, so the brightest tile is the ripple lightening its tiles toward white.
        club.setRainbow(false, 0);
        club.setColors('#000000', '#000000');
        const radii = [0.2, 0.35, 0.5].map((phase) => {
            club.update(phase, 0, 1, FRAME);
            return brightestRadius(floor, 'r');
        });
        expect(radii[1]).toBeGreaterThan(radii[0]);
        expect(radii[2]).toBeGreaterThan(radii[1]);
    });

    it('wraps from one beat to the next without a jump', () => {
        const { club, floor } = setup();
        club.update(0.999, 0, 1, FRAME);
        const before = floorBrightness(floor);
        club.update(0.0, 0, 1, FRAME);
        const after = floorBrightness(floor);
        // Only the smooth cosine pulse is left across the wrap: no sudden brightness change.
        expect(Math.abs(after - before) / before).toBeLessThan(0.02);
    });

    it('lifts the brightness on a bass hit', () => {
        const { club, floor } = setup();
        settle(club, 0.5, 0, 1);
        const quiet = floorBrightness(floor);
        club.update(0.5, 1, 1, FRAME);
        expect(floorBrightness(floor)).toBeGreaterThan(quiet * 1.1);
    });

    it('stays dim and calm with no beat phase, and dimmer with a low dance weight', () => {
        const { club, floor } = setup();
        club.setColors('#000000', '#ff0000');
        club.update(0.35, 0, 1, FRAME);
        const withBeat = floorBrightness(floor);
        club.update(undefined, 0, 1, FRAME);
        const withoutBeat = floorBrightness(floor);
        expect(withoutBeat).toBeLessThan(withBeat);

        club.update(0.35, 0, 0.1, FRAME);
        expect(floorBrightness(floor)).toBeLessThan(withBeat);
    });

    it('shimmers slowly while idle, and reacts to new colors', () => {
        const { club, floor } = setup();
        club.update(undefined, 0, 0, 0);
        const first = floorBrightness(floor);
        club.update(undefined, 0, 0, 1);
        expect(floorBrightness(floor)).not.toBe(first);
        club.setColors('#ffffff', '#ffffff');
        club.update(undefined, 0, 0, 0);
        expect(floorBrightness(floor)).toBeGreaterThan(first);
    });

    it('treats a phase of exactly 1 or above like its fraction', () => {
        const a = setup();
        const b = setup();
        a.club.update(1.25, 0, 1, FRAME);
        b.club.update(0.25, 0, 1, FRAME);
        expect(floorBrightness(a.floor)).toBeCloseTo(floorBrightness(b.floor));
    });
});

describe('floor patterns', () => {
    it('places each tile on the color wheel by pattern', () => {
        // Diagonal bands and columns grow across the floor, the rings grow from the middle and the checkerboard
        // alternates by half the wheel.
        expect(patternAt(0, 1, 1, 0, 0, 0)).toBeGreaterThan(patternAt(0, 0, 0, 0, 0, 0));
        expect(patternAt(1, 0, 0, 1, 0, 0)).toBeGreaterThan(patternAt(1, 0, 0, 0, 0, 0));
        expect(patternAt(2, 1, 0, 0, 0, 0)).toBeGreaterThan(patternAt(2, 0, 0, 0, 0, 0));
        expect(patternAt(3, 0, 0, 0, 1, 0) - patternAt(3, 0, 0, 0, 0, 0)).toBe(0.5);
        // The drift moves every pattern; the rings move outward (their value falls over time at a fixed place).
        expect(patternAt(0, 0.5, 0.5, 0, 0, 0.1)).toBeGreaterThan(patternAt(0, 0.5, 0.5, 0, 0, 0));
        expect(patternAt(1, 0, 0, 0.5, 0, 0.1)).toBeLessThan(patternAt(1, 0, 0, 0.5, 0, 0));
    });

    it('moves to the next pattern after a run of beats, with a slow cross-fade', () => {
        const { club, floor } = setup();
        expect(club.currentPattern).toBe(0);
        const before = tileColor(floor, 0).getHexString();
        for (let beat = 0; beat < CLUB_PATTERN_BEATS; beat++) {
            for (let f = 0; f < 30; f++) club.update(f / 30, 0, 1, FRAME);
        }
        club.update(0, 0, 1, FRAME);
        expect(club.currentPattern).toBe(1);
        // Half way through the fade the floor is between the two patterns, not on either.
        settle(club, 0.5, 0, 1, CLUB_PATTERN_FADE_SECONDS / 2);
        expect(tileColor(floor, 0).getHexString()).not.toBe(before);
        settle(club, 0.5, 0, 1, CLUB_PATTERN_FADE_SECONDS);
        expect(club.currentPattern).toBe(1);
    });

    it('also changes pattern on time alone while no beat is known', () => {
        const { club } = setup();
        settle(club, undefined, 0, 0.5, 9);
        expect(club.currentPattern).toBe(1);
    });

    it('shifts the rainbow with the hue offset and lights the dancer with the floor colors', () => {
        const { club, floor, scene } = setup();
        club.setRainbow(true, 0);
        club.update(undefined, 0, 1, 0);
        const first = tileColor(floor, 0).getHexString();
        club.setRainbow(true, 0.5);
        club.update(undefined, 0, 1, 0);
        expect(tileColor(floor, 0).getHexString()).not.toBe(first);
        const spill = scene.children.filter((child) => (child as THREE.PointLight).isPointLight) as THREE.PointLight[];
        expect(spill[0].color.getHexString()).not.toBe(spill[1].color.getHexString());
    });

    it('blends between the floor and accent colors when the rainbow is off', () => {
        const { club, floor, scene } = setup();
        club.setRainbow(false, 0);
        club.setColors('#0000ff', '#ff0000');
        club.update(undefined, 0, 1, 0);
        for (let i = 0; i < floor.count; i++) expect(tileColor(floor, i).g).toBeCloseTo(0);
        const spill = scene.children.filter((child) => (child as THREE.PointLight).isPointLight) as THREE.PointLight[];
        expect(spill[0].color.getHexString()).toBe('ff0000');
        expect(spill[1].color.getHexString()).toBe('0000ff');
    });
});

describe('spotlights', () => {
    it('sweeps faster with a higher dance weight', () => {
        const calm = setup();
        const lively = setup();
        const start = calm.cones[0].rotation.x;
        for (let i = 0; i < 30; i++) {
            calm.club.update(undefined, 0, 0, FRAME);
            lively.club.update(undefined, 0, 1, FRAME);
        }
        expect(calm.cones[0].rotation.x).not.toBeCloseTo(start);
        expect(Math.abs(lively.cones[0].rotation.x - start)).not.toBeCloseTo(
            Math.abs(calm.cones[0].rotation.x - start),
        );
    });

    it('flashes on bass and fades smoothly afterwards', () => {
        const { club, cones } = setup();
        settle(club, undefined, 0, 0.5);
        const quiet = cones[0].material.opacity;
        club.update(undefined, 1, 0.5, FRAME);
        const flashed = cones[0].material.opacity;
        expect(flashed).toBeGreaterThan(quiet * 2);
        club.update(undefined, 0, 0.5, FRAME);
        const next = cones[0].material.opacity;
        expect(next).toBeLessThan(flashed);
        expect(next).toBeGreaterThan(quiet);
    });
});

describe('flash limiter', () => {
    it('allows the first flash at once and then waits 1 / CLUB_MAX_FLASHES_PER_SECOND', () => {
        const state = createFlashLimiter();
        expect(stepFlashLimiter(state, 1, FRAME)).toBe(true);
        expect(state.level).toBe(1);
        let frames = 0;
        while (!stepFlashLimiter(state, 1, FRAME)) frames++;
        expect((frames + 1) * FRAME).toBeGreaterThanOrEqual(1 / CLUB_MAX_FLASHES_PER_SECOND);
    });

    it('never starts 4 flashes within a closed one-second window', () => {
        const state = createFlashLimiter();
        const starts: number[] = [];
        for (let frame = 0; frame < 1200; frame++) if (stepFlashLimiter(state, 1, FRAME)) starts.push(frame);
        expect(starts.length).toBeGreaterThan(3);
        for (let i = 3; i < starts.length; i++) {
            expect((starts[i] - starts[i - 3]) * FRAME).toBeGreaterThan(1);
        }
        expect(CLUB_MIN_FLASH_INTERVAL_SECONDS).toBeGreaterThan(1 / CLUB_MAX_FLASHES_PER_SECOND);
    });

    it('does not flash below the bass threshold, and the level only decays', () => {
        const state: FlashLimiterState = createFlashLimiter();
        expect(stepFlashLimiter(state, CLUB_FLASH_BASS_THRESHOLD - 0.01, FRAME)).toBe(false);
        expect(state.level).toBe(0);
        stepFlashLimiter(state, 1, FRAME);
        const peak = state.level;
        stepFlashLimiter(state, 0, FRAME);
        expect(state.level).toBeLessThan(peak);
        expect(state.level).toBeGreaterThan(0);
    });

    it('never starts a new flash with a weaker one when a stronger one is still fading', () => {
        const state = createFlashLimiter();
        stepFlashLimiter(state, 1, FRAME);
        // Wait out the interval with a quiet signal, then hit again at the threshold.
        for (let i = 0; i < 20; i++) stepFlashLimiter(state, 0, FRAME);
        const before = state.level;
        stepFlashLimiter(state, CLUB_FLASH_BASS_THRESHOLD, FRAME);
        expect(state.level).toBeGreaterThanOrEqual(before);
    });

    // Counts the frames where the cones' brightness (a large-area flash) jumps up, in every one-second window.
    function maxJumpsPerSecond(drive: (frame: number) => { beatPhase: number; bass: number }): number {
        const { club, cones } = setup();
        const jumpFrames: number[] = [];
        let previous = cones[0].material.opacity;
        for (let frame = 0; frame < 600; frame++) {
            const { beatPhase, bass } = drive(frame);
            club.update(beatPhase, bass, 1, FRAME);
            const opacity = cones[0].material.opacity;
            if (opacity - previous > 0.02) jumpFrames.push(frame);
            previous = opacity;
        }
        let worst = 0;
        for (let i = 0; i < jumpFrames.length; i++) {
            let count = 0;
            for (let j = i; j < jumpFrames.length && jumpFrames[j] <= jumpFrames[i] + 60; j++) count++;
            worst = Math.max(worst, count);
        }
        return worst;
    }

    it.each([180, 200])('flashes at most 3 times in any second at %i BPM with bass on every frame', (bpm) => {
        const worst = maxJumpsPerSecond((frame) => ({ beatPhase: ((frame * FRAME * bpm) / 60) % 1, bass: 1 }));
        expect(worst).toBeGreaterThan(0);
        expect(worst).toBeLessThanOrEqual(3);
    });

    it('flashes at most 3 times in any second with bass hits at 6 Hz', () => {
        const worst = maxJumpsPerSecond((frame) => ({
            beatPhase: ((frame * FRAME * 180) / 60) % 1,
            // 10 frames per hit: one frame of full bass, the rest silent.
            bass: frame % 10 === 0 ? 1 : 0,
        }));
        expect(worst).toBeGreaterThan(0);
        expect(worst).toBeLessThanOrEqual(3);
    });

    it('also caps the floor lift (brightness jumps of the whole floor)', () => {
        const { club, floor } = setup();
        const jumpFrames: number[] = [];
        let previous = floorBrightness(floor);
        for (let frame = 0; frame < 600; frame++) {
            club.update(undefined, 1, 1, FRAME);
            const brightness = floorBrightness(floor);
            if (brightness > previous * 1.1) jumpFrames.push(frame);
            previous = brightness;
        }
        for (let i = 0; i < jumpFrames.length; i++) {
            const inWindow = jumpFrames.filter((f) => f >= jumpFrames[i] && f <= jumpFrames[i] + 60);
            expect(inWindow.length).toBeLessThanOrEqual(3);
        }
        expect(jumpFrames.length).toBeGreaterThan(0);
    });
});

describe('reduced motion', () => {
    it('lowers the peak brightness of the flash with setFlashStrength', () => {
        const full = setup();
        const reduced = setup();
        reduced.club.setFlashStrength(CLUB_REDUCED_MOTION_FLASH_STRENGTH);
        full.club.update(undefined, 1, 1, FRAME);
        reduced.club.update(undefined, 1, 1, FRAME);

        expect(reduced.club.flashLevel).toBeCloseTo(CLUB_REDUCED_MOTION_FLASH_STRENGTH);
        expect(full.club.flashLevel).toBeCloseTo(1);
        expect(reduced.cones[0].material.opacity).toBeLessThan(full.cones[0].material.opacity);
        expect(floorBrightness(reduced.floor)).toBeLessThan(floorBrightness(full.floor));
    });

    it('clamps the strength to 0..1', () => {
        const { club } = setup();
        club.update(undefined, 1, 1, FRAME);
        club.setFlashStrength(5);
        expect(club.flashLevel).toBeCloseTo(1);
        club.setFlashStrength(-1);
        expect(club.flashLevel).toBe(0);
    });
});

describe('ripple shape', () => {
    it('is silent at the start and end of a beat and peaks in the middle', () => {
        expect(rippleEnvelope(0)).toBe(0);
        expect(rippleEnvelope(1)).toBe(0);
        expect(rippleEnvelope(0.3)).toBe(1);
        expect(rippleAt(0.3 * 1.1, 0.3)).toBeCloseTo(1);
        expect(rippleAt(0.9, 0.3)).toBeLessThan(0.01);
    });
});

describe('the show', () => {
    it('sweeps as much faster as the show asks, without a jump in the beams', () => {
        const { club, cones } = setup();
        const show = createShowFrame();
        const travel = (seconds: number) => {
            const start = club.beamPhase;
            let last = cones.map((cone) => cone.rotation.x);
            for (let i = 0; i < seconds * 60; i++) {
                club.update(undefined, 0, 1, FRAME, show);
                cones.forEach((cone, c) => expect(Math.abs(cone.rotation.x - last[c])).toBeLessThan(0.06));
                last = cones.map((cone) => cone.rotation.x);
            }
            return club.beamPhase - start;
        };
        const calm = travel(2);
        show.sweepRate = 3.6;
        expect(travel(2) / calm).toBeGreaterThanOrEqual(3);
    });

    it('dims the floor, the spill lights and the room, but not a flash', () => {
        const { club, floor, scene } = setup();
        const show = createShowFrame();
        const light = scene.children.find((child) => (child as THREE.PointLight).isPointLight) as THREE.PointLight;
        const settle = () => {
            for (let i = 0; i < 300; i++) club.update(undefined, 0, 1, FRAME, show);
            return { floor: sumLuma(floor).sum, room: club.room.meanLevel, light: light.intensity };
        };
        const full = settle();
        show.dim = 0.65;
        const dim = settle();
        expect(dim.floor).toBeLessThan(full.floor * 0.8);
        expect(dim.room).toBeLessThan(full.room);
        expect(dim.light).toBeCloseTo(full.light * 0.65);
        club.update(undefined, 1, 1, FRAME, show);
        expect(club.flashLevel).toBe(1);
    });

    it('flashes for a drop, waiting for the free slot when a flash has just gone', () => {
        const { club } = setup();
        const show = createShowFrame();
        club.update(undefined, 1, 1, FRAME, show);
        expect(club.flashCount).toBe(1);
        show.burst = 1;
        club.update(undefined, 0, 1, FRAME, show);
        show.burst = 0;
        expect(club.flashCount).toBe(1);
        let waited = FRAME;
        while (club.flashCount === 1 && waited < 1) {
            club.update(undefined, 0, 1, FRAME, show);
            waited += FRAME;
        }
        expect(club.flashCount).toBe(2);
        expect(waited).toBeLessThanOrEqual(CLUB_MIN_FLASH_INTERVAL_SECONDS + 2 * FRAME);
        // One burst is one flash.
        for (let i = 0; i < 60; i++) club.update(undefined, 0, 1, FRAME, show);
        expect(club.flashCount).toBe(2);
    });

    it('holds its own flashes back while the strobe runs and shows the strobe instead', () => {
        const { club } = setup();
        const show = createShowFrame();
        show.strobeActive = true;
        for (let i = 0; i < 30; i++) club.update(undefined, 1, 1, FRAME, show);
        expect(club.flashCount).toBe(0);
        expect(club.flashLevel).toBe(0);
        show.strobe = 1;
        club.update(undefined, 1, 1, FRAME, show);
        expect(club.flashLevel).toBe(1);
        // The strobe's flash restarts the gap the limiter keeps.
        show.strobe = 0;
        show.strobeActive = false;
        club.update(undefined, 1, 1, FRAME, show);
        expect(club.flashCount).toBe(0);
    });

    it('runs one ring out over the floor at a drop', () => {
        const brightest = (age: number) => {
            let best = 0;
            for (let r = 0; r <= 1.4; r += 0.01) if (shockwaveAt(r, age) > shockwaveAt(best, age)) best = r;
            return best;
        };
        expect(brightest(0.2)).toBeLessThan(brightest(0.4));
        expect(brightest(0.4)).toBeLessThan(brightest(0.6));
        expect(shockwaveAt(0, 0)).toBe(0);
        expect(shockwaveAt(0.5, SHOCKWAVE_SECONDS)).toBe(0);
        expect(shockwaveAt(0.5, Infinity)).toBe(0);

        const { club, floor } = setup();
        const show = createShowFrame();
        for (let i = 0; i < 120; i++) club.update(undefined, 0, 1, FRAME, show);
        const before = sumLuma(floor).sum;
        show.dropAge = 0.4;
        club.update(undefined, 0, 1, FRAME, show);
        expect(sumLuma(floor).sum).toBeGreaterThan(before * 1.05);
    });

    it('winds the pattern in as the beams converge', () => {
        const { club, floor } = setup();
        const show = createShowFrame();
        club.update(undefined, 0, 1, 0, show);
        const middle = tileColor(floor, Math.floor(club.tileCount / 2));
        const corner = tileColor(floor, 0);
        show.converge = 1;
        club.update(undefined, 0, 1, 0, show);
        const moved = (a: THREE.Color, b: THREE.Color) =>
            Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
        expect(moved(corner, tileColor(floor, 0))).toBeGreaterThan(
            moved(middle, tileColor(floor, Math.floor(club.tileCount / 2))) + 0.02,
        );
    });

    it('fades a wide open beam out where it crosses the camera, and only there', () => {
        const { club, cones } = setup();
        const viewer = new THREE.Vector3();
        const show = createShowFrame();
        const origin = cones[0].position;
        club.update(undefined, 0, 1, 0, show);
        const full = cones[0].material.opacity;
        const on = new THREE.Vector3(0, -1, 0).applyEuler(cones[0].rotation).multiplyScalar(2).add(origin);

        club.setViewer(viewer.copy(on));
        // At the resting sweep nothing is faded: no orbit gets near a beam then.
        club.update(undefined, 0, 1, 0, show);
        expect(cones[0].material.opacity).toBe(full);

        show.sweepAngle = CLUB_CONE_SWEEP_ANGLE + SHOW_PEAK_ANGLE + SHOW_BURST_ANGLE;
        for (let formation = 0; formation < SHOW_FORMATION_COUNT; formation++) {
            show.formationFrom = show.formationTo = formation;
            club.update(undefined, 0, 1, 0, show);
            const beam = new THREE.Vector3(0, -1, 0).applyEuler(cones[0].rotation);
            viewer.copy(beam).multiplyScalar(3).add(origin);
            club.update(undefined, 0, 1, 0, show);
            expect(cones[0].material.opacity).toBeLessThan(0.01 * full);
            viewer.set(0, 1, 40);
            club.update(undefined, 0, 1, 0, show);
            expect(cones[0].material.opacity).toBeCloseTo(full);
        }
    });

    it('allocates nothing while everything runs', () => {
        const { club } = setup();
        club.setViewer(new THREE.Vector3(0, 1, 4));
        const show = createShowFrame();
        Object.assign(show, { sweepAngle: 0.4, converge: 0.5, formationTo: 2, formationBlend: 0.5, strobe: 1 });
        constructed.color = constructed.vector = constructed.matrix = 0;
        for (let i = 0; i < 120; i++) {
            show.dropAge = i / 60;
            club.update((i / 60) % 1, i % 5 === 0 ? 1 : 0, 0.8, FRAME, show);
        }
        expect(constructed).toEqual({ color: 0, vector: 0, matrix: 0 });
    });
});

describe('allocation', () => {
    it('allocates no colors, vectors or matrices in update', () => {
        const { club, floor } = setup();
        club.update(0.2, 0.5, 0.8, FRAME);
        const instanceColor = floor.instanceColor;
        const colorArray = instanceColor!.array;
        constructed.color = constructed.vector = constructed.matrix = 0;

        for (let i = 0; i < 120; i++) club.update((i / 60) % 1, i % 5 === 0 ? 1 : 0, 0.8, FRAME);

        expect(constructed).toEqual({ color: 0, vector: 0, matrix: 0 });
        // The same attribute and array are reused.
        expect(floor.instanceColor).toBe(instanceColor);
        expect(floor.instanceColor!.array).toBe(colorArray);
    });
});

describe('dispose', () => {
    it('frees every geometry, material and the instanced mesh, removes the children and clears background and fog', () => {
        const { scene, club, floor, cones } = setup();
        const disposals = [
            vi.spyOn(floor.geometry, 'dispose'),
            vi.spyOn(floor.material, 'dispose'),
            vi.spyOn(floor, 'dispose'),
            vi.spyOn(cones[0].geometry, 'dispose'),
            ...cones.map((cone) => vi.spyOn(cone.material, 'dispose')),
        ];

        club.dispose();

        for (const spy of disposals) expect(spy).toHaveBeenCalled();
        expect(scene.children).toHaveLength(0);
        expect(scene.background).toBeNull();
        expect(scene.fog).toBeNull();
    });

    it('is safe to call twice and leaves a background that something else set', () => {
        const { scene, club } = setup();
        const other = new THREE.Color('#ff0000');
        scene.background = other;
        scene.fog = null;
        club.dispose();
        expect(() => club.dispose()).not.toThrow();
        expect(scene.background).toBe(other);
    });
});

describe('read-only accessors for the enhanced look', () => {
    it('exposes the tile, seam, cone and frame materials the club itself renders with', () => {
        const { scene, club, floor, cones } = setup();
        const { tile, seam, cones: coneMaterials, frame } = club.materials;
        expect(tile).toBe(floor.material);
        expect(coneMaterials).toEqual(cones.map((cone) => cone.material));
        const meshes = scene.children.filter((child) => (child as THREE.Mesh).isMesh) as THREE.Mesh[];
        expect(meshes.some((mesh) => mesh.material === seam)).toBe(true);
        expect(meshes.some((mesh) => mesh.material === frame)).toBe(true);
        expect(frame).toBeInstanceOf(THREE.MeshStandardMaterial);
        // Nothing changes by reading them: the self-lit materials are still tone mapped as three defaults.
        expect(tile.toneMapped).toBe(true);
    });

    it('reports the top of the LED tiles, which follows the dancer feet', () => {
        const { club } = setup();
        club.setFloorY(-1.2);
        expect(club.floorSurfaceY).toBeGreaterThan(-1.2);
        expect(club.floorSurfaceY).toBeLessThan(-1.1);
    });
});

// ---- The boiler room against the shared flash budget (AC3, AC4) ----

// Rec. 709 luma of a linear color, the metric of the flash budget.
function luma(r: number, g: number, b: number): number {
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// The summed luma of every instance color of one instanced mesh, and how many instances it has.
function sumLuma(mesh: THREE.InstancedMesh): { sum: number; count: number } {
    const array = mesh.instanceColor!.array;
    let sum = 0;
    for (let i = 0; i < mesh.count; i++) sum += luma(array[i * 3], array[i * 3 + 1], array[i * 3 + 2]);
    return { sum, count: mesh.count };
}

// AC4's combined luminance: the instance-count-weighted mean over every floor tile and room tube.
function combinedLuminance(floor: THREE.InstancedMesh, club: ClubSet): number {
    const tiles = sumLuma(floor);
    const tubes = sumLuma(club.room.tubes);
    return (tiles.sum + tubes.sum) / (tiles.count + tubes.count);
}

// A kick: full at the start of the beat, gone a fifth of a beat later.
function kick(phase: number): number {
    return Math.max(0, 1 - phase * 5);
}

type Drive = (t: number, beatSeconds: number) => { phase: number | undefined; bass: number };

// Steps the club at 60 fps and returns, per frame, the combined luminance, the room's mean level and its mean base.
function run(club: ClubSet, floor: THREE.InstancedMesh, seconds: number, beatSeconds: number, drive: Drive) {
    const frames = Math.round(seconds * 60);
    const combined: number[] = [];
    const level: number[] = [];
    const base: number[] = [];
    for (let i = 0; i < frames; i++) {
        const { phase, bass } = drive(i * FRAME, beatSeconds);
        club.update(phase, bass, 1, FRAME);
        combined.push(combinedLuminance(floor, club));
        level.push(club.room.meanLevel);
        base.push(club.room.meanBase);
    }
    return { combined, level, base };
}

const phaseOf = (t: number, beat: number): number => (t / beat) % 1;
const kicks: Drive = (t, beat) => ({ phase: phaseOf(t, beat), bass: kick(phaseOf(t, beat)) });
const noBass: Drive = (t, beat) => ({ phase: phaseOf(t, beat), bass: 0 });
const loud: Drive = (t, beat) => ({ phase: phaseOf(t, beat), bass: 1 });

// The ratio of the highest to the lowest mean level inside each whole beat after the warm-up, smallest first.
function beatRatios(level: number[], beatSeconds: number, warmupSeconds: number): number[] {
    const perBeat = Math.round(beatSeconds * 60);
    const ratios: number[] = [];
    const first = Math.ceil((warmupSeconds * 60) / perBeat) * perBeat;
    for (let start = first; start + perBeat <= level.length; start += perBeat) {
        const slice = level.slice(start, start + perBeat);
        ratios.push(Math.max(...slice) / Math.min(...slice));
    }
    return ratios.sort((a, b) => a - b);
}

// The most flash starts (a rise of the combined luminance by more than FLASH_JUMP_THRESHOLD within one frame) in any
// sliding second.
function maxJumpsPerWindow(combined: number[]): number {
    const jumps: number[] = [];
    for (let i = 1; i < combined.length; i++) if (combined[i] - combined[i - 1] > FLASH_JUMP_THRESHOLD) jumps.push(i);
    let most = 0;
    for (let a = 0; a < jumps.length; a++) {
        let b = a;
        while (b < jumps.length && jumps[b] - jumps[a] < 60) b++;
        most = Math.max(most, b - a);
    }
    return most;
}

describe('boiler room: the room responds (AC3)', () => {
    it('stays alive but calm on silence: every tube between ROOM_IDLE_MIN and ROOM_IDLE_MAX, never dark', () => {
        const { club } = setup();
        club.setColors('#ffffff', '#ffffff');
        club.setRainbow(false, 0);
        const colors = club.room.tubes.instanceColor!.array;
        for (let frame = 0; frame < 600; frame++) {
            club.update(undefined, 0, 1, FRAME);
            if (frame % 30 !== 0) continue;
            // White palette: each channel equals the tube's level.
            for (let i = 0; i < club.room.tubeCount; i++) {
                expect(colors[i * 3]).toBeGreaterThanOrEqual(ROOM_IDLE_MIN - 1e-6);
                expect(colors[i * 3]).toBeLessThanOrEqual(ROOM_IDLE_MAX + 1e-6);
            }
        }
        expect(club.room.meanLevel).toBeGreaterThanOrEqual(ROOM_IDLE_MIN);
        expect(club.room.meanLevel).toBeLessThanOrEqual(ROOM_IDLE_MAX);
    });

    it('doubles the mean level within every beat of a 120 bpm kick', () => {
        const { club, floor } = setup();
        const { level } = run(club, floor, 12, 0.5, kicks);
        const ratios = beatRatios(level, 0.5, 4);
        expect(ratios.length).toBeGreaterThan(10);
        console.info(`AC3 normal: worst beat peak/trough ${ratios[0].toFixed(2)}`);
        expect(ratios[0]).toBeGreaterThanOrEqual(2);
    });

    it('moves colors but not the level on a beat without bass', () => {
        const { club, floor } = setup();
        const before = Array.from(club.room.tubes.instanceColor!.array);
        const { level } = run(club, floor, 12, 0.5, noBass);
        const ratios = beatRatios(level, 0.5, 4);
        console.info(`AC3 no bass: largest beat peak/trough ${ratios[ratios.length - 1].toFixed(3)}`);
        expect(ratios[ratios.length - 1]).toBeLessThan(1.2);
        expect(Array.from(club.room.tubes.instanceColor!.array)).not.toEqual(before);
    });

    it('keeps a visible kick ratio in reduced motion', () => {
        const { club, floor } = setup();
        club.setFlashStrength(CLUB_REDUCED_MOTION_FLASH_STRENGTH);
        club.setReducedMotion(true);
        const { level } = run(club, floor, 12, 0.5, kicks);
        const ratios = beatRatios(level, 0.5, 4);
        console.info(`AC3 reduced: worst beat peak/trough ${ratios[0].toFixed(2)}`);
        expect(ratios[0]).toBeGreaterThanOrEqual(ROOM_REDUCED_MOTION_MIN_RATIO);
    });

    it('takes the tube colors from the palette in rainbow and fixed-color modes', () => {
        const { club } = setup();
        const colors = club.room.tubes.instanceColor!.array;
        // The color divided by its brightest channel is the palette color's direction, whatever the tube's level.
        const direction = (i: number): THREE.Color => {
            const c = new THREE.Color(colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]);
            return c.multiplyScalar(1 / Math.max(c.r, c.g, c.b));
        };
        club.setColors('#ff0000', '#ff0000');
        club.setRainbow(false, 0);
        club.update(undefined, 0, 1, FRAME);
        for (let i = 0; i < club.room.tubeCount; i++) {
            const c = direction(i);
            expect(c.r).toBeCloseTo(1, 3);
            expect(c.g).toBeCloseTo(0, 3);
            expect(c.b).toBeCloseTo(0, 3);
        }
        club.setRainbow(true, 0.3);
        club.update(undefined, 0, 1, FRAME);
        const hues = new Set<string>();
        for (let i = 0; i < club.room.tubeCount; i++) hues.add(direction(i).getHexString());
        // A rainbow spreads over many colors.
        expect(hues.size).toBeGreaterThan(5);
    });
});

describe('boiler room: one flash budget for floor and room (AC4)', () => {
    const scenarios: [string, number, Drive][] = [
        ['continuous loud bass at 120 bpm', 0.5, loud],
        ['a 180 bpm kick', 1 / 3, kicks],
    ];
    for (const reduced of [false, true]) {
        for (const [name, beat, drive] of scenarios) {
            const label = `${name}${reduced ? ', reduced motion' : ''}`;
            it(`allows at most CLUB_MAX_FLASHES_PER_SECOND large jumps per second: ${label}`, () => {
                const { club, floor } = setup();
                if (reduced) {
                    club.setFlashStrength(CLUB_REDUCED_MOTION_FLASH_STRENGTH);
                    club.setReducedMotion(true);
                }
                const { combined } = run(club, floor, 20, beat, drive);
                const most = maxJumpsPerWindow(combined);
                console.info(`AC4 ${label}: max jumps per second ${most}`);
                expect(most).toBeLessThanOrEqual(CLUB_MAX_FLASHES_PER_SECOND);
            });
        }
    }

    it('moves the room mean base at most ROOM_MAX_LUMA_STEP per frame with the flash off', () => {
        const { club, floor } = setup();
        club.setFlashStrength(0);
        const { base } = run(club, floor, 10, 0.5, loud);
        for (let i = 1; i < base.length; i++) {
            expect(Math.abs(base[i] - base[i - 1])).toBeLessThanOrEqual(ROOM_MAX_LUMA_STEP + 1e-4);
        }
    });

    it('hands the room the same flash level as the floor and forwards reduced motion', () => {
        const { club } = setup();
        const spy = vi.spyOn(BoilerRoom.prototype, 'update');
        club.setReducedMotion(true);
        for (let i = 0; i < 90; i++) {
            club.update(phaseOf(i * FRAME, 0.5), kick(phaseOf(i * FRAME, 0.5)), 1, FRAME);
            const args = spy.mock.calls[i];
            expect(args[3]).toBe(club.flashLevel);
            expect(args[4]).toBe(true);
        }
        expect(spy.mock.calls.some((args) => args[3] > 0)).toBe(true);
    });
});
