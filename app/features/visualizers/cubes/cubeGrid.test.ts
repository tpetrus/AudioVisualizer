import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CubeGrid, gridSizeForView, type CubeLook } from './cubeGrid';
import { PatternBlend } from './patternBlend';

const LOOK: CubeLook = {
    depth: 4,
    spin: 0.005,
    restingColor: new THREE.Color(1, 0, 0),
    raisedColor: new THREE.Color(0, 0, 1),
    backdropLift: 0.5,
};

const TURN = Math.PI * 2;

const matrix = new THREE.Matrix4();
const position = new THREE.Vector3();
const euler = new THREE.Euler();
const quaternion = new THREE.Quaternion();
const scale = new THREE.Vector3();

function positionOf(grid: CubeGrid, x: number, y: number): THREE.Vector3 {
    grid.mesh.getMatrixAt(x * grid.rows + y, matrix);
    return position.setFromMatrixPosition(matrix).clone();
}

function rotationOf(grid: CubeGrid, x: number, y: number): THREE.Euler {
    grid.mesh.getMatrixAt(x * grid.rows + y, matrix);
    // Decompose first: resting cubes are scaled down, and Euler angles can't be read from a scaled matrix.
    matrix.decompose(position, quaternion, scale);
    return euler.setFromQuaternion(quaternion, 'XYZ').clone();
}

function colorOf(grid: CubeGrid, x: number, y: number): THREE.Color {
    const colors = grid.mesh.instanceColor;
    if (!colors) throw new Error('instance colours missing');
    return new THREE.Color().fromBufferAttribute(colors, x * grid.rows + y);
}

describe('gridSizeForView', () => {
    it('covers the visible height plus a margin of two', () => {
        // A 90 degree field of view at distance 5 sees 10 units; the aspect ratio widens it.
        expect(gridSizeForView(90, 5, 1)).toEqual({ rows: 12, columns: 12 });
        expect(gridSizeForView(90, 5, 2)).toEqual({ rows: 12, columns: 22 });
    });

    it('grows with distance and a wider field of view, and rounds partial cells up', () => {
        const near = gridSizeForView(60, 10, 1.5);
        expect(gridSizeForView(60, 20, 1.5).rows).toBeGreaterThan(near.rows);
        expect(gridSizeForView(90, 10, 1.5).rows).toBeGreaterThan(near.rows);
        const visibleHeight = 2 * 10 * Math.tan(Math.PI / 6);
        expect(near.rows).toBe(Math.ceil(visibleHeight) + 2);
    });
});

describe('CubeGrid', () => {
    it('builds one instance per cell with a per-instance colour', () => {
        const grid = new CubeGrid({ columns: 5, rows: 3 });
        expect(grid.mesh.count).toBe(15);
        expect(grid.mesh.instanceColor).not.toBeNull();
        expect(grid.mesh.frustumCulled).toBe(false);
        expect(grid.mesh.instanceMatrix.usage).toBe(THREE.DynamicDrawUsage);
        expect(grid.columns).toBe(5);
        expect(grid.rows).toBe(3);
    });

    it('shows one band per column from the centre outward', () => {
        expect(new CubeGrid({ columns: 5, rows: 3 }).bandCount).toBe(3);
        expect(new CubeGrid({ columns: 6, rows: 3 }).bandCount).toBe(3);
    });

    it('flags both buffers for upload after an update', () => {
        const grid = new CubeGrid({ columns: 3, rows: 3 });
        const matrixVersion = grid.mesh.instanceMatrix.version;
        const colorVersion = grid.mesh.instanceColor?.version ?? 0;
        grid.update(new Float32Array(2), LOOK);
        expect(grid.mesh.instanceMatrix.version).toBeGreaterThan(matrixVersion);
        expect(grid.mesh.instanceColor?.version ?? 0).toBeGreaterThan(colorVersion);
    });

    it('centres the grid on the origin and lifts resting cubes by the backdrop amount', () => {
        const grid = new CubeGrid({ columns: 3, rows: 3 });
        grid.update(new Float32Array(2), LOOK);

        // Off-centre cells are at rest: laid out around the middle, at the backdrop lift.
        expect(positionOf(grid, 0, 0).toArray()).toEqual([-1, -1, 0.5].map((value) => expect.closeTo(value, 5)));
        expect(positionOf(grid, 2, 2).toArray()).toEqual([1, 1, 0.5].map((value) => expect.closeTo(value, 5)));
    });

    it('raises the middle of a column to full depth when its band is loud, and fills outward like a meter', () => {
        const grid = new CubeGrid({ columns: 3, rows: 3 });
        // Band 0 is the centre column, band 1 the outer columns.
        grid.update(Float32Array.from([1, 0]), LOOK);

        for (let y = 0; y < 3; y++) {
            expect(positionOf(grid, 1, y).z).toBeCloseTo(LOOK.depth, 5);
        }
        // The outer columns are silent: only their middle cell is raised.
        expect(positionOf(grid, 0, 1).z).toBeCloseTo(LOOK.depth, 5);
        expect(positionOf(grid, 0, 0).z).toBeCloseTo(LOOK.backdropLift, 5);
        expect(positionOf(grid, 2, 2).z).toBeCloseTo(LOOK.backdropLift, 5);
    });

    it('mirrors the spectrum around the centre column', () => {
        const grid = new CubeGrid({ columns: 5, rows: 3 });
        grid.update(Float32Array.from([0, 1, 0.5]), LOOK);
        for (let y = 0; y < 3; y++) {
            expect(positionOf(grid, 1, y).z).toBeCloseTo(positionOf(grid, 3, y).z, 5);
            expect(positionOf(grid, 0, y).z).toBeCloseTo(positionOf(grid, 4, y).z, 5);
        }
    });

    it('tilts and enlarges raised cubes', () => {
        const grid = new CubeGrid({ columns: 3, rows: 3 });
        grid.update(Float32Array.from([1, 0]), { ...LOOK, spin: 0 });

        grid.mesh.getMatrixAt(1 * 3 + 0, matrix);
        expect(new THREE.Vector3().setFromMatrixScale(matrix).x).toBeCloseTo(1, 5);
        expect(rotationOf(grid, 1, 0).x).toBeCloseTo(-0.55, 4);
        expect(rotationOf(grid, 1, 0).y).toBeCloseTo(0.7, 4);

        grid.mesh.getMatrixAt(0 * 3 + 0, matrix);
        expect(new THREE.Vector3().setFromMatrixScale(matrix).x).toBeCloseTo(0.85, 5);
        expect(rotationOf(grid, 0, 0).x).toBeCloseTo(0, 5);
    });

    it('colours resting cubes dimmed and raised cubes in the raised colour', () => {
        const grid = new CubeGrid({ columns: 3, rows: 3 });
        grid.update(Float32Array.from([1, 0]), LOOK);

        const resting = colorOf(grid, 0, 0);
        // 0.4 on screen is 0.4 ** 2.2 in linear colour.
        expect(resting.r).toBeCloseTo(0.4 ** 2.2, 5);
        expect(resting.b).toBeCloseTo(0, 5);
        const raised = colorOf(grid, 1, 1);
        expect(raised.r).toBeCloseTo(0, 5);
        expect(raised.b).toBeCloseTo(1, 5);
    });

    it('spins raised cubes and eases them back to the nearest full turn once they drop', () => {
        const grid = new CubeGrid({ columns: 3, rows: 3 });
        grid.update(Float32Array.from([1, 0]), LOOK);
        const spun = rotationOf(grid, 1, 0).y;
        // 0.7 for the tilt plus spin * 70 * level^3 = 0.35.
        expect(spun).toBeCloseTo(0.7 + 0.35, 4);

        // The column goes quiet: the tilt goes away at once and the spin angle decays by 10% a frame toward 0.
        grid.update(Float32Array.from([0, 0]), LOOK);
        expect(rotationOf(grid, 1, 0).y).toBeCloseTo(0.35 * 0.9, 4);
        grid.update(Float32Array.from([0, 0]), LOOK);
        expect(rotationOf(grid, 1, 0).y).toBeCloseTo(0.35 * 0.81, 4);
    });

    it('does not spin faster than the level allows (the level is capped at 1)', () => {
        const grid = new CubeGrid({ columns: 3, rows: 3 });
        grid.update(Float32Array.from([5, 0]), LOOK);
        expect(rotationOf(grid, 1, 0).y).toBeCloseTo(0.7 + 0.35, 4);
    });

    it('detaches the mesh and frees its geometry, material and instance buffers on dispose', () => {
        const grid = new CubeGrid({ columns: 3, rows: 3 });
        const scene = new THREE.Scene();
        scene.add(grid.mesh);
        const geometry = vi.spyOn(grid.mesh.geometry, 'dispose');
        const material = vi.spyOn(grid.mesh.material as THREE.Material, 'dispose');
        const instances = vi.fn();
        grid.mesh.addEventListener('dispose', instances);

        grid.dispose();

        expect(scene.children).toHaveLength(0);
        expect(geometry).toHaveBeenCalledTimes(1);
        expect(material).toHaveBeenCalledTimes(1);
        expect(instances).toHaveBeenCalledTimes(1);
    });

    describe('setMaterialOverride', () => {
        it('draws with the override and restores the grid glass material on null', () => {
            const grid = new CubeGrid({ columns: 3, rows: 3 });
            const glass = grid.mesh.material;
            const override = new THREE.MeshBasicMaterial();

            grid.setMaterialOverride(override);
            expect(grid.mesh.material).toBe(override);

            grid.setMaterialOverride(null);
            expect(grid.mesh.material).toBe(glass);
        });

        it('never disposes the override, and dispose still frees only the grid own material', () => {
            const grid = new CubeGrid({ columns: 3, rows: 3 });
            const glass = grid.mesh.material as THREE.Material;
            const glassDispose = vi.spyOn(glass, 'dispose');
            const override = new THREE.MeshBasicMaterial();
            const overrideDispose = vi.spyOn(override, 'dispose');

            grid.setMaterialOverride(override);
            grid.dispose();

            expect(overrideDispose).not.toHaveBeenCalled();
            expect(glassDispose).toHaveBeenCalledTimes(1);
        });

        it('is harmless after dispose', () => {
            const grid = new CubeGrid({ columns: 3, rows: 3 });
            grid.dispose();

            expect(() => grid.setMaterialOverride(null)).not.toThrow();
        });
    });
});

// CubeGrid.update as it was before it knew patterns and glints, kept word for word (writing into plain arrays), so the
// plain grid can be compared with it bit for bit. Do not tidy it up with the class.
class FrozenGrid {
    readonly matrices: Float32Array;
    readonly colors: Float32Array;
    private readonly spinAngles: Float32Array;
    private readonly dummy = new THREE.Object3D();
    private readonly cubeColor = new THREE.Color();
    private readonly dimmedRestingColor = new THREE.Color();

    constructor(
        private readonly columns: number,
        private readonly rows: number,
    ) {
        this.matrices = new Float32Array(columns * rows * 16);
        this.colors = new Float32Array(columns * rows * 3);
        this.spinAngles = new Float32Array(columns * rows);
    }

    update(levels: Float32Array, { depth, spin, restingColor, raisedColor, backdropLift }: CubeLook): void {
        this.dimmedRestingColor.copy(restingColor).multiplyScalar(0.4 ** 2.2);
        const centerColumn = (this.columns - 1) / 2;
        const centerRow = (this.rows - 1) / 2;
        const reach = centerRow + 1;

        for (let x = 0; x < this.columns; x++) {
            const level = levels[Math.floor(Math.abs(x - centerColumn))];
            for (let y = 0; y < this.rows; y++) {
                const distance = Math.abs(y - centerRow);
                const raw = Math.min(1, Math.max(0, level * reach - distance + 1));
                const active = raw * raw * (3 - 2 * raw);

                const index = x * this.rows + y;
                this.dummy.position.set(x - centerColumn, y - centerRow, active * depth + (1 - active) * backdropLift);
                this.dummy.scale.setScalar(0.85 + 0.15 * active);
                if (active > 0.05) {
                    this.spinAngles[index] += spin * 70 * Math.pow(Math.min(1, level), 3);
                } else {
                    this.spinAngles[index] +=
                        (Math.round(this.spinAngles[index] / TURN) * TURN - this.spinAngles[index]) * 0.1;
                }
                this.dummy.rotation.set(-0.55 * active, 0.7 * active + this.spinAngles[index], 0);
                this.dummy.updateMatrix();
                this.dummy.matrix.toArray(this.matrices, index * 16);

                this.cubeColor.copy(this.dimmedRestingColor).lerp(raisedColor, active);
                this.cubeColor.toArray(this.colors, index * 3);
            }
        }
    }
}

describe('the plain grid', () => {
    it.each([
        [5, 4],
        [42, 32],
        [75, 32],
        [1, 1],
    ])('draws a %i by %i grid bit for bit as before patterns and glints existed', (columns, rows) => {
        const grid = new CubeGrid({ columns, rows });
        const frozen = new FrozenGrid(columns, rows);
        const levels = new Float32Array(grid.bandCount);
        for (let frame = 0; frame < 40; frame++) {
            for (let i = 0; i < levels.length; i++) levels[i] = Math.max(0, Math.sin(frame * 0.7 + i * 1.3)) * 1.1;
            const look = { ...LOOK, spin: 0.004 * (frame % 7), backdropLift: (frame % 5) * 0.3 };
            grid.update(levels, look);
            frozen.update(levels, look);
        }
        expect(Array.from(grid.mesh.instanceMatrix.array)).toEqual(Array.from(frozen.matrices));
        expect(Array.from(grid.mesh.instanceColor!.array)).toEqual(Array.from(frozen.colors));
    });
});

describe('patterns and glints', () => {
    const size = { columns: 13, rows: 11 };
    const heights = (grid: CubeGrid) =>
        Array.from({ length: grid.mesh.count }, (_, i) => grid.mesh.instanceMatrix.array[i * 16 + 14]);
    const draw = (levels: Float32Array, extra: Partial<CubeLook>) => {
        const grid = new CubeGrid(size);
        grid.update(levels, { ...LOOK, backdropLift: 0, ...extra });
        return grid;
    };
    const ramp = Float32Array.from([1, 0.9, 0.7, 0.5, 0.3, 0.1, 0]);

    it('is the plain grid, bit for bit, with all the weight on columns', () => {
        const plain = draw(ramp, {});
        const weighted = draw(ramp, { patternWeights: Float32Array.from([1, 0, 0, 0]) });
        expect(Array.from(weighted.mesh.instanceMatrix.array)).toEqual(Array.from(plain.mesh.instanceMatrix.array));
        expect(Array.from(weighted.mesh.instanceColor!.array)).toEqual(Array.from(plain.mesh.instanceColor!.array));
    });

    it('raises rings by the distance from the middle, and nothing at rest', () => {
        const rings = draw(ramp, { patternWeights: Float32Array.from([0, 1, 0, 0]) });
        const z = heights(rings);
        const at = (x: number, y: number) => z[x * 11 + y];
        expect(at(6, 5)).toBeCloseTo(LOOK.depth, 5);
        expect(at(9, 5)).toBeCloseTo(at(6, 8), 5);
        expect(at(9, 5)).toBeLessThan(at(7, 5));
        expect(at(0, 0)).toBe(0);
        expect(draw(new Float32Array(7), { patternWeights: Float32Array.from([0, 1, 0, 0]) }).meanActivation).toBe(0);
    });

    it('blends as the weighted sum of both patterns', () => {
        const columns = heights(draw(ramp, {}));
        const rows = heights(draw(ramp, { patternWeights: Float32Array.from([0, 0, 0, 1]) }));
        const half = heights(draw(ramp, { patternWeights: Float32Array.from([0.5, 0, 0, 0.5]) }));
        half.forEach((value, i) => expect(value).toBeCloseTo((columns[i] + rows[i]) / 2, 5));
    });

    it('adds the glints to resting cubes only, and moves nothing', () => {
        const glints = new Float32Array(13 * 11).fill(0.1);
        const plain = draw(ramp, {});
        const lit = draw(ramp, { glints });
        expect(heights(lit)).toEqual(heights(plain));
        const added = (x: number, y: number) => colorOf(lit, x, y).g - colorOf(plain, x, y).g;
        expect(added(0, 0)).toBeCloseTo(0.1, 5);
        expect(added(6, 5)).toBeCloseTo(0, 5);
    });
});

describe('a pattern blend restarted midway', () => {
    it('changes no cube by more than 0.05 of its activation in a 60 fps frame', () => {
        const size = { columns: 42, rows: 32 };
        const grid = new CubeGrid(size);
        const blend = new PatternBlend();
        // Held levels, so only the blend moves the cubes, uneven so that the patterns differ from each other.
        const levels = Float32Array.from({ length: grid.bandCount }, (_, i) => 0.5 + 0.5 * Math.cos(i * 0.9));
        const look = { ...LOOK, backdropLift: 0, patternWeights: blend.weights };
        const shown = new Float32Array(grid.mesh.count);
        // With no lift at rest a cube's z is its activation times the depth.
        const activation = (i: number) => grid.mesh.instanceMatrix.array[i * 16 + 14] / LOOK.depth;
        // Every new target arrives while the last blend is still moving. 2 s is a transition and 0.6 s the release back to
        // columns when Focused goes off (cubesFocusedReactions.ts).
        const restarts = new Map([
            [0, [1, 2]],
            [40, [2, 2]],
            [70, [3, 2]],
            [100, [0, 0.6]],
            [115, [1, 2]],
            [140, [0, 0.6]],
        ]);

        grid.update(levels, look);
        let largest = 0;
        for (let frame = 0; frame < 240; frame++) {
            const restart = restarts.get(frame);
            if (restart) blend.to(restart[0], restart[1]);
            for (let i = 0; i < shown.length; i++) shown[i] = activation(i);
            blend.step(1 / 60);
            grid.update(levels, look);
            for (let i = 0; i < shown.length; i++) largest = Math.max(largest, Math.abs(activation(i) - shown[i]));
        }
        expect(largest).toBeGreaterThan(0);
        expect(largest).toBeLessThanOrEqual(0.05);
    });
});
