import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import type { PinGrid } from '../pinWallField';
import { BACKING_OFFSET } from '../pinWallConfig';
import { beatSecondsFor } from '../pinWallSection';
import { beatPulseScale } from '../pinWallSignals';
import type {
    PinWallDriveFrame,
    PinWallEnhancedApi,
    PinWallEnhancedContext,
    PinWallEnhancedSettings,
    PinWallTier,
} from '../pinWallTypes';
import { pinWallEnhancedConfig } from './pinWallEnhancedConfig';
import { createRipplePool, hasLiveRipple, sampleRipples, stepRipplePool } from './pinWallRipple';

const GLOW_ATTRIBUTE = 'instanceGlow';
// One program for every instance of the patched material, whatever the GPU uniforms hold.
const PROGRAM_KEY = 'pin-wall-enhanced';

function clamp01(value: number): number {
    return value > 0 ? (value < 1 ? value : 1) : 0;
}

// Moves toward a target by at most `most`.
function slew(current: number, target: number, most: number): number {
    return current + Math.max(-most, Math.min(most, target - current));
}

// Adds the per-instance glow to the standard material's emissive term. The attribute rides to the fragment stage in a
// varying. The glow's color is one uniform, leaning toward the pin's own instance color, which carries its
// heat; that is clamped, because it also carries the flash, which must not be multiplied by the glow.
function patchGlowShader(shader: THREE.WebGLProgramParametersWithUniforms, glowColor: THREE.Color): void {
    shader.uniforms.uGlowColor = { value: glowColor };
    shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nattribute float ${GLOW_ATTRIBUTE};\nvarying float vGlow;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGlow = ${GLOW_ATTRIBUTE};`);
    shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vGlow;\nuniform vec3 uGlowColor;')
        .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>\ntotalEmissiveRadiance += mix(uGlowColor, min(vColor.rgb, vec3(1.0)), ${pinWallEnhancedConfig.glow.tintByPin}) * vGlow;`,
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

    // Created with the rest of the allocations; its strength follows Glow, so it starts at zero.
    const bloom = new UnrealBloomPass(
        new THREE.Vector2(ctx.width * ctx.pixelRatio, ctx.height * ctx.pixelRatio),
        0,
        config.bloom.radius,
        config.bloom.threshold,
    );
    // Made with the look and kept until dispose, so the number of lights (and with it the pins' program) changes only on
    // a toggle, never while the music plays.
    const apexLight = new THREE.PointLight(config.apexLight.color, 0, 0, config.apexLight.decay);
    let apexDepth = NaN;

    let composer: EffectComposer | undefined;
    let renderPass: RenderPass | undefined;
    let output: OutputPass | undefined;
    let environmentTexture: THREE.Texture | undefined;

    function restore(): void {
        wall.setMaterialOverride(null);
        detachGlow();
        renderPass?.dispose();
        bloom.dispose();
        output?.dispose();
        composer?.dispose();
        composer = renderPass = output = undefined;
        material.dispose();
        environmentTexture?.dispose();
        environmentTexture = undefined;
        scene.remove(apexLight);
        apexLight.dispose();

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

    // Puts the apex light in front of the funnel's bottom, which moves with the Depth control.
    function placeApexLight(): void {
        const { depth } = wall.layout;
        if (depth === apexDepth) return;
        apexDepth = depth;
        apexLight.position.set(0, 0, -depth + Math.max(config.apexLight.liftMin, depth * config.apexLight.liftShare));
    }

    // The extent and Depth the shadow camera was last fitted to.
    let shadowExtentW = NaN;
    let shadowExtentH = NaN;
    let shadowDepth = NaN;

    function fitShadow(): void {
        const { halfWidth, halfHeight } = wall.layout.extent;
        shadowExtentW = halfWidth;
        shadowExtentH = halfHeight;
        shadowDepth = wall.layout.depth;
        // The key light sweeps around the wall, so the camera covers a ball around the wall's center that holds both the
        // rim's corners and the apex: then every direction sees the whole wall.
        const radius = Math.max(Math.hypot(halfWidth, halfHeight), shadowDepth + BACKING_OFFSET) + config.shadow.margin;
        const shadowCamera = lights.key.shadow.camera;
        shadowCamera.left = -radius;
        shadowCamera.right = radius;
        shadowCamera.top = radius;
        shadowCamera.bottom = -radius;
        shadowCamera.near = config.shadow.near;
        shadowCamera.far = config.shadow.far;
        shadowCamera.updateProjectionMatrix();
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

        attachGlow();
        placeApexLight();
        scene.add(apexLight);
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
            // The rings follow the funnel: square, travelling out along the square radius from the apex to the rim.
            const u = grid.u;
            for (let i = 0; i < count; i++) {
                const value = targets[i] + amount * sampleRipples(ripples, u[i]);
                targets[i] = Math.min(value, 1);
            }
        },

        update(
            dt: number,
            signals: Readonly<HubSignals>,
            settings: Readonly<PinWallEnhancedSettings>,
            drive: Readonly<PinWallDriveFrame>,
        ): void {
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
                shadows &&
                (extent.halfWidth !== shadowExtentW ||
                    extent.halfHeight !== shadowExtentH ||
                    wall.layout.depth !== shadowDepth)
            ) {
                fitShadow();
            }
            placeApexLight();

            const { intensity, momentSwell } = drive;

            const glow = clamp01(settings.glow);
            // The beat's pulse is strongest on the beat and falls off by the cube of the phase's distance from it.
            const beat = 1 - signals.beatPhase;
            const beatGain = config.glow.beatGain * beatPulseScale(beatSecondsFor(signals.tempo));
            const pulse = (config.glow.flashGain * signals.flash + beatGain * beat * beat * beat) * motionScale;
            const attribute = glowAttribute;
            if (attribute) {
                const values = attribute.array as Float32Array;
                const { shown, heat, lift } = wall;
                const heatGain = glow * config.glow.heatGain;
                const count = wall.layout.count;
                const level = config.glow.calmShare + (1 - config.glow.calmShare) * intensity;
                const gain = glow * (level * (config.glow.tipGain + pulse) + config.glow.momentGain * momentSwell);
                for (let i = 0; i < count; i++) {
                    values[i] =
                        gain * clamp01(shown[i] - lift) ** config.glow.heightPower + heatGain * heat[i] * heat[i];
                }
                attribute.needsUpdate = true;
            }

            const step = dt > 0 ? dt : 0;
            const halo =
                config.bloom.strengthMax * (config.bloom.calmShare + (1 - config.bloom.calmShare) * intensity) +
                config.bloom.momentGain * momentSwell;
            bloom.strength = slew(bloom.strength, glow * halo, config.bloom.slewPerSecond * step);
            const ember = config.apexLight.strengthMax * intensity + config.apexLight.momentGain * momentSwell;
            apexLight.intensity = slew(apexLight.intensity, glow * ember, config.apexLight.slewPerSecond * step);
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
