import { afterEach, vi } from 'vitest';
import type { Scene, WebGLRenderer } from 'three';
import type { LabBudget, LabContext, LabInstance } from '~/features/visualizers-lab/core/labTypes';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { createHubSignals } from '~/features/visualizers/hub-signals/hubSignals';
import { FakePmrem } from './fakeThree';

// Test helpers for the visualizer lab's prototypes (docs/plans/visualizer-lab): a dispose ledger, a renderer stand-in
// that runs in node, and ready-made contexts and signals.
//
// THE DISPOSE LEDGER. Every class of 'three' whose name ends in Geometry, Material, Texture or RenderTarget is replaced
// by a subclass that records each instance it makes and whether it was disposed. `instanceof` still works both ways.
// PMREMGenerator is the fake from fakeThree (it needs a GPU). Copy this into a spec (vi.mock is hoisted, so the factory
// loads this file with a dynamic import):
//
//   vi.mock('three', async (importOriginal) => {
//       const { trackedThree } = await import('~/test/labThree');
//       return trackedThree(await importOriginal<typeof import('three')>());
//   });
//
// then build the instance, run a few frames and tear it down the way the lab host does:
//
//   const context = labTestContext();
//   const instance = prototype.create(context);
//   instance.update(labTestSignals({ kickStrength: 1 }), 1 / 60);
//   teardownLikeHost(instance, context.scene);
//   expect(undisposedGpuObjects()).toEqual([]);
//
// Objects that three itself creates inside its own modules (a render target's texture, say) and everything an addon
// from three/addons creates (vi.mock does not reach into node_modules) are not tracked; only what code under test
// creates through the 'three' module is. Dispose addon objects anyway (RoomEnvironment.dispose, for example).

const TRACKED_CLASS = /(Geometry|Material|Texture|RenderTarget)$/;

interface Disposable {
    addEventListener(type: 'dispose', listener: () => void): void;
}

const created = new Set<object>();
const disposed = new Set<object>();

export function trackedThree<T extends object>(actual: T): T {
    const result: Record<string, unknown> = { ...(actual as Record<string, unknown>) };
    for (const [name, value] of Object.entries(actual)) {
        if (!TRACKED_CLASS.test(name) || typeof value !== 'function') continue;
        const Base = value as new (...args: unknown[]) => Disposable;
        if (typeof (Base.prototype as Partial<Disposable> | undefined)?.addEventListener !== 'function') continue;
        const Tracked = class extends Base {
            // Lets `x instanceof THREE.Texture` hold for textures three made itself, as disposeScene relies on.
            static [Symbol.hasInstance](instance: unknown): boolean {
                return instance instanceof Base;
            }
            constructor(...args: unknown[]) {
                super(...args);
                created.add(this);
                this.addEventListener('dispose', () => disposed.add(this));
            }
        };
        Object.defineProperty(Tracked, 'name', { value: name });
        result[name] = Tracked;
    }
    result.PMREMGenerator = FakePmrem;
    return result as T;
}

// The class names of every tracked object that was created and not disposed (one entry per object).
export function undisposedGpuObjects(): string[] {
    return [...created].filter((object) => !disposed.has(object)).map((object) => object.constructor.name);
}

// How many tracked objects were created, so a spec can check the ledger saw anything at all.
export function createdGpuObjectCount(): number {
    return created.size;
}

export function resetGpuLedger(): void {
    created.clear();
    disposed.clear();
}

afterEach(resetGpuLedger);

// What the lab host does on unmount: the instance's own dispose, then disposeScene through useThreeScene.
export async function teardownLikeHost(instance: LabInstance, scene: Scene): Promise<void> {
    instance.dispose();
    const { disposeScene } = await import('~/lib/three/disposeScene');
    disposeScene(scene);
}

export interface LabTestRendererOptions {
    // Extensions getContext().getExtension reports; by default both float color buffer extensions.
    extensions?: readonly string[];
}

// A WebGLRenderer stand-in with spies for the calls prototypes make. Runs in node (no canvas).
export function createLabTestRenderer({
    extensions = ['EXT_color_buffer_float', 'EXT_color_buffer_half_float'],
}: LabTestRendererOptions = {}) {
    let target: unknown = null;
    const gl = {
        getExtension: vi.fn((name: string) => (extensions.includes(name) ? {} : null)),
        getParameter: vi.fn(() => 'Test GPU'),
    };
    return {
        autoClear: true,
        toneMapping: 0,
        outputColorSpace: 'srgb',
        capabilities: { isWebGL2: true, maxTextureSize: 4096 },
        render: vi.fn((_scene: unknown, _camera: unknown) => {}),
        clear: vi.fn(() => {}),
        setClearColor: vi.fn(() => {}),
        setClearAlpha: vi.fn(() => {}),
        getClearAlpha: vi.fn(() => 1),
        setRenderTarget: vi.fn((next: unknown) => {
            target = next;
        }),
        getRenderTarget: vi.fn(() => target),
        getPixelRatio: vi.fn(() => 1),
        setPixelRatio: vi.fn(() => {}),
        setSize: vi.fn(() => {}),
        getContext: vi.fn(() => gl),
        dispose: vi.fn(() => {}),
    };
}

// A LabContext with a real Scene, the test renderer and a full-tier budget, unless overridden.
export function labTestContext(
    scene: Scene,
    overrides: Partial<Omit<LabContext, 'scene' | 'budget'>> & { budget?: Partial<LabBudget> } = {},
): LabContext & { renderer: WebGLRenderer } {
    const { budget, ...rest } = overrides;
    return {
        scene,
        renderer: createLabTestRenderer() as unknown as WebGLRenderer,
        width: 800,
        height: 600,
        pixelRatio: 1,
        ...rest,
        budget: { tier: 'full', halfFloat: true, float: true, ...budget },
    };
}

// Signals at rest with some values set.
export function labTestSignals(values: Partial<HubSignals> = {}): HubSignals {
    return Object.assign(createHubSignals(), values);
}
