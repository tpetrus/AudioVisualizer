import * as THREE from 'three';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { fitDistance, idleSway } from '../core/cat/catMotion';
import { restingLabFrame } from '../core/labFrame';
import type { LabContext, LabFrame, LabInstance, LabPrototype } from '../core/labTypes';
import { nightEyesBudgetFor } from './nightEyesBudget';
import { nightEyesControls } from './nightEyesControls';
import { layoutNightEyes, nightEyesFrame, type NightEyesCat } from './nightEyesLayout';
import {
    NIGHT_CAT_FRAGMENT,
    NIGHT_CAT_VERTEX,
    NIGHT_GRASS_FRAGMENT,
    NIGHT_SCREEN_VERTEX,
    NIGHT_SKY_FRAGMENT,
} from './nightEyesShaders';
import { NightEyesMapper } from './nightEyesSignals';

const FOV = 35;

function screenQuad(
    geometry: THREE.PlaneGeometry,
    fragmentShader: string,
    uniforms: Record<string, THREE.IUniform>,
    renderOrder: number,
): THREE.Mesh {
    const material = new THREE.ShaderMaterial({
        vertexShader: NIGHT_SCREEN_VERTEX,
        fragmentShader,
        uniforms,
        transparent: true,
        premultipliedAlpha: true,
        depthTest: false,
        depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    return mesh;
}

function create(context: LabContext): LabInstance {
    const { scene } = context;
    const { maxCats } = nightEyesBudgetFor(context.budget);
    const resting = restingLabFrame(nightEyesControls);
    const mapper = new NightEyesMapper(maxCats);
    const uniforms = {
        uFlash: { value: 0 },
        uAspect: { value: 1 },
        uGlint: { value: 0 },
        uCore: { value: 0 },
    };

    // One quad per cat. The attribute arrays for eyes and pose are the mapper's own, so what it computes is what is drawn.
    const quad = new THREE.PlaneGeometry(2, 2);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex(quad.getIndex());
    geometry.setAttribute('position', quad.getAttribute('position'));
    const place = new THREE.InstancedBufferAttribute(new Float32Array(maxCats * 4), 4);
    const look = new THREE.InstancedBufferAttribute(new Float32Array(maxCats * 4), 4);
    const eye = new THREE.InstancedBufferAttribute(mapper.values.eye, 4).setUsage(THREE.DynamicDrawUsage);
    const pose = new THREE.InstancedBufferAttribute(mapper.values.pose, 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aPlace', place);
    geometry.setAttribute('aLook', look);
    geometry.setAttribute('aEye', eye);
    geometry.setAttribute('aPose', pose);
    // The quad only lent its buffers; it was never uploaded on its own.
    quad.dispose();

    const catMaterial = new THREE.ShaderMaterial({
        vertexShader: NIGHT_CAT_VERTEX,
        fragmentShader: NIGHT_CAT_FRAGMENT,
        uniforms,
        transparent: true,
        premultipliedAlpha: true,
        // The slots are sorted farthest first, so plain blending in draw order is correct.
        depthTest: false,
        depthWrite: false,
    });
    const crowd = new THREE.Mesh(geometry, catMaterial);
    crowd.frustumCulled = false;
    crowd.renderOrder = 1;

    const screen = new THREE.PlaneGeometry(2, 2);
    scene.add(screenQuad(screen, NIGHT_SKY_FRAGMENT, uniforms, 0));
    scene.add(crowd);
    scene.add(screenQuad(screen, NIGHT_GRASS_FRAGMENT, uniforms, 2));

    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
    let cats: readonly NightEyesCat[] = [];
    let distance = 1;
    let version = -1;

    const resize = (width: number, height: number) => {
        camera.aspect = width / Math.max(1, height);
        camera.updateProjectionMatrix();
        uniforms.uAspect.value = camera.aspect;
        const frame = nightEyesFrame(camera.aspect);
        distance = fitDistance(frame.width, frame.height, FOV, camera.aspect);
        camera.position.set(0, 0, distance);
        camera.lookAt(0, 0, 0);
        cats = layoutNightEyes(camera.aspect, maxCats);
        mapper.setCrowd(cats);
        version = -1;
    };
    resize(context.width, context.height);

    // The fixed data of each slot: rewritten only when the count or the canvas shape changes.
    const assignSlots = () => {
        const { order, count } = mapper.values;
        for (let slot = 0; slot < count; slot++) {
            const cat = cats[order[slot]];
            // Pushed back along the view ray, so depth only changes parallax, not where or how large the cat appears.
            const scale = (distance - cat.depth) / distance;
            place.setXYZW(slot, cat.x * scale, cat.y * scale, cat.depth, cat.size * scale);
            const nearness = Math.min(1, Math.max(0, (cat.depth + 11) / 10.5));
            look.setXYZW(slot, cat.tint, cat.eyes, nearness, cat.seed);
        }
        place.needsUpdate = true;
        look.needsUpdate = true;
        geometry.instanceCount = count;
    };

    return {
        camera,
        update(signals: Readonly<HubSignals>, dtSeconds: number, frame: Readonly<LabFrame> = resting) {
            const values = mapper.map(signals, dtSeconds, frame);
            if (values.version !== version) {
                version = values.version;
                assignSlots();
            }
            eye.needsUpdate = true;
            pose.needsUpdate = true;
            uniforms.uFlash.value = values.flash;
            uniforms.uGlint.value = values.glint;
            uniforms.uCore.value = values.core;

            const time = Number.isFinite(signals.time) ? signals.time : 0;
            camera.position.set(0.32 * idleSway(time * 0.3, 1), 0.18 * idleSway(time * 0.3, 2), distance);
            camera.lookAt(0, 0, 0);
        },
        resize,
        // Everything is on a mesh in the scene, which disposeScene frees.
        dispose() {},
    };
}

export const nightEyesPrototype: LabPrototype = {
    id: 'night-eyes',
    label: 'Night Eyes',
    controls: nightEyesControls,
    create,
};
