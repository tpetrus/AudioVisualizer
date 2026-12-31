import * as THREE from 'three';
import { SpectrumLevels } from '~/features/visualizers/shared/reactions/rig/spectrumLevels';
import { bassInkSceneConfig, type SpectrumConfig } from './bassInkSceneConfig';

// The recent spectrum as a small texture the cloud's vertex shader reads per point: one column per log-spaced
// frequency, one row per frame, a ring of the latest rows. Each point reads the frequency its angle on screen stands
// for, from a row further back the closer it is to the center, so the outline is the spectrum now and each frequency
// rolls inward behind it as a wave (the way the rows of the trio sheets chase the front row).
//
// How the levels follow the music is the shared rig's SpectrumLevels; the rig steps this very object, and every step
// here also adds the new levels as the next row.
export class SpectrumField extends SpectrumLevels {
    readonly texture: THREE.DataTexture;
    readonly rows: number;
    // Row most recently written.
    head = 0;

    private readonly data: Uint8Array;

    constructor(config: SpectrumConfig = bassInkSceneConfig.spectrum) {
        super(config);
        this.rows = config.rows;
        this.data = new Uint8Array(this.columns * this.rows);
        this.texture = new THREE.DataTexture(
            this.data,
            this.columns,
            this.rows,
            THREE.RedFormat,
            THREE.UnsignedByteType,
        );
        // Linear across frequencies and rows so the waves are smooth; repeating in time because the rows are a ring.
        this.texture.magFilter = THREE.LinearFilter;
        this.texture.minFilter = THREE.LinearFilter;
        this.texture.wrapS = THREE.ClampToEdgeWrapping;
        this.texture.wrapT = THREE.RepeatWrapping;
        this.texture.generateMipmaps = false;
        this.texture.needsUpdate = true;
    }

    // 0..1 vertical texture coordinate of the newest row's center, for the shader.
    get headCoordinate(): number {
        return (this.head + 0.5) / this.rows;
    }

    // Adds this frame's spectrum as the newest row.
    override update(spectrum: Uint8Array, binHz: number, dtSeconds: number): void {
        super.update(spectrum, binHz, dtSeconds);
        this.pushRow();
    }

    // Adds the next row from per-column targets: the focused look's ripple.
    override write(targets: Float32Array, dtSeconds: number, follow = true): void {
        super.write(targets, dtSeconds, follow);
        this.pushRow();
    }

    override fade(dtSeconds: number): void {
        super.fade(dtSeconds);
        this.pushRow();
    }

    // The mean level (0..1) of the newest row, for the dev telemetry.
    newestMean(): number {
        let total = 0;
        for (let column = 0; column < this.columns; column++) {
            total += this.levels[column];
        }
        return total / this.columns;
    }

    dispose(): void {
        this.texture.dispose();
    }

    private pushRow(): void {
        this.head = (this.head + 1) % this.rows;
        const offset = this.head * this.columns;
        for (let column = 0; column < this.columns; column++) {
            this.data[offset + column] = Math.round(this.levels[column] * 255);
        }
        this.texture.needsUpdate = true;
    }
}
