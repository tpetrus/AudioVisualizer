import { describe, expect, it } from 'vitest';
import { defaultValues, groupBySection } from '~/components/ControlPanel/controls';
import { spinningVortexControls, spinningVortexEnhancedControls } from './spinningVortexControls';

describe('spinningVortexControls', () => {
    it('has unique keys', () => {
        const keys = spinningVortexEnhancedControls.map((control) => control.key);
        expect(new Set(keys).size).toBe(keys.length);
    });

    it('keeps every range default inside its bounds, on a positive step', () => {
        for (const control of spinningVortexEnhancedControls) {
            if (control.type !== 'range') continue;
            expect(control.min).toBeLessThan(control.max);
            expect(control.step).toBeGreaterThan(0);
            expect(control.default).toBeGreaterThanOrEqual(control.min);
            expect(control.default).toBeLessThanOrEqual(control.max);
        }
    });

    it('defaults to the speed, brightness and glow the vortex was tuned at', () => {
        expect(defaultValues(spinningVortexControls)).toEqual({ speed: 1, brightness: 1, glow: 1, quality: 'auto' });
    });

    it('can only turn brightness and glow down from their defaults', () => {
        for (const key of ['brightness', 'glow']) {
            const control = spinningVortexControls.find((other) => other.key === key);
            expect(control?.type === 'range' && control.max).toBe(1);
            expect(control?.default).toBe(1);
        }
    });

    it('offers auto, low and high quality', () => {
        const quality = spinningVortexControls.find((control) => control.key === 'quality');
        expect(quality?.type === 'select' && quality.options.map((option) => option.value)).toEqual([
            'auto',
            'low',
            'high',
        ]);
    });

    it('groups the panel into Motion and Look, and the enhanced panel adds Enhanced with Bloom', () => {
        expect(groupBySection(spinningVortexControls).map((section) => section.name)).toEqual(['Motion', 'Look']);
        expect(spinningVortexEnhancedControls.slice(0, spinningVortexControls.length)).toEqual(spinningVortexControls);
        expect(groupBySection(spinningVortexEnhancedControls).map((section) => section.name)).toEqual([
            'Motion',
            'Look',
            'Enhanced',
        ]);
        expect(spinningVortexEnhancedControls.at(-1)).toMatchObject({ key: 'bloom', default: 0.6 });
    });
});
