// The one door between the bass core and the stretch modules (contract C6): the only file in this folder that code
// outside it may import. The stretch stages (predicted kick, section, beat feed) ship off and are a later decision, so
// nothing is registered yet; keeping the single entry now means turning one on later changes this file and not the
// core, and `stretchFence.test.ts` fails on any other way in.
export function stretchStages(): readonly never[] {
    return STAGES;
}

const STAGES: readonly never[] = Object.freeze([]);
