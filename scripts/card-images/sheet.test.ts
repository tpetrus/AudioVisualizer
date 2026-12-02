import { describe, expect, it } from 'vitest';
import { CAPTION_HEIGHT, escapeXml, layoutSheet, TILE_HEIGHT, TILE_WIDTH } from './sheet';

describe('layoutSheet', () => {
    it('puts one visualizer per row, each tile under its caption, sized to the widest row', () => {
        const layout = layoutSheet([
            {
                viz: 'cubes',
                frames: [
                    { path: 'a.png', seconds: 6, current: true },
                    { path: 'b.png', seconds: 10, current: false },
                ],
            },
            { viz: 'bass-ink', frames: [{ path: 'c.png', seconds: 22, current: false }] },
        ]);
        expect(layout.width).toBe(2 * TILE_WIDTH);
        expect(layout.height).toBe(2 * (CAPTION_HEIGHT + TILE_HEIGHT));
        expect(layout.tiles).toEqual([
            { path: 'a.png', left: 0, top: CAPTION_HEIGHT, caption: 'cubes 6s *' },
            { path: 'b.png', left: TILE_WIDTH, top: CAPTION_HEIGHT, caption: 'cubes 10s' },
            { path: 'c.png', left: 0, top: 2 * CAPTION_HEIGHT + TILE_HEIGHT, caption: 'bass-ink 22s' },
        ]);
    });

    it('still has a size with nothing to show', () => {
        expect(layoutSheet([])).toEqual({ width: TILE_WIDTH, height: CAPTION_HEIGHT + TILE_HEIGHT, tiles: [] });
    });
});

describe('escapeXml', () => {
    it('escapes the characters XML treats specially', () => {
        expect(escapeXml(`a<b>&"c'`)).toBe('a&#60;b&#62;&#38;&#34;c&#39;');
    });
});
