import type { CSSProperties } from 'react';

// DEV only: the small styles the dev scope's pieces share. Inline styles only, because a new Tailwind class name would
// grow the production stylesheet even though the scope is never shipped.

export const BUTTON_STYLE: CSSProperties = {
    padding: '1px 6px',
    border: '1px solid #666',
    borderRadius: 3,
    background: '#222',
    color: '#ddd',
    font: '11px monospace',
    cursor: 'pointer',
};
export const INPUT_STYLE: CSSProperties = { font: '11px monospace' };
export const NOTE_STYLE: CSSProperties = { margin: '4px 0', color: '#aaa' };
