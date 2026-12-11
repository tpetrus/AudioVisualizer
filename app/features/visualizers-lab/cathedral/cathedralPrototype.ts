import {
    BufferGeometry,
    Float32BufferAttribute,
    LinearFilter,
    Mesh,
    OrthographicCamera,
    PerspectiveCamera,
    Scene,
    ShaderMaterial,
    Vector2,
    WebGLRenderTarget,
} from 'three';
import type { LabContext, LabInstance, LabPrototype } from '../core/labTypes';
import { cathedralBudgetFor, cathedralTargetSize, type TargetSize } from './cathedralBudget';
import { BLIT_FRAGMENT, FULLSCREEN_VERTEX, MARCH_FRAGMENT } from './cathedralShaders';
import { createCathedralValues, mapCathedralSignals, RIB_SPACING } from './cathedralSignals';

const FOV_DEGREES = 70;

// Subterranean Cathedral: a raymarched flight down an endless crystal nave, drawn at reduced scale into a render
// target and upscaled to the canvas, so the cost follows the budget and not the screen size.
export const cathedralPrototype: LabPrototype = {
    id: 'cathedral',
    label: 'Subterranean Cathedral',
    create(context: LabContext): LabInstance {
        const { renderer, budget } = context;
        const config = cathedralBudgetFor(budget);
        const values = createCathedralValues();
        const size: TargetSize = { width: 1, height: 1 };

        // The host needs a camera; the shader reads only its fov and aspect.
        const camera = new PerspectiveCamera(FOV_DEGREES, context.width / Math.max(1, context.height), 0.1, 100);
        const tanHalfFov = Math.tan((FOV_DEGREES * Math.PI) / 360);

        cathedralTargetSize(context.width, context.height, context.pixelRatio, config.renderScale, size);
        const target = new WebGLRenderTarget(size.width, size.height, {
            minFilter: LinearFilter,
            magFilter: LinearFilter,
            depthBuffer: false,
        });

        const uniforms = {
            uTan: { value: new Vector2(tanHalfFov * camera.aspect, tanHalfFov) },
            uTravel: { value: 0 },
            uSpacing: { value: RIB_SPACING },
            uWallHeave: { value: 0 },
            uVaultHeave: { value: 0 },
            uTwist: { value: 0 },
            uSway: { value: new Vector2() },
            uRibPush: { value: 0 },
            uKickGlow: { value: 0 },
            uStrobe: { value: 0 },
            uFissure: { value: 0 },
            uFrost: { value: 0 },
            uLead: { value: 0 },
            uLeadHue: { value: 0 },
            uTime: { value: 0 },
            uFrom: { value: 0 },
            uTo: { value: 0 },
            uMix: { value: 0 },
        };
        const marchMaterial = new ShaderMaterial({
            uniforms,
            defines: { STEPS: config.steps },
            vertexShader: FULLSCREEN_VERTEX,
            fragmentShader: MARCH_FRAGMENT,
            depthTest: false,
            depthWrite: false,
        });
        const blitMaterial = new ShaderMaterial({
            uniforms: { tMarch: { value: target.texture } },
            vertexShader: FULLSCREEN_VERTEX,
            fragmentShader: BLIT_FRAGMENT,
            depthTest: false,
            depthWrite: false,
        });

        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
        const quad = new Mesh(geometry, marchMaterial);
        quad.frustumCulled = false;
        // Private scene and camera for the two passes; they are not under context.scene, so dispose() frees them.
        const passScene = new Scene();
        passScene.add(quad);
        const passCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

        return {
            camera,
            update(signals) {
                mapCathedralSignals(signals, values);
                uniforms.uTravel.value = values.travel;
                uniforms.uWallHeave.value = values.wallHeave;
                uniforms.uVaultHeave.value = values.vaultHeave;
                uniforms.uTwist.value = values.twist;
                uniforms.uSway.value.x = values.swayX;
                uniforms.uSway.value.y = values.swayY;
                uniforms.uRibPush.value = values.ribPush;
                uniforms.uKickGlow.value = values.kickGlow;
                uniforms.uStrobe.value = values.strobe;
                uniforms.uFissure.value = values.fissure;
                uniforms.uFrost.value = values.frost;
                uniforms.uLead.value = values.lead;
                uniforms.uLeadHue.value = values.leadHue;
                uniforms.uTime.value = values.time;
                uniforms.uFrom.value = values.variant.from;
                uniforms.uTo.value = values.variant.to;
                uniforms.uMix.value = values.variant.mix;
                // The host keeps the camera's aspect in step with the canvas.
                uniforms.uTan.value.x = tanHalfFov * camera.aspect;
            },
            render() {
                const previous = renderer.getRenderTarget();
                quad.material = marchMaterial;
                renderer.setRenderTarget(target);
                renderer.render(passScene, passCamera);
                // The upscale goes to whatever was bound before, usually the canvas.
                quad.material = blitMaterial;
                renderer.setRenderTarget(previous);
                renderer.render(passScene, passCamera);
            },
            resize(width, height, pixelRatio) {
                cathedralTargetSize(width, height, pixelRatio, config.renderScale, size);
                target.setSize(size.width, size.height);
            },
            dispose() {
                target.dispose();
                marchMaterial.dispose();
                blitMaterial.dispose();
                geometry.dispose();
            },
        };
    },
};
