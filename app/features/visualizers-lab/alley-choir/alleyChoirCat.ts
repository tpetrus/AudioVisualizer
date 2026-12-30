import * as THREE from 'three';
import type { AlleyChoirCatSpec } from './alleyChoirCats';
import { AlleyChoirPaint, type AlleyChoirPoint } from './alleyChoirPaint';
import {
    alleyChoirBody,
    alleyChoirCurve,
    alleyChoirEar,
    alleyChoirEllipse,
    alleyChoirHead,
    alleyChoirScruff,
} from './alleyChoirShapes';
import type { AlleyChoirCatValues } from './alleyChoirSignals';
import { AlleyChoirTail } from './alleyChoirTail';

const RIM = 0xffc48a;
const RIM_WIDTH = 0.032;
const LINE = 0.028;
const NOSE = 0xf08ca4;
const WHISKER = 0xd9cdf5;
const EYE_DARK = 0x120a22;
const EYE_ARC = 0xffe6ad;
const MOUTH_LIP = 0xff7d86;
const MOUTH_DEEP = 0x8d1840;
const TONGUE = 0xff8d9c;
const FANG = 0xfff6e2;
const EAR_PINK = 0x6d3560;
// The mouth is drawn one unit wide and then shrunk to about half that, so its soft edges start this much wider.
const MOUTH_FEATHER = 0.045;

// The draw order inside one cat. Each cat gets its own block, so a nearer neighbor covers a farther one completely.
const LAYER = {
    rim: 0,
    neck: 1,
    body: 2,
    chest: 3,
    paws: 4,
    tail: 5,
    ears: 6,
    jaw: 7,
    head: 8,
    muzzle: 9,
    eyes: 10,
    pupils: 11,
    mouth: 12,
    nose: 13,
    whiskers: 14,
};
export const ALLEY_CHOIR_CAT_LAYERS = 20;

export interface AlleyChoirCatOptions {
    material: THREE.Material;
    // The first render order of this cat's block.
    order: number;
    // Where the moon is, for the rim light.
    light: AlleyChoirPoint;
    curveSegments: number;
    tailSegments: number;
}

// One singer: its meshes, the groups that move them, and the per-frame pose.
export class AlleyChoirCat {
    readonly root = new THREE.Group();
    private readonly body = new THREE.Group();
    private readonly chest = new THREE.Group();
    private readonly head = new THREE.Group();
    private readonly face = new THREE.Group();
    private readonly jaw = new THREE.Group();
    private readonly mouth = new THREE.Group();
    private readonly ears: THREE.Group[] = [];
    private readonly openEyes = new THREE.Group();
    private readonly happyEyes = new THREE.Group();
    private readonly pupils = new THREE.Group();
    private readonly tail: AlleyChoirTail;

    constructor(
        private readonly spec: AlleyChoirCatSpec,
        private readonly options: AlleyChoirCatOptions,
    ) {
        this.root.position.x = spec.x;
        this.root.add(this.body, this.head);
        this.body.add(this.chest);
        this.buildBody();
        this.buildHead();
        this.tail = new AlleyChoirTail(
            {
                x: spec.tailSide * spec.bodyWidth * 0.3,
                y: 0.22,
                side: spec.tailSide,
                length: spec.tailLength,
                width: spec.tailWidth,
            },
            options.tailSegments,
            spec.fur,
            RIM,
        );
        // The strip moves every frame, so a bounding sphere from the first pose would cull it wrongly.
        this.add(this.root, this.tail.geometry, LAYER.tail).frustumCulled = false;
    }

    pose(v: Readonly<AlleyChoirCatValues>): void {
        const s = this.spec;
        this.root.position.y = v.hop;
        this.body.scale.set(1 - 0.05 * v.stretch, 1 + 0.08 * v.stretch, 1);
        this.body.rotation.z = -0.035 * v.lean;
        this.chest.scale.set(1 + 0.2 * v.chest, 1 + 0.08 * v.chest, 1);
        this.head.position.set(
            s.headX + 0.035 * v.lean * s.headY,
            s.headY * (1 + 0.08 * v.stretch) + s.headRy * (0.2 * v.tilt + 0.22 * v.howl) + 0.06 * v.chest,
            0,
        );
        this.head.rotation.z = -0.05 * v.lean + s.cock * (v.tilt + v.howl);
        // Throwing the head back slides the face up it, far up for a howl, where the chin takes its place.
        this.face.position.y = s.headRy * (0.22 * v.tilt + 0.2 * v.howl);
        for (let i = 0; i < this.ears.length; i++) {
            const side = i === 0 ? -1 : 1;
            const flick = i === 0 ? v.flick : 0.55 * v.flick;
            this.ears[i].rotation.z = -side * (s.earAngle + 0.22 * v.tilt + 0.25 * v.howl - 0.6 * flick);
        }
        const open = Math.max(0, v.open);
        this.mouth.scale.set(
            s.mouthWidth * (0.5 + 0.45 * Math.min(1.3, open)) * (1 - 0.2 * v.howl),
            s.mouthHeight * Math.max(0.09, Math.min(1.7, open)) * (1 + 0.12 * v.howl),
            1,
        );
        this.jaw.position.y = -0.34 * s.mouthHeight * Math.min(1.6, open);
        this.happyEyes.visible = v.happy;
        this.openEyes.visible = !v.happy;
        this.openEyes.scale.y = Math.max(0.08, v.lids);
        this.pupils.position.x = 0.09 * s.headRx * v.look;
        this.tail.update(0.8 * v.swing);
    }

    private add(parent: THREE.Object3D, geometry: THREE.BufferGeometry, layer: number): THREE.Mesh {
        const mesh = new THREE.Mesh(geometry, this.options.material);
        mesh.renderOrder = this.options.order + layer;
        parent.add(mesh);
        return mesh;
    }

    private paint(parent: THREE.Object3D, layer: number, draw: (paint: AlleyChoirPaint) => void): void {
        const paint = new AlleyChoirPaint();
        draw(paint);
        this.add(parent, paint.build(), layer);
    }

    // A silhouette part: its rim behind the whole cat and its fill in its own layer.
    private part(
        parent: THREE.Object3D,
        layer: number,
        outline: readonly AlleyChoirPoint[],
        light: AlleyChoirPoint,
        strength: number,
    ): void {
        this.paint(parent, LAYER.rim, (p) => p.rim(outline, RIM, RIM_WIDTH, light, strength));
        this.paint(parent, layer, (p) => p.fill(outline, this.spec.fur));
    }

    private buildBody(): void {
        const s = this.spec;
        const { curveSegments: segments, light } = this.options;
        const local = { x: light.x - s.x, y: light.y };
        const w = s.bodyWidth / 2;
        const h = s.bodyHeight;
        let outline = alleyChoirBody(s.bodyWidth, h, s.shoulder, segments);
        if (s.scruffy) outline = alleyChoirScruff(outline, 0.13, (p) => p.y > h * 0.15);
        this.part(this.body, LAYER.body, outline, local, 0.85);

        // The chest is its own part, so it can swell past the outline of the body.
        const chestY = h * 0.68;
        this.chest.position.set(0, chestY, 0);
        const chest = alleyChoirEllipse(0, 0, s.shoulder * 1.08 + 0.05, h * 0.3, segments * 4);
        this.part(this.chest, LAYER.chest, chest, { x: local.x, y: local.y - chestY }, 0.85);
        this.paint(this.chest, LAYER.chest, (p) => {
            // A soft bib of fur that ends in three tufts.
            const bw = s.shoulder * 0.66;
            const top = h * 0.16;
            const tufts = [
                ...alleyChoirCurve(-bw, top, 0, h * 0.25, bw, top, 8),
                ...alleyChoirCurve(bw, top, bw * 1.05, -h * 0.02, bw * 0.62, -h * 0.11, 8),
                ...alleyChoirCurve(bw * 0.62, -h * 0.11, bw * 0.52, -h * 0.04, bw * 0.32, -h * 0.03, 4),
                ...alleyChoirCurve(bw * 0.32, -h * 0.03, bw * 0.26, -h * 0.13, 0, -h * 0.19, 6),
                ...alleyChoirCurve(0, -h * 0.19, -bw * 0.26, -h * 0.13, -bw * 0.32, -h * 0.03, 6),
                ...alleyChoirCurve(-bw * 0.32, -h * 0.03, -bw * 0.52, -h * 0.04, -bw * 0.62, -h * 0.11, 4),
                ...alleyChoirCurve(-bw * 0.62, -h * 0.11, -bw * 1.05, -h * 0.02, -bw, top, 8),
            ];
            p.fill(tufts, s.patch, 0.7, 0.04);
        });

        this.paint(this.body, LAYER.paws, (p) => {
            const leg = Math.max(0.12, s.bodyWidth * 0.105);
            for (const side of [-1, 1]) {
                // The folded hind leg and the straight front leg.
                p.stroke(
                    alleyChoirCurve(side * w * 0.56, 0.05, side * w * 1.02, h * 0.4, side * w * 0.42, h * 0.5),
                    s.patch,
                    LINE,
                    LINE * 0.3,
                );
                const x = side * leg * 1.12;
                p.stroke(
                    alleyChoirCurve(
                        x + side * leg * 0.75,
                        h * 0.46,
                        x + side * leg * 0.7,
                        h * 0.22,
                        x + side * leg * 0.6,
                        0.1,
                    ),
                    s.patch,
                    LINE * 0.4,
                    LINE,
                );
                const paw = alleyChoirEllipse(x, 0.075, leg, 0.13, segments * 2);
                p.rim(paw, RIM, 0.016, local, 0.7).fill(paw, s.fur);
                for (const toe of [-0.34, 0.34]) {
                    p.stroke(
                        [
                            { x: x + toe * leg, y: -0.02 },
                            { x: x + toe * leg, y: 0.09 },
                        ],
                        s.patch,
                        LINE * 0.9,
                        LINE * 0.5,
                    );
                }
            }
        });
    }

    private buildHead(): void {
        const s = this.spec;
        const { curveSegments: segments, light } = this.options;
        const rx = s.headRx;
        const ry = s.headRy;
        const local = { x: light.x - s.x - s.headX, y: light.y - s.headY };
        this.head.position.set(s.headX, s.headY, 0);

        // The neck reaches well into the body, so a stretched head never leaves a gap.
        const drop = s.headY - s.bodyHeight * 0.72;
        const nw = Math.min(rx * 0.56, s.shoulder * 0.92);
        const neck = [
            ...alleyChoirCurve(-nw * 1.2, -drop, -nw * 0.72, -drop * 0.55, -nw, -ry * 0.2, 8),
            ...alleyChoirCurve(nw, -ry * 0.2, nw * 0.72, -drop * 0.55, nw * 1.2, -drop, 8),
        ];
        this.part(this.head, LAYER.neck, neck, local, 0.75);

        for (const side of [-1, 1]) {
            const ear = new THREE.Group();
            ear.position.set(side * Math.sin(s.earAngle) * rx * 0.86, Math.cos(s.earAngle) * ry * 0.82, 0);
            ear.rotation.z = -side * s.earAngle;
            this.ears.push(ear);
            this.head.add(ear);
            const torn = s.scruffy && side === 1;
            const outline = alleyChoirEar(s.earWidth, s.earHeight, side * s.earWidth * 0.06, torn, segments);
            const inner = alleyChoirEar(
                s.earWidth * 0.52,
                s.earHeight * 0.66,
                side * s.earWidth * 0.03,
                torn,
                segments,
            );
            this.part(ear, LAYER.ears, outline, local, 0.95);
            this.paint(ear, LAYER.ears, (p) => p.fill(inner, EAR_PINK));
        }

        let head = alleyChoirHead(rx, ry, s.cheek, segments);
        if (s.scruffy) head = alleyChoirScruff(head, 0.11, (p) => Math.abs(p.x) > rx * 0.55 || p.y > ry * 0.9);
        this.part(this.head, LAYER.head, head, local, 0.95);
        if (s.scruffy) {
            this.paint(this.head, LAYER.head, (p) => {
                // A tuft that never lies down.
                p.stroke(alleyChoirCurve(0, ry * 0.9, 0.02, ry * 1.25, 0.22, ry * 1.3), s.fur, 0.1, 0.01);
                p.stroke(alleyChoirCurve(-0.08, ry * 0.9, -0.14, ry * 1.18, -0.04, ry * 1.34), s.fur, 0.09, 0.01);
            });
        }

        // The chin drops with the jaw, so an open mouth changes the silhouette too.
        this.head.add(this.jaw, this.face);
        const chin = alleyChoirEllipse(0, -ry * 0.42, s.mouthWidth * 0.55, ry * 0.56, segments * 4);
        this.part(this.jaw, LAYER.jaw, chin, local, 0.75);
        this.buildFace();
    }

    private buildFace(): void {
        const s = this.spec;
        const { curveSegments: segments } = this.options;
        const rx = s.headRx;
        const ry = s.headRy;
        const muzzleY = -ry * 0.17;
        const mouthTop = -ry * 0.29;

        this.paint(this.face, LAYER.muzzle, (p) => {
            for (const side of [-1, 1]) {
                p.fill(alleyChoirEllipse(side * rx * 0.19, muzzleY, rx * 0.25, ry * 0.19, segments * 3), s.patch);
            }
        });

        this.mouth.position.set(0, mouthTop, 0);
        this.face.add(this.mouth);
        // Drawn one unit wide and one deep below its upper lip, then scaled to each cat and note.
        const lips = [
            ...alleyChoirCurve(-0.5, -0.04, 0, 0.1, 0.5, -0.04, segments),
            ...alleyChoirCurve(0.5, -0.04, 0.48, -1, 0, -1, segments),
            ...alleyChoirCurve(0, -1, -0.48, -1, -0.5, -0.04, segments),
        ];
        const throat = lips.map((p) => ({ x: p.x * 0.84, y: -0.05 + p.y * 0.86 }));
        const tongue = alleyChoirEllipse(0, -0.73, 0.25, 0.18, segments * 3);
        this.paint(this.mouth, LAYER.mouth, (p) => {
            p.fill(lips, MOUTH_LIP, 1, MOUTH_FEATHER);
            p.fill(throat, MOUTH_DEEP, 1, MOUTH_FEATHER).fill(tongue, TONGUE, 1, MOUTH_FEATHER);
            for (const side of [-1, 1]) {
                const fang = [
                    { x: side * 0.35, y: -0.01 },
                    { x: side * 0.17, y: 0.02 },
                    { x: side * 0.25, y: -0.3 },
                ];
                p.fill(fang, FANG, 1, MOUTH_FEATHER);
            }
        });

        this.paint(this.face, LAYER.nose, (p) => {
            const w = rx * 0.11;
            const y = muzzleY + ry * 0.13;
            p.fill(
                [
                    ...alleyChoirCurve(-w, y, 0, y + w * 0.55, w, y, 6),
                    ...alleyChoirCurve(w, y, w * 0.45, y - w * 0.8, 0, y - w * 0.85, 5),
                    ...alleyChoirCurve(0, y - w * 0.85, -w * 0.45, y - w * 0.8, -w, y, 5),
                ],
                NOSE,
            );
            p.stroke(
                [
                    { x: 0, y: y - w * 0.8 },
                    { x: 0, y: mouthTop },
                ],
                NOSE,
                LINE * 0.6,
            );
        });

        this.paint(this.face, LAYER.whiskers, (p) => {
            for (const side of [-1, 1]) {
                for (let spread = -1; spread <= 1; spread++) {
                    const line = alleyChoirCurve(
                        side * rx * 0.34,
                        muzzleY + spread * ry * 0.07,
                        side * rx * 0.95,
                        muzzleY + spread * ry * 0.22 + ry * 0.08,
                        side * rx * 1.36,
                        muzzleY + spread * ry * 0.34 - ry * 0.08,
                    );
                    p.stroke(line, WHISKER, 0.018, 0.003, 0.6);
                }
            }
        });

        const eyeX = rx * 0.4;
        const eyeY = ry * 0.24;
        const ew = rx * 0.21;
        const eh = ry * 0.19;
        this.openEyes.position.y = eyeY;
        this.face.add(this.openEyes, this.happyEyes);
        this.openEyes.add(this.pupils);
        this.paint(this.openEyes, LAYER.eyes, (p) => {
            for (const side of [-1, 1]) {
                const x = side * eyeX;
                const outer = x + side * ew;
                const inner = x - side * ew;
                // Almonds that tilt up toward the outer corner.
                p.fill(
                    [
                        ...alleyChoirCurve(inner, -eh * 0.25, x - side * ew * 0.1, eh * 1.25, outer, eh * 0.4),
                        ...alleyChoirCurve(outer, eh * 0.4, x + side * ew * 0.2, -eh * 1.15, inner, -eh * 0.25),
                    ],
                    s.eye,
                );
            }
        });
        this.paint(this.pupils, LAYER.pupils, (p) => {
            for (const side of [-1, 1]) {
                p.fill(alleyChoirEllipse(side * eyeX, 0.005, ew * 0.19, eh * 0.66, segments * 2), EYE_DARK);
            }
        });
        this.paint(this.happyEyes, LAYER.eyes, (p) => {
            for (const side of [-1, 1]) {
                const x = side * eyeX;
                const arc = alleyChoirCurve(x - ew, eyeY - eh * 0.25, x, eyeY + eh * 1.2, x + ew, eyeY - eh * 0.25);
                p.stroke(arc, EYE_ARC, 0.055);
            }
        });
    }
}
