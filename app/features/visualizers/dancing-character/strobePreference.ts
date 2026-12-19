export const STROBE_KEY = 'audioVisualizer.strobe';

const PROBE_KEY = 'audioVisualizer.strobeProbe';

// Flashing light can harm, so only the exact string 'true' turns the strobe on: no answer yet, any other text and blocked
// storage all read as off.
export function getStrobePreference(): boolean {
    try {
        return localStorage.getItem(STROBE_KEY) === 'true';
    } catch {
        return false;
    }
}

export function setStrobePreference(on: boolean): void {
    try {
        localStorage.setItem(STROBE_KEY, on ? 'true' : 'false');
    } catch {
        // Nothing to do: the choice holds for this visit, and the next one starts with the strobe off.
    }
}

// True until the visitor has answered, with the prompt or the Strobe checkbox. Storage that cannot be written never asks,
// because the answer could not be remembered and the question would come back on every visit.
export function shouldAskAboutStrobe(): boolean {
    try {
        if (localStorage.getItem(STROBE_KEY) !== null) {
            return false;
        }
        localStorage.setItem(PROBE_KEY, '1');
        localStorage.removeItem(PROBE_KEY);
        return true;
    } catch {
        return false;
    }
}
