import { SCOPE_MAX_LANES, type ScopeLane } from './scopeTypes';

// DEV only: pure edits of a lane list for the dev scope's panel. Each returns a new array and never mutates its input,
// so React state can hold the result directly.

export function flattenIds(lanes: readonly ScopeLane[]): string[] {
    return lanes.flatMap((lane) => lane.ids);
}

// Appends a one-signal lane, unless the id is already shown or the lane cap is reached.
export function addId(lanes: readonly ScopeLane[], id: string): ScopeLane[] {
    if (lanes.length >= SCOPE_MAX_LANES || flattenIds(lanes).includes(id)) return [...lanes];
    return [...lanes, { ids: [id] }];
}

// Removes an id from wherever it is: a two-signal lane becomes a one-signal lane, a one-signal lane disappears.
export function removeId(lanes: readonly ScopeLane[], id: string): ScopeLane[] {
    const out: ScopeLane[] = [];
    for (const lane of lanes) {
        if (!lane.ids.includes(id)) out.push(lane);
        else if (lane.ids.length > 1) out.push({ ids: lane.ids.filter((other) => other !== id) });
    }
    return out;
}

export function addIds(lanes: readonly ScopeLane[], ids: readonly string[]): ScopeLane[] {
    return ids.reduce<ScopeLane[]>((acc, id) => addId(acc, id), [...lanes]);
}

export function removeIds(lanes: readonly ScopeLane[], ids: readonly string[]): ScopeLane[] {
    return ids.reduce<ScopeLane[]>((acc, id) => removeId(acc, id), [...lanes]);
}

export function removeLane(lanes: readonly ScopeLane[], index: number): ScopeLane[] {
    return lanes.filter((_, i) => i !== index);
}

// Swaps a lane with its neighbor; a move past either end changes nothing.
export function moveLane(lanes: readonly ScopeLane[], index: number, delta: -1 | 1): ScopeLane[] {
    const target = index + delta;
    const out = [...lanes];
    if (target < 0 || target >= out.length || index < 0 || index >= out.length) return out;
    [out[index], out[target]] = [out[target], out[index]];
    return out;
}

// Merges the one-signal lane at `from` onto the one-signal lane at `onto`, giving that lane two signals on one scale.
export function pinLane(lanes: readonly ScopeLane[], from: number, onto: number): ScopeLane[] {
    const source = lanes[from];
    const target = lanes[onto];
    if (from === onto || source?.ids.length !== 1 || target?.ids.length !== 1) return [...lanes];
    return lanes.flatMap((lane, i) =>
        i === onto ? [{ ids: [target.ids[0], source.ids[0]] }] : i === from ? [] : [lane],
    );
}

// Turns a two-signal lane back into two one-signal lanes in place.
export function splitLane(lanes: readonly ScopeLane[], index: number): ScopeLane[] {
    const lane = lanes[index];
    if (lane?.ids.length !== 2) return [...lanes];
    return lanes.flatMap((other, i) => (i === index ? lane.ids.map((id) => ({ ids: [id] })) : [other]));
}
