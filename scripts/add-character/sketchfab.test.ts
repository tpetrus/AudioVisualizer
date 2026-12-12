import { describe, expect, it } from 'vitest';
import { apiUrl, fetchModel, licenseFromSlug, modelUid, parseModel } from './sketchfab';

const UID = '160bf043b71c458984c81c717b7483c9';
const URL = `https://sketchfab.com/3d-models/western-cowboy-rigged-${UID}`;

describe('sketchfab', () => {
    it('takes the uid from the page url', () => {
        expect(modelUid(URL)).toBe(UID);
        expect(modelUid(`${URL}/?x=1`)).toBe(UID);
        expect(apiUrl(UID)).toBe(`https://api.sketchfab.com/v3/models/${UID}`);
        expect(() => modelUid('https://sketchfab.com/nope')).toThrow(/32-character/);
    });
    it('maps the accepted slugs and refuses the rest', () => {
        expect(licenseFromSlug('cc0')).toEqual({ license: 'CC0', version: '1.0' });
        expect(licenseFromSlug('by').license).toBe('CC-BY');
        expect(licenseFromSlug('by-sa').license).toBe('CC-BY-SA');
        expect(() => licenseFromSlug('by-nc', 'CC Attribution-NonCommercial')).toThrow(/by-nc/);
        expect(() => licenseFromSlug(null)).toThrow(/null/);
    });
    it('names the author with the username only when it differs', () => {
        const base = { name: 'M', license: { slug: 'by' }, publishedAt: '2022-04-24T10:00:00.000000' };
        expect(
            parseModel({ ...base, user: { displayName: 'human being', username: 'stevedaman' } }, URL),
        ).toMatchObject({
            author: 'human being (stevedaman)',
            publishedAt: '2022-04-24',
            licenseVersion: '4.0',
        });
        expect(parseModel({ ...base, user: { displayName: 'Ann', username: 'Ann' } }, URL).author).toBe('Ann');
        expect(parseModel({ ...base, user: { username: 'ann' } }, URL).author).toBe('ann');
    });
    it('fetches and reports HTTP errors', async () => {
        const ok = (async () => new Response(JSON.stringify({ license: { slug: 'cc0' }, user: {} }))) as typeof fetch;
        expect((await fetchModel(URL, ok)).license).toBe('CC0');
        const bad = (async () => new Response('', { status: 404 })) as typeof fetch;
        await expect(fetchModel(URL, bad)).rejects.toThrow(/HTTP 404/);
    });
    it('records only a plain model page and cleans the text it takes from the API', async () => {
        const api = (async () =>
            new Response(
                JSON.stringify({
                    name: 'Hat\n`x`',
                    license: { slug: 'by' },
                    user: { displayName: 'Eve\u0000\nMallory' },
                    publishedAt: 'yesterday',
                }),
            )) as typeof fetch;
        const meta = await fetchModel(`${URL}/?utm=1`, api);
        expect(meta).toMatchObject({ sourceUrl: URL, author: 'Eve Mallory', sourceTitle: "Hat 'x'" });
        expect(meta.publishedAt).toBeUndefined();
        await expect(fetchModel(`https://evil.test/3d-models/x-${UID}`, api)).rejects.toThrow(
            /not a https:\/\/sketchfab/,
        );
    });
});
