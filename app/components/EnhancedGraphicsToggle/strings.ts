export const ENHANCED_GRAPHICS_STRINGS = {
    label: 'Enhanced graphics',
    sectionTitle: 'Graphics',
    recommended: 'Recommended',
    // The one visible line under the row; the longer description below sits behind the row's info disclosure.
    hint: 'Needs a strong GPU.',
    description:
        'Richer lighting, glow and depth for the dancing character, the cubes and the trio color wave. Needs a strong GPU; the dancer downloads up to about 30 MB.',
    status: {
        loading: 'Loading enhanced assets',
        ready: 'Enhanced graphics on',
        error: 'Could not load enhanced assets, using standard',
    },
} as const;
