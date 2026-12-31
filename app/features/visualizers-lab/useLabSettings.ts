import { useCallback, useState } from 'react';
import type { ControlValue } from '~/components/ControlPanel/controls';
import { useLatestRef } from '~/hooks/useLatestRef';
import { LAB_SETTING_DEFAULTS } from './core/labSettings';
import type { LabSettings } from './core/labTypes';

// The settings all concepts share, for the page session: a switch keeps them, a reload starts from the defaults.
// `settingsRef` is for the render loop, so changing one never rebuilds the scene.
export function useLabSettings() {
    const [settings, setSettings] = useState<LabSettings>(LAB_SETTING_DEFAULTS);
    const settingsRef = useLatestRef(settings);
    const setSetting = useCallback(
        (key: string, value: ControlValue) => setSettings((current) => ({ ...current, [key]: value })),
        [],
    );
    const resetSettings = useCallback(() => setSettings(LAB_SETTING_DEFAULTS), []);
    return { settings, settingsRef, setSetting, resetSettings };
}
