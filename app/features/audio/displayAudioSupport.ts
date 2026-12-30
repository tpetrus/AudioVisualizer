// Firefox shares a screen or window without its sound: getDisplayMedia ignores the audio request there
// (https://bugzilla.mozilla.org/show_bug.cgi?id=1541425). No API reports this before the user has gone through the
// picker, so the browser has to be recognized by name. Remove this once Firefox ships audio capture.
export function canShareDisplayAudio(userAgent: string = navigator.userAgent): boolean {
    return !/\bfirefox\//i.test(userAgent);
}
