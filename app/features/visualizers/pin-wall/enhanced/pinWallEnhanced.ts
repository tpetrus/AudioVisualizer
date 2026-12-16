import type { PinWallEnhancedApi, PinWallEnhancedContext } from '../pinWallTypes';

// Placeholder written by the orchestrator so the loader and the hook typecheck before task S4a lands; S4a replaces it
// with the real look (contract C3 in docs/plans/pin-wall/contracts.md). It changes nothing and frees nothing.
export function createPinWallEnhanced(context: PinWallEnhancedContext): PinWallEnhancedApi {
    const { renderer, scene, camera } = context;
    return {
        addTargets() {},
        update() {},
        resize() {},
        render: () => renderer.render(scene, camera),
        dispose() {},
    };
}
