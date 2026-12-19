import { describe, expect, it } from 'vitest';
import { defaultValues, groupBySection } from '~/components/ControlPanel/controls';
import { DEPTH_DEFAULT, DEPTH_MAX, DEPTH_MIN, STIFFNESS_DEFAULT } from './pinWallConfig';
import { PIN_WALL_VALUES_CHECK, pinWallControls, pinWallEnhancedControls } from './pinWallControls';

describe('pinWallControls', () => {
    it('has unique keys', () => {
        const keys = pinWallEnhancedControls.map((control) => control.key);
        expect(new Set(keys).size).toBe(keys.length);
    });

    it('keeps every range default inside its bounds, on a positive step', () => {
        for (const control of pinWallEnhancedControls) {
            if (control.type !== 'range') continue;
            expect(control.min).toBeLessThan(control.max);
            expect(control.step).toBeGreaterThan(0);
            expect(control.default).toBeGreaterThanOrEqual(control.min);
            expect(control.default).toBeLessThanOrEqual(control.max);
        }
    });

    it('puts every slider at its maximum by default', () => {
        for (const control of pinWallEnhancedControls) {
            if (control.type === 'range') expect(control.default, control.key).toBe(control.max);
        }
    });

    it('takes its defaults and depth range from the config', () => {
        expect(defaultValues(pinWallControls)).toEqual({
            intensity: 1,
            stiffness: STIFFNESS_DEFAULT,
            depth: DEPTH_DEFAULT,
            relief: 1,
            cameraMotion: 1,
            quality: 'auto',
        });
        const depth = pinWallControls.find((control) => control.key === 'depth');
        expect(depth?.type === 'range' && [depth.min, depth.max]).toEqual([DEPTH_MIN, DEPTH_MAX]);
    });

    it('has Intensity under Response and Camera motion under Look, 0 to 1 in both panels', () => {
        for (const controls of [pinWallControls, pinWallEnhancedControls]) {
            expect(controls.find((control) => control.key === 'intensity')).toMatchObject({
                section: 'Response',
                ...{ min: 0, max: 1, step: 0.05, default: 1 },
            });
            expect(controls.find((control) => control.key === 'cameraMotion')).toMatchObject({
                section: 'Look',
                ...{ min: 0, max: 1, step: 0.05, default: 1 },
            });
        }
    });

    it('offers auto, low and high quality', () => {
        const quality = pinWallControls.find((control) => control.key === 'quality');
        expect(quality?.type === 'select' && quality.options.map((option) => option.value)).toEqual([
            'auto',
            'low',
            'high',
        ]);
    });

    it('groups the panel into Response and Look, and the enhanced panel adds Glow and Ripples', () => {
        expect(groupBySection(pinWallControls).map((section) => section.name)).toEqual(['Response', 'Look']);
        expect(pinWallEnhancedControls.slice(0, pinWallControls.length)).toEqual(pinWallControls);
        expect(groupBySection(pinWallEnhancedControls).map((section) => section.name)).toEqual([
            'Response',
            'Look',
            'Enhanced',
        ]);
        expect(pinWallEnhancedControls.slice(-2)).toMatchObject([
            { key: 'glow', default: 1 },
            { key: 'ripples', default: 1 },
        ]);
    });

    it('produces values the scene accepts', () => {
        const values = defaultValues(pinWallEnhancedControls) as Parameters<typeof PIN_WALL_VALUES_CHECK>[0];
        expect(PIN_WALL_VALUES_CHECK(values)).toBe(values);
    });
});
