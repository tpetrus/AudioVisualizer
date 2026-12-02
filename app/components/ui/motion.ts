// Whether to play a UI animation: not when the system asks for reduced motion, and not where matchMedia is missing
// (unit tests), so an animated close there takes effect at once.
export function animates(): boolean {
    return typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
