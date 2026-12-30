import * as THREE from 'three';
import { hash01 } from '~/features/visualizers/shared/reactions/hash01';
import { smooth01 } from '../core/cat/catMotion';
import { AlleyChoirPaint, type AlleyChoirPoint } from './alleyChoirPaint';
import { ALLEY_CHOIR_BACKDROP_VERTEX, ALLEY_CHOIR_MOON_FRAGMENT, ALLEY_CHOIR_SKY_FRAGMENT } from './alleyChoirShaders';
import { alleyChoirEllipse } from './alleyChoirShapes';

// The sky, the stars, the moon, the rooftops and the fence: everything that never moves.

export const ALLEY_CHOIR_MOON = { x: 0, y: 2.45, radius: 4.4 } as const;
// The scenery runs this far to each side and below, past the edges of very wide and very tall windows.
const REACH = 48;
const DEPTH = 30;
const SKY_SIZE = 260;

const STAR = 0xfff1d6;
// The stars rest below full brightness, so a glint has room to lift them.
const STAR_REST = 0.75;
const STAR_GLINT = 0.75;
const FAR_ROOF = 0x66417a;
const NEAR_ROOF = 0x3c2a62;
const ROOF_EDGE = 0xc98a9a;
const WINDOW = 0xffcf73;
const PLANKS = [0x2c2150, 0x312556, 0x281e49] as const;
const PLANK_GAP = 0x130e29;
const PLANK_LIGHT = 0x46356e;
const RAIL = 0x3f2f66;
const RAIL_LIGHT = 0xe2a488;

function box(x0: number, y0: number, x1: number, y1: number): AlleyChoirPoint[] {
    return [
        { x: x0, y: y0 },
        { x: x1, y: y0 },
        { x: x1, y: y1 },
        { x: x0, y: y1 },
    ];
}

// A row of gabled houses with chimneys along the whole width.
function roofs(paint: AlleyChoirPaint, color: number, seed: number, base: number, rise: number, lit: boolean): void {
    let x = -REACH;
    for (let i = 0; x < REACH; i++) {
        const width = 1.7 + 2.2 * hash01(seed, i, 1);
        // The houses stand taller toward the sides, where no cat hides them.
        const eaves = base + rise * hash01(seed, i, 2) + 0.6 * smooth01((Math.abs(x + width / 2) - 4.2) / 2);
        const ridge = eaves + 0.35 + 0.55 * hash01(seed, i, 3);
        const chimney = x + width * (hash01(seed, i, 4) < 0.5 ? 0.2 : 0.72);
        paint.fill(box(chimney, eaves, chimney + 0.26, ridge + 0.22), color);
        paint.fill(box(chimney - 0.05, ridge + 0.17, chimney + 0.31, ridge + 0.3), color);
        const gable = [
            { x, y: -1 },
            { x: x + width, y: -1 },
            { x: x + width, y: eaves },
            { x: x + width * 0.5, y: ridge },
            { x, y: eaves },
        ];
        paint.fill(gable, color);
        paint.stroke(gable.slice(2), ROOF_EDGE, 0.022, 0.022, 0.4);
        if (lit && hash01(seed, i, 5) < 0.75) {
            const wx = x + width * (0.2 + 0.45 * hash01(seed, i, 6));
            const wy = Math.max(0.2, eaves - 0.52);
            paint.fill(box(wx - 0.05, wy - 0.05, wx + 0.33, wy + 0.43), WINDOW, 0.16, 0.14);
            paint.fill(box(wx, wy, wx + 0.28, wy + 0.38), WINDOW);
            paint.fill(box(wx + 0.125, wy, wx + 0.155, wy + 0.38), color);
            paint.fill(box(wx, wy + 0.18, wx + 0.28, wy + 0.21), color);
        }
        x += width - 0.05;
    }
}

function fence(paint: AlleyChoirPaint): void {
    paint.fill(box(-REACH, -DEPTH, REACH, -0.05), PLANK_GAP);
    let x = -REACH;
    for (let i = 0; x < REACH; i++) {
        const width = 0.62 + 0.2 * hash01(11, i, 1);
        const color = PLANKS[Math.floor(hash01(11, i, 2) * PLANKS.length)];
        paint.fill(box(x + 0.035, -DEPTH, x + width - 0.035, -0.34), color);
        paint.fill(box(x + 0.045, -DEPTH, x + 0.075, -0.36), PLANK_LIGHT, 0.55);
        // A nail head where the plank hangs from the rail, and a stroke of wood grain.
        paint.fill(alleyChoirEllipse(x + width / 2, -0.52, 0.035, 0.035, 10), PLANK_GAP);
        const grain = x + width * (0.3 + 0.4 * hash01(11, i, 3));
        const top = -0.9 - 1.4 * hash01(11, i, 4);
        const line = [
            { x: grain, y: top },
            { x: grain + 0.03, y: top - 0.45 },
            { x: grain, y: top - 0.9 },
        ];
        paint.stroke(line, PLANK_GAP, 0.02, 0.004, 0.6);
        x += width;
    }
    paint.fill(box(-REACH, -0.3, REACH, 0.02), RAIL);
    paint.fill(box(-REACH, -0.015, REACH, 0.025), RAIL_LIGHT, 0.75);
    paint.fill(box(-REACH, -0.42, REACH, -0.3), PLANK_GAP, 0.7);
    // A second rail low down, which only tall windows see.
    paint.fill(box(-REACH, -4.1, REACH, -3.76), RAIL);
    paint.fill(box(-REACH, -3.79, REACH, -3.74), RAIL_LIGHT, 0.35);
    paint.fill(box(-REACH, -4.22, REACH, -4.1), PLANK_GAP, 0.7);
}

export class AlleyChoirBackdrop {
    private readonly halo: THREE.IUniform<number> = { value: 0 };
    // The stars' own copy of the silhouette material, so a glint brightens them alone.
    private readonly stars: THREE.MeshBasicMaterial;

    constructor(scene: THREE.Scene, material: THREE.MeshBasicMaterial, stars: number) {
        this.stars = material.clone();
        this.setGlint(0);
        const sky = new THREE.Mesh(
            new THREE.PlaneGeometry(SKY_SIZE, SKY_SIZE),
            new THREE.ShaderMaterial({
                vertexShader: ALLEY_CHOIR_BACKDROP_VERTEX,
                fragmentShader: ALLEY_CHOIR_SKY_FRAGMENT,
                depthTest: false,
                depthWrite: false,
            }),
        );
        scene.add(sky);

        const add = (order: number, draw: (paint: AlleyChoirPaint) => void, own: THREE.Material = material) => {
            const paint = new AlleyChoirPaint();
            draw(paint);
            const mesh = new THREE.Mesh(paint.build(), own);
            mesh.renderOrder = order;
            scene.add(mesh);
        };

        add(
            1,
            (paint) => {
                for (let i = 0; i < stars; i++) {
                    const x = (hash01(3, i, 1) - 0.5) * 30;
                    const y = 2.5 + 11 * hash01(3, i, 2);
                    const size = 0.014 + 0.03 * hash01(3, i, 3) ** 3;
                    paint.fill(alleyChoirEllipse(x, y, size, size, 8), STAR, 0.35 + 0.6 * hash01(3, i, 4), 0.02);
                }
            },
            this.stars,
        );

        const moon = new THREE.Mesh(
            new THREE.PlaneGeometry(ALLEY_CHOIR_MOON.radius * 4, ALLEY_CHOIR_MOON.radius * 4),
            new THREE.ShaderMaterial({
                uniforms: {
                    uCenter: { value: new THREE.Vector2(ALLEY_CHOIR_MOON.x, ALLEY_CHOIR_MOON.y) },
                    uRadius: { value: ALLEY_CHOIR_MOON.radius },
                    uHalo: this.halo,
                },
                vertexShader: ALLEY_CHOIR_BACKDROP_VERTEX,
                fragmentShader: ALLEY_CHOIR_MOON_FRAGMENT,
                transparent: true,
                depthTest: false,
                depthWrite: false,
            }),
        );
        moon.position.set(ALLEY_CHOIR_MOON.x, ALLEY_CHOIR_MOON.y, 0);
        moon.renderOrder = 2;
        scene.add(moon);

        add(3, (paint) => roofs(paint, FAR_ROOF, 5, 0.35, 0.7, false));
        add(4, (paint) => roofs(paint, NEAR_ROOF, 8, -0.1, 0.65, true));
        add(5, fence);
    }

    // 0..1, how far flash lifts the moon's halo.
    setHalo(value: number): void {
        this.halo.value = value;
    }

    // 0..1, the high-band glint on the stars, which are too small to light the sky.
    setGlint(value: number): void {
        this.stars.color.setScalar(STAR_REST + STAR_GLINT * value);
    }
}
