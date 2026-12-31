import * as THREE from 'three';
import { restingLabFrame } from '../core/labFrame';
import type { LabContext, LabInstance, LabPrototype } from '../core/labTypes';
import { starterControls } from './starterControls';
import { createStarterValues, mapStarterSignals } from './starterSignals';

// The concept to copy for a new one: every shared reaction moves one thing, and nothing else is in the way. It is not in
// LAB_PROTOTYPES, so the lab does not show it. docs/agents/lab-concepts.md has the steps.

const BEADS = 32;
const RING_RADIUS = 2.1;
const CAMERA_DISTANCE = 7;
const BACKGROUND = 0x2a1458;

function create({ scene, width, height }: LabContext): LabInstance {
    const values = createStarterValues();
    const resting = restingLabFrame(starterControls);

    const backgroundColor = new THREE.Color(BACKGROUND);
    const background = new THREE.Color();
    scene.background = background;
    const key = new THREE.DirectionalLight(0xfff1dd, 2.5);
    key.position.set(3, 4, 5);
    scene.add(key, new THREE.HemisphereLight(0x8fd8ff, 0xff5fa2, 1.2));

    const body = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1, 4),
        new THREE.MeshStandardMaterial({ color: 0x18c8d8, roughness: 0.3, transparent: true, opacity: 0.55 }),
    );
    const core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1, 2),
        new THREE.MeshStandardMaterial({ color: 0xffc83d, roughness: 0.4 }),
    );
    const beadMaterial = new THREE.MeshStandardMaterial({ color: 0xff4f8b, emissive: 0xff9ac0, emissiveIntensity: 0 });
    const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 12, 8), beadMaterial, BEADS);
    // The ring grows past the bounds computed from its first frame.
    beads.frustumCulled = false;
    scene.add(body, core, beads);

    const camera = new THREE.PerspectiveCamera(40, width / Math.max(1, height), 0.1, 50);
    camera.position.set(0, 1.5, CAMERA_DISTANCE);
    camera.lookAt(0, 0, 0);

    // One matrix, reused for every bead: update must not allocate.
    const matrix = new THREE.Matrix4();

    return {
        camera,
        update(signals, dtSeconds, frame = resting) {
            const v = mapStarterSignals(signals, dtSeconds, frame, values);
            body.scale.setScalar(v.body);
            core.scale.setScalar(v.core);

            const { spectrum } = frame.reactions;
            for (let i = 0; i < BEADS; i++) {
                const angle = (i / BEADS) * Math.PI * 2 + v.turn + v.flip;
                const wobble = v.beads * Math.sin(signals.time * 9 + i * 2.4);
                // The full-spectrum mode has a level per frequency; the focused one leaves it at 0. It flickers, so it
                // is held under reduced motion.
                const level = frame.reducedMotion ? 0 : spectrum[Math.floor((i * spectrum.length) / BEADS)];
                const radius = RING_RADIUS * v.ring;
                matrix.setPosition(Math.cos(angle) * radius, wobble + 0.6 * level, Math.sin(angle) * radius);
                beads.setMatrixAt(i, matrix);
            }
            beads.instanceMatrix.needsUpdate = true;
            beadMaterial.emissiveIntensity = v.glint;
            background.copy(backgroundColor).multiplyScalar(v.background);
        },
        resize(nextWidth, nextHeight) {
            camera.aspect = nextWidth / Math.max(1, nextHeight);
            camera.updateProjectionMatrix();
        },
        // The host frees every geometry and material in the scene; only what is not in it would be freed here. An
        // InstancedMesh also holds its own matrix buffer.
        dispose() {
            beads.dispose();
        },
    };
}

export const starterPrototype: LabPrototype = {
    id: 'lab-starter',
    label: 'Lab Starter',
    controls: starterControls,
    create,
};
