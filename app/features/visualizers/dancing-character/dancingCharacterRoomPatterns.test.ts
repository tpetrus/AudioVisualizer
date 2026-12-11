import { describe, expect, it } from 'vitest';
import {
    CLUB_REDUCED_MOTION_FLASH_STRENGTH,
    ROOM_FLASH_GAIN,
    ROOM_HALF_EXTENT,
    ROOM_HEIGHT,
    ROOM_IDLE_MAX,
    ROOM_IDLE_MIN,
    ROOM_REDUCED_MOTION_MIN_RATIO,
    ROOM_TUBES_ENHANCED,
    ROOM_TUBES_STANDARD,
} from './dancingCharacterConfig';
import {
    TUBE_GROUP_CEILING,
    TUBE_GROUP_WALL,
    createTubeLayout,
    layoutTubes,
    limitStep,
    tubeBase,
    tubeHue,
    tubeLevel,
    type RoomDetail,
    type TubeGroup,
    type TubeLayout,
} from './dancingCharacterRoomPatterns';

function build(detail: RoomDetail, capacity = ROOM_TUBES_ENHANCED): { layout: TubeLayout; count: number } {
    const layout = createTubeLayout(capacity);
    return { layout, count: layoutTubes(detail, layout) };
}

// The tube's two ends: the center plus and minus half its length along +y turned by Euler XYZ (the y angle is 0, and
// XYZ order applies z first, then x).
function ends(layout: TubeLayout, i: number): number[][] {
    const rx = layout.rotation[i * 3];
    const rz = layout.rotation[i * 3 + 2];
    const dx = -Math.sin(rz);
    const dy = Math.cos(rz) * Math.cos(rx);
    const dz = Math.cos(rz) * Math.sin(rx);
    const half = layout.length[i] / 2;
    const c = [layout.position[i * 3], layout.position[i * 3 + 1], layout.position[i * 3 + 2]];
    return [-1, 1].map((k) => [c[0] + k * half * dx, c[1] + k * half * dy, c[2] + k * half * dz]);
}

describe('layoutTubes', () => {
    it('stays within the per-detail ceilings and the capacity', () => {
        const std = build('standard');
        const enh = build('enhanced');
        expect(std.count).toBeGreaterThan(0);
        expect(std.count).toBeLessThanOrEqual(ROOM_TUBES_STANDARD);
        expect(enh.count).toBeLessThanOrEqual(ROOM_TUBES_ENHANCED);
        expect(enh.count).toBeGreaterThan(std.count);
        expect(build('enhanced', 50).count).toBe(50);
        expect(build('standard', 10).count).toBe(10);
        // Capacity that cuts the ceiling lines short.
        expect(build('standard', std.count - 3).count).toBe(std.count - 3);
    });

    it('keeps the room sparse: about 50 tubes in standard, about 80 in enhanced, 8 to 14 per wall', () => {
        for (const [detail, low, high, perWallMax] of [
            ['standard', 40, 60, 12],
            ['enhanced', 70, 100, 14],
        ] as const) {
            const { layout, count } = build(detail);
            expect(count).toBeGreaterThanOrEqual(low);
            expect(count).toBeLessThanOrEqual(high);
            const perWall = [0, 0, 0, 0];
            let ceiling = 0;
            for (let i = 0; i < count; i++) {
                if (layout.group[i] === TUBE_GROUP_CEILING) ceiling++;
                else perWall[Math.floor(layout.u[i] * 4)]++;
            }
            for (const n of perWall) {
                expect(n).toBeGreaterThanOrEqual(8);
                expect(n).toBeLessThanOrEqual(perWallMax);
            }
            expect(ceiling).toBeGreaterThan(0);
            expect(ceiling).toBeLessThanOrEqual(24);
        }
    });

    it('leaves clear gaps between neighboring sticks on a wall', () => {
        const { layout, count } = build('standard');
        // Wall 0 is at +x, so its sticks differ along z; the closest pair must be well clear of the stick's width.
        const along: number[] = [];
        for (let i = 0; i < count; i++) {
            if (layout.group[i] === TUBE_GROUP_WALL && layout.position[i * 3] > ROOM_HALF_EXTENT - 0.2) {
                along.push(layout.position[i * 3 + 2]);
            }
        }
        along.sort((a, b) => a - b);
        expect(along.length).toBeGreaterThanOrEqual(8);
        for (let i = 1; i < along.length; i++) expect(along[i] - along[i - 1]).toBeGreaterThan(1);
    });

    it('keeps every tube and both its ends inside the room', () => {
        for (const detail of ['standard', 'enhanced'] as const) {
            const { layout, count } = build(detail);
            for (let i = 0; i < count; i++) {
                const c = [layout.position[i * 3], layout.position[i * 3 + 1], layout.position[i * 3 + 2]];
                for (const p of [c, ...ends(layout, i)]) {
                    expect(Math.abs(p[0])).toBeLessThanOrEqual(ROOM_HALF_EXTENT);
                    expect(Math.abs(p[2])).toBeLessThanOrEqual(ROOM_HALF_EXTENT);
                    expect(p[1]).toBeGreaterThanOrEqual(0.4);
                    expect(p[1]).toBeLessThanOrEqual(ROOM_HEIGHT);
                }
            }
        }
    });

    it('puts wall tubes just inside a wall and ceiling tubes just under the ceiling', () => {
        const { layout, count } = build('standard');
        let walls = 0;
        let ceilings = 0;
        for (let i = 0; i < count; i++) {
            const x = Math.abs(layout.position[i * 3]);
            const z = Math.abs(layout.position[i * 3 + 2]);
            if (layout.group[i] === TUBE_GROUP_WALL) {
                walls++;
                expect(Math.max(x, z)).toBeGreaterThan(ROOM_HALF_EXTENT - 0.2);
            } else {
                ceilings++;
                expect(layout.group[i]).toBe(TUBE_GROUP_CEILING);
                expect(layout.position[i * 3 + 1]).toBeGreaterThan(ROOM_HEIGHT - 0.2);
            }
        }
        expect(walls).toBeGreaterThan(0);
        expect(ceilings).toBeGreaterThan(0);
    });

    it('keeps u and v in 0..1 and lengths positive', () => {
        const { layout, count } = build('enhanced');
        for (let i = 0; i < count; i++) {
            expect(layout.u[i]).toBeGreaterThanOrEqual(0);
            expect(layout.u[i]).toBeLessThanOrEqual(1);
            expect(layout.v[i]).toBeGreaterThanOrEqual(0);
            expect(layout.v[i]).toBeLessThanOrEqual(1);
            expect(layout.length[i]).toBeGreaterThan(0);
        }
    });

    it('mixes full-height, hanging, standing and slightly leaning wall tubes, and no flat ones', () => {
        const { layout, count } = build('standard');
        const tilts = new Set<number>();
        const lengths = new Set<number>();
        for (let i = 0; i < count; i++) {
            if (layout.group[i] !== TUBE_GROUP_WALL) continue;
            const tilt = Math.abs(layout.rotation[i * 3]) + Math.abs(layout.rotation[i * 3 + 2]);
            // Nothing lies flat, and a lean stays slight.
            expect(tilt).toBeLessThan(0.3);
            tilts.add(Math.round(tilt * 100));
            lengths.add(Math.round(layout.length[i] * 10));
        }
        expect(tilts.has(0)).toBe(true);
        expect(tilts.size).toBeGreaterThanOrEqual(3);
        expect(lengths.size).toBeGreaterThanOrEqual(4);
    });

    it('runs the ceiling tubes along x in lines, a few segments each', () => {
        const { layout, count } = build('standard');
        const rows = new Set<number>();
        for (let i = 0; i < count; i++) {
            if (layout.group[i] !== TUBE_GROUP_CEILING) continue;
            expect(layout.rotation[i * 3]).toBe(0);
            expect(layout.rotation[i * 3 + 2]).toBeCloseTo(-Math.PI / 2, 5);
            rows.add(Math.round(layout.position[i * 3 + 2] * 100));
        }
        expect(rows.size).toBeGreaterThanOrEqual(3);
    });

    it('is deterministic', () => {
        const a = build('enhanced');
        const b = build('enhanced');
        expect(a.count).toBe(b.count);
        expect(Array.from(a.layout.position)).toEqual(Array.from(b.layout.position));
        expect(Array.from(a.layout.rotation)).toEqual(Array.from(b.layout.rotation));
        expect(Array.from(a.layout.u)).toEqual(Array.from(b.layout.u));
    });
});

describe('tubeBase', () => {
    const groups: TubeGroup[] = [TUBE_GROUP_WALL, TUBE_GROUP_CEILING];

    it('breathes inside the idle band on silence at every tube and time', () => {
        const { layout, count } = build('standard');
        for (let step = 0; step < 600; step++) {
            for (let i = 0; i < count; i++) {
                const b = tubeBase(
                    layout.u[i],
                    layout.v[i],
                    layout.group[i] as TubeGroup,
                    undefined,
                    0,
                    step * 0.1,
                    false,
                );
                expect(b).toBeGreaterThanOrEqual(ROOM_IDLE_MIN);
                expect(b).toBeLessThanOrEqual(ROOM_IDLE_MAX);
            }
        }
    });

    it('stays within ROOM_IDLE_MIN..1 for varied inputs', () => {
        for (const group of groups) {
            for (const reduced of [false, true]) {
                for (const beat of [undefined, 0, 0.3, 0.99]) {
                    for (const bass of [-1, 0, 0.4, 1, 3]) {
                        for (let u = 0; u <= 1; u += 0.125) {
                            const b = tubeBase(u, 1 - u, group, beat, bass, u * 17, reduced);
                            expect(b).toBeGreaterThanOrEqual(ROOM_IDLE_MIN);
                            expect(b).toBeLessThanOrEqual(1);
                        }
                    }
                }
            }
        }
    });

    it('runs the patterns on time without a beat once there is bass', () => {
        const a = tubeBase(0.2, 0.5, TUBE_GROUP_WALL, undefined, 0.6, 0, false);
        const b = tubeBase(0.2, 0.5, TUBE_GROUP_WALL, undefined, 0.6, 1, false);
        expect(a).not.toBeCloseTo(b, 3);
    });

    it('varies the sweep and the chase with the beat phase', () => {
        for (const group of groups) {
            const values = [0, 0.25, 0.5, 0.75].map((p) => tubeBase(0.3, 0.3, group, p, 0.3, 0, false));
            expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.05);
        }
    });

    it('keeps the mean over the layout nearly constant across a beat', () => {
        const { layout, count } = build('standard');
        for (const bass of [0, 0.5, 1]) {
            let lo = Infinity;
            let hi = -Infinity;
            for (let p = 0; p < 1; p += 0.02) {
                let sum = 0;
                for (let i = 0; i < count; i++) {
                    sum += tubeBase(layout.u[i], layout.v[i], layout.group[i] as TubeGroup, p, bass, 3, false);
                }
                lo = Math.min(lo, sum / count);
                hi = Math.max(hi, sum / count);
            }
            expect(hi - lo).toBeLessThan(0.05);
        }
    });

    it('keeps a dancing mean base modest', () => {
        const { layout, count } = build('standard');
        let sum = 0;
        for (let i = 0; i < count; i++) {
            sum += tubeBase(layout.u[i], layout.v[i], layout.group[i] as TubeGroup, 0.4, 0, 3, false);
        }
        expect(sum / count).toBeGreaterThan(0.2);
        expect(sum / count).toBeLessThan(0.4);
    });

    it('changes by at most 0.02 per 1/60 s step under reduced motion', () => {
        const { layout, count } = build('standard');
        const dt = 1 / 60;
        for (let i = 0; i < count; i++) {
            const group = layout.group[i] as TubeGroup;
            let previous = tubeBase(layout.u[i], layout.v[i], group, 0, 0.7, 0, true);
            for (let step = 1; step < 1200; step++) {
                const phase = (step * dt * 3) % 1; // 180 bpm
                const next = tubeBase(layout.u[i], layout.v[i], group, phase, 0.7, step * dt, true);
                expect(Math.abs(next - previous)).toBeLessThanOrEqual(0.02);
                previous = next;
            }
        }
    });
});

describe('tubeHue', () => {
    it('returns a place in 0..1 that differs around the room and drifts with time', () => {
        for (const group of [TUBE_GROUP_WALL, TUBE_GROUP_CEILING] as const) {
            for (let u = 0; u <= 1; u += 0.1) {
                const h = tubeHue(u, 0.5, group, u * 100);
                expect(h).toBeGreaterThanOrEqual(0);
                expect(h).toBeLessThan(1);
            }
            expect(tubeHue(0.1, 0.5, group, 0)).not.toBeCloseTo(tubeHue(0.6, 0.5, group, 0), 3);
            expect(tubeHue(0.1, 0.5, group, 0)).not.toBeCloseTo(tubeHue(0.1, 0.5, group, 10), 3);
        }
    });
});

describe('limitStep', () => {
    it('moves toward the target by at most the step', () => {
        expect(limitStep(0.5, 0.9, 0.01)).toBeCloseTo(0.51, 10);
        expect(limitStep(0.5, 0.1, 0.01)).toBeCloseTo(0.49, 10);
        expect(limitStep(0.5, 0.505, 0.01)).toBe(0.505);
        expect(limitStep(0.5, 0.5, 0.01)).toBe(0.5);
    });
});

describe('tubeLevel', () => {
    it('is min(1, base + flash * gain)', () => {
        expect(tubeLevel(0.3, 0)).toBe(0.3);
        expect(tubeLevel(0.3, 0.5)).toBe(Math.min(1, 0.3 + 0.5 * ROOM_FLASH_GAIN));
        expect(tubeLevel(0.9, 1)).toBe(1);
    });

    it('lifts a dancing mean base 2x with a full flash and 1.3x with a reduced-motion one', () => {
        const base = 0.3;
        expect(tubeLevel(base, 1) / base).toBeGreaterThanOrEqual(2);
        expect(tubeLevel(base, CLUB_REDUCED_MOTION_FLASH_STRENGTH) / base).toBeGreaterThanOrEqual(
            ROOM_REDUCED_MOTION_MIN_RATIO,
        );
    });
});
