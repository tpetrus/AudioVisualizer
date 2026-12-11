import { describe, expect, it } from 'vitest';
import {
    deletePreset,
    getScopeStorage,
    loadPreset,
    loadScopeState,
    renamePreset,
    resetLayout,
    saveScopeState,
    savePreset,
    validateLayout,
    validateState,
    type ScopeStorage,
} from './scopeStore';
import {
    SCOPE_MAX_LANES,
    SCOPE_MAX_PRESETS,
    SCOPE_PRESET_NAME_MAX,
    SCOPE_SIZE_DEFAULT,
    SCOPE_STORAGE_KEY,
    SCOPE_WINDOW_DEFAULT_SECONDS,
    defaultScopeLayout,
    type ScopeLayout,
    type ScopeStoreState,
} from './scopeTypes';

function fakeStorage(initial?: string): ScopeStorage & { value: string | null } {
    const s = {
        value: initial ?? null,
        getItem: (key: string) => (key === SCOPE_STORAGE_KEY ? s.value : null),
        setItem: (key: string, v: string) => {
            if (key === SCOPE_STORAGE_KEY) s.value = v;
        },
    };
    return s;
}

const throwing: ScopeStorage = {
    getItem: () => {
        throw new Error('blocked');
    },
    setItem: () => {
        throw new Error('quota');
    },
};

function layout(ids: string[][], extra: Partial<ScopeLayout> = {}): ScopeLayout {
    return { ...defaultScopeLayout(), lanes: ids.map((i) => ({ ids: i })), ...extra };
}

function emptyState(): ScopeStoreState {
    return validateState(undefined);
}

describe('validateLayout', () => {
    it('returns defaults for non-objects', () => {
        for (const raw of [undefined, null, 5, 'x', []]) expect(validateLayout(raw)).toEqual(defaultScopeLayout());
    });

    it('drops malformed ids but keeps well-formed unknown ones', () => {
        const out = validateLayout({
            lanes: [{ ids: ['hub.bands.kick', 'nope', 7, 'hub..x'] }],
        });
        expect(out.lanes).toEqual([{ ids: ['hub.bands.kick'] }]);
        const kept = validateLayout({ lanes: [{ ids: ['probe.cubes.notYet'] }] });
        expect(kept.lanes).toEqual([{ ids: ['probe.cubes.notYet'] }]);
    });

    it('ignores bad lanes and a non-array lanes', () => {
        expect(validateLayout({ lanes: 'x' }).lanes).toEqual([]);
        const out = validateLayout({
            lanes: [null, 3, { ids: 'hub.a' }, { ids: [] }, { nope: 1 }, { ids: ['hub.a'] }],
        });
        expect(out.lanes).toEqual([{ ids: ['hub.a'] }]);
    });

    it('dedupes within and across lanes, first wins', () => {
        const out = validateLayout({
            lanes: [{ ids: ['hub.a', 'hub.a', 'hub.b'] }, { ids: ['hub.b', 'hub.c'] }, { ids: ['hub.a'] }],
        });
        expect(out.lanes).toEqual([{ ids: ['hub.a', 'hub.b'] }, { ids: ['hub.c'] }]);
    });

    it('keeps at most two ids per lane', () => {
        const out = validateLayout({ lanes: [{ ids: ['hub.a', 'hub.b', 'hub.c'] }] });
        expect(out.lanes[0]!.ids).toEqual(['hub.a', 'hub.b']);
    });

    it('caps the lane count', () => {
        const lanes = Array.from({ length: SCOPE_MAX_LANES + 5 }, (_, i) => ({ ids: [`hub.s${i}`] }));
        expect(validateLayout({ lanes }).lanes).toHaveLength(SCOPE_MAX_LANES);
    });

    it('clamps and defaults the window', () => {
        expect(validateLayout({ windowSec: 0 }).windowSec).toBe(1);
        expect(validateLayout({ windowSec: 99 }).windowSec).toBe(15);
        expect(validateLayout({ windowSec: 7.5 }).windowSec).toBe(7.5);
        for (const bad of [NaN, Infinity, -Infinity, '5', null]) {
            expect(validateLayout({ windowSec: bad }).windowSec).toBe(SCOPE_WINDOW_DEFAULT_SECONDS);
        }
    });

    it('clamps, rounds and defaults the size', () => {
        expect(validateLayout({ size: { w: 1, h: 1 } }).size).toEqual({ w: 320, h: 200 });
        expect(validateLayout({ size: { w: 99999, h: 99999 } }).size).toEqual({ w: 4000, h: 4000 });
        expect(validateLayout({ size: { w: 500.6, h: 300.4 } }).size).toEqual({ w: 501, h: 300 });
        expect(validateLayout({ size: { w: NaN, h: '9' } }).size).toEqual(SCOPE_SIZE_DEFAULT);
        expect(validateLayout({ size: { w: Infinity } }).size.w).toBe(SCOPE_SIZE_DEFAULT.w);
        expect(validateLayout({ size: 'big' }).size).toEqual(SCOPE_SIZE_DEFAULT);
    });

    it('accepts only true booleans and returns fresh objects', () => {
        expect(validateLayout({ collapsed: true, open: true })).toMatchObject({ collapsed: true, open: true });
        expect(validateLayout({ collapsed: 1, open: 'yes' })).toMatchObject({ collapsed: false, open: false });
        const input = { lanes: [{ ids: ['hub.a'] }], size: { w: 400, h: 300 } };
        const out = validateLayout(input);
        expect(out.lanes[0]).not.toBe(input.lanes[0]);
        expect(out.size).not.toBe(input.size);
    });
});

describe('validateState', () => {
    it('returns defaults unless v is 1', () => {
        for (const raw of [undefined, null, 'x', {}, { v: 2, current: layout([['hub.a']]) }]) {
            expect(validateState(raw)).toEqual({ v: 1, current: defaultScopeLayout(), presets: {} });
        }
    });

    it('validates presets: names trimmed, empty and long dropped, capped', () => {
        const presets: Record<string, unknown> = {
            '  ok  ': { lanes: [{ ids: ['hub.a'] }] },
            '   ': {},
            ['x'.repeat(SCOPE_PRESET_NAME_MAX + 1)]: {},
            ['y'.repeat(SCOPE_PRESET_NAME_MAX)]: { windowSec: 99 },
            ok: {},
        };
        const out = validateState({ v: 1, presets });
        expect(Object.keys(out.presets)).toEqual(['ok', 'y'.repeat(SCOPE_PRESET_NAME_MAX)]);
        expect(out.presets.ok!.lanes).toEqual([{ ids: ['hub.a'] }]);
        expect(out.presets['y'.repeat(SCOPE_PRESET_NAME_MAX)]!.windowSec).toBe(15);

        const many: Record<string, unknown> = {};
        for (let i = 0; i < SCOPE_MAX_PRESETS + 5; i++) many[`p${i}`] = {};
        expect(Object.keys(validateState({ v: 1, presets: many }).presets)).toHaveLength(SCOPE_MAX_PRESETS);
        expect(validateState({ v: 1, presets: [1] }).presets).toEqual({});
    });

    it('does not let a __proto__ preset pollute', () => {
        const raw = JSON.parse('{"v":1,"presets":{"__proto__":{"lanes":[{"ids":["hub.a"]}]}}}');
        const out = validateState(raw);
        expect(Object.getPrototypeOf(out.presets)).toBeNull();
        expect(Object.keys(out.presets)).toEqual(['__proto__']);
        expect(({} as Record<string, unknown>).lanes).toBeUndefined();
        expect(Object.getPrototypeOf({})).toBe(Object.prototype);
        const saved = savePreset(emptyState(), '__proto__', layout([['hub.b']]));
        expect(Object.keys(saved.presets)).toEqual(['__proto__']);
        expect(({} as Record<string, unknown>).lanes).toBeUndefined();
    });
});

describe('load and save', () => {
    it('round trips', () => {
        const storage = fakeStorage();
        let state = emptyState();
        state = { ...state, current: layout([['hub.a', 'probe.cubes.notYet']], { windowSec: 6, open: true }) };
        state = savePreset(state, 'mine', layout([['hub.b']]));
        saveScopeState(state, storage);
        expect(loadScopeState(storage)).toEqual(state);
    });

    it('falls back to defaults for missing, corrupt, wrong-version or throwing storage', () => {
        const defaults = { v: 1, current: defaultScopeLayout(), presets: {} };
        expect(loadScopeState(undefined)).toEqual(defaults);
        expect(loadScopeState(fakeStorage())).toEqual(defaults);
        expect(loadScopeState(fakeStorage('{not json'))).toEqual(defaults);
        expect(loadScopeState(fakeStorage('{"v":2}'))).toEqual(defaults);
        expect(loadScopeState(throwing)).toEqual(defaults);
    });

    it('swallows a throwing setItem and tolerates no storage', () => {
        expect(() => saveScopeState(emptyState(), throwing)).not.toThrow();
        expect(() => saveScopeState(emptyState(), undefined)).not.toThrow();
    });

    it('saves the validated state', () => {
        const storage = fakeStorage();
        const bad = { ...emptyState(), current: { ...defaultScopeLayout(), windowSec: 500 } };
        saveScopeState(bad, storage);
        expect(JSON.parse(storage.value!).current.windowSec).toBe(15);
    });

    it('getScopeStorage is undefined without a window', () => {
        expect(getScopeStorage()).toBeUndefined();
    });

    it('getScopeStorage returns localStorage, or undefined when access throws', () => {
        const fake = fakeStorage();
        const g = globalThis as unknown as { window?: unknown };
        try {
            g.window = { localStorage: fake };
            expect(getScopeStorage()).toBe(fake);
            g.window = {
                get localStorage(): never {
                    throw new Error('denied');
                },
            };
            expect(getScopeStorage()).toBeUndefined();
        } finally {
            delete g.window;
        }
    });
});

describe('presets', () => {
    const a = layout([['hub.a']], { windowSec: 3 });
    const b = layout([['hub.b']], { windowSec: 9 });

    it('saves, trims and overwrites without mutating', () => {
        const s0 = emptyState();
        const s1 = savePreset(s0, '  one ', a);
        expect(Object.keys(s0.presets)).toEqual([]);
        expect(Object.keys(s1.presets)).toEqual(['one']);
        const s2 = savePreset(s1, 'one', b);
        expect(s2.presets.one!.windowSec).toBe(9);
        expect(s1.presets.one!.windowSec).toBe(3);
    });

    it('returns the same state for invalid names', () => {
        const s = emptyState();
        expect(savePreset(s, '   ', a)).toBe(s);
        expect(savePreset(s, 'x'.repeat(SCOPE_PRESET_NAME_MAX + 1), a)).toBe(s);
        expect(savePreset(s, 5 as unknown as string, a)).toBe(s);
    });

    it('refuses a new name beyond the cap but allows overwrite', () => {
        let s = emptyState();
        for (let i = 0; i < SCOPE_MAX_PRESETS; i++) s = savePreset(s, `p${i}`, a);
        expect(savePreset(s, 'extra', a)).toBe(s);
        expect(savePreset(s, 'p0', b).presets.p0!.windowSec).toBe(9);
    });

    it('deletes', () => {
        const s = savePreset(emptyState(), 'one', a);
        const d = deletePreset(s, 'one');
        expect(Object.keys(d.presets)).toEqual([]);
        expect(Object.keys(s.presets)).toEqual(['one']);
        expect(deletePreset(s, 'nope')).toBe(s);
    });

    it('renames, overwriting the target', () => {
        let s = savePreset(savePreset(emptyState(), 'one', a), 'two', b);
        const r = renamePreset(s, 'one', ' two ');
        expect(Object.keys(r.presets)).toEqual(['two']);
        expect(r.presets.two!.windowSec).toBe(3);
        expect(Object.keys(s.presets).sort()).toEqual(['one', 'two']);
        expect(renamePreset(s, 'missing', 'x')).toBe(s);
        expect(renamePreset(s, 'one', ' ')).toBe(s);
        expect(renamePreset(s, 'one', 7 as unknown as string)).toBe(s);
        s = renamePreset(s, 'one', 'uno');
        expect(Object.keys(s.presets).sort()).toEqual(['two', 'uno']);
    });

    it('loads lanes and window but keeps open, collapsed and size', () => {
        const s0 = savePreset(
            emptyState(),
            'p',
            layout([['hub.a']], { windowSec: 8, open: false, size: { w: 1000, h: 900 } }),
        );
        const s1: ScopeStoreState = {
            ...s0,
            current: layout([['hub.z']], { open: true, collapsed: true, size: { w: 400, h: 300 } }),
        };
        const loaded = loadPreset(s1, 'p');
        expect(loaded.current).toEqual({
            lanes: [{ ids: ['hub.a'] }],
            windowSec: 8,
            size: { w: 400, h: 300 },
            collapsed: true,
            open: true,
        });
        expect(loaded.current.lanes[0]).not.toBe(s1.presets.p!.lanes[0]);
        expect(s1.current.lanes[0]!.ids).toEqual(['hub.z']);
        expect(loadPreset(s1, 'nope')).toBe(s1);
    });

    it('resets lanes and window but keeps open, collapsed and size', () => {
        const s: ScopeStoreState = {
            ...emptyState(),
            current: layout([['hub.z']], { windowSec: 9, open: true, collapsed: true, size: { w: 400, h: 300 } }),
        };
        const r = resetLayout(s);
        expect(r.current).toEqual({
            lanes: [],
            windowSec: SCOPE_WINDOW_DEFAULT_SECONDS,
            size: { w: 400, h: 300 },
            collapsed: true,
            open: true,
        });
        expect(s.current.lanes).toHaveLength(1);
    });
});
