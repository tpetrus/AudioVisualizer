// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioProvider } from '~/features/audio/AudioProvider';
import { RhythmProvider } from '~/features/rhythm/RhythmProvider';
import { asEngine, asTracker, FakeAudioEngine, FakeRhythmTracker } from '~/test/fakeEngines';
import { AudioHubContext } from '~/features/audio/hub/useAudioHub';
import { AudioHubLayersContext } from '~/features/audio/hub/layers/useAudioHubLayers';
import { BassSourceContext } from '~/features/audio/hub/useBassSource';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { FakeBassSource } from '~/test/fakeBassSource';
import { installFakeResizeObserver } from '~/test/fakeResizeObserver';
import { FakeRenderer } from '~/test/fakeThree';
import { describePhase, describeTempo, LAB_DATA_VALUE, LabPage } from './LabPage';
import { LAB_SETTING_CONTROLS } from './core/labSettings';
import { bassInkControls } from '~/features/visualizers/bass-ink/bassInkControls';
import { createReactionSignals } from '~/features/visualizers/shared/reactions/rig/reactionSignals';
import { LAB_PROTOTYPES } from './core/prototypes';
import { createHubSignals } from '~/features/visualizers/hub-signals/hubSignals';
import type { LabInstance, LabPrototype } from './core/labTypes';
import type { RangeControl } from '~/components/ControlPanel/controls';

vi.mock('three', async (importOriginal) => {
    const { threeFakes } = await import('~/test/fakeThree');
    return { ...(await importOriginal<typeof import('three')>()), ...threeFakes };
});

function slider(key: string, value: number): RangeControl {
    return { type: 'range', key, label: key, section: 'Cat', min: 0, max: 2, step: 0.1, default: value };
}

interface Made {
    id: string;
    instance: LabInstance;
}

describe('LabPage', () => {
    let layers: FakeAudioHubLayers;
    let made: Made[];
    let bass: FakeBassSource;

    function prototype(id: string, label: string, needsFloatTargets?: boolean): LabPrototype {
        return {
            id,
            label,
            needsFloatTargets,
            create: () => {
                const instance: LabInstance = {
                    camera: new THREE.PerspectiveCamera(),
                    update: vi.fn(),
                    resize: vi.fn(),
                    dispose: vi.fn(),
                };
                made.push({ id, instance });
                return instance;
            },
        };
    }

    function providers(route: string) {
        return function Wrapper({ children }: { children: ReactNode }) {
            return (
                <AudioProvider engine={asEngine(new FakeAudioEngine())}>
                    <RhythmProvider tracker={asTracker(new FakeRhythmTracker())}>
                        <MemoryRouter initialEntries={[route]}>
                            <AudioHubContext.Provider value={layers.hub}>
                                <AudioHubLayersContext.Provider value={layers}>
                                    <BassSourceContext.Provider value={bass}>{children}</BassSourceContext.Provider>
                                </AudioHubLayersContext.Provider>
                            </AudioHubContext.Provider>
                        </MemoryRouter>
                    </RhythmProvider>
                </AudioProvider>
            );
        };
    }

    function renderPage(route: string, prototypes: readonly LabPrototype[]) {
        return render(<LabPage prototypes={prototypes} />, { wrapper: providers(route) });
    }

    const prototypes = () => [prototype('alpha', 'Alpha'), prototype('beta', 'Beta'), prototype('gamma', 'Gamma')];

    beforeEach(() => {
        layers = new FakeAudioHubLayers(new FakeAudioHub());
        made = [];
        bass = new FakeBassSource();
        installFakeResizeObserver();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('shows a pressed switcher button per prototype and renders the first in one canvas', () => {
        const { container } = renderPage('/lab', prototypes());

        expect(container.querySelector(`[data-lab="${LAB_DATA_VALUE}"]`)).not.toBeNull();
        const nav = screen.getByRole('navigation', { name: 'Prototypes' });
        expect(nav.querySelectorAll('button')).toHaveLength(3);
        expect(screen.getByRole('button', { name: 'Alpha' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('button', { name: 'Beta' })).toHaveAttribute('aria-pressed', 'false');
        expect(container.querySelectorAll('canvas')).toHaveLength(1);
        expect(made.map(({ id }) => id)).toEqual(['alpha']);
    });

    it('honors ?p= for the first prototype shown', () => {
        renderPage('/lab?p=gamma', prototypes());

        expect(screen.getByRole('button', { name: 'Gamma' })).toHaveAttribute('aria-pressed', 'true');
        expect(made.map(({ id }) => id)).toEqual(['gamma']);
    });

    it('disposes the previous prototype and its renderer before the next one, keeping one canvas', async () => {
        const user = userEvent.setup();
        const { container } = renderPage('/lab', prototypes());

        for (const name of ['Beta', 'Gamma', 'Alpha', 'Beta']) {
            await user.click(screen.getByRole('button', { name }));
            expect(container.querySelectorAll('canvas')).toHaveLength(1);
        }

        expect(made.map(({ id }) => id)).toEqual(['alpha', 'beta', 'gamma', 'alpha', 'beta']);
        made.slice(0, -1).forEach(({ instance }) => expect(instance.dispose).toHaveBeenCalledTimes(1));
        expect(made[made.length - 1].instance.dispose).not.toHaveBeenCalled();
        const live = FakeRenderer.instances.filter((renderer) => renderer.dispose.mock.calls.length === 0);
        expect(live).toHaveLength(1);
        expect(screen.getByRole('button', { name: 'Beta' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('shows a notice instead of a prototype that needs float targets the GPU lacks', () => {
        renderPage('/lab', [prototype('pool', 'Pool', true)]);

        expect(screen.getByRole('status')).toHaveTextContent('Pool needs float render targets on this GPU');
        expect(made).toEqual([]);
    });

    it('shows no notice for a prototype that needs nothing special', () => {
        renderPage('/lab', prototypes());

        expect(screen.getByRole('status')).toHaveTextContent('');
    });

    it('renders an empty lab when no prototype is registered', () => {
        const { container } = renderPage('/lab', []);

        expect(container.querySelector('canvas')).toBeNull();
    });

    it('uses the registered prototypes by default', () => {
        render(<LabPage />, { wrapper: providers('/lab') });

        const nav = screen.getByRole('navigation', { name: 'Prototypes' });
        expect(nav.querySelectorAll('button')).toHaveLength(LAB_PROTOTYPES.length);
    });

    describe('sliders', () => {
        const sliding = () => [
            { ...prototype('alpha', 'Alpha'), controls: [slider('sag', 1), slider('gloss', 0.5)] },
            { ...prototype('beta', 'Beta'), controls: [slider('sag', 1)] },
            prototype('gamma', 'Gamma'),
        ];
        const lastParams = () => {
            FakeRenderer.last.renderFrame(0);
            return vi.mocked(made[made.length - 1].instance.update).mock.lastCall![2]!.params;
        };

        it('reach the next frame without a rebuild, and reset to the defaults', async () => {
            const user = userEvent.setup();
            renderPage('/lab', sliding());
            expect(lastParams()).toEqual({ sag: 1, gloss: 0.5 });

            fireEvent.change(screen.getByRole('slider', { name: 'sag' }), { target: { value: '1.5' } });
            expect(lastParams()).toEqual({ sag: 1.5, gloss: 0.5 });
            expect(screen.getByText('1.5')).toBeInTheDocument();

            await user.click(screen.getByRole('button', { name: 'Reset' }));
            expect(lastParams()).toEqual({ sag: 1, gloss: 0.5 });
            expect(made).toHaveLength(1);
        });

        it('keep their values per prototype through a switch and back', async () => {
            const user = userEvent.setup();
            renderPage('/lab', sliding());
            fireEvent.change(screen.getByRole('slider', { name: 'sag' }), { target: { value: '1.5' } });

            await user.click(screen.getByRole('button', { name: 'Beta' }));
            expect(lastParams()).toEqual({ sag: 1 });
            await user.click(screen.getByRole('button', { name: 'Alpha' }));
            expect(lastParams()).toEqual({ sag: 1.5, gloss: 0.5 });
        });

        it('can be hidden and shown again', async () => {
            const user = userEvent.setup();
            renderPage('/lab', sliding());

            await user.click(screen.getByRole('button', { name: 'Hide sliders' }));
            expect(screen.queryByRole('slider')).toBeNull();
            expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();

            await user.click(screen.getByRole('button', { name: 'Show sliders' }));
            expect(screen.getAllByRole('slider')).toHaveLength(3);
            expect(screen.getByRole('checkbox', { name: 'Focused' })).toBeInTheDocument();
        });
    });

    describe('the settings every concept shares', () => {
        const lastFrame = () => {
            FakeRenderer.last.renderFrame(0);
            return vi.mocked(made[made.length - 1].instance.update).mock.lastCall![2]!;
        };

        it("are bass ink's own, and no concept has a slider of the same key", () => {
            for (const control of LAB_SETTING_CONTROLS) {
                expect(bassInkControls.find(({ key }) => key === control.key)).toEqual(control);
                for (const { id, controls } of LAB_PROTOTYPES) {
                    expect(
                        (controls ?? []).map(({ key }) => key),
                        id,
                    ).not.toContain(control.key);
                }
            }
        });

        it('show for a concept without sliders, reach the next frame and survive a switch without a rebuild', async () => {
            const user = userEvent.setup();
            renderPage('/lab?p=gamma', prototypes());
            const focused = screen.getByRole('checkbox', { name: 'Focused' });
            const intensity = screen.getByRole('slider', { name: 'Flash intensity' });
            expect(focused).toBeChecked();
            expect(intensity).toHaveValue('0.7');
            expect(lastFrame().settings).toEqual({ focused: true, intensity: 0.7 });

            await user.click(focused);
            fireEvent.change(intensity, { target: { value: '0' } });
            expect(lastFrame().settings).toEqual({ focused: false, intensity: 0 });
            expect(made).toHaveLength(1);

            await user.click(screen.getByRole('button', { name: 'Alpha' }));
            expect(lastFrame().settings).toEqual({ focused: false, intensity: 0 });

            await user.click(screen.getByRole('button', { name: 'Reset' }));
            expect(lastFrame().settings).toEqual({ focused: true, intensity: 0.7 });
        });
    });

    it('shows the live signals in the readout a few times a second', () => {
        vi.useFakeTimers();
        renderPage('/lab', prototypes());
        layers.set({ bassline: 0.5, kick: 0.25 });
        expect(screen.getByText('Section phase: unknown')).toBeInTheDocument();
        Object.assign(layers.hub.snapshot.beat, { tempo: 127.6, locked: true, phase: 0.5 });

        FakeRenderer.last.renderFrame(0);
        act(() => vi.advanceTimersByTime(100));

        expect((screen.getByRole('meter', { name: 'Bassline' }) as HTMLMeterElement).value).toBe(0.5);
        expect((screen.getByRole('meter', { name: 'Kick' }) as HTMLMeterElement).value).toBe(0.25);
        expect(screen.getByText('Tempo: 128 BPM, locked')).toBeInTheDocument();
        expect(screen.getByRole('meter', { name: 'Swell' })).toBeInTheDocument();
        expect(screen.getByRole('meter', { name: 'Core pulse' })).toBeInTheDocument();
        expect(screen.getByText('Section phase: warm-up')).toBeInTheDocument();
    });

    it('reads the readout as empty while no canvas is mounted', () => {
        vi.useFakeTimers();
        renderPage('/lab', []);

        act(() => vi.advanceTimersByTime(100));

        expect((screen.getByRole('meter', { name: 'Bass' }) as HTMLMeterElement).value).toBe(0);
        expect(screen.getByText('Tempo: unknown')).toBeInTheDocument();
    });
});

describe('describeTempo', () => {
    it('describes the tempo and the lock', () => {
        const signals = createHubSignals();
        expect(describeTempo(null)).toBe('Tempo: unknown');
        expect(describeTempo(signals)).toBe('Tempo: unknown');
        signals.tempo = 140;
        expect(describeTempo(signals)).toBe('Tempo: 140 BPM');
    });
});

describe('describePhase', () => {
    it('names the phase of the set', () => {
        const reactions = createReactionSignals();
        reactions.section.phase = 2;
        expect(describePhase(reactions)).toBe('Section phase: peak');
        expect(describePhase(null)).toBe('Section phase: unknown');
    });
});
