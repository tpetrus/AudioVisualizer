// Text that reaches the repository from outside (the Sketchfab API, the command line) is reduced to one plain line
// before it is written into characterRegistry.ts or CREDITS.md: no control characters or line breaks, no backticks
// (which would break the Markdown code spans of CREDITS.md), and a bounded length. The registry text is then written as
// a fully escaped string literal (see registryText.ts), so nothing in it can end the literal.

// C0 and C1 control characters and the Unicode line and paragraph separators.
const isControl = (code: number): boolean =>
    code < 0x20 || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029;

export function plainText(text: string, maxLength = 200): string {
    const line = Array.from(text, (char) => (isControl(char.codePointAt(0)!) ? ' ' : char))
        .join('')
        .replace(/`/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
    return line.length > maxLength ? `${line.slice(0, maxLength - 1).trimEnd()}…` : line;
}

// A Sketchfab model page, the only kind of URL --sketchfab accepts.
export const SKETCHFAB_PAGE = /^https:\/\/sketchfab\.com\/3d-models\/[\w-]+$/;
