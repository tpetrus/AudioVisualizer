// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '~/test/renderWithProviders';
import { ControlPanel } from './ControlPanel';
import type { ControlDefinition } from './controls';
import { useControlValues } from './useControlValues';

const definitions = [
    {
        section: 'Response',
        key: 'sensitivity',
        label: 'Sensitivity',
        type: 'range',
        min: 0,
        max: 2,
        step: 0.1,
        default: 1,
    },
    {
        section: 'Response',
        key: 'smoothing',
        label: 'Smoothing',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.1,
        default: 0.5,
    },
    { section: 'Look', key: 'tint', label: 'Tint', type: 'color', default: '#ff0000' },
    { section: 'Look', key: 'bump', label: 'Bass bump', type: 'checkbox', default: true },
    {
        section: 'Look',
        key: 'bumpSize',
        label: 'Bump size',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.1,
        default: 0.5,
        shownWhen: 'bump',
    },
] as const satisfies readonly ControlDefinition[];

interface HarnessProps {
    onResetAll?: () => void;
    onCameraLockedChange?: (locked: boolean) => void;
    onResetView?: () => void;
    viewChanged?: boolean;
    cameraLocked?: boolean;
    fullscreenActive?: boolean;
    onToggleFullscreen?: () => void;
    header?: ReactNode;
    rhythmExtra?: ReactNode;
}

// Holds the values the way a visualizer page does, so changes made through the panel show up in it.
function Harness({
    onResetAll,
    onCameraLockedChange = () => {},
    onResetView = () => {},
    viewChanged = false,
    cameraLocked = true,
    fullscreenActive,
    onToggleFullscreen,
    header,
    rhythmExtra,
}: HarnessProps) {
    const { values, setValue, resetAll } = useControlValues(definitions);
    return (
        <ControlPanel
            definitions={definitions}
            values={values}
            onChange={setValue}
            onResetAll={() => {
                resetAll();
                onResetAll?.();
            }}
            cameraLocked={cameraLocked}
            onCameraLockedChange={onCameraLockedChange}
            viewChanged={viewChanged}
            onResetView={onResetView}
            fullscreenActive={fullscreenActive}
            onToggleFullscreen={onToggleFullscreen}
            header={header}
            rhythmExtra={rhythmExtra}
        />
    );
}

// The GPU probe in PerformanceStats needs a canvas context, which jsdom does not provide.
beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

async function openPanel(props: HarnessProps = {}) {
    const rendered = renderWithProviders(<Harness {...props} />);
    await rendered.user.click(screen.getByRole('button', { name: /settings/i }));
    return rendered;
}

describe('ControlPanel', () => {
    it('starts collapsed and expands and collapses from the toggle button', async () => {
        const { user } = renderWithProviders(<Harness />);
        expect(screen.queryByText('Response')).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: /settings/i }));
        expect(screen.getByText('Response')).toBeInTheDocument();
        expect(screen.getByText('Look')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: /close/i }));
        expect(screen.queryByText('Response')).not.toBeInTheDocument();
    });

    it('opens only the first section and lets the user open and close sections', async () => {
        const { user, container } = await openPanel();
        const [response, look] = Array.from(container.querySelectorAll('details'));
        expect(response).toHaveAttribute('open');
        expect(look).not.toHaveAttribute('open');

        await user.click(within(look).getByText('Look'));
        await waitFor(() => expect(look).toHaveAttribute('open'));
        expect(response).toHaveAttribute('open');

        await user.click(within(response).getByText('Response'));
        await waitFor(() => expect(response).not.toHaveAttribute('open'));
    });

    it('renders each section as a settings disclosure and keeps its open state across re-renders', async () => {
        const { user, container } = await openPanel();
        const sections = Array.from(container.querySelectorAll('details'));
        expect(sections).toHaveLength(2);
        sections.forEach((section) => expect(section).toHaveAttribute('data-settings-disclosure', 'section'));

        await user.click(within(sections[1]).getByText('Look'));
        await waitFor(() => expect(sections[1]).toHaveAttribute('open'));

        // A change elsewhere re-renders the panel; the sections must stay as the user left them.
        fireEvent.change(screen.getByLabelText('Sensitivity'), { target: { value: '1.5' } });
        expect(sections[0]).toHaveAttribute('open');
        expect(sections[1]).toHaveAttribute('open');
    });

    it('shows the changed count as a badge inside the section summary', async () => {
        const { container } = await openPanel();
        fireEvent.change(screen.getByLabelText('Sensitivity'), { target: { value: '1.5' } });
        const summary = container.querySelector('details > summary') as HTMLElement;
        const badge = within(summary).getByText('1 changed');
        expect(badge.closest('[title]')).toHaveAttribute('title', 'Settings changed from their defaults');
    });

    it('renders each control as a row with a range value and a reset action', async () => {
        const { user, container } = await openPanel();
        const rows = Array.from(container.querySelectorAll('[data-setting-row]'));
        expect(rows).toHaveLength(5);
        expect(within(rows[0] as HTMLElement).getByText('1')).toBeInTheDocument();
        expect(within(rows[0] as HTMLElement).getByLabelText('Reset Sensitivity to default')).toBeInTheDocument();

        await user.click(screen.getByText('Look'));
        await waitFor(() => expect(container.querySelectorAll('[data-setting-row]')).toHaveLength(5));
        // The checkbox and color rows show no value, only a (hidden) reset.
        const bump = screen.getByLabelText('Bass bump').closest('[data-setting-row]') as HTMLElement;
        expect(within(bump).getByLabelText('Reset Bass bump to default')).toHaveStyle({ visibility: 'hidden' });
        const tint = screen.getByLabelText('Tint').closest('[data-setting-row]') as HTMLElement;
        expect(within(tint).queryByText('#ff0000')).not.toBeInTheDocument();
    });

    it('focuses a control when its label is clicked', async () => {
        const { user } = await openPanel();
        await user.click(screen.getByText('Sensitivity'));
        expect(screen.getByLabelText('Sensitivity')).toHaveFocus();
    });

    it('keeps the footer inside the settings group', async () => {
        await openPanel();
        const group = screen.getByRole('group', { name: 'Settings' });
        expect(within(group).getByRole('button', { name: 'Reset all' })).toBeInTheDocument();
        expect(within(group).getByRole('button', { name: 'Audio settings' })).toBeInTheDocument();
        expect(within(group).getByRole('checkbox', { name: /performance stats/i })).toBeInTheDocument();
        expect(within(group).getByRole('checkbox', { name: /rhythm stats/i })).toBeInTheDocument();
    });

    it('shows every control of a section with its label and current value', async () => {
        const { user } = await openPanel();
        expect(screen.getByLabelText('Sensitivity')).toHaveValue('1');
        expect(screen.getByLabelText('Smoothing')).toHaveValue('0.5');

        await user.click(screen.getByText('Look'));
        await waitFor(() => expect(screen.getByLabelText('Bass bump')).toBeVisible());
        expect(screen.getByLabelText('Bass bump')).toBeChecked();
        expect(screen.getByLabelText('Tint')).toHaveValue('#ff0000');
    });

    it('reports changes, counts modified settings and resets a single field', async () => {
        const { user } = await openPanel();
        expect(screen.queryByText(/changed/)).not.toBeInTheDocument();

        fireEvent.change(screen.getByLabelText('Sensitivity'), { target: { value: '1.5' } });
        expect(screen.getByLabelText('Sensitivity')).toHaveValue('1.5');
        expect(screen.getByText('1 changed')).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText('Smoothing'), { target: { value: '0.9' } });
        expect(screen.getByText('2 changed')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Reset Sensitivity to default' }));
        expect(screen.getByLabelText('Sensitivity')).toHaveValue('1');
        expect(screen.getByText('1 changed')).toBeInTheDocument();
    });

    it('hides the per-field reset button until the value differs from its default', async () => {
        await openPanel();
        // The button stays in the layout (so rows do not jump) but is invisible while unmodified.
        const reset = screen.getByLabelText('Reset Sensitivity to default');
        expect(reset).toHaveStyle({ visibility: 'hidden' });

        fireEvent.change(screen.getByLabelText('Sensitivity'), { target: { value: '0.2' } });
        expect(screen.getByRole('button', { name: 'Reset Sensitivity to default' })).toHaveStyle({
            visibility: 'visible',
        });
    });

    it('shows a conditional control only while the control it depends on is on', async () => {
        const { user } = await openPanel();
        await user.click(screen.getByText('Look'));
        await waitFor(() => expect(screen.getByLabelText('Bump size')).toBeInTheDocument());

        await user.click(screen.getByLabelText('Bass bump'));
        expect(screen.queryByLabelText('Bump size')).not.toBeInTheDocument();

        await user.click(screen.getByLabelText('Bass bump'));
        expect(screen.getByLabelText('Bump size')).toBeInTheDocument();
    });

    it('changes colour controls', async () => {
        const { user } = await openPanel();
        await user.click(screen.getByText('Look'));
        await waitFor(() => expect(screen.getByLabelText('Tint')).toBeInTheDocument());

        fireEvent.change(screen.getByLabelText('Tint'), { target: { value: '#00ff00' } });
        expect(screen.getByLabelText('Tint')).toHaveValue('#00ff00');
    });

    it('resets everything with Reset all', async () => {
        const onResetAll = vi.fn();
        const { user } = await openPanel({ onResetAll });
        fireEvent.change(screen.getByLabelText('Sensitivity'), { target: { value: '1.5' } });

        await user.click(screen.getByRole('button', { name: 'Reset all' }));
        expect(onResetAll).toHaveBeenCalledTimes(1);
        expect(screen.getByLabelText('Sensitivity')).toHaveValue('1');
        expect(screen.queryByText(/changed/)).not.toBeInTheDocument();
    });

    it('labels the camera lock by state and asks to flip it', async () => {
        const onCameraLockedChange = vi.fn();
        const first = renderWithProviders(<Harness cameraLocked onCameraLockedChange={onCameraLockedChange} />);
        const locked = screen.getByRole('button', { name: 'Camera locked. Click to unlock' });
        expect(locked).toHaveAttribute('aria-pressed', 'true');
        await first.user.click(locked);
        expect(onCameraLockedChange).toHaveBeenCalledWith(false);
        first.unmount();

        renderWithProviders(<Harness cameraLocked={false} onCameraLockedChange={onCameraLockedChange} />);
        const unlocked = screen.getByRole('button', { name: 'Camera unlocked. Click to lock' });
        expect(unlocked).toHaveAttribute('aria-pressed', 'false');
        expect(unlocked).toHaveAttribute('title', expect.stringContaining('drag to rotate'));
    });

    it('offers Reset view only after the view moved', async () => {
        const onResetView = vi.fn();
        const first = renderWithProviders(<Harness viewChanged={false} />);
        expect(screen.queryByRole('button', { name: 'Reset view' })).not.toBeInTheDocument();
        first.unmount();

        const second = renderWithProviders(<Harness viewChanged onResetView={onResetView} />);
        await second.user.click(screen.getByRole('button', { name: 'Reset view' }));
        expect(onResetView).toHaveBeenCalledTimes(1);
    });

    it('shows no camera lock or Reset view when the page passes no camera handlers', () => {
        renderWithProviders(
            <ControlPanel
                definitions={definitions}
                values={{}}
                onChange={() => {}}
                onResetAll={() => {}}
                viewChanged
            />,
        );
        expect(screen.queryByRole('button', { name: /^Camera (locked|unlocked)/ })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Reset view' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /settings/i })).toBeInTheDocument();
    });

    it('toggles the performance and rhythm overlays', async () => {
        const { user } = await openPanel();
        expect(screen.queryByText('Rendering')).not.toBeInTheDocument();
        expect(screen.queryByText('Rhythm')).not.toBeInTheDocument();

        await user.click(screen.getByRole('checkbox', { name: /performance stats/i }));
        expect(screen.getByText('Rendering')).toBeInTheDocument();
        await user.click(screen.getByRole('checkbox', { name: /performance stats/i }));
        expect(screen.queryByText('Rendering')).not.toBeInTheDocument();

        await user.click(screen.getByRole('checkbox', { name: /rhythm stats/i }));
        expect(screen.getByText('Rhythm')).toBeInTheDocument();
        await user.click(screen.getByRole('checkbox', { name: /rhythm stats/i }));
        expect(screen.queryByText('Rhythm')).not.toBeInTheDocument();
    });

    it('opens the audio settings dialog and closes it again', async () => {
        const { user, engine } = renderWithProviders(<Harness />);
        // The dialog can only be dismissed while a source is capturing.
        engine.setAnalyser({} as AnalyserNode);
        await user.click(screen.getByRole('button', { name: /settings/i }));

        await user.click(screen.getByRole('button', { name: 'Audio settings' }));
        expect(screen.getByRole('dialog', { name: 'Audio Source' })).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Close' }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('renders a header above the first section only while the panel is open', async () => {
        const { user, container } = renderWithProviders(<Harness header={<p>Panel header</p>} />);
        expect(screen.queryByText('Panel header')).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: /settings/i }));
        const header = screen.getByText('Panel header');
        const firstSection = container.querySelector('details');
        expect(header.compareDocumentPosition(firstSection as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(firstSection).not.toContainElement(header);
    });

    it('has no fullscreen button without a handler', () => {
        renderWithProviders(<Harness />);
        expect(screen.queryByRole('button', { name: /fullscreen/i })).not.toBeInTheDocument();
    });

    it('puts the fullscreen button right after the settings toggle and calls the handler', async () => {
        const onToggleFullscreen = vi.fn();
        const { user } = renderWithProviders(<Harness onToggleFullscreen={onToggleFullscreen} />);
        const button = screen.getByRole('button', { name: 'Fullscreen (F)' });
        expect(button).toHaveAttribute('title', 'Fullscreen (F)');
        expect(button).toHaveAttribute('data-fullscreen-toggle', '');
        expect(button).toHaveAttribute('type', 'button');
        expect(screen.getByRole('button', { name: /settings/i }).nextElementSibling).toBe(button);

        await user.click(button);
        expect(onToggleFullscreen).toHaveBeenCalledTimes(1);
    });

    it('names the fullscreen button for leaving while fullscreen is active', () => {
        renderWithProviders(<Harness fullscreenActive onToggleFullscreen={() => {}} />);
        const button = screen.getByRole('button', { name: 'Exit fullscreen (F)', hidden: true });
        expect(button).toHaveAttribute('title', 'Exit fullscreen (F)');
    });

    it('hides the panel and unmounts the overlays while fullscreen, then restores them', async () => {
        const { user, rerender, engine } = renderWithProviders(<Harness onToggleFullscreen={() => {}} />);
        engine.setAnalyser({} as AnalyserNode);
        await user.click(screen.getByRole('button', { name: /settings/i }));
        await user.click(screen.getByRole('checkbox', { name: /performance stats/i }));
        await user.click(screen.getByRole('checkbox', { name: /rhythm stats/i }));
        await user.click(screen.getByRole('button', { name: 'Audio settings' }));
        expect(screen.getByText('Rendering')).toBeInTheDocument();
        expect(screen.getByText('Rhythm')).toBeInTheDocument();
        expect(screen.getByRole('dialog', { name: 'Audio Source' })).toBeInTheDocument();

        rerender(<Harness fullscreenActive onToggleFullscreen={() => {}} />);
        expect(screen.getByRole('checkbox', { name: /performance stats/i, hidden: true })).not.toBeVisible();
        expect(screen.queryByText('Rendering')).not.toBeInTheDocument();
        expect(screen.queryByText('Rhythm')).not.toBeInTheDocument();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        rerender(<Harness onToggleFullscreen={() => {}} />);
        expect(screen.getByRole('checkbox', { name: /performance stats/i })).toBeChecked();
        expect(screen.getByRole('checkbox', { name: /rhythm stats/i })).toBeChecked();
        expect(screen.getByText('Rendering')).toBeInTheDocument();
        expect(screen.getByText('Rhythm')).toBeInTheDocument();
        expect(screen.getByRole('dialog', { name: 'Audio Source' })).toBeInTheDocument();
    });

    it("shows the page's rhythm extra only while the rhythm stats are on and not in fullscreen", async () => {
        const extra = <div>Page readout</div>;
        const props = { onToggleFullscreen: () => {}, rhythmExtra: extra };
        const { user, rerender } = renderWithProviders(<Harness {...props} />);
        await user.click(screen.getByRole('button', { name: /settings/i }));
        expect(screen.queryByText('Page readout')).not.toBeInTheDocument();
        await user.click(screen.getByRole('checkbox', { name: /rhythm stats/i }));
        expect(screen.getByText('Page readout')).toBeInTheDocument();
        rerender(<Harness {...props} fullscreenActive />);
        expect(screen.queryByText('Page readout')).not.toBeInTheDocument();
        rerender(<Harness {...props} />);
        expect(screen.getByText('Page readout')).toBeInTheDocument();
    });
});

const selectDefinitions = [
    {
        section: 'Motion',
        key: 'mode',
        label: 'Dance mode',
        type: 'select',
        options: [
            { value: 'calm', label: 'Calm' },
            { value: 'wild', label: 'Wild' },
        ],
        default: 'calm',
    },
] as const satisfies readonly ControlDefinition[];

function SelectHarness() {
    const { values, setValue, resetAll } = useControlValues(selectDefinitions);
    return (
        <ControlPanel
            definitions={selectDefinitions}
            values={values}
            onChange={setValue}
            onResetAll={resetAll}
            cameraLocked
            onCameraLockedChange={() => {}}
            viewChanged={false}
            onResetView={() => {}}
        />
    );
}

describe('ControlPanel select control', () => {
    it('labels the select, marks it modified and resets it to the default', async () => {
        const { user } = renderWithProviders(<SelectHarness />);
        await user.click(screen.getByRole('button', { name: /settings/i }));

        const box = screen.getByLabelText('Dance mode');
        expect(box).toHaveValue('calm');
        expect(screen.queryByText(/changed/)).not.toBeInTheDocument();
        expect(screen.getByLabelText('Reset Dance mode to default')).toHaveStyle({ visibility: 'hidden' });

        await user.selectOptions(box, 'wild');
        expect(box).toHaveValue('wild');
        expect(screen.getByText('1 changed')).toBeInTheDocument();
        expect(screen.getByLabelText('Reset Dance mode to default')).toHaveStyle({ visibility: 'visible' });

        await user.click(screen.getByLabelText('Reset Dance mode to default'));
        expect(box).toHaveValue('calm');
        expect(screen.queryByText(/changed/)).not.toBeInTheDocument();
    });
});

// With motion allowed, the panel opens and closes in steps (see the comment in ControlPanel): it pins the bar's width,
// widens, then mounts the contents; closing fades them, then narrows back to the pinned width. jsdom has no
// matchMedia, which the panel reads as "no motion", so these tests provide one, and fake the frame and timer clocks.
describe('ControlPanel open and close animation', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
        window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
    });

    afterEach(() => {
        vi.useRealTimers();
        delete (window as { matchMedia?: unknown }).matchMedia;
    });

    const toggle = () => screen.getByRole('button', { name: /Settings|Close/ });
    const panel = () => toggle().closest('[class*="panel"]') as HTMLElement;
    const frame = () => act(() => vi.advanceTimersByTime(20));
    const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

    it('pins the bar width, widens, then shows the contents; closing fades them, then narrows', () => {
        renderWithProviders(<Harness />);

        fireEvent.click(toggle());
        // Pinned: the bar's own width, with transitions off, and nothing mounted yet.
        expect(panel().style.transition).toBe('none');
        expect(screen.queryByRole('button', { name: 'Reset all' })).not.toBeInTheDocument();
        frame();
        expect(panel().style.width).toBe('');
        expect(screen.queryByRole('button', { name: 'Reset all' })).not.toBeInTheDocument();
        frame();
        expect(screen.getByRole('button', { name: '✕ Close' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Reset all' })).toBeInTheDocument();

        fireEvent.click(toggle());
        // Fading: the contents stay while they fade, and the button already offers to open again.
        expect(screen.getByRole('button', { name: '☰ Settings' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Reset all' })).toBeInTheDocument();
        wait(200);
        // Narrowing: the contents are gone and the width animates back to the pinned one.
        expect(screen.queryByRole('button', { name: 'Reset all' })).not.toBeInTheDocument();
        expect(panel().style.transition).toBe('');
        wait(200);
        expect(panel().style.width).toBe('');
    });

    it('reverses a close while it fades or narrows, and cancels an open while it pins', () => {
        renderWithProviders(<Harness />);
        fireEvent.click(toggle());
        frame();
        frame();

        // A click while fading keeps it open.
        fireEvent.click(toggle());
        fireEvent.click(toggle());
        wait(400);
        expect(screen.getByRole('button', { name: 'Reset all' })).toBeInTheDocument();

        // A click while narrowing widens it again and brings the contents back.
        fireEvent.click(toggle());
        wait(200);
        fireEvent.click(toggle());
        frame();
        expect(screen.getByRole('button', { name: 'Reset all' })).toBeInTheDocument();

        // A click while pinning closes it before anything mounts.
        fireEvent.click(toggle());
        wait(400);
        fireEvent.click(toggle());
        fireEvent.click(toggle());
        frame();
        frame();
        expect(screen.queryByRole('button', { name: 'Reset all' })).not.toBeInTheDocument();
        expect(panel().style.width).toBe('');
    });
});
