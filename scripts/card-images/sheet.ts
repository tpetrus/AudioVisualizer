// Lays out the contact sheet of explored frames: one row per visualizer, one column per frame, each tile captioned with
// its track time. Pure, so the layout is specced; run.ts draws it with sharp. Not part of the app bundle.

export const TILE_WIDTH = 400;
export const TILE_HEIGHT = 300;
export const CAPTION_HEIGHT = 32;

export interface SheetFrame {
    path: string;
    seconds: number;
    // True for the recipe's own frame, the one now on the card.
    current: boolean;
}

export interface SheetTile {
    path: string;
    left: number;
    top: number;
    caption: string;
}

export interface SheetLayout {
    width: number;
    height: number;
    tiles: SheetTile[];
}

export function layoutSheet(rows: readonly { viz: string; frames: readonly SheetFrame[] }[]): SheetLayout {
    const columns = Math.max(1, ...rows.map((row) => row.frames.length));
    const rowHeight = CAPTION_HEIGHT + TILE_HEIGHT;
    const tiles = rows.flatMap((row, r) =>
        row.frames.map((frame, c) => ({
            path: frame.path,
            left: c * TILE_WIDTH,
            top: r * rowHeight + CAPTION_HEIGHT,
            caption: `${row.viz} ${frame.seconds}s${frame.current ? ' *' : ''}`,
        })),
    );
    return { width: columns * TILE_WIDTH, height: Math.max(1, rows.length) * rowHeight, tiles };
}

// Captions go into an SVG, so the few characters XML treats specially are escaped.
export function escapeXml(text: string): string {
    return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}
