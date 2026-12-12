// A model ripped from a game or ported from another tool's assets is not the uploader's to license, whatever label the
// page carries. This looks for the usual words in the source's title and description so the curator stops and checks.

const PATTERNS: readonly RegExp[] = [
    /\bripp?(?:ed)?\b/i,
    /\bextracted\b/i,
    /\bported\b/i,
    /\bfrom (?:the )?game\b/i,
    /\b(?:fortnite|nintendo|wii(?: ?u)?|xbox(?: ?(?:360|one))?|playstation|roblox|sfm|gmod|valve|minecraft)\b/i,
    /\bps[1-5]\b/i,
    /\bsource filmmaker\b/i,
    /\bgarry'?s mod\b/i,
    /\bslender fortress\b/i,
];

// The first matching text, with a little context, or undefined when nothing looks like a rip.
export function findProvenanceFlag(texts: readonly (string | undefined)[]): string | undefined {
    for (const text of texts) {
        if (!text) continue;
        for (const pattern of PATTERNS) {
            const match = pattern.exec(text);
            if (!match) continue;
            const from = Math.max(0, match.index - 30);
            const to = Math.min(text.length, match.index + match[0].length + 30);
            return `"${text.slice(from, to).replace(/\s+/g, ' ').trim()}" (matched "${match[0]}")`;
        }
    }
    return undefined;
}
