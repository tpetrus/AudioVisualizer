import { useCallback, useMemo, useState } from 'react';
import { defaultValues } from '~/components/ControlPanel/controls';
import { useLatestRef } from '~/hooks/useLatestRef';
import type { LabPrototype } from './core/labTypes';

type Params = Readonly<Record<string, number>>;

// The slider values of the selected prototype. They are kept per prototype id while the page is open, so a switch to
// another concept and back keeps the tuning; a reload starts from the defaults. `paramsRef` is for the render loop.
export function useLabParams(prototype: LabPrototype | undefined) {
    // Only what was moved, by prototype id.
    const [moved, setMoved] = useState<Readonly<Record<string, Params>>>({});
    const id = prototype?.id ?? '';
    const controls = prototype?.controls;
    const own = moved[id];

    const values = useMemo<Params>(() => ({ ...defaultValues(controls ?? []), ...own }), [controls, own]);
    const paramsRef = useLatestRef(values);

    const setValue = useCallback(
        (key: string, value: number) => setMoved((all) => ({ ...all, [id]: { ...all[id], [key]: value } })),
        [id],
    );
    const reset = useCallback(() => setMoved((all) => ({ ...all, [id]: {} })), [id]);

    return { values, paramsRef, setValue, reset };
}
