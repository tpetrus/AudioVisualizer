import {
    SCOPE_MAX_LANES,
    SCOPE_MAX_PRESETS,
    SCOPE_PRESET_NAME_MAX,
    SCOPE_SIZE_DEFAULT,
    SCOPE_SIZE_MAX,
    SCOPE_SIZE_MIN,
    SCOPE_STORAGE_KEY,
    SCOPE_WINDOW_DEFAULT_SECONDS,
    SCOPE_WINDOW_MAX_SECONDS,
    SCOPE_WINDOW_MIN_SECONDS,
    defaultScopeLayout,
    isWellFormedSignalId,
    type ScopeLane,
    type ScopeLayout,
    type ScopeStoreState,
} from './scopeTypes';

// DEV only. Layout storage for the dev scope: pure validation and preset helpers, plus a guarded localStorage pair.
// Stored data is untrusted (hand-edited, an older build, another tab), so everything read goes through the validators.

export type ScopeStorage = Pick<Storage, 'getItem' | 'setItem'>;

// Private mode or a disabled-storage policy can make even touching window.localStorage throw.
export function getScopeStorage(): ScopeStorage | undefined {
    try {
        return typeof window === 'undefined' ? undefined : window.localStorage;
    } catch {
        return undefined;
    }
}

const MAX_IDS_PER_LANE = 2;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
    return Math.min(max, Math.max(min, value));
}

function bool(value: unknown): boolean {
    return value === true;
}

// Malformed ids are dropped, but a well-formed id nothing resolves (a probe of a visualizer that is not open, a signal
// from a newer build) is kept so the lane survives and the UI can show it as unavailable.
function validateLanes(raw: unknown): ScopeLane[] {
    const lanes: ScopeLane[] = [];
    if (!Array.isArray(raw)) return lanes;
    // An id lives in at most one lane, so the first lane to name it wins.
    const seen = new Set<string>();
    for (const lane of raw) {
        if (lanes.length >= SCOPE_MAX_LANES) break;
        if (!isRecord(lane) || !Array.isArray(lane.ids)) continue;
        const ids: string[] = [];
        for (const id of lane.ids) {
            if (ids.length >= MAX_IDS_PER_LANE) break;
            if (!isWellFormedSignalId(id) || seen.has(id)) continue;
            seen.add(id);
            ids.push(id);
        }
        if (ids.length > 0) lanes.push({ ids });
    }
    return lanes;
}

export function validateLayout(raw: unknown): ScopeLayout {
    const source = isRecord(raw) ? raw : {};
    const size = isRecord(source.size) ? source.size : {};
    return {
        lanes: validateLanes(source.lanes),
        windowSec: clampNumber(
            source.windowSec,
            SCOPE_WINDOW_MIN_SECONDS,
            SCOPE_WINDOW_MAX_SECONDS,
            SCOPE_WINDOW_DEFAULT_SECONDS,
        ),
        size: {
            w: Math.round(clampNumber(size.w, SCOPE_SIZE_MIN.w, SCOPE_SIZE_MAX.w, SCOPE_SIZE_DEFAULT.w)),
            h: Math.round(clampNumber(size.h, SCOPE_SIZE_MIN.h, SCOPE_SIZE_MAX.h, SCOPE_SIZE_DEFAULT.h)),
        },
        collapsed: bool(source.collapsed),
        open: bool(source.open),
    };
}

// Presets live in a prototype-less object so a preset named `__proto__` or `constructor` is plain data, never a
// prototype write or a collision with an inherited property.
function emptyPresets(): Record<string, ScopeLayout> {
    return Object.create(null) as Record<string, ScopeLayout>;
}

function validPresetName(name: unknown): name is string {
    return typeof name === 'string' && name.length > 0 && name.length <= SCOPE_PRESET_NAME_MAX;
}

export function validateState(raw: unknown): ScopeStoreState {
    if (!isRecord(raw) || raw.v !== 1) return { v: 1, current: defaultScopeLayout(), presets: emptyPresets() };
    const presets = emptyPresets();
    if (isRecord(raw.presets)) {
        let count = 0;
        for (const [key, value] of Object.entries(raw.presets)) {
            if (count >= SCOPE_MAX_PRESETS) break;
            const name = key.trim();
            if (!validPresetName(name) || name in presets) continue;
            presets[name] = validateLayout(value);
            count++;
        }
    }
    return { v: 1, current: validateLayout(raw.current), presets };
}

export function loadScopeState(storage: ScopeStorage | undefined = getScopeStorage()): ScopeStoreState {
    try {
        const text = storage?.getItem(SCOPE_STORAGE_KEY);
        if (text) return validateState(JSON.parse(text));
    } catch {
        // Unreadable storage or corrupt JSON: start from the defaults.
    }
    return validateState(undefined);
}

export function saveScopeState(state: ScopeStoreState, storage: ScopeStorage | undefined = getScopeStorage()): void {
    try {
        storage?.setItem(SCOPE_STORAGE_KEY, JSON.stringify(validateState(state)));
    } catch {
        // Quota exceeded or storage blocked: the layout just does not persist; the scope keeps working.
    }
}

// ---- Presets: pure, each returns a new state and never mutates its input ----

function copyPresets(presets: Record<string, ScopeLayout>): Record<string, ScopeLayout> {
    const copy = emptyPresets();
    for (const [name, layout] of Object.entries(presets)) copy[name] = layout;
    return copy;
}

export function savePreset(state: ScopeStoreState, name: string, layout: ScopeLayout): ScopeStoreState {
    const key = typeof name === 'string' ? name.trim() : '';
    if (!validPresetName(key)) return state;
    // Overwriting an existing name is always allowed; only a new name can hit the cap.
    if (!(key in state.presets) && Object.keys(state.presets).length >= SCOPE_MAX_PRESETS) return state;
    const presets = copyPresets(state.presets);
    presets[key] = validateLayout(layout);
    return { ...state, presets };
}

export function deletePreset(state: ScopeStoreState, name: string): ScopeStoreState {
    if (!(name in state.presets)) return state;
    const presets = copyPresets(state.presets);
    delete presets[name];
    return { ...state, presets };
}

export function renamePreset(state: ScopeStoreState, from: string, to: string): ScopeStoreState {
    const key = typeof to === 'string' ? to.trim() : '';
    if (!(from in state.presets) || !validPresetName(key)) return state;
    const presets = copyPresets(state.presets);
    const layout = presets[from];
    delete presets[from];
    // The target is overwritten if it exists.
    presets[key] = layout;
    return { ...state, presets };
}

// A preset supplies what to show (lanes, window). The panel's own position in the page (open, collapsed, size) belongs
// to how the person is using the panel right now, so loading a preset leaves it alone.
function withLanes(current: ScopeLayout, lanes: ScopeLane[], windowSec: number): ScopeLayout {
    return validateLayout({ ...current, lanes, windowSec });
}

export function loadPreset(state: ScopeStoreState, name: string): ScopeStoreState {
    const preset = state.presets[name];
    if (!(name in state.presets) || !preset) return state;
    return { ...state, current: withLanes(state.current, preset.lanes, preset.windowSec) };
}

export function resetLayout(state: ScopeStoreState): ScopeStoreState {
    const base = defaultScopeLayout();
    return { ...state, current: withLanes(state.current, base.lanes, base.windowSec) };
}
