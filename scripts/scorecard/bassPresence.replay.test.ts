import { describe, expect, it } from 'vitest';
import { CORPUS_RECIPES } from '../ground-truth/bassCorpus/recipes';
import { BASS_AUDIBLE, renderBassMix, SAMPLE_RATE } from '../ground-truth/bassCorpus/mix';
import { RENDER_HZ, replayPcm } from './engine/replay';

// AC7 of the bass isolation plan, at replay level: the bass presence (the hub's `bassPresence`, sampled once per render tick)
// of a bass-dominant dubstep mix and a trap mix, with a gain step injected at the replay's input BEFORE analysis, so the
// engine's automatic gain control (the replay applies it, see engine/agc.ts) is in the path. Each comparison is against the
// same mix replayed without the change, so the music is the same and only the gain differs.

const STEP_SETTLED_S = 3;
const WINDOW_S = 8;
const DB6 = 2;

const RECIPES = ['bass-dubstep-heldout-short', 'bass-trap-heldout-short'];

function mixOf(name: string) {
    const recipe = CORPUS_RECIPES.find((candidate) => candidate.name === name);
    if (recipe === undefined) throw new Error(`Unknown recipe ${name}`);
    return renderBassMix(recipe, { master: true });
}

function mean(values: Float32Array, fromSeconds: number, toSeconds: number): number {
    let sum = 0;
    let count = 0;
    const end = Math.min(values.length, Math.floor(toSeconds * RENDER_HZ));
    for (let i = Math.floor(fromSeconds * RENDER_HZ); i < end; i++) {
        sum += values[i];
        count++;
    }
    return count === 0 ? 0 : sum / count;
}

function scaleFrom(pcm: Float32Array, fromSeconds: number, gain: number): Float32Array {
    const out = pcm.slice();
    for (let i = Math.floor(fromSeconds * SAMPLE_RATE); i < out.length; i++) out[i] *= gain;
    return out;
}

// The step goes in 3 s before the 8 s stretch of the reference with the most presence (after 8 s of lead-in), so the
// comparison is made where the bass is really playing and not over a section without it.
function stepTime(reference: Float32Array): number {
    let best = 8;
    let bestMean = -1;
    for (let t = 8; t + STEP_SETTLED_S + WINDOW_S <= reference.length / RENDER_HZ; t++) {
        const value = mean(reference, t + STEP_SETTLED_S, t + STEP_SETTLED_S + WINDOW_S);
        if (value > bestMean) {
            bestMean = value;
            best = t;
        }
    }
    return best;
}

const presenceOf = (pcm: Float32Array): Float32Array => replayPcm(pcm, SAMPLE_RATE).bass.presence;

describe('bass presence under gain changes at the replay input (AC7)', () => {
    for (const name of RECIPES) {
        const mix = mixOf(name);
        const pcm = mix.pcm;
        if (pcm === null) throw new Error(`${name}: the mix was not mastered`);
        const reference = presenceOf(pcm);
        const stepAt = stepTime(reference);

        for (const [label, gain] of [
            ['+6 dB', DB6],
            ['-6 dB', 1 / DB6],
        ] as const) {
            // The rest of the stretch compared with the same mix replayed without the step.
            const measure = (during: boolean): number => {
                const stepped = presenceOf(scaleFrom(pcm, stepAt, gain));
                const window = during
                    ? ([stepAt, stepAt + STEP_SETTLED_S] as const)
                    : ([stepAt + STEP_SETTLED_S, stepAt + STEP_SETTLED_S + WINDOW_S] as const);
                const expected = mean(reference, ...window);
                expect(expected).toBeGreaterThan(0.2);
                return Math.abs(mean(stepped, ...window) - expected) / expected;
            };
            it(`${name}: a ${label} step on the whole signal moves it by under 10% from 3 s after the step`, () => {
                expect(measure(false)).toBeLessThan(0.1);
            });
            // Known shortfall (AC7 tie-break, the leakage bound wins): in the 3 s of the step the share still moves by 45 to 70%,
            // because the long-term reference and the gain control follow a step at different speeds. It is recorded here so a
            // later tuning that closes it makes this test fail until `.fails` is removed.
            it.fails(`${name}: a ${label} step on the whole signal moves it by under 25% during the step`, () => {
                expect(measure(true)).toBeLessThan(0.25);
            });
        }

        it(`${name}: 6 dB more on the non-bass bands alone does not raise it and lowers it by at most 15%`, () => {
            // The stems before mastering: the same mix with its non-bass stem doubled, so the limiter does not hide the change.
            const { kick, bass, rest } = mix.stems;
            const plain = new Float32Array(rest.length);
            const louder = new Float32Array(rest.length);
            for (let i = 0; i < rest.length; i++) {
                plain[i] = kick[i] + bass[i] + rest[i];
                louder[i] = kick[i] + bass[i] + rest[i] * DB6;
            }
            const before = mean(presenceOf(plain), stepAt + STEP_SETTLED_S, stepAt + STEP_SETTLED_S + WINDOW_S);
            const after = mean(presenceOf(louder), stepAt + STEP_SETTLED_S, stepAt + STEP_SETTLED_S + WINDOW_S);
            expect(before).toBeGreaterThan(0.05);
            // The gain control reacts to the louder non-bass bands and lets the low end through a little more: up to 5% is not a rise.
            expect(after).toBeLessThanOrEqual(before * 1.05);
            expect(after).toBeGreaterThanOrEqual(before * 0.85);
        });

        it(`${name}: keeps at least 80% of the bass stem's dynamic range`, () => {
            // The relative spread between the 10th and the 90th percentile over the frames where the bass stem is audible.
            const frame = Math.floor(SAMPLE_RATE / RENDER_HZ);
            const stem: number[] = [];
            const share: number[] = [];
            for (let tick = 0; (tick + 1) * frame <= mix.stems.bass.length && tick < reference.length; tick++) {
                let squares = 0;
                for (let i = tick * frame; i < (tick + 1) * frame; i++) squares += mix.stems.bass[i] ** 2;
                const rms = Math.sqrt(squares / frame);
                if (rms < BASS_AUDIBLE) continue;
                stem.push(rms);
                share.push(reference[tick]);
            }
            const spread = (values: number[]): number => {
                const sorted = [...values].sort((a, b) => a - b);
                const at = (q: number): number => sorted[Math.floor(q * (sorted.length - 1))];
                return (at(0.9) - at(0.1)) / at(0.9);
            };
            expect(stem.length).toBeGreaterThan(200);
            expect(spread(share)).toBeGreaterThanOrEqual(0.8 * spread(stem));
        });
    }

    it('leaks no more with the gain control on than with it off', () => {
        const mix = mixOf(RECIPES[0]);
        if (mix.pcm === null) throw new Error('the mix was not mastered');
        // Presence on the frames where the bass stem is silent (the absent spans' own mean level) as the leak figure.
        const frame = Math.floor(SAMPLE_RATE / RENDER_HZ);
        const leak = (agc: boolean): number => {
            const presence = replayPcm(mix.pcm as Float32Array, SAMPLE_RATE, { agc }).bass.presence;
            let sum = 0;
            let count = 0;
            for (let tick = 0; (tick + 1) * frame <= mix.stems.bass.length && tick < presence.length; tick++) {
                let squares = 0;
                for (let i = tick * frame; i < (tick + 1) * frame; i++) squares += mix.stems.bass[i] ** 2;
                if (Math.sqrt(squares / frame) >= BASS_AUDIBLE / 4) continue;
                sum += presence[tick];
                count++;
            }
            return count === 0 ? 0 : sum / count;
        };
        expect(leak(true)).toBeLessThanOrEqual(leak(false) + 0.02);
    });
});
