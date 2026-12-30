import { describe, expect, it, vi } from 'vitest';
import { canShareDisplayAudio } from './displayAudioSupport';

const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0';
const CHROME =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

describe('canShareDisplayAudio', () => {
    it('is false in Firefox, which shares the picture only', () => {
        expect(canShareDisplayAudio(FIREFOX)).toBe(false);
    });

    it('is true in Chrome and Edge', () => {
        expect(canShareDisplayAudio(CHROME)).toBe(true);
        expect(canShareDisplayAudio(`${CHROME} Edg/140.0.0.0`)).toBe(true);
    });

    it('reads the current browser by default', () => {
        vi.stubGlobal('navigator', { userAgent: FIREFOX });
        expect(canShareDisplayAudio()).toBe(false);
    });
});
