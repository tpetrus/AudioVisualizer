// What Sketchfab's public model API says about a model, reduced to what the registry and CREDITS.md need.

import type { LicenseName } from './args';

export interface SourceMeta {
    author: string;
    license: LicenseName;
    licenseVersion: string;
    sourceUrl: string;
    // The source's own description, only used to look for signs of a rip.
    description?: string;
    publishedAt?: string;
    // The source's own name for the model, only used to look for signs of a rip.
    sourceTitle?: string;
}

// Sketchfab license slugs we accept. Everything else (by-nc, by-nd, standard, editorial, null) is refused.
const SLUGS: Readonly<Record<string, { license: LicenseName; version: string }>> = {
    cc0: { license: 'CC0', version: '1.0' },
    by: { license: 'CC-BY', version: '4.0' },
    'by-sa': { license: 'CC-BY-SA', version: '4.0' },
};

// The model uid is the 32 hex digits at the end of the page URL.
export function modelUid(url: string): string {
    const match = /([0-9a-f]{32})\/?(?:[?#].*)?$/i.exec(url);
    if (!match) throw new Error(`${url} does not end in a 32-character Sketchfab model id`);
    return match[1].toLowerCase();
}

export const apiUrl = (uid: string): string => `https://api.sketchfab.com/v3/models/${uid}`;

export function licenseFromSlug(slug: unknown, label?: unknown): { license: LicenseName; version: string } {
    const found = typeof slug === 'string' ? SLUGS[slug] : undefined;
    if (!found) {
        const name = typeof label === 'string' ? `${label} (${String(slug)})` : String(slug);
        throw new Error(`Sketchfab license ${name} is not accepted; only CC0, CC-BY and CC-BY-SA may be committed`);
    }
    return found;
}

// Turns the API's JSON into source metadata; `pageUrl` is what the curator passed.
export function parseModel(json: unknown, pageUrl: string): SourceMeta {
    const model = json as {
        name?: string;
        description?: string;
        publishedAt?: string;
        user?: { displayName?: string; username?: string };
        license?: { slug?: string; label?: string } | null;
    };
    const { license, version } = licenseFromSlug(model.license?.slug, model.license?.label);
    const display = model.user?.displayName?.trim() ?? '';
    const username = model.user?.username?.trim() ?? '';
    const author = display && username && display !== username ? `${display} (${username})` : display || username;
    return {
        author,
        license,
        licenseVersion: version,
        sourceUrl: pageUrl,
        description: model.description,
        publishedAt: model.publishedAt?.slice(0, 10),
        sourceTitle: model.name,
    };
}

export async function fetchModel(pageUrl: string, fetchImpl: typeof fetch = fetch): Promise<SourceMeta> {
    const response = await fetchImpl(apiUrl(modelUid(pageUrl)), { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`Sketchfab API: HTTP ${response.status} for ${pageUrl}`);
    return parseModel(await response.json(), pageUrl);
}
