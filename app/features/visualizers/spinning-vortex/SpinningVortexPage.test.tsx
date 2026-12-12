// @vitest-environment jsdom
import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audioHub } from '~/features/audio/hub/audioHub';
import { audioHubLayers } from '~/features/audio/hub/layers/layerReader';
import { installFakeFullscreen, type FakeFullscreen } from '~/test/fakeFullscreen';
import { renderWithProviders } from '~/test/renderWithProviders';
import { SpinningVortexPage } from './SpinningVortexPage';
import { spinningVortexControls } from './spinningVortexControls';
import { useSpinningVortexScene } from './useSpinningVortexScene';

// The scene is covered by the hook's own spec; here the page's wiring is what matters.
vi.mock('./useSpinningVortexScene', () => ({ useSpinningVortexScene: vi.fn() }));
// The layer has its own spec; its touch-only exit button is stood in for by one that always shows.
vi.mock('~/features/fullscreen/FullscreenLayer', () => ({
    FullscreenLayer: ({ onExit }: { onExit: () => void }) => <button onClick={onExit}>Leave</button>,
}));

type SceneOptions = Parameters<typeof useSpinningVortexScene>[1];

// The options the page passed to the scene hook on its latest render.
function latestOptions(): SceneOptions {
    const calls = vi.mocked(useSpinningVortexScene).mock.calls;
    return calls[calls.length - 1][1];
}

describe('SpinningVortexPage', () => {
    let fake: FakeFullscreen;

    beforeEach(() => {
        vi.mocked(useSpinningVortexScene).mockClear();
        localStorage.clear();
        fake = installFakeFullscreen({ support: 'native' });
    });
    afterEach(() => fake.restore());

    it('gives the scene a full-window container', () => {
        const { container } = renderWithProviders(<SpinningVortexPage />);

        const [containerRef] = vi.mocked(useSpinningVortexScene).mock.calls[0];
        expect(containerRef.current).toBe(container.querySelector('.fixed.inset-0 > .absolute.inset-0'));
    });

    it('hands the scene the audio hub, the layer reader and the default control values', () => {
        renderWithProviders(<SpinningVortexPage />);

        expect(latestOptions().hub).toBe(audioHub);
        expect(latestOptions().layersReader).toBe(audioHubLayers);
        const defaults = Object.fromEntries(spinningVortexControls.map((control) => [control.key, control.default]));
        expect(latestOptions().valuesRef.current).toEqual(defaults);
    });

    it('passes the scene no camera options and shows no camera lock or Reset view', () => {
        renderWithProviders(<SpinningVortexPage />);

        expect(Object.keys(latestOptions()).sort()).toEqual(['hub', 'layersReader', 'valuesRef']);
        expect(screen.queryByRole('button', { name: /camera/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Reset view' })).not.toBeInTheDocument();
    });

    it('lists the Speed, Brightness, Glow and Quality controls in the panel and feeds changes to the scene', async () => {
        const { user } = renderWithProviders(<SpinningVortexPage />);
        await user.click(screen.getByRole('button', { name: /settings/i }));

        for (const label of ['Speed', 'Brightness', 'Glow', 'Quality']) {
            expect(screen.getByLabelText(label)).toBeInTheDocument();
        }
        await user.selectOptions(screen.getByLabelText('Quality'), 'low');

        expect(latestOptions().valuesRef.current.quality).toBe('low');
    });

    it('makes the wrapper the fullscreen element', async () => {
        const { user } = renderWithProviders(<SpinningVortexPage />);
        const host = vi.mocked(useSpinningVortexScene).mock.calls[0][0].current as HTMLElement;

        await user.click(screen.getByRole('button', { name: 'Fullscreen (F)' }));
        await act(async () => {});

        expect(fake.element).toBe(host.parentElement);
    });

    it('leaves fullscreen through the exit button', async () => {
        const { user } = renderWithProviders(<SpinningVortexPage />);
        await user.click(screen.getByRole('button', { name: 'Fullscreen (F)' }));
        await act(async () => {});

        await user.click(screen.getByRole('button', { name: 'Leave' }));
        await act(async () => {});

        expect(fake.element).toBeNull();
        expect(fake.exitCalls).toHaveBeenCalled();
    });
});
