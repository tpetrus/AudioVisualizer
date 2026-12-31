import * as THREE from 'three';
import { fitDistance } from '../core/cat/catMotion';
import { restingLabFrame } from '../core/labFrame';
import type { LabContext, LabFrame, LabInstance, LabPrototype } from '../core/labTypes';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { ALLEY_CHOIR_MOON, AlleyChoirBackdrop } from './alleyChoirBackdrop';
import { alleyChoirBudgetFor } from './alleyChoirBudget';
import { ALLEY_CHOIR_CAT_LAYERS, AlleyChoirCat } from './alleyChoirCat';
import { ALLEY_CHOIR_CATS } from './alleyChoirCats';
import { alleyChoirControls } from './alleyChoirControls';
import { createAlleyChoirValues, mapAlleyChoirSignals } from './alleyChoirSignals';

const FOV = 30;
// The rectangle that must stay in view: the five cats, their tails and the whole moon.
const FRAME_WIDTH = 12.2;
const FRAME_HEIGHT = 9.3;
const FRAME_CENTER_Y = 2.4;
// The render orders below this one belong to the backdrop.
const FIRST_CAT_ORDER = 10;

function create(context: LabContext): LabInstance {
    const { scene } = context;
    const budget = alleyChoirBudgetFor(context.budget);
    const resting = restingLabFrame(alleyChoirControls);
    const values = createAlleyChoirValues();

    // Every silhouette is a flat vertex-colored shape drawn in an explicit order, so depth plays no part.
    const material = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
    });
    const backdrop = new AlleyChoirBackdrop(scene, material, budget.stars);
    const cats = ALLEY_CHOIR_CATS.map((spec, i) => {
        const cat = new AlleyChoirCat(spec, {
            material,
            order: FIRST_CAT_ORDER + i * ALLEY_CHOIR_CAT_LAYERS,
            light: ALLEY_CHOIR_MOON,
            curveSegments: budget.curveSegments,
            tailSegments: budget.tailSegments,
        });
        scene.add(cat.root);
        return cat;
    });

    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 600);
    const resize = (width: number, height: number) => {
        camera.aspect = width / Math.max(1, height);
        camera.updateProjectionMatrix();
        camera.position.set(0, FRAME_CENTER_Y, fitDistance(FRAME_WIDTH, FRAME_HEIGHT, FOV, camera.aspect));
    };
    resize(context.width, context.height);

    return {
        camera,
        update(signals: Readonly<HubSignals>, dtSeconds: number, frame: Readonly<LabFrame> = resting) {
            mapAlleyChoirSignals(signals, dtSeconds, frame, values);
            for (let i = 0; i < cats.length; i++) cats[i].pose(values.cats[i]);
            backdrop.setHalo(values.halo);
            backdrop.setGlint(values.glint);
        },
        resize,
        // Everything is a mesh in the scene, so disposeScene frees it.
        dispose() {},
    };
}

export const alleyChoirPrototype: LabPrototype = {
    id: 'alley-choir',
    label: 'Alley Choir',
    controls: alleyChoirControls,
    create,
};
