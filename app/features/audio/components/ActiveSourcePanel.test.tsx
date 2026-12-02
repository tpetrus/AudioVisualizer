// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeAudioEngine } from '~/test/fakeEngines';
import { asWebAudio, installFakeWebAudio } from '~/test/fakeWebAudio';
import { renderWithProviders } from '~/test/renderWithProviders';
import { AudioProvider } from '../AudioProvider';
import { AudioEngine } from '../audioEngine';
import { METER_INTERVAL_MS } from '../useLevelMeter';
import { ActiveSourcePanel } from './ActiveSourcePanel';

function capturingEngine() {
    const engine = new FakeAudioEngine();
    engine.setAnalyser(asWebAudio<AnalyserNode>({}));
    return engine;
}

describe('ActiveSourcePanel', () => {
    beforeEach(() => {
        // Only the meter's interval and the clock are faked. Testing Library waits on a real setTimeout after each
        // user-event action, which would hang forever under fully faked timers.
        vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    function renderPanel(engine = capturingEngine(), handlers = { onChooseSource: vi.fn(), onDone: vi.fn() }) {
        const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
        const rendered = renderWithProviders(<ActiveSourcePanel {...handlers} />, { engine });
        return { ...rendered, user, ...handlers };
    }

    it('says which source is in use, falling back to a generic name', () => {
        const engine = capturingEngine();
        engine.trackInfo = 'Stereo Mix (running)';
        const first = renderPanel(engine);
        expect(screen.getByText(/Stereo Mix \(running\)/)).toBeInTheDocument();
        first.unmount();

        engine.trackInfo = '';
        renderPanel(engine);
        expect(screen.getByText(/active source/)).toBeInTheDocument();
    });

    it('shows the normalized level as a bar that follows the meter', () => {
        const engine = capturingEngine();
        renderPanel(engine);
        const meter = () => screen.getByRole('meter', { name: 'Output level' });
        const bar = () => meter().firstElementChild as HTMLElement;
        expect(bar().style.transform).toBe('scaleX(0)');
        expect(meter()).toHaveAttribute('aria-valuenow', '0');

        engine.level = 0.5;
        engine.outputLevel = 0.5;
        act(() => {
            vi.advanceTimersByTime(100);
        });
        expect(bar().style.transform).toBe('scaleX(0.5)');
        expect(meter()).toHaveAttribute('aria-valuenow', '50');
        expect(meter()).toHaveAttribute('aria-valuemin', '0');
        expect(meter()).toHaveAttribute('aria-valuemax', '100');
        expect(bar()).toHaveClass('bg-success');
        expect(bar()).not.toHaveClass('bg-warning');

        // Normalized output can overshoot full scale; the bar stops at the end.
        engine.outputLevel = 1.7;
        act(() => {
            vi.advanceTimersByTime(100);
        });
        expect(bar().style.transform).toBe('scaleX(1)');
        expect(meter()).toHaveAttribute('aria-valuenow', '100');
    });

    it('animates the bar linearly over one poll interval and respects reduced motion', () => {
        renderPanel();
        const bar = screen.getByRole('meter').firstElementChild as HTMLElement;

        expect(bar.style.transitionDuration).toBe(`${METER_INTERVAL_MS}ms`);
        expect(bar).toHaveClass('origin-left', 'transition-transform', 'ease-linear', 'motion-reduce:transition-none');
        // An inline transition-property or easing would override the reduced-motion class, so neither may be set.
        expect(bar.style.transitionProperty).toBe('');
        expect(bar.style.transitionTimingFunction).toBe('');
    });

    it('warns when the input stays silent and takes the warning away when sound returns', () => {
        const engine = capturingEngine();
        renderPanel(engine);
        expect(screen.queryByRole('status')).not.toBeInTheDocument();

        act(() => {
            vi.advanceTimersByTime(4200);
        });
        expect(screen.getByRole('status')).toHaveTextContent('No audio signal detected');
        expect(screen.getByRole('meter').firstElementChild).toHaveClass('bg-warning');

        engine.level = 0.3;
        act(() => {
            vi.advanceTimersByTime(100);
        });
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('toggles volume normalization through the engine', async () => {
        const { user, engine } = renderPanel();
        const toggle = screen.getByRole('switch', { name: 'Normalize volume' });
        expect(toggle).toBeChecked();

        await user.click(toggle);

        expect(engine.setNormalize).toHaveBeenCalledWith(false);
        expect(toggle).not.toBeChecked();
    });

    it('keeps the switch name, with one short hint wired to it', () => {
        renderPanel();

        const toggle = screen.getByRole('switch', { name: 'Normalize volume' });
        const hint = document.getElementById(toggle.getAttribute('aria-describedby') ?? '');
        expect(hint).toHaveTextContent('Evens out quiet and loud audio.');
    });

    it('puts the tuning in one Advanced section that starts closed and names timing', () => {
        const { container } = renderPanel();

        const advanced = container.querySelectorAll('details[data-settings-disclosure="advanced"]');
        expect(advanced).toHaveLength(1);
        expect(advanced[0]).not.toHaveAttribute('open');
        expect(screen.getByText('Advanced')).toBeInTheDocument();
        // Sync timing is only reachable through this section, so its hint must say so.
        expect(screen.getByText('Volume tuning and sync timing')).toBeInTheDocument();
        // Nothing is nested in it except the small info disclosures under hints.
        expect(advanced[0].querySelectorAll('details:not([data-settings-disclosure="info"])')).toHaveLength(0);
    });

    it('includes the normalization settings, before the sync offset, inside Advanced', () => {
        const { engine, container } = renderPanel();
        const advanced = container.querySelector('details[data-settings-disclosure="advanced"]') as HTMLElement;

        const target = screen.getByLabelText('Target level');
        const sync = screen.getByLabelText('Visual timing');
        expect(advanced).toContainElement(target);
        expect(advanced).toContainElement(sync);
        expect(target.compareDocumentPosition(sync) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        fireEvent.change(target, { target: { value: '0.9' } });
        expect(target).toHaveValue('0.9');
        fireEvent.change(sync, { target: { value: '30' } });
        expect(engine.setSyncOffsetMs).toHaveBeenCalledWith(30);
    });

    it('keeps the Advanced header reset disabled while every setting is at its default', () => {
        renderPanel();
        expect(screen.getByRole('button', { name: 'Reset to Defaults' })).toBeDisabled();
        expect(screen.queryByText(/changed$/)).not.toBeInTheDocument();
    });

    it('lets the user pick another source or finish', async () => {
        const { user, onChooseSource, onDone } = renderPanel();

        await user.click(screen.getByRole('button', { name: 'Choose a different source' }));
        expect(onChooseSource).toHaveBeenCalledTimes(1);

        await user.click(screen.getByRole('button', { name: 'Done' }));
        expect(onDone).toHaveBeenCalledTimes(1);
    });
});

// Uses the real engine, so the keys checked here are the ones storage.ts writes; a settings redesign must not move them.
describe('ActiveSourcePanel persistence', () => {
    beforeEach(() => {
        installFakeWebAudio();
        localStorage.clear();
    });

    afterEach(() => {
        localStorage.clear();
    });

    function renderReal() {
        render(
            <AudioProvider engine={new AudioEngine()}>
                <ActiveSourcePanel onChooseSource={() => undefined} onDone={() => undefined} />
            </AudioProvider>,
        );
        return userEvent.setup();
    }

    it('saves the normalize switch under its existing key', async () => {
        const user = renderReal();

        await user.click(screen.getByRole('switch', { name: 'Normalize volume' }));

        expect(localStorage.getItem('audioVisualizer.normalize')).toBe('false');
    });

    it('saves a normalize option under its existing key and clears it on reset', async () => {
        const user = renderReal();

        fireEvent.change(screen.getByLabelText('Maximum boost'), { target: { value: '8' } });
        expect(JSON.parse(localStorage.getItem('audioVisualizer.normalizeSettings') ?? 'null')).toMatchObject({
            maxGain: 8,
        });

        await user.click(screen.getByText('Advanced'));
        await user.click(screen.getByRole('button', { name: 'Reset to Defaults' }));
        expect(localStorage.getItem('audioVisualizer.normalizeSettings')).toBeNull();
    });

    it('counts changed settings in the header and resets the tuning and the timing together', async () => {
        const user = renderReal();

        fireEvent.change(screen.getByLabelText('Target level'), { target: { value: '0.9' } });
        fireEvent.change(screen.getByLabelText('Visual timing'), { target: { value: '30' } });
        const reset = screen.getByRole('button', { name: 'Reset to Defaults' });
        expect(reset).toBeEnabled();
        expect(screen.getByText('2 changed')).toBeInTheDocument();

        await user.click(reset);
        expect(screen.getByLabelText('Target level')).toHaveValue('0.7');
        expect(screen.getByLabelText('Visual timing')).toHaveValue('0');
        expect(reset).toBeDisabled();
    });

    it('saves the sync offset under its existing key', () => {
        renderReal();

        fireEvent.change(screen.getByLabelText('Visual timing'), { target: { value: '40' } });

        expect(localStorage.getItem('audioVisualizer.syncOffsetMs')).toBe('40');
    });
});
