import * as THREE from 'three';
import type { LabContext, LabInstance, LabPrototype } from '../core/labTypes';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { pinWallBudgetFor } from './pinWallBudget';
import { fillPinColors } from './pinWallColors';
import { createPinGrid, fillHeightField, stepSprings } from './pinWallField';
import { RIM_BASE, createPinWallFrame, mapSignalsToFrame } from './pinWallSignals';

// The wall is this wide in world units whatever the pin count; the pitch follows from it.
const WALL_WIDTH = 9.6;
// Each pin is this long, so its sides show from the oblique camera; its tip rises up to REACH in front of the wall.
const PIN_LENGTH = 1.6;
const REACH = 1.2;
// Spring constants: firm enough that the pins follow a beat-length wave, damped to about 0.6 of critical.
const STIFFNESS = 260;
const DAMPING = 2 * 0.6 * Math.sqrt(STIFFNESS);

// A steel pin-art wall seen at an oblique angle: relief waves travel across it with the bass, a kick pushes a ring out
// of its center, the snare sweeps a scan line down it, hats glint on its top rows and the lead draws a colored contour.
export const pinWallPrototype: LabPrototype = {
    id: 'pin-wall',
    label: 'Pin Wall',
    create(context: LabContext): LabInstance {
        const { scene, width, height } = context;
        const { cols, rows, radialSegments } = pinWallBudgetFor(context.budget);
        const grid = createPinGrid(cols, rows);
        const pitch = WALL_WIDTH / cols;
        const wallHeight = pitch * rows;

        scene.background = new THREE.Color(0x06080b);

        // Pin geometry: a cylinder lying along +z with its tip at z = 0, so an instance only needs a z offset.
        const geometry = new THREE.CylinderGeometry(pitch * 0.34, pitch * 0.34, PIN_LENGTH, radialSegments, 1);
        geometry.rotateX(Math.PI / 2);
        geometry.translate(0, 0, -PIN_LENGTH / 2);
        const material = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.55, roughness: 0.35 });
        const pins = new THREE.InstancedMesh(geometry, material, grid.count);
        pins.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        pins.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(grid.count * 3), 3);
        pins.instanceColor.setUsage(THREE.DynamicDrawUsage);
        // The instances move every frame and the mesh's bounds do not follow them.
        pins.frustumCulled = false;
        const matrices = pins.instanceMatrix.array as Float32Array;
        const colors = pins.instanceColor.array as Float32Array;
        // Each pin sits at a fixed x and y; only the z translation (element 14) changes per frame.
        const matrix = new THREE.Matrix4();
        for (let i = 0; i < grid.count; i++) {
            matrix.makeTranslation((grid.x[i] / grid.aspect) * (WALL_WIDTH / 2), (grid.y[i] * wallHeight) / 2, 0);
            matrix.toArray(matrices, i * 16);
        }
        scene.add(pins);

        // A dark plate behind the pins so the gaps between them read as depth rather than as the background.
        const backing = new THREE.Mesh(
            new THREE.PlaneGeometry(WALL_WIDTH * 1.05, wallHeight * 1.05),
            new THREE.MeshStandardMaterial({ color: 0x07090c, metalness: 0, roughness: 1 }),
        );
        backing.position.z = -PIN_LENGTH - 0.05;
        scene.add(backing);

        // A warm key and a cold rim, both raking across the wall so the relief shows, with low ambient.
        const key = new THREE.DirectionalLight(0xffc88a, 2.6);
        key.position.set(-6, 4, 3);
        const rim = new THREE.DirectionalLight(0x6f9bff, RIM_BASE);
        rim.position.set(7, -2, 2.5);
        const ambient = new THREE.AmbientLight(0x2a3340, 0.6);
        scene.add(key, rim, ambient);

        // Looking across the wall from the lower right, well off its normal, so the pins' heights read as relief.
        const camera = new THREE.PerspectiveCamera(42, width / Math.max(1, height), 0.1, 80);
        camera.position.set(8.5, -4.5, 7.5);
        camera.lookAt(0, 0, 0.4);

        const targets = new Float32Array(grid.count);
        const positions = new Float32Array(grid.count);
        const velocities = new Float32Array(grid.count);
        const frame = createPinWallFrame();

        return {
            camera,
            update(signals: Readonly<HubSignals>, dtSeconds: number) {
                mapSignalsToFrame(signals, frame);
                fillHeightField(targets, grid, frame);
                stepSprings(positions, velocities, targets, dtSeconds, STIFFNESS, DAMPING);
                for (let i = 0; i < grid.count; i++) matrices[i * 16 + 14] = positions[i] * REACH;
                fillPinColors(colors, positions, grid, frame);
                pins.instanceMatrix.needsUpdate = true;
                pins.instanceColor!.needsUpdate = true;
                key.intensity = frame.keyIntensity;
            },
            resize(w: number, h: number) {
                camera.aspect = w / Math.max(1, h);
                camera.updateProjectionMatrix();
            },
            // The pins, backing plate and lights are in the scene, which the host disposes.
            dispose() {},
        };
    },
};
