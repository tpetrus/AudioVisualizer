import type { Page } from '@playwright/test';

// Must match ENHANCED_GRAPHICS_PROMPT_SEEN_KEY in app/features/settings/enhancedGraphicsPromptStore.ts. App code is
// never imported from e2e/, so the key is repeated here.
const PROMPT_SEEN_KEY = 'audioVisualizer.enhancedGraphicsPromptSeen';
// Must match STROBE_KEY in app/features/visualizers/dancing-character/strobePreference.ts.
const STROBE_KEY = 'audioVisualizer.strobe';

// Marks the first-visit enhanced graphics prompt and the dancer's strobe question as already answered (the strobe stays
// off), so neither can cover a page under test. Call it
// before the first navigation. The base fixture in fixtures.ts does it for every test; only the prompts' own
// specs opt out. Software WebGL fails the capability probe anyway, so for the graphics prompt this is a guard against a
// capable machine.
export async function seedPromptSeen(page: Page): Promise<void> {
    await page.addInitScript(
        ([seenKey, strobeKey]) => {
            localStorage.setItem(seenKey, '1');
            localStorage.setItem(strobeKey, 'false');
        },
        [PROMPT_SEEN_KEY, STROBE_KEY] as const,
    );
}
