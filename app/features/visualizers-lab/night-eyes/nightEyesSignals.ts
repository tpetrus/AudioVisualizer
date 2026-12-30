import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { followLevel } from '~/features/visualizers/shared/reactions/energyEnvelope';
import { hash01 } from '~/features/visualizers/shared/reactions/hash01';
import type { ShapeChangeState } from '~/features/visualizers/shared/reactions/shapeChanges';
import { clamp01, idleSway, smooth01, transitionEnvelope } from '../core/cat/catMotion';
import { NIGHT_EYES_MIN_CATS } from './nightEyesControls';
import { nightEyesIrisGain } from './nightEyesEyes';
import { NIGHT_EYES_LATE_CAT, type NightEyesCat } from './nightEyesLayout';

// Half-width in beats of the time a crowd cat's lids are more than half closed. With the offsets spread evenly over one
// beat, this keeps at most a quarter of any crowd of NIGHT_EYES_MIN_CATS or more closed at once.
const BLINK_HALF_BEATS = 0.07;
// The late cat blinks once every other beat, this long after the wave passed it, and takes its time.
const LATE_BEATS = 0.4;
const LATE_HALF_BEATS = 0.24;
const BLINK_SHARE = 0.65;

const TURN_ATTACK = 0.35;
const TURN_HOLD = 2;
const TURN_RELEASE = 1.5;
const LATE_TURN_SECONDS = 1.15;
// The fastest a head turns away, just above the steepest part of its own release.
const LOOK_AWAY_PER_SECOND = 1.05;

export interface NightEyesValues {
    // Cats shown, and a number that changes when the slots are reassigned.
    count: number;
    version: number;
    // Which cat each instance slot draws, farthest first.
    order: Int32Array;
    // Per slot: (openness, pupil 0..1, iris gain, ear twitch -1..1).
    eye: Float32Array;
    // Per slot: (gaze x, gaze y, head tilt in radians, rise in head units).
    pose: Float32Array;
    // 0..1, lifts the sky.
    flash: number;
}

// Turns the signals into what each cat does. All state is preallocated for `maxCats`.
export class NightEyesMapper {
    readonly values: NightEyesValues;
    private readonly maxCats: number;
    private cats: readonly NightEyesCat[] = [];
    // Cat indices by depth, farthest first.
    private readonly byDepth: Int32Array;
    // Where each cat's blink falls within the beat, 0..1 from left to right.
    private readonly offset: Float32Array;
    private dirty = true;
    private pupil = 0;
    private kick = 0;
    private hats = 0;
    private readonly turn: Float32Array;

    constructor(maxCats: number) {
        this.maxCats = maxCats;
        this.byDepth = new Int32Array(maxCats);
        this.offset = new Float32Array(maxCats);
        this.turn = new Float32Array(maxCats);
        this.values = {
            count: 0,
            version: 0,
            order: new Int32Array(maxCats),
            eye: new Float32Array(maxCats * 4),
            pose: new Float32Array(maxCats * 4),
            flash: 0,
        };
    }

    // A new layout (the canvas changed shape). `cats` holds `maxCats` cats in pick order.
    setCrowd(cats: readonly NightEyesCat[]): void {
        this.cats = cats;
        for (let i = 0; i < this.maxCats; i++) this.byDepth[i] = i;
        this.byDepth.sort((a, b) => cats[a].depth - cats[b].depth);
        this.dirty = true;
    }

    // Reassigns the slots to the first `count` cats. Allocates nothing: a slider drag calls it from the frame loop.
    private select(count: number): void {
        const { order } = this.values;
        let slot = 0;
        for (let i = 0; i < this.maxCats; i++) {
            const cat = this.byDepth[i];
            if (cat < count) order[slot++] = cat;
        }
        // The blink wave's order: each cat's rank from the left among the crowd cats shown.
        for (let cat = 0; cat < count; cat++) {
            let rank = 0;
            for (let other = 0; other < count; other++) {
                if (other === NIGHT_EYES_LATE_CAT) continue;
                const dx = this.cats[other].x - this.cats[cat].x;
                if (dx < 0 || (dx === 0 && other < cat)) rank++;
            }
            this.offset[cat] = rank / (count - 1);
        }
        this.values.count = count;
        this.values.version++;
        this.dirty = false;
    }

    map(
        signals: Readonly<HubSignals>,
        dtSeconds: number,
        params: Readonly<Record<string, number>>,
        shape: Readonly<ShapeChangeState>,
    ): NightEyesValues {
        const values = this.values;
        const wanted = Math.round(Number.isFinite(params.cats) ? params.cats : this.maxCats);
        const count = Math.min(this.maxCats, Math.max(NIGHT_EYES_MIN_CATS, wanted));
        if (this.dirty || count !== values.count) this.select(count);

        const dt = Number.isFinite(dtSeconds) ? Math.max(0, dtSeconds) : 0;
        const time = Number.isFinite(signals.time) ? signals.time : 0;
        const beat = Number.isFinite(signals.beatPosition) ? signals.beatPosition : 0;
        const reach = Math.max(0, Number.isFinite(params.reach) ? params.reach : 1);
        const amount = Math.max(0, Number.isFinite(params.blink) ? params.blink : 1);
        const low = Math.max(clamp01(signals.sub), clamp01(signals.bass));
        // The curve deepens the difference between a quiet and a loud low end, which the hub's bands keep close.
        this.pupil = followLevel(this.pupil, clamp01(smooth01((low - 0.12) / 0.75) * reach), 0.05, 0.22, dt);
        this.kick = followLevel(this.kick, clamp01(signals.kickStrength), 0.02, 0.1, dt);
        this.hats = followLevel(this.hats, clamp01(signals.hats), 0.05, 0.4, dt);
        values.flash = clamp01(signals.flash);

        for (let slot = 0; slot < count; slot++) {
            const cat = values.order[slot];
            const seed = this.cats[cat].seed;
            const late = cat === NIGHT_EYES_LATE_CAT;

            const delay = late ? LATE_TURN_SECONDS : 0.3 * hash01(seed, 23, 1);
            const age = shape.transitionAge - delay;
            // A second change can restart the envelope while a cat still stares. It then looks away at its own pace until
            // the new turn catches it, instead of flicking its head.
            this.turn[cat] = Math.max(
                transitionEnvelope(age, TURN_ATTACK, TURN_HOLD, TURN_RELEASE),
                this.turn[cat] - LOOK_AWAY_PER_SECOND * dt,
            );
            const turn = this.turn[cat];
            const away = 1 - turn;

            let closed: number;
            if (late) {
                const u = beat - this.offset[cat] - LATE_BEATS;
                const delta = u - 2 * Math.round(u / 2);
                closed = smooth01(1 - Math.abs(delta) / (2 * LATE_HALF_BEATS));
            } else {
                const u = beat - this.offset[cat];
                const k = Math.round(u);
                const joins = hash01(k, seed, 29) < BLINK_SHARE * amount;
                closed = joins ? smooth01(1 - Math.abs(u - k) / (2 * BLINK_HALF_BEATS)) : 0;
            }
            // Everyone holds their stare at a shape change.
            const openness = 1 - closed * Math.min(1, amount) * away;

            const pupil = clamp01(0.04 + 0.96 * this.pupil * (0.85 + 0.3 * hash01(seed, 23, 2)));
            const at = slot * 4;
            values.eye[at] = openness;
            values.eye[at + 1] = pupil;
            values.eye[at + 2] = nightEyesIrisGain(pupil);

            // A few cats twitch an ear now and then, more while the hats play.
            const beatOfTwitch = time * 1.3 + hash01(seed, 23, 3);
            const window = Math.floor(beatOfTwitch);
            const phase = beatOfTwitch - window;
            const chosen = hash01(window, seed, 31);
            const strength = chosen < 0.05 ? 0.6 : chosen < 0.3 ? this.hats : 0;
            const side = hash01(window, seed, 37) < 0.5 ? -1 : 1;
            values.eye[at + 3] = side * strength * Math.sin(Math.PI * phase) * Math.abs(Math.sin(3 * Math.PI * phase));

            // Each cat watches something off to one side until it is called to the camera.
            const bias = (hash01(seed, 23, 4) < 0.5 ? -1 : 1) * (0.5 + 0.4 * hash01(seed, 23, 5));
            const gazeX = Math.min(1, Math.max(-1, bias + 0.35 * idleSway(time * 1.2, seed)));
            values.pose[at] = gazeX * away;
            values.pose[at + 1] = 0.7 * idleSway(time, seed + 101) * away;
            values.pose[at + 2] = (0.42 * (hash01(seed, 23, 6) - 0.5) + 0.05 * idleSway(time * 0.7, seed + 7)) * away;
            const bobs = hash01(seed, 23, 7) < 0.3;
            values.pose[at + 3] = 0.14 * turn - (bobs ? 0.11 * this.kick : 0) + 0.015 * idleSway(time * 1.6, seed + 13);
        }
        return values;
    }
}
