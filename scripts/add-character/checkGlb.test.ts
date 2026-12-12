import { describe, expect, it } from 'vitest';
import { parseCheckOutput } from './checkGlb';

const report = (materials: string, fail: boolean) =>
    `ok    file size 2.00 MB <= 3 MB\n      materials ${materials}\n${fail ? 'FAIL  ' : 'ok    '}material names are unique and include Skin\n`;

describe('parseCheckOutput', () => {
    it('passes a clean report', () => {
        expect(parseCheckOutput(report("['Skin']", false), true)).toEqual({ ok: true, problems: [] });
    });
    it('accepts only the Skin line when untinted', () => {
        expect(parseCheckOutput(report("['Atlas']", true), false).ok).toBe(true);
        expect(parseCheckOutput(report("['Atlas']", true), true).problems).toHaveLength(1);
    });
    it('rejects duplicate material names and other failures', () => {
        expect(parseCheckOutput(report("['A', 'A']", true), false).ok).toBe(false);
        const other = parseCheckOutput(`FAIL  file size 4.00 MB <= 3 MB\n${report("['Atlas']", true)}`, false);
        expect(other.problems).toEqual(['file size 4.00 MB <= 3 MB']);
    });
});
