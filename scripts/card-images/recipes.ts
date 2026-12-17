// How each landing card's image was captured, so `npm run cards:capture -- --install` can take it again after the
// visualizer's look changes. Every visualizer in app/features/landing/visualizations.ts needs one (recipes.test.ts).
// The capture plays live audio, so a retake shows the same moment of the same track but is never byte-identical.

export interface CardRecipe {
    // Audio file in the --dir folder (.debug-in by default). The audio is local and never committed.
    track: string;
    // Track time, in seconds, of the frame on the card. Exploring frames (no --install) also marks this one.
    seconds: number;
    // Settings-panel sliders to set before enhanced graphics is turned on, by their visible label.
    sliders?: Readonly<Record<string, number>>;
    // Settings-panel dropdowns to set, by their visible label, to the option with this visible text.
    selects?: Readonly<Record<string, string>>;
    // Mouse moves over the scene once the settings are in: wheel notches toward the scene, then a vertical drag in
    // pixels (positive tilts the camera down onto the scene). The camera is unlocked first.
    camera?: { zoom?: number; tilt?: number };
}

export const CARD_RECIPES: Readonly<Record<string, CardRecipe>> = {
    // The glowing bloom of raised cubes across the middle.
    cubes: { track: 'summer2000.wav', seconds: 6 },
    // All three sheets distinct and filling the frame. lonley.wav keeps the highs and mids up, where the bass-heavy
    // summer2000 lets them drop out.
    'trio-color-wave': {
        track: 'lonley.wav',
        seconds: 18,
        sliders: {
            'Overall height': 1,
            'Growth per sheet': 1.5,
            'Highs height': 1,
            'Mids height': 1.3,
            'Bass height': 1,
        },
    },
    // Facing the camera, arm up, on the lit floor under the enhanced stage lights.
    'dancing-character': { track: 'summer2000.wav', seconds: 6, selects: { Character: 'Mr Incredible' } },
    // The hyperspeed tunnel at full flow: the streaks surround the shell and the specks thrown off it fly out with them.
    // Whether this moment falls inside a shape change (and its warp) depends on what the director has heard so far, so a
    // retake can differ there; both read as the hyperspeed look.
    'bass-ink': { track: 'summer2000.wav', seconds: 22 },
    // Deep in the vortex while the snare's orange fissures and the hats' cyan frost are both up.
    'spinning-vortex': { track: 'summer2000.wav', seconds: 26 },
    // The funnel in full relief once the drums are in, so the kick rings and the tilted wedges both show.
    'pin-wall': { track: 'summer2000.wav', seconds: 26 },
};
