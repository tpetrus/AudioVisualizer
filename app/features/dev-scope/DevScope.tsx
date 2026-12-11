import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
    type CSSProperties,
    type Dispatch,
    type SetStateAction,
} from 'react';
import { useAudio } from '~/features/audio/audioEngineContext';
import { useCapturing } from '~/features/audio/useAudioState';
import { attachTelemetry, getTelemetryView, subscribeTelemetryProbes } from '~/features/audio/devTelemetry';
import { audioHub } from '~/features/audio/hub/audioHub';
import { bassSource } from '~/features/audio/hub/bassSource';
import { audioHubLayers } from '~/features/audio/hub/layers/layerReader';
import { rhythmTracker } from '~/features/rhythm/rhythmTracker';
import { useLatestRef } from '~/hooks/useLatestRef';
import { LaneCanvas } from './LaneCanvas';
import { DevScopeHeader } from './DevScopeHeader';
import {
    addId,
    addIds,
    flattenIds,
    moveLane,
    pinLane,
    removeId,
    removeIds,
    removeLane,
    splitLane,
} from './scopeLaneOps';
import { ScopeSampler } from './scopeSampler';
import { loadScopeState, saveScopeState, validateState } from './scopeStore';
import {
    SIGNAL_GROUPS,
    type RingView,
    type ScopeLane,
    type ScopeLayout,
    type ScopeStoreState,
    type SignalDef,
} from './scopeTypes';
import { BUTTON_STYLE, INPUT_STYLE, NOTE_STYLE } from './scopeStyles';
import { findStaticSignal, probeSignals, SIGNAL_CATALOG, STARTER_SIGNAL_IDS } from './signalCatalog';

// DEV only (mounted through an `import.meta.env.DEV`-guarded lazy import in root.tsx): the dev scope. It always runs the
// telemetry recorder, because `npm run debug:viz` reads `window.__vizTelemetry`, and offers a toggle and a panel of
// waveform lanes that sample the audio hub in the scope's own animation-frame loop. Per-frame values live in the
// sampler's rings and the canvases, never in React state.

declare global {
    interface Window {
        // The median milliseconds of the scope's last 600 frames (tick plus draw), for the frame-cost check.
        __devScopeCost?: () => number;
    }
}

type DrawFn = (nowSec: number, windowSec: number) => void;

const COST_FRAMES = 600;
const SAVE_DEBOUNCE_MS = 300;
const RESIZE_SETTLE_MS = 250;

// The frame costs live in one preallocated ring; the median is only computed when something asks for it.
const costRing = new Float32Array(COST_FRAMES);
let costCount = 0;
let costHead = 0;

function recordCost(ms: number): void {
    costRing[costHead] = ms;
    costHead = (costHead + 1) % COST_FRAMES;
    if (costCount < COST_FRAMES) costCount++;
}

function resetCost(): void {
    costCount = 0;
    costHead = 0;
}

function medianCost(): number {
    if (costCount === 0) return 0;
    const sorted = costRing.slice(0, costCount).sort();
    const mid = costCount >> 1;
    return costCount % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Inline styles only: a new Tailwind class name would grow the production stylesheet even though this is DEV-only.
// The toggle sits at the right edge, halfway down: the back arrow is top left, a visualizer's settings and fullscreen
// buttons top right, the performance stats bottom left and the rhythm stats bottom right, so that edge is free on every
// page. The panel opens top left below the back arrow's box (12px from the top, 56px tall, plus the same 12px gap), where
// the old telemetry readout sat, so the settings stay reachable while signals are watched.
const TOGGLE_STYLE: CSSProperties = {
    position: 'fixed',
    top: '50%',
    right: 12,
    zIndex: 20,
    padding: '4px 8px',
    borderRadius: 6,
    border: '1px solid #666',
    background: 'rgba(0, 0, 0, 0.8)',
    color: '#9f9',
    font: '12px monospace',
    cursor: 'pointer',
};
const PANEL_STYLE: CSSProperties = {
    position: 'fixed',
    top: 80,
    left: 12,
    zIndex: 20,
    display: 'flex',
    flexDirection: 'column',
    boxSizing: 'border-box',
    // Room on the right for the toggle, and below for the bottom stats.
    maxWidth: 'calc(100vw - 80px)',
    maxHeight: 'calc(100vh - 92px)',
    overflow: 'hidden',
    borderRadius: 6,
    background: 'rgba(0, 0, 0, 0.88)',
    color: '#ddd',
    font: '12px monospace',
};
const BODY_STYLE: CSSProperties = { display: 'flex', flex: 1, minHeight: 0 };
const CHECKLIST_STYLE: CSSProperties = {
    width: 230,
    flexShrink: 0,
    overflowY: 'auto',
    padding: 8,
    borderRight: '1px solid #444',
};
const LANES_STYLE: CSSProperties = { flex: 1, minWidth: 0, overflowY: 'auto', padding: 8 };
const GROUP_HEADING_STYLE: CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, margin: '8px 0 2px' };
const GROUP_TITLE_STYLE: CSSProperties = { flex: 1, margin: 0, fontSize: 12, fontWeight: 'bold' };
const CHECK_LABEL_STYLE: CSSProperties = { display: 'flex', alignItems: 'center', gap: 4 };
const LANE_STYLE: CSSProperties = { marginBottom: 8 };

// The columns of the recorder's current view as one string, so the store snapshot compares by value and a probe set
// that did not change causes no re-render.
function columnsKey(): string {
    return getTelemetryView()?.columns.join('|') ?? '';
}

// The recorder is attached by this component's own effect, which runs after the panel's first render, and a visualizer
// may have registered its probes before that. Re-reading once the effects have run picks those columns up.
function subscribeColumns(listener: () => void): () => void {
    queueMicrotask(listener);
    return subscribeTelemetryProbes(listener);
}

// Whether this render is on the client after hydration: nothing to subscribe to, only a different server snapshot.
const noSubscription = () => () => {};
const isClient = () => true;
const isServer = () => false;

const STATIC_GROUPS = SIGNAL_GROUPS.map((group) => ({
    group,
    signals: SIGNAL_CATALOG.filter((def) => def.group === group),
}));

export function DevScope() {
    const engine = useAudio();
    // The dev server renders the layout without localStorage, so while React hydrates its HTML the scope must render the
    // defaults too: a saved open layout read then would not match and React would report a hydration error. The server
    // snapshot is what hydration uses; right after it, and on every render that is not a hydration, storage is read.
    const onClient = useSyncExternalStore(noSubscription, isClient, isServer);
    const saved = useMemo(() => (onClient ? loadScopeState() : validateState(undefined)), [onClient]);
    // The layout as edited in this mount; undefined until the first change, so a render's defaults never overwrite
    // what is saved.
    const [edited, setEdited] = useState<ScopeStoreState | undefined>(undefined);
    const store = edited ?? saved;
    const setStore = useCallback<Dispatch<SetStateAction<ScopeStoreState>>>(
        (action) =>
            setEdited((previous) => {
                const base = previous ?? saved;
                const next = typeof action === 'function' ? action(base) : action;
                // An unchanged result keeps the previous state, so nothing re-renders or gets saved.
                return next === base ? previous : next;
            }),
        [saved],
    );
    const editedRef = useLatestRef(edited);

    // Always on, open or closed: the recorder is what `window.__vizTelemetry` and `npm run debug:viz` read.
    useEffect(() => attachTelemetry(engine, rhythmTracker.state), [engine]);

    // The layout is saved shortly after the last change, and once more when the scope unmounts.
    useEffect(() => {
        if (!edited) return;
        const timer = setTimeout(() => saveScopeState(edited), SAVE_DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [edited]);
    useEffect(
        () => () => {
            if (editedRef.current) saveScopeState(editedRef.current);
        },
        // The ref object is stable; its latest value is what must be saved.
        [editedRef],
    );

    const open = store.current.open;
    const toggle = () => setStore((s) => ({ ...s, current: { ...s.current, open: !s.current.open } }));

    return (
        <>
            <button type="button" aria-label="Dev scope" aria-expanded={open} style={TOGGLE_STYLE} onClick={toggle}>
                Scope
            </button>
            {open && <ScopePanel store={store} setStore={setStore} />}
        </>
    );
}

interface ScopePanelProps {
    store: ScopeStoreState;
    setStore: Dispatch<SetStateAction<ScopeStoreState>>;
}

function ScopePanel({ store, setStore }: ScopePanelProps) {
    const layout = store.current;
    const { lanes, collapsed } = layout;
    const capturing = useCapturing();
    const panelRef = useRef<HTMLDivElement>(null);
    const samplerRef = useRef<ScopeSampler | undefined>(undefined);
    const [draws] = useState(() => new Set<DrawFn>());

    const updateLayout = useCallback(
        (change: (current: ScopeLayout) => ScopeLayout) =>
            setStore((s) => {
                const current = change(s.current);
                return current === s.current ? s : { ...s, current };
            }),
        [setStore],
    );
    const setLanes = (change: (current: ScopeLane[]) => ScopeLane[]) =>
        updateLayout((current) => ({ ...current, lanes: change(current.lanes) }));

    // The signals of the visualizers' probes follow the recorder's columns.
    const columns = useSyncExternalStore(subscribeColumns, columnsKey, columnsKey);
    const probes = useMemo(() => probeSignals(columns ? columns.split('|') : []), [columns]);
    const probeMap = useMemo(() => new Map(probes.map((def) => [def.id, def] as const)), [probes]);
    const probeMapRef = useLatestRef(probeMap);
    // The sampler asks through this, so it always sees the current probes without being recreated.
    const resolve = useCallback(
        (id: string): SignalDef | undefined => findStaticSignal(id) ?? probeMapRef.current.get(id),
        [probeMapRef],
    );

    const ids = useMemo(() => flattenIds(lanes), [lanes]);
    const idsRef = useLatestRef(ids);
    const windowSecRef = useLatestRef(layout.windowSec);
    const defsByLane = useMemo(
        () => lanes.map((lane) => lane.ids.map((id) => findStaticSignal(id) ?? probeMap.get(id))),
        [lanes, probeMap],
    );
    const shown = useMemo(() => new Set(ids), [ids]);
    const unavailableIds = useMemo(
        () => ids.filter((id) => !findStaticSignal(id) && !probeMap.has(id)),
        [ids, probeMap],
    );

    // Lanes hand their draw function to this registry; it must keep its identity or every lane would re-register.
    const register = useCallback(
        (draw: DrawFn) => {
            draws.add(draw);
            return () => {
                draws.delete(draw);
            };
        },
        [draws],
    );
    // Lanes only draw from the frame loop, which exists only while the sampler does, so the sampler is always there.
    const getView = useCallback((id: string) => samplerRef.current?.view(id), []);
    const getMarks = useCallback((): RingView => samplerRef.current!.beatMarks(), []);

    // One sampler and one animation-frame loop, only while the panel is open and expanded. The cleanup disposes the
    // sampler (which returns any reader lease) and cancels the frame, so a StrictMode remount leaves nothing behind.
    useEffect(() => {
        if (collapsed) return;
        const sampler = new ScopeSampler({
            hub: audioHub,
            layers: audioHubLayers,
            bass: bassSource,
            telemetry: getTelemetryView,
            resolve,
            tracker: rhythmTracker,
        });
        samplerRef.current = sampler;
        sampler.setEnabled(idsRef.current);
        resetCost();
        window.__devScopeCost = medianCost;

        let frameNow = 0;
        let frameWindow = 0;
        const drawOne = (draw: DrawFn) => draw(frameNow, frameWindow);
        let raf = 0;
        const frame = () => {
            raf = requestAnimationFrame(frame);
            // A hidden tab gets no frames worth drawing, and sampling would only fill the rings with stale gaps.
            if (document.hidden) return;
            const start = performance.now();
            sampler.tick();
            frameNow = performance.now() / 1000;
            frameWindow = windowSecRef.current;
            draws.forEach(drawOne);
            recordCost(performance.now() - start);
        };
        raf = requestAnimationFrame(frame);
        return () => {
            cancelAnimationFrame(raf);
            sampler.dispose();
            samplerRef.current = undefined;
            delete window.__devScopeCost;
        };
    }, [collapsed, resolve, draws, idsRef, windowSecRef]);

    // The sampler needs to know which signals to keep, and a probe appearing can resolve an id that was unresolved.
    const enabledKey = ids.join(',');
    useEffect(() => {
        samplerRef.current?.setEnabled(idsRef.current);
    }, [enabledKey, probeMap, idsRef]);

    // A resize ends when the size stops changing: only then is the new size written into the layout.
    const collapsedRef = useLatestRef(collapsed);
    useEffect(() => {
        // The panel is mounted whenever this component is, so the ref is set by the time effects run.
        const panel = panelRef.current as HTMLDivElement;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const observer = new ResizeObserver((entries) => {
            const rect = entries[entries.length - 1]?.contentRect;
            if (!rect || collapsedRef.current) return;
            clearTimeout(timer);
            timer = setTimeout(() => {
                const w = Math.round(rect.width);
                const h = Math.round(rect.height);
                if (w <= 0 || h <= 0) return;
                updateLayout((current) =>
                    current.size.w === w && current.size.h === h ? current : { ...current, size: { w, h } },
                );
            }, RESIZE_SETTLE_MS);
        });
        observer.observe(panel);
        return () => {
            clearTimeout(timer);
            observer.disconnect();
        };
    }, [collapsedRef, updateLayout]);

    const laneName = (index: number) => lanes[index].ids.map((id, i) => defsByLane[index][i]?.label ?? id).join(' + ');

    return (
        <div
            ref={panelRef}
            role="region"
            aria-label="Dev scope panel"
            style={{
                ...PANEL_STYLE,
                width: layout.size.w,
                height: collapsed ? 'auto' : layout.size.h,
                resize: collapsed ? 'none' : 'both',
            }}
        >
            <DevScopeHeader store={store} setStore={setStore} />
            {!collapsed && (
                <div style={BODY_STYLE}>
                    <div style={CHECKLIST_STYLE}>
                        <button
                            type="button"
                            style={BUTTON_STYLE}
                            onClick={() => setLanes(() => STARTER_SIGNAL_IDS.map((id) => ({ ids: [id] })))}
                        >
                            Starter set
                        </button>
                        {STATIC_GROUPS.map(({ group, signals: staticSignals }) => {
                            const signals = [...staticSignals, ...probes.filter((def) => def.group === group)];
                            const groupIds = signals.map((def) => def.id);
                            return (
                                <section key={group} aria-label={group}>
                                    <div style={GROUP_HEADING_STYLE}>
                                        <h3 style={GROUP_TITLE_STYLE}>{group}</h3>
                                        <button
                                            type="button"
                                            style={BUTTON_STYLE}
                                            aria-label={`Show all ${group}`}
                                            disabled={signals.length === 0}
                                            onClick={() => setLanes((current) => addIds(current, groupIds))}
                                        >
                                            Show all
                                        </button>
                                        <button
                                            type="button"
                                            style={BUTTON_STYLE}
                                            aria-label={`Clear ${group}`}
                                            disabled={signals.length === 0}
                                            onClick={() => setLanes((current) => removeIds(current, groupIds))}
                                        >
                                            Clear
                                        </button>
                                    </div>
                                    {signals.length === 0 && group === 'Visualizer probes' && (
                                        <p style={NOTE_STYLE}>No visualizer probes on this page</p>
                                    )}
                                    {signals.map((def) => (
                                        <SignalCheckbox
                                            key={def.id}
                                            label={def.label}
                                            title={`${group} ${def.label}`}
                                            checked={shown.has(def.id)}
                                            onChange={(checked) =>
                                                setLanes((current) =>
                                                    checked ? addId(current, def.id) : removeId(current, def.id),
                                                )
                                            }
                                        />
                                    ))}
                                </section>
                            );
                        })}
                        {unavailableIds.length > 0 && (
                            <section aria-label="Unavailable">
                                <div style={GROUP_HEADING_STYLE}>
                                    <h3 style={GROUP_TITLE_STYLE}>Unavailable</h3>
                                </div>
                                {unavailableIds.map((id) => (
                                    <SignalCheckbox
                                        key={id}
                                        label={id}
                                        title={`Unavailable ${id}`}
                                        dimmed
                                        checked
                                        onChange={() => setLanes((current) => removeId(current, id))}
                                    />
                                ))}
                            </section>
                        )}
                    </div>
                    <div style={LANES_STYLE}>
                        {!capturing && <p style={NOTE_STYLE}>No audio source: choose one on the landing page</p>}
                        {lanes.length === 0 && <p style={NOTE_STYLE}>Check signals on the left to add lanes</p>}
                        {lanes.map((lane, index) => {
                            const name = laneName(index);
                            const others = lanes
                                .map((other, otherIndex) => ({ other, otherIndex }))
                                .filter(({ other, otherIndex }) => otherIndex !== index && other.ids.length === 1);
                            return (
                                <div key={lane.ids.join('+')} style={LANE_STYLE}>
                                    <LaneCanvas
                                        ids={lane.ids}
                                        defs={defsByLane[index]}
                                        getView={getView}
                                        getMarks={getMarks}
                                        register={register}
                                        actions={
                                            <>
                                                <button
                                                    type="button"
                                                    style={BUTTON_STYLE}
                                                    aria-label={`Move up ${name}`}
                                                    disabled={index === 0}
                                                    onClick={() => setLanes((current) => moveLane(current, index, -1))}
                                                >
                                                    Up
                                                </button>
                                                <button
                                                    type="button"
                                                    style={BUTTON_STYLE}
                                                    aria-label={`Move down ${name}`}
                                                    disabled={index === lanes.length - 1}
                                                    onClick={() => setLanes((current) => moveLane(current, index, 1))}
                                                >
                                                    Down
                                                </button>
                                                {lane.ids.length === 1 ? (
                                                    <select
                                                        style={INPUT_STYLE}
                                                        aria-label={`Pin ${name} onto`}
                                                        disabled={others.length === 0}
                                                        value=""
                                                        onChange={(event) => {
                                                            const onto = Number(event.target.value);
                                                            setLanes((current) => pinLane(current, index, onto));
                                                        }}
                                                    >
                                                        <option value="">Pin onto…</option>
                                                        {others.map(({ otherIndex }) => (
                                                            <option key={otherIndex} value={otherIndex}>
                                                                {laneName(otherIndex)}
                                                            </option>
                                                        ))}
                                                    </select>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        style={BUTTON_STYLE}
                                                        aria-label={`Split ${name}`}
                                                        onClick={() => setLanes((current) => splitLane(current, index))}
                                                    >
                                                        Split
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    style={BUTTON_STYLE}
                                                    aria-label={`Remove ${name}`}
                                                    onClick={() => setLanes((current) => removeLane(current, index))}
                                                >
                                                    Remove
                                                </button>
                                            </>
                                        }
                                    />
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}

interface SignalCheckboxProps {
    label: string;
    title: string;
    checked: boolean;
    dimmed?: boolean;
    onChange: (checked: boolean) => void;
}

// The visible text is the signal's own label; the accessible name adds its group, because many groups share labels
// such as `kick`.
function SignalCheckbox({ label, title, checked, dimmed, onChange }: SignalCheckboxProps) {
    return (
        <label style={{ ...CHECK_LABEL_STYLE, opacity: dimmed ? 0.5 : 1 }}>
            <input
                type="checkbox"
                aria-label={title}
                checked={checked}
                onChange={(event) => onChange(event.target.checked)}
            />
            {label}
        </label>
    );
}
