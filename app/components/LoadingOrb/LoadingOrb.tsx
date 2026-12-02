import type { CSSProperties } from 'react';
import styles from './LoadingOrb.module.css';

export interface LoadingOrbProps {
    // What is loading, for screen readers, for example "Loading enhanced graphics".
    label: string;
}

// A fixed pseudo-random value in [0, 1) per (index, salt), so the sprays look scattered but are the same every load.
function hash(index: number, salt: number): number {
    const x = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
    return x - Math.floor(x);
}

const px = (value: number) => `${value.toFixed(1)}px`;

// The sprays: each a full ring of sparks thrown outward from just outside the core on every side, one spray per beat.
// Each beat's ring is turned a little from the last and every spark jitters around its slot, so no two bursts look
// stamped. Built once here, so a render computes nothing.
const SPRAY_COUNT = 4;
const SPARKS_PER_SPRAY = 16;
const SPRAYS: readonly { delay: CSSProperties; sparks: readonly CSSProperties[] }[] = Array.from(
    { length: SPRAY_COUNT },
    (_, s) => {
        const turn = s * ((Math.PI * 2) / SPARKS_PER_SPRAY / SPRAY_COUNT);
        return {
            delay: { '--delay': `${s * 500}ms` } as CSSProperties,
            sparks: Array.from({ length: SPARKS_PER_SPRAY }, (_, k) => {
                const i = s * SPARKS_PER_SPRAY + k;
                const angle = turn + (k / SPARKS_PER_SPRAY) * Math.PI * 2 + (hash(i, 4) - 0.5) * 0.3;
                const start = 30 + hash(i, 5) * 14;
                const end = start + 22 + hash(i, 6) * 26;
                return {
                    '--from-x': px(Math.cos(angle) * start),
                    '--from-y': px(Math.sin(angle) * start),
                    '--to-x': px(Math.cos(angle) * end),
                    '--to-y': px(Math.sin(angle) * end),
                } as CSSProperties;
            }),
        };
    },
);

// A glowing orb in the title banner's blue that grooves to its own two-bar drum loop at 120 BPM, shown over a dimmed
// page while something loads: a kick on every beat, a snare flash on 2 and 4, hi-hat shimmers on the off-beats, a fill
// into the next bar, and a ring of sparks bursting out on each beat, like Bass Ink's. The styling is in
// LoadingOrb.module.css.
export function LoadingOrb({ label }: LoadingOrbProps) {
    return (
        <div role="status" className={styles.root}>
            <div aria-hidden="true" className={styles.stage}>
                <span className={`${styles.layer} ${styles.halo}`} />
                {SPRAYS.map((spray, s) => (
                    <div key={s} className={styles.spray} style={spray.delay}>
                        {spray.sparks.map((spark, k) => (
                            <span key={k} className={styles.spark} style={spark} />
                        ))}
                    </div>
                ))}
                <span className={`${styles.layer} ${styles.hat}`} />
                <span className={`${styles.layer} ${styles.core}`} />
                <span className={`${styles.layer} ${styles.snare}`} />
            </div>
            <span className="sr-only">{label}</span>
        </div>
    );
}
