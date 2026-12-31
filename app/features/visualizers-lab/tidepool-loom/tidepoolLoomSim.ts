import * as THREE from 'three';
import type { TidepoolLoomBudget } from './tidepoolLoomBudget';
import { DYE_DECAY_PER_SECOND, MAX_DYE, MAX_PRESSURE, MAX_SPEED, VELOCITY_DRAG } from './tidepoolLoomLimits';
import {
    ADVECT_FRAGMENT,
    DISPLAY_FRAGMENT,
    DIVERGENCE_FRAGMENT,
    FORCE_FRAGMENT,
    GRADIENT_FRAGMENT,
    PRESSURE_FRAGMENT,
    SPLAT_FRAGMENT,
    VERTEX_SHADER,
} from './tidepoolLoomShaders';
import type { TidepoolLoomValues } from './tidepoolLoomSignals';
import { coverScale } from './tidepoolLoomView';

// Splat radii in pool widths: wide for the bass pigment, thin for the snare crack and the lead's filament.
const EMITTER_RADIUS = 0.05;
const CRACK_RADIUS = 0.004;
const LEAD_RADIUS = 0.012;
const RING_WIDTH = 0.05;
// Splats and pushes smaller than these change nothing visible, so their passes are skipped.
const MIN_DYE = 1e-3;
const MIN_PUSH = 1e-4;

// Two targets of one field: a pass reads one and writes the other, then they swap.
class DoublePool {
    read: THREE.WebGLRenderTarget;
    write: THREE.WebGLRenderTarget;

    constructor(grid: number, type: THREE.TextureDataType) {
        this.read = createTarget(grid, type);
        this.write = createTarget(grid, type);
    }

    swap(): void {
        const next = this.read;
        this.read = this.write;
        this.write = next;
    }

    dispose(): void {
        this.read.dispose();
        this.write.dispose();
    }
}

function createTarget(grid: number, type: THREE.TextureDataType): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(grid, grid, {
        type,
        format: THREE.RGBAFormat,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        wrapS: THREE.ClampToEdgeWrapping,
        wrapT: THREE.ClampToEdgeWrapping,
        depthBuffer: false,
        stencilBuffer: false,
    });
}

type Uniforms = Record<string, THREE.IUniform>;

function createMaterial(fragmentShader: string, uniforms: Uniforms): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        vertexShader: VERTEX_SHADER,
        fragmentShader,
        uniforms,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
    });
}

// The 2D stable-fluids pool: velocity, dye, pressure and divergence on a square grid, stepped by fullscreen passes in
// the instance's own render(). It owns every target, material and the fullscreen geometry, so dispose frees them all
// (none of them is in the host's scene).
export class TidepoolLoomSim {
    private readonly renderer: THREE.WebGLRenderer;
    private readonly jacobi: number;
    private readonly texel: THREE.Vector2;
    private readonly velocity: DoublePool;
    private readonly dye: DoublePool;
    private readonly pressure: DoublePool;
    private readonly divergence: THREE.WebGLRenderTarget;
    private readonly scene = new THREE.Scene();
    private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private readonly geometry = new THREE.BufferGeometry();
    private readonly mesh: THREE.Mesh;
    private readonly force: THREE.ShaderMaterial;
    private readonly splat: THREE.ShaderMaterial;
    private readonly advectVelocity: THREE.ShaderMaterial;
    private readonly advectDye: THREE.ShaderMaterial;
    private readonly divergenceMaterial: THREE.ShaderMaterial;
    private readonly pressureMaterial: THREE.ShaderMaterial;
    private readonly gradient: THREE.ShaderMaterial;
    private readonly display: THREE.ShaderMaterial;
    private readonly viewScale = new THREE.Vector2(1, 1);

    constructor(renderer: THREE.WebGLRenderer, budget: TidepoolLoomBudget, width: number, height: number) {
        this.renderer = renderer;
        this.jacobi = budget.jacobi;
        this.texel = new THREE.Vector2(1 / budget.grid, 1 / budget.grid);
        const type = budget.useFloat ? THREE.FloatType : THREE.HalfFloatType;
        this.velocity = new DoublePool(budget.grid, type);
        this.dye = new DoublePool(budget.grid, type);
        this.pressure = new DoublePool(budget.grid, type);
        this.divergence = createTarget(budget.grid, type);

        this.geometry.setAttribute(
            'position',
            new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
        );
        const texel = { value: this.texel };
        this.force = createMaterial(FORCE_FRAGMENT, {
            tVelocity: { value: null },
            uDt: { value: 0 },
            uDrag: { value: VELOCITY_DRAG },
            uMaxSpeed: { value: MAX_SPEED },
            uGyre: { value: 0 },
            uSlosh: { value: new THREE.Vector2() },
            uRingRadius: { value: 0 },
            uRingWidth: { value: RING_WIDTH },
            uRingAccel: { value: 0 },
        });
        this.splat = createMaterial(SPLAT_FRAGMENT, {
            tTarget: { value: null },
            uA: { value: new THREE.Vector2() },
            uB: { value: new THREE.Vector2() },
            uRadius: { value: EMITTER_RADIUS },
            uColor: { value: new THREE.Vector3() },
            uMax: { value: MAX_DYE },
        });
        this.advectVelocity = createMaterial(ADVECT_FRAGMENT, {
            tVelocity: { value: null },
            tSource: { value: null },
            uDt: { value: 0 },
            uDecay: { value: 1 },
            uMax: { value: MAX_SPEED },
        });
        this.advectDye = createMaterial(ADVECT_FRAGMENT, {
            tVelocity: { value: null },
            tSource: { value: null },
            uDt: { value: 0 },
            uDecay: { value: 1 },
            uMax: { value: MAX_DYE },
        });
        this.divergenceMaterial = createMaterial(DIVERGENCE_FRAGMENT, { tVelocity: { value: null }, uTexel: texel });
        this.pressureMaterial = createMaterial(PRESSURE_FRAGMENT, {
            tPressure: { value: null },
            tDivergence: { value: null },
            uTexel: texel,
            uMaxPressure: { value: MAX_PRESSURE },
        });
        this.gradient = createMaterial(GRADIENT_FRAGMENT, {
            tVelocity: { value: null },
            tPressure: { value: null },
            uTexel: texel,
            uMaxSpeed: { value: MAX_SPEED },
        });
        this.display = createMaterial(DISPLAY_FRAGMENT, {
            tDye: { value: null },
            tVelocity: { value: null },
            uTexel: texel,
            uViewScale: { value: this.viewScale },
            uPaletteMix: { value: 0 },
            uTime: { value: 0 },
            uLens: { value: 0 },
            uRipple: { value: 0 },
            uGlints: { value: 0 },
            uBrightness: { value: 1 },
        });

        this.mesh = new THREE.Mesh(this.geometry, this.display);
        // The triangle is bigger than the clip square on purpose, so culling it by bounds would be wrong.
        this.mesh.frustumCulled = false;
        this.scene.add(this.mesh);
        this.resize(width, height);
    }

    // Only the display depends on the canvas shape; the grid is fixed by the budget.
    resize(width: number, height: number): void {
        coverScale(width, height, this.viewScale);
    }

    // One frame: forces, splats, advection, the pressure projection, then the dye and the picture on the screen. The
    // render target the host had is restored.
    render(values: Readonly<TidepoolLoomValues>): void {
        const previous = this.renderer.getRenderTarget();
        const { dt } = values;

        this.applyForces(values);
        this.splatVelocity(values);
        this.splatDye(values);
        this.advectField(this.advectVelocity, this.velocity, this.velocity, dt, 1, MAX_SPEED);
        this.project();
        const decay = Math.exp(-(DYE_DECAY_PER_SECOND + values.flushRate) * dt);
        this.advectField(this.advectDye, this.velocity, this.dye, dt, decay, MAX_DYE);
        this.draw(values);

        this.renderer.setRenderTarget(previous);
    }

    dispose(): void {
        this.velocity.dispose();
        this.dye.dispose();
        this.pressure.dispose();
        this.divergence.dispose();
        this.geometry.dispose();
        for (const material of [
            this.force,
            this.splat,
            this.advectVelocity,
            this.advectDye,
            this.divergenceMaterial,
            this.pressureMaterial,
            this.gradient,
            this.display,
        ]) {
            material.dispose();
        }
    }

    private pass(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
        this.mesh.material = material;
        this.renderer.setRenderTarget(target);
        this.renderer.render(this.scene, this.camera);
    }

    private applyForces(values: Readonly<TidepoolLoomValues>): void {
        const uniforms = this.force.uniforms;
        uniforms.tVelocity.value = this.velocity.read.texture;
        uniforms.uDt.value = values.dt;
        uniforms.uGyre.value = values.gyreAccel;
        (uniforms.uSlosh.value as THREE.Vector2).set(values.sloshX, values.sloshY);
        uniforms.uRingRadius.value = values.ringRadius;
        uniforms.uRingAccel.value = values.ringAccel;
        this.pass(this.force, this.velocity.write);
        this.velocity.swap();
    }

    // Adds a splat to one field: a segment A to B, a radius and a color (or a velocity in x and y).
    private addSplat(
        pool: DoublePool,
        max: number,
        ax: number,
        ay: number,
        bx: number,
        by: number,
        radius: number,
        r: number,
        g: number,
        b: number,
    ): void {
        const uniforms = this.splat.uniforms;
        uniforms.tTarget.value = pool.read.texture;
        (uniforms.uA.value as THREE.Vector2).set(ax, ay);
        (uniforms.uB.value as THREE.Vector2).set(bx, by);
        uniforms.uRadius.value = radius;
        (uniforms.uColor.value as THREE.Vector3).set(r, g, b);
        uniforms.uMax.value = max;
        this.pass(this.splat, pool.write);
        pool.swap();
    }

    private splatVelocity(v: Readonly<TidepoolLoomValues>): void {
        if (v.crackFire && Math.hypot(v.crackPushX, v.crackPushY) > MIN_PUSH) {
            this.addSplat(
                this.velocity,
                MAX_SPEED,
                v.crackAx,
                v.crackAy,
                v.crackBx,
                v.crackBy,
                CRACK_RADIUS * 4,
                v.crackPushX,
                v.crackPushY,
                0,
            );
        }
        if (Math.hypot(v.leadPushX, v.leadPushY) > MIN_PUSH) {
            this.addSplat(
                this.velocity,
                MAX_SPEED,
                v.leadAx,
                v.leadAy,
                v.leadBx,
                v.leadBy,
                LEAD_RADIUS * 2,
                v.leadPushX,
                v.leadPushY,
                0,
            );
        }
    }

    private splatDye(v: Readonly<TidepoolLoomValues>): void {
        if (v.emitterDye > MIN_DYE) {
            this.addSplat(
                this.dye,
                MAX_DYE,
                v.emitterX,
                v.emitterY,
                v.emitterX,
                v.emitterY,
                EMITTER_RADIUS,
                v.emitterDye,
                v.emitterDye,
                v.emitterDye,
            );
        }
        if (v.crackFire && v.crackDye > MIN_DYE) {
            this.addSplat(
                this.dye,
                MAX_DYE,
                v.crackAx,
                v.crackAy,
                v.crackBx,
                v.crackBy,
                CRACK_RADIUS,
                v.crackDye,
                v.crackDye,
                v.crackDye,
            );
        }
        if (v.leadDyeR + v.leadDyeG + v.leadDyeB > MIN_DYE) {
            this.addSplat(
                this.dye,
                MAX_DYE,
                v.leadAx,
                v.leadAy,
                v.leadBx,
                v.leadBy,
                LEAD_RADIUS,
                v.leadDyeR,
                v.leadDyeG,
                v.leadDyeB,
            );
        }
    }

    // Moves `field` along the velocity field, in place through its ping-pong pair.
    private advectField(
        material: THREE.ShaderMaterial,
        velocity: DoublePool,
        field: DoublePool,
        dt: number,
        decay: number,
        max: number,
    ): void {
        const uniforms = material.uniforms;
        uniforms.tVelocity.value = velocity.read.texture;
        uniforms.tSource.value = field.read.texture;
        uniforms.uDt.value = dt;
        uniforms.uDecay.value = decay;
        uniforms.uMax.value = max;
        this.pass(material, field.write);
        field.swap();
    }

    // Divergence, the Jacobi pressure solve and the gradient subtraction.
    private project(): void {
        this.divergenceMaterial.uniforms.tVelocity.value = this.velocity.read.texture;
        this.pass(this.divergenceMaterial, this.divergence);

        this.pressureMaterial.uniforms.tDivergence.value = this.divergence.texture;
        for (let i = 0; i < this.jacobi; i++) {
            this.pressureMaterial.uniforms.tPressure.value = this.pressure.read.texture;
            this.pass(this.pressureMaterial, this.pressure.write);
            this.pressure.swap();
        }

        this.gradient.uniforms.tVelocity.value = this.velocity.read.texture;
        this.gradient.uniforms.tPressure.value = this.pressure.read.texture;
        this.pass(this.gradient, this.velocity.write);
        this.velocity.swap();
    }

    private draw(values: Readonly<TidepoolLoomValues>): void {
        const uniforms = this.display.uniforms;
        uniforms.tDye.value = this.dye.read.texture;
        uniforms.tVelocity.value = this.velocity.read.texture;
        uniforms.uPaletteMix.value = values.paletteMix;
        uniforms.uTime.value = values.time;
        uniforms.uLens.value = values.lens;
        uniforms.uRipple.value = values.ripple;
        uniforms.uGlints.value = values.glints;
        uniforms.uBrightness.value = values.brightness;
        this.pass(this.display, null);
    }
}
