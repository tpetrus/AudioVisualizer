// @vitest-environment jsdom
import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENHANCED_GRAPHICS_KEY, getEnhancedGraphics } from '~/features/settings/enhancedGraphicsStore';
import { FakeAudioEngine } from '~/test/fakeEngines';
import { asWebAudio } from '~/test/fakeWebAudio';
import { renderWithProviders } from '~/test/renderWithProviders';
import { LandingSettings } from './LandingSettings';

vi.mock('~/features/settings/useCapabilityHint', () => ({ useCapabilityHint: () => false }));

afterEach(() => {
    localStorage.clear();
});

// The visible words of an element: sr-only text, hidden elements (the closed info tip) and the bodies of closed
// <details> do not count, and neither does the
// chevron glyph (no letters). The aria-hidden dot and On/Off text are visible, so they stay in. Text nodes are joined
// with spaces so adjacent elements do not fuse into one word.
function visibleWords(root: Element): number {
    const clone = root.cloneNode(true) as Element;
    clone.querySelectorAll('.sr-only, [hidden]').forEach((node) => node.remove());
    clone.querySelectorAll('details:not([open])').forEach((details) => {
        [...details.children].filter((child) => child.tagName !== 'SUMMARY').forEach((child) => child.remove());
    });
    const words: string[] = [];
    const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        words.push(...(node.textContent ?? '').split(/\s+/).filter((word) => /\w/.test(word)));
    }
    return words.length;
}

describe('LandingSettings', () => {
    it('shows audio disconnected with a primary Connect audio button when nothing is captured', () => {
        renderWithProviders(<LandingSettings />);

        expect(screen.getByRole('group', { name: 'Settings' })).toBeInTheDocument();
        expect(screen.queryByRole('heading')).not.toBeInTheDocument();
        expect(screen.getByText('Audio disconnected')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Connect audio' })).toHaveClass('bg-accent', 'min-h-11');
        expect(screen.queryByRole('button', { name: 'Audio settings' })).not.toBeInTheDocument();
    });

    it('shows audio connected with an Audio settings button of the same size while capturing', () => {
        const engine = new FakeAudioEngine();
        engine.setAnalyser(asWebAudio<AnalyserNode>({}));
        renderWithProviders(<LandingSettings />, { engine });

        expect(screen.getByText('Audio connected')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Audio settings' })).toHaveClass('min-h-11', 'min-w-36');
        expect(screen.queryByRole('button', { name: 'Connect audio' })).not.toBeInTheDocument();
    });

    it('updates in place when capture starts and stops', () => {
        const engine = new FakeAudioEngine();
        renderWithProviders(<LandingSettings />, { engine });
        const strip = screen.getByRole('group', { name: 'Settings' });
        const button = screen.getByRole('button', { name: 'Connect audio' });

        act(() => engine.setAnalyser(asWebAudio<AnalyserNode>({})));
        expect(screen.getByText('Audio connected')).toBeInTheDocument();
        expect(screen.getByRole('group', { name: 'Settings' })).toBe(strip);
        expect(screen.getByRole('button', { name: 'Audio settings' })).toBe(button);

        act(() => engine.setAnalyser(undefined));
        expect(screen.getByText('Audio disconnected')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Connect audio' })).toBe(button);
    });

    it('opens the audio dialog from Connect audio, reports it and closes it again', async () => {
        const onDialogOpenChange = vi.fn();
        const { user } = renderWithProviders(<LandingSettings onDialogOpenChange={onDialogOpenChange} />);

        await user.click(screen.getByRole('button', { name: 'Connect audio' }));
        expect(screen.getByRole('dialog', { name: 'Audio Source' })).toBeInTheDocument();
        expect(onDialogOpenChange).toHaveBeenLastCalledWith(true);

        await user.click(screen.getByRole('button', { name: 'Close' }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(onDialogOpenChange).toHaveBeenLastCalledWith(false);
    });

    it('opens the dialog without a listener too', async () => {
        const { user } = renderWithProviders(<LandingSettings />);

        await user.click(screen.getByRole('button', { name: 'Connect audio' }));
        expect(screen.getByRole('dialog', { name: 'Audio Source' })).toBeInTheDocument();
    });

    it('toggles enhanced graphics and persists it under the stored key', async () => {
        const { user } = renderWithProviders(<LandingSettings />);
        const toggle = screen.getByRole('switch', { name: /Enhanced graphics/ });

        expect(screen.getAllByRole('switch')).toHaveLength(1);
        expect(toggle).toHaveClass('h-8');
        await user.click(toggle);

        expect(toggle).toHaveAttribute('aria-checked', 'true');
        expect(getEnhancedGraphics()).toBe(true);
        expect(ENHANCED_GRAPHICS_KEY).toBe('audioVisualizer.enhancedGraphics');
        expect(localStorage.getItem('audioVisualizer.enhancedGraphics')).toBe('true');
    });

    it('shows at most half of the words the audio line and Graphics section showed before', () => {
        renderWithProviders(<LandingSettings />);

        // Before this card, the audio line and the Graphics section showed 34 words at first render: "Connect audio" 2,
        // "Graphics" 1, "Enhanced graphics" 2, "Off" 1 and the 28-word description. The goal is half of that.
        const baseline = 34;
        const group = screen.getByRole('group', { name: 'Settings' });
        expect(visibleWords(group)).toBeLessThanOrEqual(baseline / 2);
    });

    it('keeps the enhanced graphics explanation in the info tip, not on the page', async () => {
        const { user } = renderWithProviders(<LandingSettings />);
        const info = screen.getByRole('button', { name: 'About enhanced graphics' });
        const tip = screen.getByRole('tooltip', { hidden: true });

        expect(tip).not.toBeVisible();
        expect(tip).toHaveTextContent('Needs a strong GPU');
        expect(info).toHaveAccessibleDescription(/Richer lighting, glow and depth/);
        await user.hover(info);
        expect(tip).toBeVisible();
    });

    it('does not nest a second group in the strip', () => {
        renderWithProviders(<LandingSettings />);

        const group = screen.getByRole('group', { name: 'Settings' });
        // A native <details> also has the group role, so only SettingsGroup's explicit role counts here.
        expect(group.querySelector('[role="group"]')).toBeNull();
    });
});
