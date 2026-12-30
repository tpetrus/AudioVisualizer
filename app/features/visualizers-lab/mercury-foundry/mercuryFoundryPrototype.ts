import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { restingLabFrame } from '../core/labFrame';
import type { LabContext, LabInstance, LabPrototype } from '../core/labTypes';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { mercuryFoundryBudgetFor } from './mercuryFoundryBudget';
import { PaletteMixer } from './mercuryFoundryPalette';
import {
    MERCURY_FRAGMENT_EMISSIVE,
    MERCURY_FRAGMENT_PARS,
    MERCURY_VERTEX_BEGIN,
    MERCURY_VERTEX_PARS,
} from './mercuryFoundryShaders';
import { createMercuryValues, mapMercurySignals } from './mercuryFoundrySignals';

// The shared uniform objects: the material's compiled program reads these same objects, so writing `.value` in update
// reaches the GPU without touching the material.
export interface MercuryUniforms {
    uSwell: THREE.IUniform<number>;
    uSpike: THREE.IUniform<number>;
    uSharp: THREE.IUniform<number>;
    uSpin: THREE.IUniform<THREE.Vector4>;
    uRippleFront: THREE.IUniform<number>;
    uRippleAmp: THREE.IUniform<number>;
    uBelt: THREE.IUniform<number>;
    uShiver: THREE.IUniform<number>;
    uSeam: THREE.IUniform<number>;
    uSparkle: THREE.IUniform<number>;
    uLead: THREE.IUniform<number>;
    uLeadHue: THREE.IUniform<number>;
    uTime: THREE.IUniform<number>;
    uGlintCells: THREE.IUniform<number>;
}

export function createMercuryUniforms(glintCells: number): MercuryUniforms {
    return {
        uSwell: { value: 0 },
        uSpike: { value: 0 },
        uSharp: { value: 24 },
        uSpin: { value: new THREE.Vector4(1, 0, 1, 0) },
        uRippleFront: { value: 0 },
        uRippleAmp: { value: 0 },
        uBelt: { value: 0 },
        uShiver: { value: 0 },
        uSeam: { value: 0 },
        uSparkle: { value: 0 },
        uLead: { value: 0 },
        uLeadHue: { value: 0 },
        uTime: { value: 0 },
        uGlintCells: { value: glintCells },
    };
}

// Splices the displacement and the fragment accents into three's physical shader.
export function applyMercuryShader(
    shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string },
    uniforms: MercuryUniforms,
): void {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${MERCURY_VERTEX_PARS}`)
        .replace('#include <begin_vertex>', MERCURY_VERTEX_BEGIN);
    shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${MERCURY_FRAGMENT_PARS}`)
        .replace('#include <emissivemap_fragment>', MERCURY_FRAGMENT_EMISSIVE);
}

// The studio is a light gray, a plain Color (never a texture) so only the blob's lighting carries the flash.
const CAMERA_RADIUS = 4.6;
const CAMERA_HEIGHT = 1.7;

// Returns the whole target, not only its texture: disposing the texture alone would leave the target's framebuffer behind.
function createEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
    const room = new RoomEnvironment();
    const pmrem = new THREE.PMREMGenerator(renderer);
    // A small sigma keeps the one-time render cheap.
    const target = pmrem.fromScene(room, 0.04);
    pmrem.dispose();
    // The room is only needed to render the map; it is not in the lab scene, so it is freed here.
    room.dispose();
    return target;
}

function create(context: LabContext): LabInstance {
    const { scene, renderer } = context;
    const budget = mercuryFoundryBudgetFor(context.budget);
    const uniforms = createMercuryUniforms(budget.glintCells);
    const values = createMercuryValues();
    const resting = restingLabFrame();
    const palette = new PaletteMixer();

    const background = new THREE.Color(0xe6e8ea);
    scene.background = background;
    const environment = createEnvironment(renderer);
    scene.environment = environment.texture;

    const material = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        metalness: 1,
        roughness: 0.06,
        clearcoat: 0.6,
        clearcoatRoughness: 0.1,
    });
    material.onBeforeCompile = (shader) => applyMercuryShader(shader, uniforms);
    const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(1, budget.detail), material);
    // The spikes poke far outside the base sphere, so culling by its bounds would drop the blob at the frame edge.
    blob.frustumCulled = false;
    scene.add(blob);

    const camera = new THREE.PerspectiveCamera(40, context.width / Math.max(1, context.height), 0.1, 50);
    camera.position.set(CAMERA_RADIUS, CAMERA_HEIGHT, 0);
    camera.lookAt(0, 0, 0);

    return {
        camera,
        update(signals: Readonly<HubSignals>, _dtSeconds, frame = resting) {
            const v = mapMercurySignals(signals, frame, values);
            uniforms.uSwell.value = v.swell;
            uniforms.uSpike.value = v.spike;
            uniforms.uSharp.value = v.spikeSharpness;
            uniforms.uSpin.value.set(Math.cos(v.spinY), Math.sin(v.spinY), Math.cos(v.spinX), Math.sin(v.spinX));
            uniforms.uRippleFront.value = v.rippleFront;
            uniforms.uRippleAmp.value = v.rippleAmp;
            uniforms.uBelt.value = v.belt;
            uniforms.uShiver.value = v.shiver;
            uniforms.uSeam.value = v.seam;
            uniforms.uSparkle.value = v.sparkle;
            uniforms.uLead.value = v.lead;
            uniforms.uLeadHue.value = v.leadHue;
            uniforms.uTime.value = signals.time;
            blob.scale.setScalar(1 + v.punch);

            palette.mix(signals.sectionCount, signals.sectionAge, background, material.color);
            scene.environmentIntensity = v.envIntensity;

            camera.position.set(Math.cos(v.orbit) * CAMERA_RADIUS, CAMERA_HEIGHT, Math.sin(v.orbit) * CAMERA_RADIUS);
            camera.lookAt(0, 0, 0);
        },
        resize(width, height) {
            camera.aspect = width / Math.max(1, height);
            camera.updateProjectionMatrix();
        },
        dispose() {
            // disposeScene frees the mesh's geometry and material. The environment's target is only known here, so it is
            // freed here, texture included.
            environment.dispose();
            scene.environment = null;
        },
    };
}

export const mercuryFoundryPrototype: LabPrototype = {
    id: 'mercury-foundry',
    label: 'Mercury Foundry',
    create,
};
