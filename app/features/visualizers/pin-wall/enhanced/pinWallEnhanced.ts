import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import type { PinGrid } from '../pinWallField';
import type { PinWallEnhancedApi, PinWallEnhancedContext, PinWallEnhancedSettings, PinWallTier } from '../pinWallTypes';
import { pinWallEnhancedConfig } from './pinWallEnhancedConfig';
import { createRipplePool, hasLiveRipple, sampleRipples, stepRipplePool } from './pinWallRipple';

const GLOW_ATTRIBUTE = 'instanceGlow';
// One program for every instance of the patched material, whatever the GPU uniforms hold.
const PROGRAM_KEY = 'pin-wall-enhanced';

function clamp01(value: number): number {
    return value > 0 ? (value < 1 ? value : 1) : 0;
}

// Adds the per-instance glow to the standard material's emissive term. The attribute rides to the fragment stage in a
// varying; the color is one uniform so the glow's tint is a single constant.
function patchGlowShader(shader: THREE.WebGLProgramParametersWithUniforms, glowColor: THREE.Color): void {
    shader.uniforms.uGlowColor = { value: glowColor };
    shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nattribute float ${GLOW_ATTRIBUTE};\nvarying float vGlow;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGlow = ${GLOW_ATTRIBUTE};`);
    shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vGlow;\nuniform vec3 uGlowColor;')
        .replace(
            '#include <emissivemap_fragment>',
            '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uGlowColor * vGlow;',
        );
}

// Everything the look changes on objects it does not own, saved on creation and put back by dispose().
interface SavedState {
    environment: THREE.Texture | null;
    environmentIntensity: number;
    shadowEnabled: boolean;
    shadowType: THREE.ShadowMapType;
    keyCastShadow: boolean;
    keyMapWidth: number;
    keyMapHeight: number;
    keyBias: number;
    keyNormalBias: number;
    shadowNear: number;
    shadowFar: number;
    shadowLeft: number;
    shadowRight: number;
    shadowTop: number;
    shadowBottom: number;
    meshCastShadow: boolean;
    meshReceiveShadow: boolean;
    backingReceiveShadow: boolean;
}

// The enhanced look of the pin wall, built on the basic scene's renderer, scene, lights and pin mesh (no new WebGL
// context). It puts back everything it changed on dispose().
export function createPinWallEnhanced(ctx: PinWallEnhancedContext): PinWallEnhancedApi {
    const config = pinWallEnhancedConfig;
    const { renderer, scene, camera, wall, lights, tier } = ctx;
    // Shadows only on the full tier; setTier follows the Quality control on a live look.
    let shadows = false;
    const reduced = ctx.reducedMotion;
    const motionScale = reduced ? config.reducedMotionFactor : 1;

    const saved: SavedState = {
        environment: scene.environment,
        environmentIntensity: scene.environmentIntensity,
        shadowEnabled: renderer.shadowMap.enabled,
        shadowType: renderer.shadowMap.type,
        keyCastShadow: lights.key.castShadow,
        keyMapWidth: lights.key.shadow.mapSize.width,
        keyMapHeight: lights.key.shadow.mapSize.height,
        keyBias: lights.key.shadow.bias,
        keyNormalBias: lights.key.shadow.normalBias,
        shadowNear: lights.key.shadow.camera.near,
        shadowFar: lights.key.shadow.camera.far,
        shadowLeft: lights.key.shadow.camera.left,
        shadowRight: lights.key.shadow.camera.right,
        shadowTop: lights.key.shadow.camera.top,
        shadowBottom: lights.key.shadow.camera.bottom,
        meshCastShadow: wall.mesh.castShadow,
        meshReceiveShadow: wall.mesh.receiveShadow,
        backingReceiveShadow: wall.backing.receiveShadow,
    };

    const ripples = createRipplePool();
    const latest: PinWallEnhancedSettings = { glow: 0, ripples: 0 };
    let width = ctx.width;
    let height = ctx.height;
    let disposed = false;

    // The glow attribute, kept on whichever geometry the mesh has now.
    let glowGeometry: THREE.BufferGeometry | undefined;
    let glowAttribute: THREE.InstancedBufferAttribute | undefined;

    const glowColor = new THREE.Color(config.glow.color);
    const material = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        metalness: config.material.metalness,
        roughness: config.material.roughness,
    });
    material.onBeforeCompile = (shader) => patchGlowShader(shader, glowColor);
    material.customProgramCacheKey = () => PROGRAM_KEY;

    // The seam light: four quads from the apex to the rim corners in one geometry, rebuilt in place when the wall's
    // extent or depth changes.
    const stripPositions = new Float32Array(4 * 4 * 3);
    const stripGeometry = new THREE.BufferGeometry();
    stripGeometry.setAttribute('position', new THREE.BufferAttribute(stripPositions, 3));
    stripGeometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11, 12, 13, 14, 12, 14, 15]);
    const stripMaterial = new THREE.MeshBasicMaterial({
        color: config.seam.color,
        side: THREE.DoubleSide,
        fog: false,
    });
    const seamColor = new THREE.Color(config.seam.color);
    const strips = new THREE.Mesh(stripGeometry, stripMaterial);
    strips.frustumCulled = false;
    let stripExtentW = NaN;
    let stripExtentH = NaN;
    let stripDepth = NaN;

    // Created with the rest of the allocations; its strength follows Glow, so it starts at zero.
    const bloom = new UnrealBloomPass(
        new THREE.Vector2(ctx.width * ctx.pixelRatio, ctx.height * ctx.pixelRatio),
        0,
        config.bloom.radius,
        config.bloom.threshold,
    );
    let composer: EffectComposer | undefined;
    let renderPass: RenderPass | undefined;
    let output: OutputPass | undefined;
    let environmentTexture: THREE.Texture | undefined;
    let stripsAdded = false;

    function restore(): void {
        wall.setMaterialOverride(null);
        detachGlow();
        if (stripsAdded) scene.remove(strips);
        renderPass?.dispose();
        bloom.dispose();
        output?.dispose();
        composer?.dispose();
        composer = renderPass = output = undefined;
        stripGeometry.dispose();
        stripMaterial.dispose();
        material.dispose();
        environmentTexture?.dispose();
        environmentTexture = undefined;

        scene.environment = saved.environment;
        scene.environmentIntensity = saved.environmentIntensity;
        restoreShadows();
        refreshPrograms();
    }

    // Puts back every shadow setting the look changed.
    function restoreShadows(): void {
        renderer.shadowMap.enabled = saved.shadowEnabled;
        renderer.shadowMap.type = saved.shadowType;
        const key = lights.key;
        key.castShadow = saved.keyCastShadow;
        key.shadow.mapSize.set(saved.keyMapWidth, saved.keyMapHeight);
        key.shadow.bias = saved.keyBias;
        key.shadow.normalBias = saved.keyNormalBias;
        const shadowCamera = key.shadow.camera;
        shadowCamera.near = saved.shadowNear;
        shadowCamera.far = saved.shadowFar;
        shadowCamera.left = saved.shadowLeft;
        shadowCamera.right = saved.shadowRight;
        shadowCamera.top = saved.shadowTop;
        shadowCamera.bottom = saved.shadowBottom;
        shadowCamera.updateProjectionMatrix();
        // The shadow map changed what the programs need, and any shadow map the key light made is not ours to keep.
        key.shadow.map?.dispose();
        key.shadow.map = null;
        wall.mesh.castShadow = saved.meshCastShadow;
        wall.mesh.receiveShadow = saved.meshReceiveShadow;
        wall.backing.receiveShadow = saved.backingReceiveShadow;
    }

    // Turns the key light's shadows on (fitted to the wall) or puts back what was there before.
    function applyShadows(on: boolean): void {
        shadows = on;
        if (!on) {
            restoreShadows();
        } else {
            renderer.shadowMap.enabled = true;
            // three r186 removed PCFSoftShadowMap (it falls back with a warning); PCFShadowMap is what it would use anyway.
            renderer.shadowMap.type = THREE.PCFShadowMap;
            lights.key.castShadow = true;
            lights.key.shadow.mapSize.set(config.shadow.mapSize, config.shadow.mapSize);
            lights.key.shadow.bias = config.shadow.bias;
            lights.key.shadow.normalBias = config.shadow.normalBias;
            fitShadow();
            wall.mesh.castShadow = true;
            wall.mesh.receiveShadow = true;
            wall.backing.receiveShadow = true;
        }
        refreshPrograms();
    }

    // Shadows change what the programs need, so the pins' and the plates' materials recompile.
    function refreshPrograms(): void {
        material.needsUpdate = true;
        const backingMaterial = wall.backing.material;
        for (const m of Array.isArray(backingMaterial) ? backingMaterial : [backingMaterial]) m.needsUpdate = true;
    }

    function detachGlow(): void {
        if (glowGeometry && glowGeometry.getAttribute(GLOW_ATTRIBUTE) === glowAttribute) {
            glowGeometry.deleteAttribute(GLOW_ATTRIBUTE);
        }
        glowGeometry = undefined;
        glowAttribute = undefined;
    }

    // Puts the glow attribute on the mesh's current geometry, sized to the layout's capacity.
    function attachGlow(): void {
        detachGlow();
        const geometry = wall.mesh.geometry;
        glowAttribute = new THREE.InstancedBufferAttribute(new Float32Array(wall.layout.capacity), 1);
        glowAttribute.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute(GLOW_ATTRIBUTE, glowAttribute);
        glowGeometry = geometry;
    }

    function fitShadow(): void {
        const { halfWidth, halfHeight } = wall.layout.extent;
        const radius = Math.hypot(halfWidth, halfHeight) + config.shadow.margin;
        const shadowCamera = lights.key.shadow.camera;
        shadowCamera.left = -radius;
        shadowCamera.right = radius;
        shadowCamera.top = radius;
        shadowCamera.bottom = -radius;
        shadowCamera.near = config.shadow.near;
        shadowCamera.far = config.shadow.far;
        shadowCamera.updateProjectionMatrix();
    }

    // Each strip runs from the apex to a rim corner, as wide as the config says, perpendicular to its run in the wall's
    // plane. It is lifted off the seam along the bisector of the two wedges' normals that meet there: lifted along +z
    // instead, a deep funnel would slide it sideways over one wedge, where raised pins hide it.
    function buildStrips(): void {
        const { halfWidth, halfHeight } = wall.layout.extent;
        const depth = wall.layout.depth;
        stripExtentW = halfWidth;
        stripExtentH = halfHeight;
        stripDepth = depth;
        const half = config.seam.width / 2;
        const lift = config.seam.lift;
        // The wedges' gradients in z, as in setDepth: the top and bottom wedges tilt by depth / halfHeight, the sides
        // by depth / halfWidth.
        const tiltTop = depth / halfHeight;
        const tiltSide = depth / halfWidth;
        const invTop = 1 / Math.hypot(tiltTop, 1);
        const invSide = 1 / Math.hypot(tiltSide, 1);
        for (let corner = 0; corner < 4; corner++) {
            const sx = corner & 1 ? 1 : -1;
            const sy = corner & 2 ? 1 : -1;
            const cx = sx * halfWidth;
            const cy = sy * halfHeight;
            const length = Math.hypot(cx, cy);
            // The unit perpendicular of the run (cx, cy) in the xy plane.
            const px = (-cy / length) * half;
            const py = (cx / length) * half;
            // The sum of the top-or-bottom wedge's normal (0, -sy * tiltTop, 1) and the side wedge's normal
            // (-sx * tiltSide, 0, 1), each normalized, then scaled to `lift`.
            const bx = -sx * tiltSide * invSide;
            const by = -sy * tiltTop * invTop;
            const bz = invTop + invSide;
            const scale = lift / Math.hypot(bx, by, bz);
            const lx = bx * scale;
            const ly = by * scale;
            const lz = bz * scale;
            const o = corner * 12;
            const p = stripPositions;
            p[o] = -px + lx;
            p[o + 1] = -py + ly;
            p[o + 2] = -depth + lz;
            p[o + 3] = px + lx;
            p[o + 4] = py + ly;
            p[o + 5] = -depth + lz;
            p[o + 6] = cx + px + lx;
            p[o + 7] = cy + py + ly;
            p[o + 8] = lz;
            p[o + 9] = cx - px + lx;
            p[o + 10] = cy - py + ly;
            p[o + 11] = lz;
        }
        stripGeometry.getAttribute('position').needsUpdate = true;
        stripGeometry.computeBoundingSphere();
    }

    function sizeComposer(target: EffectComposer): void {
        target.setPixelRatio(ctx.pixelRatio);
        target.setSize(width, height);
    }

    // Everything above only allocates. The shared renderer, scene and lights are touched from here on, so a failure (the
    // composer needs a WebGL feature, say) hands them back before it propagates: the caller never gets an instance to
    // dispose.
    try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const room = new RoomEnvironment();
        environmentTexture = pmrem.fromScene(room, config.environment.blurSigma).texture;
        room.dispose();
        pmrem.dispose();
        // Only the pins reflect the room. As scene.environment it would also light the matte backing plates, which
        // then wash the whole funnel out to gray; the dark gaps between the pins are what make the relief read.
        material.envMap = environmentTexture;
        material.envMapIntensity = config.environment.intensity;
        material.needsUpdate = true;

        if (tier === 'full') applyShadows(true);

        buildStrips();
        scene.add(strips);
        stripsAdded = true;

        attachGlow();
        wall.setMaterialOverride(material);

        composer = new EffectComposer(renderer);
        renderPass = new RenderPass(scene, camera);
        output = new OutputPass();
        composer.addPass(renderPass);
        composer.addPass(bloom);
        composer.addPass(output);
        sizeComposer(composer);
    } catch (error) {
        restore();
        throw error;
    }

    // Set above or the constructor threw, so it exists from here on.
    const builtComposer = composer;

    return {
        addTargets(targets: Float32Array, grid: Readonly<PinGrid>, count: number): void {
            const amount = clamp01(latest.ripples) * config.ripples.amplitude * motionScale;
            if (disposed || amount <= 0 || !hasLiveRipple(ripples)) return;
            const r = grid.r;
            for (let i = 0; i < count; i++) {
                const value = targets[i] + amount * sampleRipples(ripples, r[i]);
                targets[i] = Math.min(value, 1);
            }
        },

        update(dt: number, signals: Readonly<HubSignals>, settings: Readonly<PinWallEnhancedSettings>): void {
            if (disposed) return;
            latest.glow = settings.glow;
            latest.ripples = settings.ripples;
            stepRipplePool(ripples, dt, signals.kickAge, signals.kickStrength);

            // The geometry is replaced on a tier change, which leaves the attribute behind, and a relayout may change the
            // capacity, which leaves it the wrong size. A relayout that keeps both keeps the attribute: update rewrites
            // the live entries every frame anyway.
            if (wall.mesh.geometry !== glowGeometry || glowAttribute?.count !== wall.layout.capacity) attachGlow();

            const extent = wall.layout.extent;
            if (
                extent.halfWidth !== stripExtentW ||
                extent.halfHeight !== stripExtentH ||
                wall.layout.depth !== stripDepth
            ) {
                buildStrips();
                if (shadows) fitShadow();
            }

            const glow = clamp01(settings.glow);
            // The beat's pulse is strongest on the beat and falls off by the cube of the phase's distance from it.
            const beat = 1 - signals.beatPhase;
            const pulse =
                (config.glow.flashGain * signals.flash + config.glow.beatGain * beat * beat * beat) * motionScale;
            const attribute = glowAttribute;
            if (attribute) {
                const values = attribute.array as Float32Array;
                const heights = wall.heights;
                const count = wall.layout.count;
                const gain = glow * config.glow.tipGain;
                const pulseGain = glow * pulse;
                for (let i = 0; i < count; i++) {
                    const h = clamp01(heights[i]);
                    values[i] = (gain + pulseGain) * h ** config.glow.heightPower;
                }
                attribute.needsUpdate = true;
            }

            stripMaterial.color
                .copy(seamColor)
                .multiplyScalar(config.seam.intensity + config.seam.pulse * pulse * glow);
            bloom.strength = glow * config.bloom.strengthMax;
        },

        setTier(next: PinWallTier): void {
            if (disposed) return;
            const on = next === 'full';
            if (on !== shadows) applyShadows(on);
        },

        resize(newWidth: number, newHeight: number): void {
            if (disposed) return;
            width = newWidth;
            height = newHeight;
            sizeComposer(builtComposer);
        },

        render(): void {
            if (disposed) return;
            builtComposer.render();
        },

        dispose(): void {
            if (disposed) return;
            disposed = true;
            restore();
        },
    };
}
