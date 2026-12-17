export interface Visualization {
    to: string;
    title: string;
    image: string;
    // False for a scene whose view cannot be moved (spinning-vortex flies a fixed path, pin-wall faces a fixed wall): its page shows no camera lock or
    // reset view, and the end-to-end tests skip those checks for it. Leave it out everywhere else.
    cameraControls?: false;
}

// The visualizations the landing page offers. A new visualizer is added here (plus its route); the end-to-end tests read
// this list too, so they cover it without being edited.
export const VISUALIZATIONS: readonly Visualization[] = [
    { to: '/cubes', title: 'Cubes', image: '/visualization-images/cubes.png' },
    { to: '/trio-color-wave', title: 'Trio color wave', image: '/visualization-images/trio-color-wave.png' },
    { to: '/dancing-character', title: 'Dancing character', image: '/visualization-images/dancing-character.png' },
    { to: '/bass-ink', title: 'Bass ink', image: '/visualization-images/bass-ink.png' },
    {
        to: '/spinning-vortex',
        title: 'Spinning Vortex',
        image: '/visualization-images/spinning-vortex.png',
        cameraControls: false,
    },
    { to: '/pin-wall', title: 'Pin Wall', image: '/visualization-images/pin-wall.png', cameraControls: false },
];
