import { useState, type CSSProperties, type Dispatch, type SetStateAction } from 'react';
import { deletePreset, loadPreset, renamePreset, resetLayout, savePreset } from './scopeStore';
import {
    SCOPE_PRESET_NAME_MAX,
    SCOPE_WINDOW_MAX_SECONDS,
    SCOPE_WINDOW_MIN_SECONDS,
    type ScopeStoreState,
} from './scopeTypes';
import { BUTTON_STYLE, INPUT_STYLE } from './scopeStyles';

// DEV only: the scope panel's header, with the window slider, the preset controls and the layout buttons.

const HEADER_STYLE: CSSProperties = {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    padding: '6px 8px',
    borderBottom: '1px solid #444',
};
const WINDOW_STEP_SECONDS = 0.5;

interface DevScopeHeaderProps {
    store: ScopeStoreState;
    setStore: Dispatch<SetStateAction<ScopeStoreState>>;
}

export function DevScopeHeader({ store, setStore }: DevScopeHeaderProps) {
    const layout = store.current;
    const [presetName, setPresetName] = useState('');
    const [chosenPreset, setChosenPreset] = useState('');
    const presetNames = Object.keys(store.presets);
    // The select shows the first preset until one is chosen, and again if the chosen one is deleted.
    const activePreset = presetNames.includes(chosenPreset) ? chosenPreset : (presetNames[0] ?? '');
    const update = (change: Partial<typeof layout>) =>
        setStore((s) => ({ ...s, current: { ...s.current, ...change } }));

    return (
        <div style={HEADER_STYLE}>
            <strong>Dev scope</strong>
            <label>
                Window (s){' '}
                <input
                    type="range"
                    min={SCOPE_WINDOW_MIN_SECONDS}
                    max={SCOPE_WINDOW_MAX_SECONDS}
                    step={WINDOW_STEP_SECONDS}
                    value={layout.windowSec}
                    onChange={(event) => update({ windowSec: Number(event.target.value) })}
                />{' '}
                {layout.windowSec}
            </label>
            <label>
                Preset name{' '}
                <input
                    type="text"
                    style={INPUT_STYLE}
                    maxLength={SCOPE_PRESET_NAME_MAX}
                    value={presetName}
                    onChange={(event) => setPresetName(event.target.value)}
                />
            </label>
            <button
                type="button"
                style={BUTTON_STYLE}
                onClick={() => setStore((s) => savePreset(s, presetName, s.current))}
            >
                Save preset
            </button>
            <label>
                Presets{' '}
                <select
                    style={INPUT_STYLE}
                    value={activePreset}
                    onChange={(event) => setChosenPreset(event.target.value)}
                >
                    {presetNames.length === 0 && <option value="">No presets</option>}
                    {presetNames.map((name) => (
                        <option key={name} value={name}>
                            {name}
                        </option>
                    ))}
                </select>
            </label>
            <button
                type="button"
                style={BUTTON_STYLE}
                disabled={!activePreset}
                onClick={() => setStore((s) => loadPreset(s, activePreset))}
            >
                Load
            </button>
            <button
                type="button"
                style={BUTTON_STYLE}
                disabled={!activePreset}
                onClick={() => {
                    setStore((s) => renamePreset(s, activePreset, presetName));
                    setChosenPreset(presetName.trim());
                }}
            >
                Rename
            </button>
            <button
                type="button"
                style={BUTTON_STYLE}
                disabled={!activePreset}
                onClick={() => setStore((s) => deletePreset(s, activePreset))}
            >
                Delete
            </button>
            <button type="button" style={BUTTON_STYLE} onClick={() => setStore((s) => resetLayout(s))}>
                Reset layout
            </button>
            <button type="button" style={BUTTON_STYLE} onClick={() => update({ collapsed: !layout.collapsed })}>
                {layout.collapsed ? 'Expand' : 'Collapse'}
            </button>
            <button type="button" style={BUTTON_STYLE} onClick={() => update({ open: false })}>
                Close
            </button>
        </div>
    );
}
