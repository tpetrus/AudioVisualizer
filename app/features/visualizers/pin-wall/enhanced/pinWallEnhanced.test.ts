import { describe, expect, it, vi } from 'vitest';
import type { PinWallEnhancedContext } from '../pinWallTypes';
import { createPinWallEnhanced } from './pinWallEnhanced';

describe('createPinWallEnhanced (placeholder)', () => {
    it('renders the scene with the camera and does nothing else', () => {
        const render = vi.fn();
        const context = { renderer: { render }, scene: {}, camera: {} } as unknown as PinWallEnhancedContext;
        const look = createPinWallEnhanced(context);
        look.addTargets(new Float32Array(0), {} as never, 0, 0);
        look.update(0, {} as never, { glow: 0, ripples: 0 });
        look.resize(1, 1);
        look.render();
        look.dispose();
        expect(render).toHaveBeenCalledWith(context.scene, context.camera);
    });
});
