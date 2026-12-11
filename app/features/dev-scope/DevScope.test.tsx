// @vitest-environment jsdom
import { act, fireEvent, screen, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asWebAudio, FakeAnalyserNode } from '~/test/fakeWebAudio';
import { asEngine, FakeAudioEngine } from '~/test/fakeEngines';
import { AudioProvider } from '~/features/audio/AudioProvider';
import { installFakeResizeObserver, type InstalledResizeObservers } from '~/test/fakeResizeObserver';
import { renderWithProviders } from '~/test/renderWithProviders';
import { DevScope } from './DevScope';
import { loadScopeState, saveScopeState } from './scopeStore';
import { defaultScopeLayout, SIGNAL_GROUPS, type ScopeLayout, type ScopeStoreState } from './scopeTypes';
import { findStaticSignal, SIGNAL_CATALOG, STARTER_SIGNAL_IDS } from './signalCatalog';

// The recorder has its own spec; here it is replaced by state the spec controls.
const recorder = vi.hoisted(() => ({
    attach: vi.fn(),
    detach: vi.fn(),
    view: undefined as unknown,
    listeners: new Set<() => void>(),
}));
vi.mock('~/features/audio/devTelemetry', () => ({
    attachTelemetry: (engine: unknown) => {
        recorder.attach(engine);
        return recorder.detach;
    },
    getTelemetryView: () => recorder.view,
    subscribeTelemetryProbes: (listener: () => void) => {
        recorder.listeners.add(listener);
        return () => recorder.listeners.delete(listener);
    },
}));

// The real sampler leases readers of the audio singletons; here a recording stand-in takes its place.
const samplers = vi.hoisted(() => ({ instances: [] as FakeSampler[] }));
interface FakeSampler {
    deps: unknown;
    disposed: boolean;
    enabled: string[][];
    tick: ReturnType<typeof vi.fn>;
    view: ReturnType<typeof vi.fn>;
    beatMarks: ReturnType<typeof vi.fn>;
    setEnabled(ids: string[]): void;
    dispose(): void;
}
vi.mock('./scopeSampler', () => ({
    ScopeSampler: class implements FakeSampler {
        disposed = false;
        enabled: string[][] = [];
        tick = vi.fn();
        view = vi.fn(() => undefined);
        beatMarks = vi.fn(() => ({ data: new Float32Array(2), times: new Float64Array(2), head: 0, length: 0 }));
        constructor(readonly deps: unknown) {
            samplers.instances.push(this);
        }
        setEnabled(ids: string[]) {
            this.enabled.push([...ids]);
        }
        dispose() {
            this.disposed = true;
        }
    },
}));

const KICK = 'hub.bands.kick';
const BASS = 'hub.bands.bass';
const PHASE = 'hub.beat.phase';

let rafCallbacks: Map<number, FrameRequestCallback>;
let nextRaf: number;

function runFrame() {
    const pending = [...rafCallbacks.values()];
    rafCallbacks.clear();
    act(() => pending.forEach((callback) => callback(0)));
}

function liveSamplers() {
    return samplers.instances.filter((sampler) => !sampler.disposed);
}

function stored(layout: Partial<ScopeLayout> = {}, presets: ScopeStoreState['presets'] = {}) {
    saveScopeState({ v: 1, current: { ...defaultScopeLayout(), open: true, ...layout }, presets });
}

function checkbox(group: string, label: string) {
    return screen.getByRole('checkbox', { name: `${group} ${label}` });
}

function fakeContext() {
    return {
        clearRect: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        stroke: vi.fn(),
        fillRect: vi.fn(),
        strokeStyle: '',
        fillStyle: '',
        lineWidth: 0,
        globalAlpha: 1,
    };
}

describe('DevScope', () => {
    let resizes: InstalledResizeObservers;

    beforeEach(() => {
        localStorage.clear();
        recorder.attach.mockClear();
        recorder.detach.mockClear();
        recorder.view = undefined;
        recorder.listeners.clear();
        samplers.instances.length = 0;
        rafCallbacks = new Map();
        nextRaf = 1;
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
            const id = nextRaf++;
            rafCallbacks.set(id, callback);
            return id;
        });
        vi.stubGlobal('cancelAnimationFrame', (id: number) => {
            rafCallbacks.delete(id);
        });
        resizes = installFakeResizeObserver();
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => fakeContext() as never);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    describe('recorder and toggle', () => {
        it('attaches the recorder while closed and detaches it on unmount', () => {
            const { engine, unmount } = renderWithProviders(<DevScope />);

            expect(recorder.attach).toHaveBeenCalledWith(engine);
            expect(screen.queryByRole('region', { name: 'Dev scope panel' })).toBeNull();
            expect(recorder.detach).not.toHaveBeenCalled();

            unmount();

            expect(recorder.detach).toHaveBeenCalledTimes(1);
        });

        it('opens and closes the panel from the toggle and the Close button', async () => {
            const { user } = renderWithProviders(<DevScope />);
            const toggle = screen.getByRole('button', { name: 'Dev scope' });
            expect(toggle).toHaveAttribute('aria-expanded', 'false');

            await user.click(toggle);
            expect(toggle).toHaveAttribute('aria-expanded', 'true');
            expect(screen.getByRole('region', { name: 'Dev scope panel' })).toBeInTheDocument();

            await user.click(toggle);
            expect(screen.queryByRole('region', { name: 'Dev scope panel' })).toBeNull();

            await user.click(toggle);
            await user.click(screen.getByRole('button', { name: 'Close' }));
            expect(screen.queryByRole('region', { name: 'Dev scope panel' })).toBeNull();
        });
    });

    describe('checklist', () => {
        it('lists every group in order with every catalog signal', async () => {
            const { user } = renderWithProviders(<DevScope />);
            await user.click(screen.getByRole('button', { name: 'Dev scope' }));

            const headings = screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);
            expect(headings).toEqual([...SIGNAL_GROUPS]);
            for (const def of SIGNAL_CATALOG) {
                expect(checkbox(def.group, def.label)).toBeInTheDocument();
            }
            expect(screen.getByText('No visualizer probes on this page')).toBeInTheDocument();
            expect(screen.getByText('Check signals on the left to add lanes')).toBeInTheDocument();
        });

        it('adds a lane when a signal is checked and removes it when unchecked', async () => {
            const { user } = renderWithProviders(<DevScope />);
            await user.click(screen.getByRole('button', { name: 'Dev scope' }));

            await user.click(checkbox('Bands', 'kick'));
            expect(screen.getByRole('button', { name: 'Remove kick' })).toBeInTheDocument();
            expect(screen.queryByText('Check signals on the left to add lanes')).toBeNull();

            await user.click(checkbox('Bands', 'kick'));
            expect(screen.queryByRole('button', { name: 'Remove kick' })).toBeNull();
            expect(screen.getByText('Check signals on the left to add lanes')).toBeInTheDocument();
        });

        it('shows and clears a whole group', async () => {
            const { user } = renderWithProviders(<DevScope />);
            await user.click(screen.getByRole('button', { name: 'Dev scope' }));
            const bands = SIGNAL_CATALOG.filter((def) => def.group === 'Bands');

            await user.click(screen.getByRole('button', { name: 'Show all Bands' }));
            for (const def of bands) expect(checkbox('Bands', def.label)).toBeChecked();
            expect(screen.getAllByRole('button', { name: /^Remove / })).toHaveLength(bands.length);

            await user.click(screen.getByRole('button', { name: 'Clear Bands' }));
            expect(screen.queryAllByRole('button', { name: /^Remove / })).toHaveLength(0);
        });

        it('replaces the lanes with the starter set', async () => {
            const { user } = renderWithProviders(<DevScope />);
            await user.click(screen.getByRole('button', { name: 'Dev scope' }));
            await user.click(checkbox('Beat', findStaticSignal('hub.beat.beatCount')!.label));

            await user.click(screen.getByRole('button', { name: 'Starter set' }));

            expect(screen.getAllByRole('button', { name: /^Remove / })).toHaveLength(STARTER_SIGNAL_IDS.length);
        });
    });

    describe('lanes', () => {
        it('moves lanes up and down and disables the ends', async () => {
            stored({ lanes: [{ ids: [KICK] }, { ids: [BASS] }] });
            const { user } = renderWithProviders(<DevScope />);
            const bassLabel = findStaticSignal(BASS)!.label;
            const kickLabel = findStaticSignal(KICK)!.label;

            expect(screen.getByRole('button', { name: `Move up ${kickLabel}` })).toBeDisabled();
            expect(screen.getByRole('button', { name: `Move down ${bassLabel}` })).toBeDisabled();

            await user.click(screen.getByRole('button', { name: `Move down ${kickLabel}` }));
            expect(screen.getByRole('button', { name: `Move up ${kickLabel}` })).toBeEnabled();
            expect(screen.getByRole('button', { name: `Move up ${bassLabel}` })).toBeDisabled();

            await user.click(screen.getByRole('button', { name: `Move up ${kickLabel}` }));
            expect(screen.getByRole('button', { name: `Move up ${kickLabel}` })).toBeDisabled();
        });

        it('removes a lane', async () => {
            stored({ lanes: [{ ids: [KICK] }] });
            const { user } = renderWithProviders(<DevScope />);

            await user.click(screen.getByRole('button', { name: 'Remove kick' }));

            expect(screen.queryByRole('button', { name: 'Remove kick' })).toBeNull();
        });

        it('pins one lane onto another and splits it again', async () => {
            stored({ lanes: [{ ids: [KICK] }, { ids: [BASS] }] });
            const { user } = renderWithProviders(<DevScope />);
            const bassLabel = findStaticSignal(BASS)!.label;

            await user.selectOptions(screen.getByRole('combobox', { name: 'Pin kick onto' }), '1');

            expect(screen.getAllByRole('button', { name: /^Remove / })).toHaveLength(1);
            expect(screen.queryByRole('combobox', { name: /^Pin / })).toBeNull();
            await user.click(screen.getByRole('button', { name: `Split ${bassLabel} + kick` }));

            expect(screen.getAllByRole('button', { name: /^Remove / })).toHaveLength(2);
        });

        it('disables pinning when there is no other one-signal lane', () => {
            stored({ lanes: [{ ids: [KICK] }] });
            renderWithProviders(<DevScope />);

            expect(screen.getByRole('combobox', { name: 'Pin kick onto' })).toBeDisabled();
        });

        it('notes when there is no audio source while lanes still render', () => {
            stored({ lanes: [{ ids: [KICK] }] });
            renderWithProviders(<DevScope />);

            expect(screen.getByText('No audio source: choose one on the landing page')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Remove kick' })).toBeInTheDocument();
        });

        it('hides the notice once an audio source is capturing', () => {
            stored({ lanes: [{ ids: [KICK] }] });
            const engine = new FakeAudioEngine();
            engine.setAnalyser(asWebAudio<AnalyserNode>(new FakeAnalyserNode()));
            renderWithProviders(<DevScope />, { engine });

            expect(screen.queryByText('No audio source: choose one on the landing page')).toBeNull();
        });

        it('shows a stored id that resolves to nothing as an unavailable lane and keeps it on save', async () => {
            stored({ lanes: [{ ids: ['hub.bands.gone'] }] });
            const { user, unmount } = renderWithProviders(<DevScope />);

            expect(screen.getByText('unavailable')).toBeInTheDocument();
            expect(screen.getByRole('checkbox', { name: 'Unavailable hub.bands.gone' })).toBeChecked();

            unmount();
            expect(loadScopeState().current.lanes).toEqual([{ ids: ['hub.bands.gone'] }]);

            renderWithProviders(<DevScope />);
            await user.click(screen.getByRole('checkbox', { name: 'Unavailable hub.bands.gone' }));
            expect(screen.queryByText('unavailable')).toBeNull();
        });
    });

    describe('probes', () => {
        const COLUMNS = ['t', 'dt', 'fps', 'bassRaw', 'bassPost', 'gain', 'cubes.in', 'cubes.out'];

        it('lists the probe signals once they register and moves them to unavailable when they go', () => {
            stored({ lanes: [{ ids: ['probe.cubes.in'] }] });
            renderWithProviders(<DevScope />);
            expect(screen.getByRole('checkbox', { name: 'Unavailable probe.cubes.in' })).toBeInTheDocument();

            recorder.view = { columns: COLUMNS, rows: new Float32Array(0), rowCount: 0 };
            act(() => recorder.listeners.forEach((listener) => listener()));

            const probes = screen.getByRole('region', { name: 'Visualizer probes' });
            expect(within(probes).getByRole('checkbox', { name: 'Visualizer probes cubes in' })).toBeChecked();
            expect(within(probes).queryByText('No visualizer probes on this page')).toBeNull();
            expect(screen.queryByRole('checkbox', { name: 'Unavailable probe.cubes.in' })).toBeNull();
            expect(liveSamplers()[0].enabled.at(-1)).toEqual(['probe.cubes.in']);
        });

        it('shows and clears all of the probes', async () => {
            recorder.view = { columns: COLUMNS, rows: new Float32Array(0), rowCount: 0 };
            stored();
            const { user } = renderWithProviders(<DevScope />);

            await user.click(screen.getByRole('button', { name: 'Show all Visualizer probes' }));
            expect(screen.getAllByRole('button', { name: /^Remove cubes / })).toHaveLength(2);

            await user.click(screen.getByRole('button', { name: 'Clear Visualizer probes' }));
            expect(screen.queryAllByRole('button', { name: /^Remove / })).toHaveLength(0);
        });
    });

    describe('window and collapse', () => {
        it('stores the window the slider sets', () => {
            stored();
            const { unmount } = renderWithProviders(<DevScope />);
            const slider = screen.getByLabelText(/Window \(s\)/);
            expect(slider).toHaveAttribute('min', '1');
            expect(slider).toHaveAttribute('max', '15');

            fireEvent.change(slider, { target: { value: '8.5' } });
            unmount();

            expect(loadScopeState().current.windowSec).toBe(8.5);
        });

        it('hides the body while collapsed, keeps the header and stops the sampler', async () => {
            stored({ lanes: [{ ids: [KICK] }] });
            const { user } = renderWithProviders(<DevScope />);
            expect(liveSamplers()).toHaveLength(1);

            await user.click(screen.getByRole('button', { name: 'Collapse' }));

            expect(screen.queryByRole('button', { name: 'Starter set' })).toBeNull();
            expect(screen.getByRole('button', { name: 'Expand' })).toBeInTheDocument();
            expect(screen.getByLabelText(/Window \(s\)/)).toBeInTheDocument();
            expect(liveSamplers()).toHaveLength(0);
            expect(rafCallbacks.size).toBe(0);

            await user.click(screen.getByRole('button', { name: 'Expand' }));
            expect(screen.getByRole('button', { name: 'Starter set' })).toBeInTheDocument();
            expect(liveSamplers()).toHaveLength(1);
        });

        it('writes the size into the layout once a resize settles', () => {
            vi.useFakeTimers();
            stored();
            const { unmount } = renderWithProviders(<DevScope />);
            const panel = screen.getByRole('region', { name: 'Dev scope panel' });
            const observer = resizes.instances.find((o) => o.observe.mock.calls[0]?.[0] === panel)!;

            act(() => observer.resize(900.4, 500));
            act(() => observer.resize(910, 500));
            act(() => {
                vi.advanceTimersByTime(250);
            });
            unmount();

            expect(loadScopeState().current.size).toEqual({ w: 910, h: 500 });
        });

        it('does not save when a resize settles at the size already in the layout', () => {
            vi.useFakeTimers();
            stored({ size: { w: 720, h: 420 } });
            const { unmount } = renderWithProviders(<DevScope />);
            const panel = screen.getByRole('region', { name: 'Dev scope panel' });
            const observer = resizes.instances.find((o) => o.observe.mock.calls[0]?.[0] === panel)!;
            const write = vi.spyOn(Storage.prototype, 'setItem');

            act(() => observer.resize(720, 420));
            act(() => {
                vi.advanceTimersByTime(1000);
            });
            unmount();

            expect(write).not.toHaveBeenCalled();
        });

        it('ignores a resize to the same size, to nothing, or while collapsed', () => {
            vi.useFakeTimers();
            stored({ size: { w: 720, h: 420 } });
            const { unmount } = renderWithProviders(<DevScope />);
            const panel = screen.getByRole('region', { name: 'Dev scope panel' });
            const observer = resizes.instances.find((o) => o.observe.mock.calls[0]?.[0] === panel)!;

            act(() => observer.resize(720, 420));
            act(() => {
                vi.advanceTimersByTime(250);
            });
            act(() => observer.resize(0, 0));
            act(() => {
                vi.advanceTimersByTime(250);
            });
            unmount();
            expect(loadScopeState().current.size).toEqual({ w: 720, h: 420 });

            stored({ collapsed: true });
            const second = renderWithProviders(<DevScope />);
            const collapsedPanel = screen.getByRole('region', { name: 'Dev scope panel' });
            const collapsedObserver = resizes.instances.find((o) => o.observe.mock.calls[0]?.[0] === collapsedPanel)!;
            act(() => collapsedObserver.resize(800, 300));
            act(() => {
                vi.advanceTimersByTime(250);
            });
            second.unmount();
            expect(loadScopeState().current.size).toEqual({ w: 720, h: 420 });
        });

        it('stops a pending resize write when the panel closes', () => {
            vi.useFakeTimers();
            stored();
            const { unmount } = renderWithProviders(<DevScope />);
            const panel = screen.getByRole('region', { name: 'Dev scope panel' });
            const observer = resizes.instances.find((o) => o.observe.mock.calls[0]?.[0] === panel)!;

            act(() => observer.resize(900, 500));
            fireEvent.click(screen.getByRole('button', { name: 'Close' }));
            act(() => {
                vi.advanceTimersByTime(500);
            });
            unmount();

            expect(loadScopeState().current.size).toEqual({ w: 720, h: 420 });
        });
    });

    describe('persistence and presets', () => {
        it('restores the layout after a remount', async () => {
            const { user, unmount } = renderWithProviders(<DevScope />);
            await user.click(screen.getByRole('button', { name: 'Dev scope' }));
            await user.click(checkbox('Beat', findStaticSignal(PHASE)!.label));
            unmount();

            renderWithProviders(<DevScope />);

            expect(screen.getByRole('button', { name: 'Dev scope' })).toHaveAttribute('aria-expanded', 'true');
            expect(
                screen.getByRole('button', { name: `Remove ${findStaticSignal(PHASE)!.label}` }),
            ).toBeInTheDocument();
        });

        it('renders closed before the saved layout loads, like the dev server does without storage', () => {
            stored();

            // The server has no localStorage, so the first render must match its HTML whatever is saved, or React
            // reports a hydration error on every reload with the scope open.
            const html = renderToString(
                <AudioProvider engine={asEngine(new FakeAudioEngine())}>
                    <DevScope />
                </AudioProvider>,
            );

            expect(html).toContain('aria-expanded="false"');
            expect(html).not.toContain('Dev scope panel');
        });

        it('opens from the saved layout right after mount and never overwrites it with the defaults', () => {
            stored({ windowSec: 9 });

            const { unmount } = renderWithProviders(<DevScope />);
            expect(screen.getByRole('button', { name: 'Dev scope' })).toHaveAttribute('aria-expanded', 'true');
            unmount();

            expect(loadScopeState().current).toMatchObject({ open: true, windowSec: 9 });
        });

        it('saves after a pause without waiting for unmount', () => {
            vi.useFakeTimers();
            renderWithProviders(<DevScope />);

            fireEvent.click(screen.getByRole('button', { name: 'Dev scope' }));
            expect(loadScopeState().current.open).toBe(false);
            act(() => {
                vi.advanceTimersByTime(300);
            });

            expect(loadScopeState().current.open).toBe(true);
        });

        it('saves, loads, renames and deletes presets', async () => {
            stored({ lanes: [{ ids: [KICK] }] });
            const { user } = renderWithProviders(<DevScope />);
            const name = screen.getByLabelText('Preset name');
            const select = screen.getByRole('combobox', { name: 'Presets' });
            expect(screen.getByRole('button', { name: 'Load' })).toBeDisabled();

            await user.type(name, 'mine');
            await user.click(screen.getByRole('button', { name: 'Save preset' }));
            expect(within(select).getByRole('option', { name: 'mine' })).toBeInTheDocument();

            await user.click(screen.getByRole('button', { name: 'Remove kick' }));
            expect(screen.queryByRole('button', { name: 'Remove kick' })).toBeNull();
            await user.click(screen.getByRole('button', { name: 'Load' }));
            expect(screen.getByRole('button', { name: 'Remove kick' })).toBeInTheDocument();

            await user.clear(name);
            await user.type(name, 'renamed');
            await user.click(screen.getByRole('button', { name: 'Rename' }));
            expect(within(select).queryByRole('option', { name: 'mine' })).toBeNull();
            expect(within(select).getByRole('option', { name: 'renamed' })).toBeInTheDocument();

            await user.click(screen.getByRole('button', { name: 'Save preset' }));
            await user.type(name, '2');
            await user.click(screen.getByRole('button', { name: 'Save preset' }));
            await user.selectOptions(select, 'renamed2');
            await user.click(screen.getByRole('button', { name: 'Delete' }));
            expect(within(select).queryByRole('option', { name: 'renamed2' })).toBeNull();
            expect(within(select).getByRole('option', { name: 'renamed' })).toBeInTheDocument();
        });

        it('resets the lanes and the window', async () => {
            stored({ lanes: [{ ids: [KICK] }], windowSec: 9 });
            const { user } = renderWithProviders(<DevScope />);

            await user.click(screen.getByRole('button', { name: 'Reset layout' }));

            expect(screen.queryByRole('button', { name: 'Remove kick' })).toBeNull();
            expect(screen.getByLabelText(/Window \(s\)/)).toHaveValue('4');
        });
    });

    describe('frame loop', () => {
        it('builds the sampler from the shared readers and enables the lanes', () => {
            stored({ lanes: [{ ids: [KICK, BASS] }] });
            renderWithProviders(<DevScope />);

            const [sampler] = liveSamplers();
            const deps = sampler.deps as { resolve: (id: string) => unknown; telemetry: unknown };
            expect(sampler.enabled.at(-1)).toEqual([KICK, BASS]);
            expect(deps.resolve(KICK)).toBe(findStaticSignal(KICK));
            expect(deps.resolve('probe.nothing.here')).toBeUndefined();
        });

        it('ticks the sampler and calls every lane draw each frame', () => {
            stored({ lanes: [{ ids: [KICK] }, { ids: [BASS] }] });
            renderWithProviders(<DevScope />);
            const [sampler] = liveSamplers();

            runFrame();
            runFrame();

            expect(sampler.tick).toHaveBeenCalledTimes(2);
            // Each lane's draw asks for its signal's ring and the beat marks.
            expect(sampler.view).toHaveBeenCalledWith(KICK);
            expect(sampler.view).toHaveBeenCalledWith(BASS);
            expect(sampler.beatMarks).toHaveBeenCalled();
            expect(rafCallbacks.size).toBe(1);
        });

        it('skips all work while the document is hidden', () => {
            stored({ lanes: [{ ids: [KICK] }] });
            renderWithProviders(<DevScope />);
            const [sampler] = liveSamplers();
            const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);

            runFrame();
            expect(sampler.tick).not.toHaveBeenCalled();
            expect(sampler.view).not.toHaveBeenCalled();
            expect(rafCallbacks.size).toBe(1);

            hidden.mockReturnValue(false);
            runFrame();
            expect(sampler.tick).toHaveBeenCalledTimes(1);
        });

        // One frame reads the clock three times (start, after the tick, end), so the cost is the third minus the first.
        // The clock is stubbed only around the frame, so React's own timing reads stay real.
        const runCostedFrame = (cost: number) => {
            const clock = vi.spyOn(performance, 'now');
            clock
                .mockReturnValueOnce(1000)
                .mockReturnValueOnce(1000)
                .mockReturnValueOnce(1000 + cost);
            runFrame();
            clock.mockRestore();
        };

        it('reports the exact median frame cost for an odd and an even number of frames', () => {
            stored({ lanes: [{ ids: [KICK] }] });
            const { unmount } = renderWithProviders(<DevScope />);
            expect(window.__devScopeCost?.()).toBe(0);

            runCostedFrame(8);
            expect(window.__devScopeCost?.()).toBe(8);
            runCostedFrame(2);
            expect(window.__devScopeCost?.()).toBe(5);
            runCostedFrame(4);
            expect(window.__devScopeCost?.()).toBe(4);
            runCostedFrame(16);
            expect(window.__devScopeCost?.()).toBe(6);

            unmount();
            expect(window.__devScopeCost).toBeUndefined();
        });

        it('keeps only the last 600 frame costs', () => {
            stored({ lanes: [{ ids: [KICK] }] });
            renderWithProviders(<DevScope />);

            // 300 frames of 100 ms then 600 of 1 ms: only the last 600 count, so the median is 1, not a blend.
            for (let i = 0; i < 300; i++) runCostedFrame(100);
            for (let i = 0; i < 600; i++) runCostedFrame(1);

            expect(window.__devScopeCost?.()).toBe(1);
        });

        it('starts nothing while the panel is closed', () => {
            renderWithProviders(<DevScope />);

            expect(samplers.instances).toHaveLength(0);
            expect(rafCallbacks.size).toBe(0);
        });

        it('leaves no sampler and no frame request behind after a StrictMode double mount and unmount', () => {
            stored({ lanes: [{ ids: [KICK] }] });
            const { unmount } = renderWithProviders(
                <StrictMode>
                    <DevScope />
                </StrictMode>,
            );

            // Every sampler made, however many mounts that took, is disposed except the one still running.
            expect(liveSamplers()).toHaveLength(1);
            expect(rafCallbacks.size).toBe(1);

            unmount();

            expect(liveSamplers()).toHaveLength(0);
            expect(rafCallbacks.size).toBe(0);
        });
    });
});
