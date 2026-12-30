import * as THREE from 'three';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { fitDistance } from '../core/cat/catMotion';
import { restingLabFrame } from '../core/labFrame';
import type { LabContext, LabFrame, LabInstance, LabPrototype } from '../core/labTypes';
import { placeHead, placeTail } from './liquidCatBody';
import { liquidCatBudgetFor } from './liquidCatBudget';
import { liquidCatControls } from './liquidCatControls';
import { LIQUID_CAT_FRAGMENT, LIQUID_CAT_VERTEX } from './liquidCatShaders';
import { LiquidCatMotion } from './liquidCatSignals';

// What must stay in the picture: the widest pose at the largest sag and the tallest one, around this height.
const VIEW_WIDTH = 4.5;
const VIEW_HEIGHT = 2.7;
const VIEW_CENTER_Y = 0.85;
const FOV = 35;
// Wide enough to fill any window the camera is fitted to; what is outside the view costs nothing.
const QUAD_SIZE = 60;

function create(context: LabContext): LabInstance {
    const { scene } = context;
    const { tailPoints } = liquidCatBudgetFor(context.budget);
    const resting = restingLabFrame(liquidCatControls);
    const motion = new LiquidCatMotion(resting.shape);
    const { pose, values } = motion;
    const headPlace = new Float32Array(4);
    const tail = new Float32Array(tailPoints * 3);

    // The pose's own buffers are the uniforms, so a new pose needs no copy.
    const uniforms = {
        uCapsules: { value: pose.capsules },
        uRadii: { value: pose.radii },
        uHead: { value: pose.head },
        uHeadPlace: { value: headPlace },
        uTail: { value: tail },
        uTailInFront: { value: 0 },
        uSquash: { value: 1 },
        uSpread: { value: 0 },
        uLean: { value: 0 },
        uMelt: { value: 0 },
        uPuddle: { value: 0 },
        uRipple: { value: 0 },
        uRipplePhase: { value: 0 },
        uEyes: { value: 1 },
        uGloss: { value: 1 },
        uExposure: { value: 1 },
        uGlint: { value: 0 },
    };
    const material = new THREE.ShaderMaterial({
        uniforms,
        defines: { TAIL_POINTS: tailPoints },
        vertexShader: LIQUID_CAT_VERTEX,
        fragmentShader: LIQUID_CAT_FRAGMENT,
        depthTest: false,
        depthWrite: false,
    });
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(QUAD_SIZE, QUAD_SIZE), material));

    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
    const fit = (width: number, height: number) => {
        camera.aspect = width / Math.max(1, height);
        camera.position.set(0, VIEW_CENTER_Y, fitDistance(VIEW_WIDTH, VIEW_HEIGHT, FOV, camera.aspect));
        camera.updateProjectionMatrix();
    };
    fit(context.width, context.height);

    return {
        camera,
        update(signals: Readonly<HubSignals>, dtSeconds: number, frame: Readonly<LabFrame> = resting) {
            motion.step(signals, dtSeconds, frame);
            placeHead(pose.head, values, headPlace);
            placeTail(pose.tail, values, tailPoints, tail);
            uniforms.uTailInFront.value = pose.tailInFront;
            uniforms.uSquash.value = values.squash;
            uniforms.uSpread.value = values.spread;
            uniforms.uLean.value = values.lean;
            uniforms.uMelt.value = values.melt;
            uniforms.uPuddle.value = values.puddle;
            uniforms.uRipple.value = values.ripple;
            uniforms.uRipplePhase.value = values.ripplePhase;
            uniforms.uEyes.value = values.eyes;
            uniforms.uGloss.value = values.gloss;
            uniforms.uExposure.value = values.exposure;
            uniforms.uGlint.value = values.glint;
        },
        resize: fit,
        // The scene holds the only mesh, and the host disposes it with the scene.
        dispose() {},
    };
}

export const liquidCatPrototype: LabPrototype = {
    id: 'liquid-cat',
    label: 'Liquid Cat',
    controls: liquidCatControls,
    create,
};
