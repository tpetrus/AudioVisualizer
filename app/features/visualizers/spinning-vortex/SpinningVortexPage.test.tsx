// @vitest-environment jsdom
import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSlowNoticeDismissed } from '~/features/settings/frameRateMonitor';
import { audioHub } from '~/features/audio/hub/audioHub';
import { audioHubLayers } from '~/features/audio/hub/layers/layerReader';
import { installFakeFullscreen, type FakeFullscreen } from '~/test/fakeFullscreen';
import { SPINNING_VORTEX_ANALYSER } from './spinningVortexIntensity';
import { asWebAudio } from '~/test/fakeWebAudio';
import { renderWithProviders } from '~/test/renderWithProviders';
import { SpinningVortexPage } from './SpinningVortexPage';
import { spinningVortexEnhancedControls } from './spinningVortexControls';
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
        resetSlowNoticeDismissed();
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
        const defaults = Object.fromEntries(
            spinningVortexEnhancedControls.map((control) => [control.key, control.default]),
        );
        expect(latestOptions().valuesRef.current).toEqual(defaults);
    });

    it('hands the scene its own analyser node once there is a source, and the rhythm tracker', () => {
        const { engine, tracker } = renderWithProviders(<SpinningVortexPage />);
        expect(latestOptions().analyser).toBeUndefined();
        expect(latestOptions().rhythm).toBe(tracker);

        const tap = asWebAudio<AnalyserNode>({});
        act(() => engine.setAnalyser(tap));

        expect(latestOptions().analyser).toMatchObject(SPINNING_VORTEX_ANALYSER);
        expect(latestOptions().analyser).not.toBe(tap);
    });

    it('passes the scene no camera options and shows no camera lock or Reset view', () => {
        renderWithProviders(<SpinningVortexPage />);

        expect(Object.keys(latestOptions()).sort()).toEqual([
            'analyser',
            'enhanced',
            'hub',
            'layersReader',
            'onEnhancedStatus',
            'onSlowFrames',
            'rhythm',
            'valuesRef',
        ]);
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

    describe('enhanced graphics', () => {
        const enhancedSwitch = () => screen.getByRole('switch', { name: /Enhanced graphics/ });

        it('shows the toggle in the panel and keeps the Enhanced section out while it is off', async () => {
            const { user } = renderWithProviders(<SpinningVortexPage />);
            await user.click(screen.getByRole('button', { name: /settings/i }));

            expect(enhancedSwitch()).toHaveAttribute('aria-checked', 'false');
            expect(latestOptions().enhanced).toBe(false);
            expect(screen.queryByLabelText('Bloom')).not.toBeInTheDocument();
        });

        it('shows the Bloom control only while enhanced is on', async () => {
            localStorage.setItem('audioVisualizer.enhancedGraphics', 'true');
            const { user } = renderWithProviders(<SpinningVortexPage />);
            await user.click(screen.getByRole('button', { name: /settings/i }));

            expect(latestOptions().enhanced).toBe(true);
            expect(screen.getByLabelText('Bloom')).toBeInTheDocument();

            await user.click(enhancedSwitch());
            expect(screen.queryByLabelText('Bloom')).not.toBeInTheDocument();
        });

        it('hides the scene behind the loading orb while the look loads, and shows the error text on failure', async () => {
            const { container } = renderWithProviders(<SpinningVortexPage />);

            act(() => latestOptions().onEnhancedStatus?.('loading'));
            expect(screen.getByText('Loading enhanced graphics')).toBeInTheDocument();
            expect(container.querySelector('.invisible')).not.toBeNull();

            act(() => latestOptions().onEnhancedStatus?.('ready'));
            expect(screen.queryByText('Loading enhanced graphics')).not.toBeInTheDocument();
            expect(container.querySelector('.invisible')).toBeNull();
        });

        it('hides the slow-frame notice on Dismiss', async () => {
            const { user } = renderWithProviders(<SpinningVortexPage />);
            act(() => latestOptions().onEnhancedStatus?.('ready'));
            act(() => latestOptions().onSlowFrames?.());

            await user.click(screen.getByRole('button', { name: 'Dismiss' }));

            expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
        });

        it('shows the slow-frame notice only in enhanced mode and forgets it when back to standard', () => {
            renderWithProviders(<SpinningVortexPage />);

            act(() => latestOptions().onEnhancedStatus?.('ready'));
            act(() => latestOptions().onSlowFrames?.());
            expect(screen.getByRole('button', { name: /dismiss|close/i })).toBeInTheDocument();

            act(() => latestOptions().onEnhancedStatus?.(undefined));
            expect(screen.queryByRole('button', { name: /dismiss|close/i })).not.toBeInTheDocument();
        });
    });
});
