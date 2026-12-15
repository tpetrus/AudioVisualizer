// Generates the three seamlessly tileable stone and ice textures of the spinning vortex's enhanced look, procedurally
// and deterministically (seeded noise, no downloads), so the committed images can always be rebuilt byte for byte.
//   stone-albedo.webp        RGB, sRGB: dark cut slate with fine grain, faint strata and speckle.
//   stone-normal-rough.webp  RGBA, linear: OpenGL tangent-space normal from the same height field, roughness in alpha.
//   ice-detail.webp          RGB, linear: R frost mask, G fine ice cracks, B height for the stone to ice blend.
// Usage (also in app/features/visualizers/spinning-vortex/enhanced/assets/CREDITS.md):
//   npx esbuild scripts/spinning-vortex-textures/generate.ts --bundle --platform=node --format=esm --packages=external
//     --log-level=warning --outfile=node_modules/.cache/spinning-vortex-textures.mjs
//   node node_modules/.cache/spinning-vortex-textures.mjs [--out <dir>]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { PeriodicFbm, PeriodicVoronoi, createRandom, type VoronoiSample } from './noise';

const SIZE = 512;
const DEFAULT_OUT = 'app/features/visualizers/spinning-vortex/enhanced/assets';
// Dark slate: a base linear level of 0.14 and a neutral, very slightly cool tint (the walls get their color from light).
const STONE_LEVEL = 0.14;
const STONE_TINT = [0.97, 1, 1.04] as const;

const USAGE = `Usage: node spinning-vortex-textures.mjs [--out <dir>]
Writes stone-albedo.webp, stone-normal-rough.webp and ice-detail.webp (512x512, tileable) into <dir>
(default ${DEFAULT_OUT}). Output is deterministic.`;

function clamp01(value: number): number {
    return Math.min(1, Math.max(0, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
}

function linearToSrgb(value: number): number {
    const v = clamp01(value);
    return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
}

function toByte(value: number): number {
    return Math.round(clamp01(value) * 255);
}

interface Fields {
    height: Float32Array;
    grain: Float32Array;
    ridge: Float32Array;
    speckle: Float32Array;
    frost: Float32Array;
    iceCracks: Float32Array;
    iceHeight: Float32Array;
}

// Horizontal strata per tile. An integer, so the sine of the warped v coordinate still tiles.
const STRATA_COUNT = 14;

// The ice fields below share one seeded stream with the noises that used to shape the stone. Those noises are still
// built, in the same order, only so the stream (and with it ice-detail.webp) stays byte for byte what it was.
function reserve(...unused: unknown[]): void {
    void unused;
}

function buildFields(): Fields {
    const random = createRandom(0x5107e);
    reserve(new PeriodicFbm(3, 5, random), new PeriodicFbm(16, 3, random), new PeriodicFbm(24, 2, random));
    reserve(new PeriodicFbm(5, 4, random), new PeriodicFbm(4, 4, random));
    const frostNoise = new PeriodicFbm(4, 5, random);
    const crystalNoise = new PeriodicFbm(32, 2, random);
    const iceHeightNoise = new PeriodicFbm(6, 5, random);
    reserve(new PeriodicFbm(64, 3, random), new PeriodicFbm(3, 3, random), new PeriodicFbm(3, 3, random));
    reserve(new PeriodicFbm(4, 3, random), new PeriodicVoronoi(5, random));
    const iceCrackCells = new PeriodicVoronoi(11, random);

    // The slate has its own stream, so retuning it never moves the ice.
    const slate = createRandom(0x51a7e);
    const grainFine = new PeriodicFbm(64, 2, slate);
    const grainCoarse = new PeriodicFbm(32, 2, slate);
    const strataWarp = new PeriodicFbm(6, 3, slate);
    const strataFade = new PeriodicFbm(5, 2, slate);
    const speckleNoise = new PeriodicFbm(128, 1, slate);

    const sample: VoronoiSample = { f1: 0, f2: 0 };
    const count = SIZE * SIZE;
    const fields: Fields = {
        height: new Float32Array(count),
        grain: new Float32Array(count),
        ridge: new Float32Array(count),
        speckle: new Float32Array(count),
        frost: new Float32Array(count),
        iceCracks: new Float32Array(count),
        iceHeight: new Float32Array(count),
    };
    for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
            const u = x / SIZE;
            const v = y / SIZE;
            const i = y * SIZE + x;
            // Crisp grain: two bands of fine value noise, centered on zero.
            const grain = (grainFine.sample(u, v) - 0.5) * 0.7 + (grainCoarse.sample(u, v) - 0.5) * 0.3;
            // Cleavage planes: a sine of a slightly noise-warped v, so the planes stay straight but not ruler perfect, and
            // a low-frequency fade makes some planes stronger than others. Only v is warped, so no line wanders sideways.
            const warpedV = v + 0.012 * (strataWarp.sample(u, v) - 0.5);
            const wave = Math.sin(2 * Math.PI * STRATA_COUNT * warpedV);
            const strength = 0.55 + 0.45 * smoothstep(0.35, 0.65, strataFade.sample(u, v));
            // A flat top with a sharp falling edge reads as a stepped plane rather than a soft ripple.
            const ridge = smoothstep(-0.2, 0.9, wave) * strength;
            // Sparse pinpoints, mostly bright mica glints with a few dark pits.
            const speck = speckleNoise.sample(u, v);
            const glint = smoothstep(0.74, 0.8, speck);
            const pit = smoothstep(0.26, 0.2, speck);
            fields.grain[i] = grain;
            fields.ridge[i] = ridge;
            fields.speckle[i] = glint - pit * 0.7;
            fields.height[i] = grain * 0.055 + ridge * 0.1 - pit * 0.05;

            iceCrackCells.sample(u, v, sample);
            const iceEdge = (sample.f2 - sample.f1) * 11;
            const line = 1 - smoothstep(0.0, 0.05, iceEdge);
            const crystal = smoothstep(0.55, 0.75, crystalNoise.sample(u, v));
            fields.iceCracks[i] = clamp01(line * 0.85 + crystal * 0.4);
            fields.frost[i] = smoothstep(0.38, 0.62, frostNoise.sample(u, v));
            fields.iceHeight[i] = smoothstep(0.2, 0.8, iceHeightNoise.sample(u, v));
        }
    }
    return fields;
}

function wrap(value: number): number {
    return (value + SIZE) % SIZE;
}

function albedoImage(fields: Fields): Buffer {
    const out = Buffer.alloc(SIZE * SIZE * 3);
    for (let i = 0; i < SIZE * SIZE; i++) {
        // Dark slate, about 0.08 to 0.25 linear: grain and strata modulate the base, glints lift single pixels.
        const k = 1 + 0.55 * fields.grain[i] + 0.16 * (fields.ridge[i] - 0.4) + 0.9 * fields.speckle[i];
        const level = clamp01(STONE_LEVEL * k);
        out[i * 3] = toByte(linearToSrgb(level * STONE_TINT[0]));
        out[i * 3 + 1] = toByte(linearToSrgb(level * STONE_TINT[1]));
        out[i * 3 + 2] = toByte(linearToSrgb(level * STONE_TINT[2]));
    }
    return out;
}

const MIN_ROUGHNESS_ALPHA = 51;

function normalRoughImage(fields: Fields): Buffer {
    const out = Buffer.alloc(SIZE * SIZE * 4);
    const strength = 5;
    let minRoughnessAlpha = 255;
    for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
            const i = y * SIZE + x;
            // Wrap-around central differences keep the normals continuous across the tile edges.
            const dx = (fields.height[y * SIZE + wrap(x + 1)] - fields.height[y * SIZE + wrap(x - 1)]) * 0.5;
            const dy = (fields.height[wrap(y + 1) * SIZE + x] - fields.height[wrap(y - 1) * SIZE + x]) * 0.5;
            // Image rows grow downward but OpenGL tangent-space +Y points up, so the y slope flips sign.
            let nx = -dx * strength * SIZE * 0.02;
            let ny = dy * strength * SIZE * 0.02;
            let nz = 1;
            const length = Math.hypot(nx, ny, nz);
            nx /= length;
            ny /= length;
            nz /= length;
            out[i * 4] = toByte(nx * 0.5 + 0.5);
            out[i * 4 + 1] = toByte(ny * 0.5 + 0.5);
            out[i * 4 + 2] = toByte(nz * 0.5 + 0.5);
            // Mostly matte, a little glossier on the strata ridges where the cleaved face is polished.
            const rough = 0.8 - 0.22 * fields.ridge[i] + 0.04 * fields.grain[i];
            out[i * 4 + 3] = toByte(Math.min(0.85, Math.max(0.5, rough)));
            minRoughnessAlpha = Math.min(minRoughnessAlpha, out[i * 4 + 3]);
        }
    }
    // The browser premultiplies the alpha into the RGB when it uploads the image, so a low alpha would crush the
    // normal's precision. Roughness never goes below 0.2 (51 of 255) so the normal stays intact.
    if (minRoughnessAlpha < MIN_ROUGHNESS_ALPHA) {
        throw new Error(
            `stone-normal-rough roughness alpha reaches ${minRoughnessAlpha}, below the ${MIN_ROUGHNESS_ALPHA} (0.2) the normal RGB needs to survive premultiplication.`,
        );
    }
    return out;
}

function iceImage(fields: Fields): Buffer {
    const out = Buffer.alloc(SIZE * SIZE * 3);
    for (let i = 0; i < SIZE * SIZE; i++) {
        out[i * 3] = toByte(fields.frost[i]);
        out[i * 3 + 1] = toByte(fields.iceCracks[i]);
        out[i * 3 + 2] = toByte(fields.iceHeight[i]);
    }
    return out;
}

function parseOut(argv: string[]): string | null {
    if (argv.includes('--help') || argv.includes('-h')) return null;
    const index = argv.indexOf('--out');
    if (index === -1) return DEFAULT_OUT;
    const value = argv[index + 1];
    if (value === undefined) throw new Error('--out needs a directory');
    return value;
}

// Writes only when the content differs, so unchanged output keeps its timestamp and git sees no change.
function writeIfChanged(path: string, data: Buffer): void {
    try {
        if (readFileSync(path).equals(data)) return;
    } catch {
        // No existing file to compare with.
    }
    writeFileSync(path, data);
}

async function main(): Promise<void> {
    const out = parseOut(process.argv.slice(2));
    if (out === null) {
        console.log(USAGE);
        return;
    }
    mkdirSync(out, { recursive: true });
    const fields = buildFields();
    const raw = (channels: 3 | 4) => ({ raw: { width: SIZE, height: SIZE, channels } });
    const files: [string, Buffer][] = [
        [
            'stone-albedo.webp',
            await sharp(albedoImage(fields), raw(3)).webp({ quality: 88, smartSubsample: false, effort: 6 }).toBuffer(),
        ],
        [
            // Near-lossless keeps the alpha (roughness) exact and the normal vectors within a few levels, which lossy WebP would smear.
            'stone-normal-rough.webp',
            await sharp(normalRoughImage(fields), raw(4))
                .webp({ lossless: true, nearLossless: true, quality: 80, effort: 6 })
                .toBuffer(),
        ],
        [
            'ice-detail.webp',
            await sharp(iceImage(fields), raw(3)).webp({ quality: 80, smartSubsample: false, effort: 6 }).toBuffer(),
        ],
    ];
    for (const [name, data] of files) {
        writeIfChanged(join(out, name), data);
        console.log(`${name}: ${(data.length / 1024).toFixed(1)} KB`);
    }
}

await main();
