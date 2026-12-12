// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioHubContext } from '~/features/audio/hub/useAudioHub';
import { AudioHubLayersContext } from '~/features/audio/hub/layers/useAudioHubLayers';
import { FakeAudioHub } from '~/test/fakeAudioHub';
import { FakeAudioHubLayers } from '~/test/fakeAudioHubLayers';
import { installFakeResizeObserver } from '~/test/fakeResizeObserver';
import { FakeRenderer } from '~/test/fakeThree';
import { describeTempo, LAB_DATA_VALUE, LabPage } from './LabPage';
import { LAB_PROTOTYPES } from './core/prototypes';
import { createHubSignals } from '~/features/visualizers/hub-signals/hubSignals';
import type { LabInstance, LabPrototype } from './core/labTypes';

vi.mock('three', async (importOriginal) => {
    const { threeFakes } = await import('~/test/fakeThree');
    return { ...(await importOriginal<typeof import('three')>()), ...threeFakes };
});

interface Made {
    id: string;
    instance: LabInstance;
}

describe('LabPage', () => {
    let layers: FakeAudioHubLayers;
    let made: Made[];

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

    function renderPage(route: string, prototypes: readonly LabPrototype[]) {
        function Wrapper({ children }: { children: ReactNode }) {
            return (
                <MemoryRouter initialEntries={[route]}>
                    <AudioHubContext.Provider value={layers.hub}>
                        <AudioHubLayersContext.Provider value={layers}>{children}</AudioHubLayersContext.Provider>
                    </AudioHubContext.Provider>
                </MemoryRouter>
            );
        }
        return render(<LabPage prototypes={prototypes} />, { wrapper: Wrapper });
    }

    const prototypes = () => [prototype('alpha', 'Alpha'), prototype('beta', 'Beta'), prototype('gamma', 'Gamma')];

    beforeEach(() => {
        layers = new FakeAudioHubLayers(new FakeAudioHub());
        made = [];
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
        render(
            <MemoryRouter>
                <AudioHubContext.Provider value={layers.hub}>
                    <AudioHubLayersContext.Provider value={layers}>
                        <LabPage />
                    </AudioHubLayersContext.Provider>
                </AudioHubContext.Provider>
            </MemoryRouter>,
        );

        const nav = screen.getByRole('navigation', { name: 'Prototypes' });
        expect(nav.querySelectorAll('button')).toHaveLength(LAB_PROTOTYPES.length);
    });

    it('shows the live signals in the readout a few times a second', () => {
        vi.useFakeTimers();
        renderPage('/lab', prototypes());
        layers.set({ bassline: 0.5, kick: 0.25 });
        Object.assign(layers.hub.snapshot.beat, { tempo: 127.6, locked: true, phase: 0.5 });

        FakeRenderer.last.renderFrame(0);
        act(() => vi.advanceTimersByTime(100));

        expect((screen.getByRole('meter', { name: 'Bassline' }) as HTMLMeterElement).value).toBe(0.5);
        expect((screen.getByRole('meter', { name: 'Kick' }) as HTMLMeterElement).value).toBe(0.25);
        expect(screen.getByText('Tempo: 128 BPM, locked')).toBeInTheDocument();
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
