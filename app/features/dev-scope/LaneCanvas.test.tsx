// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeResizeObserver, type InstalledResizeObservers } from '~/test/fakeResizeObserver';
import { LaneCanvas } from './LaneCanvas';
import type { RingView, SignalDef } from './scopeTypes';

function def(id: string, label: string, clock: SignalDef['clock'] = 'render'): SignalDef {
    return { id, group: 'Bands', label, kind: 'level', range: [0, 1], source: 'hub', clock, read: () => 0 };
}

function view(): RingView {
    return { data: Float32Array.of(0.5, 0.5), times: Float64Array.of(9, 10), head: 0, length: 2 };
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

describe('LaneCanvas', () => {
    let resizes: InstalledResizeObservers;
    let context: ReturnType<typeof fakeContext> | null;

    beforeEach(() => {
        resizes = installFakeResizeObserver();
        context = fakeContext();
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context as never);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    function setup(overrides: Partial<Parameters<typeof LaneCanvas>[0]> = {}) {
        const unregister = vi.fn();
        const register = vi.fn((_draw: (nowSec: number, windowSec: number) => void) => unregister);
        const getView = vi.fn((_id: string): RingView | undefined => view());
        const getMarks = vi.fn(() => view());
        const props = {
            ids: ['hub.bands.kick'],
            defs: [def('hub.bands.kick', 'kick')],
            getView,
            getMarks,
            register,
            ...overrides,
        };
        const result = render(<LaneCanvas {...props} />);
        return { ...result, register, unregister, getView, getMarks };
    }

    it('shows the group and label with a clock badge explaining the clock', () => {
        setup({
            ids: ['hub.a', 'hub.b', 'probe.c'],
            defs: [def('hub.a', 'a', 'render'), def('hub.b', 'b', 'raw'), def('probe.c', 'c', 'probe')],
        });

        expect(screen.getByText('Bands · a')).toBeTruthy();
        for (const clock of ['render', 'raw', 'probe']) {
            expect(screen.getByText(clock).getAttribute('title')).toMatch(/clock/i);
        }
        expect(screen.queryByText('unavailable')).toBeNull();
    });

    it('shows the raw id, an unavailable note and a dimmed lane for an unresolved signal', () => {
        setup({ ids: ['probe.gone.x'], defs: [undefined] });

        const label = screen.getByText('probe.gone.x');
        expect(screen.getByText('unavailable')).toBeTruthy();
        expect((label.parentElement as HTMLElement).style.opacity).toBe('0.4');
    });

    it('renders the actions after the labels', () => {
        setup({ actions: <span>lane actions</span> });
        expect(screen.getByText('lane actions')).toBeTruthy();
    });

    it('registers a draw function and unregisters it and the observer on unmount', () => {
        const { register, unregister, unmount } = setup();

        expect(register).toHaveBeenCalledTimes(1);
        expect(unregister).not.toHaveBeenCalled();

        unmount();

        expect(unregister).toHaveBeenCalledTimes(1);
        expect(resizes.last.disconnect).toHaveBeenCalled();
    });

    it('draws the lane through the context from the rings each call', () => {
        const { register, getView, getMarks } = setup();
        const draw = register.mock.calls[0][0];

        draw(10, 4);

        expect(getView).toHaveBeenCalledWith('hub.bands.kick');
        expect(getMarks).toHaveBeenCalled();
        expect(context?.clearRect).toHaveBeenCalled();
        expect(context?.stroke).toHaveBeenCalled();
        expect(context?.moveTo).toHaveBeenCalled();
    });

    it('draws nothing for an unresolved ring but still clears', () => {
        const { register } = setup({ getView: () => undefined });
        register.mock.calls[0][0](10, 4);

        expect(context?.clearRect).toHaveBeenCalled();
        expect(context?.stroke).not.toHaveBeenCalled();
    });

    it('sizes the backing store to the css size times the pixel ratio when it changes', () => {
        vi.stubGlobal('devicePixelRatio', 2);
        const { container } = setup();
        const canvas = container.querySelector('canvas') as HTMLCanvasElement;

        resizes.resize(300, 56);
        expect([canvas.width, canvas.height]).toEqual([600, 112]);

        resizes.resize(150, 56);
        expect([canvas.width, canvas.height]).toEqual([300, 112]);

        // An empty entry or a zero size leaves the store alone.
        resizes.last.callback([], resizes.last as never);
        resizes.resize(0, 0);
        expect([canvas.width, canvas.height]).toEqual([300, 112]);
    });

    it('falls back to a pixel ratio of 1', () => {
        vi.stubGlobal('devicePixelRatio', 0);
        const { container } = setup();
        resizes.resize(200, 40);
        const canvas = container.querySelector('canvas') as HTMLCanvasElement;
        expect([canvas.width, canvas.height]).toEqual([200, 40]);
    });

    it('does nothing without a 2d context', () => {
        context = null;
        const { register } = setup();
        expect(register).not.toHaveBeenCalled();
    });

    it('uses the given canvas height and the latest props in later draws', () => {
        const { container, register, rerender, getMarks } = setup({ height: 80 });
        expect((container.querySelector('canvas') as HTMLCanvasElement).style.height).toBe('80px');

        const other = vi.fn((_id: string): RingView | undefined => view());
        rerender(
            <LaneCanvas
                ids={['hub.b']}
                defs={[def('hub.b', 'b')]}
                getView={other}
                getMarks={getMarks}
                register={register}
                height={80}
            />,
        );
        register.mock.calls[0][0](10, 4);

        expect(other).toHaveBeenCalledWith('hub.b');
    });
});
