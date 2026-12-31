import * as THREE from 'three';
import { fitDistance } from '../core/cat/catMotion';
import { restingLabFrame } from '../core/labFrame';
import type { LabContext, LabFrame, LabInstance, LabPrototype } from '../core/labTypes';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { yarnChaseBudgetFor } from './yarnChaseBudget';
import { YARN_CHASE_CONTROLS } from './yarnChaseControls';
import { createYarnRibbon } from './yarnChaseGeometry';
import { YARN_CHASE_FOV, YARN_CHASE_FRAME } from './yarnChaseLayout';
import { YARN_PATH } from './yarnChasePath';
import {
    YARN_BACKDROP_FRAGMENT,
    YARN_CAT_FRAGMENT,
    YARN_CORE_FRAGMENT,
    YARN_PAW_FRAGMENT,
    YARN_PLANE_VERTEX,
    YARN_SHADOW_FRAGMENT,
    YARN_THREAD_FRAGMENT,
    YARN_THREAD_VERTEX,
} from './yarnChaseShaders';
import { YarnChaseMapper } from './yarnChaseSignals';

const YARN_WIDTH = 0.19;

function create(context: LabContext): LabInstance {
    const { scene } = context;
    const budget = yarnChaseBudgetFor(context.budget);
    const resting: LabFrame = restingLabFrame(YARN_CHASE_CONTROLS);
    const mapper = new YarnChaseMapper();
    const path = mapper.values.path;

    const camera = new THREE.PerspectiveCamera(YARN_CHASE_FOV, 1, 0.1, 400);
    const fit = (width: number, height: number) => {
        camera.aspect = width / Math.max(1, height);
        camera.updateProjectionMatrix();
        camera.position.set(
            0,
            0,
            fitDistance(YARN_CHASE_FRAME.width, YARN_CHASE_FRAME.height, YARN_CHASE_FOV, camera.aspect),
        );
    };
    fit(context.width, context.height);

    // Every material shares these uniform objects, so one write per frame reaches all of them.
    const uniforms = {
        uGlow: { value: 0 },
        uHead: { value: new THREE.Vector2() },
        uTilt: { value: 0 },
        uWiggle: { value: 0 },
        uEars: { value: new THREE.Vector2() },
        uLook: { value: new THREE.Vector2() },
        uPupil: { value: 0 },
        uOpen: { value: 1 },
        uWhisker: { value: 0 },
        uGlint: { value: 0 },
        uPaw: { value: new THREE.Vector2() },
        uElbow: { value: new THREE.Vector2() },
        uAngle: { value: 0 },
        uWave: { value: 0 },
        uPhase: { value: new THREE.Vector2() },
        uJitter: { value: 0 },
        uPhaseJitter: { value: 0 },
        uTangle: { value: 0 },
        uWind: { value: 0 },
        uBounce: { value: 0 },
        uRoll: { value: 0 },
        uDents: { value: path.dents },
        uStep: { value: 0.5 / budget.segments },
        uAmount: { value: 0 },
        uCenter: { value: new THREE.Vector2(YARN_PATH.ballX, YARN_PATH.ballY) },
        uRadius: { value: YARN_PATH.ballRadius * 0.97 },
    };

    // The layers are painted in this order; only the thread and its shadow use depth, to sort out their own folds.
    const add = (
        geometry: THREE.BufferGeometry,
        vertexShader: string,
        fragmentShader: string,
        own: Record<string, THREE.IUniform> = {},
        depth = false,
        depthFunc: THREE.DepthModes = THREE.LessEqualDepth,
    ) => {
        const material = new THREE.ShaderMaterial({
            uniforms: { ...uniforms, ...own },
            vertexShader,
            fragmentShader,
            transparent: true,
            depthTest: depth,
            depthWrite: depth,
            depthFunc,
            // The thread turns over on itself, so both faces of its strip must draw.
            side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.renderOrder = scene.children.length;
        // The shaders move the vertices, so the geometry's bounds say nothing about where it is drawn.
        mesh.frustumCulled = false;
        scene.add(mesh);
    };
    // A rectangle from (left, bottom) to (right, top).
    const plane = (left: number, right: number, bottom: number, top: number) =>
        new THREE.PlaneGeometry(right - left, top - bottom).translate((left + right) / 2, (bottom + top) / 2, 0);

    add(plane(-60, 60, -40, 40), YARN_PLANE_VERTEX, YARN_BACKDROP_FRAGMENT);
    add(plane(-4, 4, -16, 4.5), YARN_PLANE_VERTEX, YARN_CAT_FRAGMENT);
    const ribbon = createYarnRibbon(budget.segments);
    if (budget.shadow) {
        add(
            ribbon,
            YARN_THREAD_VERTEX,
            YARN_SHADOW_FRAGMENT,
            {
                uWidth: { value: YARN_WIDTH * 1.5 },
                // A shadow this soft cannot show the fine jitter, which would only fold the wider strip over itself.
                uJitter: { value: 0 },
                uOffset: { value: new THREE.Vector2(0.1, -0.2) },
                uFlat: { value: 1 },
            },
            true,
            THREE.LessDepth,
        );
    }
    add(plane(-2.5, 2.2, -3, 1), YARN_PLANE_VERTEX, YARN_CORE_FRAGMENT);
    add(
        ribbon,
        YARN_THREAD_VERTEX,
        YARN_THREAD_FRAGMENT,
        { uWidth: { value: YARN_WIDTH }, uOffset: { value: new THREE.Vector2() }, uFlat: { value: 0 } },
        true,
    );
    add(plane(-1, 4.5, -16, 1.5), YARN_PLANE_VERTEX, YARN_PAW_FRAGMENT);

    return {
        camera,
        update(signals: Readonly<HubSignals>, dtSeconds: number, frame: Readonly<LabFrame> = resting) {
            const v = mapper.update(signals, dtSeconds, frame);
            uniforms.uGlow.value = v.glow;
            uniforms.uGlint.value = v.glint;
            uniforms.uHead.value.set(v.headX, v.headY);
            uniforms.uTilt.value = v.tilt;
            uniforms.uWiggle.value = v.wiggle;
            uniforms.uEars.value.set(v.earLeft, v.earRight);
            uniforms.uLook.value.set(v.lookX, v.lookY);
            uniforms.uPupil.value = v.pupil;
            uniforms.uOpen.value = v.open;
            uniforms.uWhisker.value = v.whisker;
            uniforms.uPaw.value.set(v.pawX, v.pawY);
            uniforms.uElbow.value.set(v.elbowX, v.elbowY);
            uniforms.uAngle.value = v.pawAngle;
            uniforms.uWave.value = path.wave;
            uniforms.uPhase.value.set(path.phaseA, path.phaseB);
            uniforms.uJitter.value = path.jitter;
            uniforms.uPhaseJitter.value = path.phaseJitter;
            uniforms.uTangle.value = path.tangle;
            uniforms.uWind.value = path.wind;
            uniforms.uBounce.value = path.bounce;
            uniforms.uRoll.value = path.roll;
            // The heart of the ball appears only once most of the thread has arrived.
            uniforms.uAmount.value = THREE.MathUtils.smoothstep(path.wind, 0.55, 0.95);
            uniforms.uCenter.value.set(YARN_PATH.ballX, YARN_PATH.ballY + path.bounce);
        },
        resize(width, height) {
            fit(width, height);
        },
        // Everything is a mesh in the scene, which disposeScene frees.
        dispose() {},
    };
}

export const yarnChasePrototype: LabPrototype = {
    id: 'yarn-chase',
    label: 'Yarn Chase',
    controls: YARN_CHASE_CONTROLS,
    create,
};
