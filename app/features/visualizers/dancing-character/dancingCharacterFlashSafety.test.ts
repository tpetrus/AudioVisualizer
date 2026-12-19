import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SECTION_PHASE, type SectionPhase } from '~/features/rhythm/sectionEnergy';
import { createRhythmState } from '~/features/rhythm/types';
import { defaultValues } from '~/components/ControlPanel/controls';
import { dancingCharacterControls } from './dancingCharacterControls';
import {
    CLUB_MAX_FLASHES_PER_SECOND,
    FLASH_JUMP_THRESHOLD,
    STROBE_MAX_FLASHES_PER_SECOND,
} from './dancingCharacterConfig';
import { ClubSet } from './dancingCharacterClub';
import { DropEffects } from './dancingCharacterDropEffects';
import { ShowRig } from './dancingCharacterShowRig';
import { DancingCharacterScene } from './dancingCharacterScene';

// Photosensitivity, the whole show at once, with frame hitches and restarts thrown in: with the strobe off nothing may brighten the picture by more than
// FLASH_JUMP_THRESHOLD in a frame more than three times in any second, whatever the music and the settings do. The
// picture is a unit model: every light source as a 0..1 share of its own full brightness, and the confetti, which gives no
// light, as the share of the picture it covers.

// A small seeded generator (mulberry32), so a failure can be run again.
function createRandom(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function meanLuma(mesh: THREE.InstancedMesh): number {
    const colors = mesh.instanceColor!.array;
    let sum = 0;
    for (let i = 0; i < mesh.count; i++) {
        sum += 0.2126 * colors[i * 3] + 0.7152 * colors[i * 3 + 1] + 0.0722 * colors[i * 3 + 2];
    }
    return sum / mesh.count;
}

interface Parts {
    club: ClubSet;
    rig: ShowRig;
    effects: DropEffects;
}

function sources(scene: THREE.Scene, parts: Parts): number[] {
    const meshes = scene.children.filter((child) => (child as THREE.InstancedMesh).isInstancedMesh);
    const tiles = meshes[0] as THREE.InstancedMesh;
    const cones = parts.club.materials.cones;
    let confetti = 0;
    const pieces = meshes[meshes.length - 1] as THREE.InstancedMesh;
    if (pieces.visible) {
        // A zero-scale piece is not there.
        const matrices = pieces.instanceMatrix.array;
        for (let i = 0; i < pieces.count; i++) {
            if (Math.hypot(matrices[i * 16], matrices[i * 16 + 1], matrices[i * 16 + 2]) > 0) confetti++;
        }
        // What every piece together could cover if each faced the camera: the picture is about 25 square meters at the
        // dancer's distance.
        const { width, height } = (pieces.geometry as THREE.PlaneGeometry).parameters;
        confetti *= (width * height) / 25;
    }
    return [
        meanLuma(tiles),
        parts.club.room.meanLevel,
        cones.reduce((sum, cone) => sum + cone.opacity, 0) / cones.length,
        parts.rig.brightness,
        parts.effects.brightness,
        confetti,
    ];
}

// The most entries of `times` in any closed one-second window.
function mostPerSecond(times: number[]): number {
    let most = 0;
    for (let a = 0; a < times.length; a++) {
        let b = a;
        while (b < times.length && times[b] - times[a] <= 1) b++;
        most = Math.max(most, b - a);
    }
    return most;
}

describe('flashes of the whole show', () => {
    it.each([
        [30, false],
        [60, false],
        [144, false],
        [10, true],
        [30, true],
        [60, true],
        [144, true],
    ])('keep to their limit at %i fps (strobe: %s) through random drops, bass and settings', (fps, strobe) => {
        const random = createRandom(fps);
        const scene = new THREE.Scene();
        const dancing = new DancingCharacterScene(
            scene,
            new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100),
            defaultValues(dancingCharacterControls),
        );
        dancing.showStage.setDetail('enhanced');
        const parts = dancing as unknown as Parts;
        const settings = { ...defaultValues(dancingCharacterControls), intensity: 1.5, bassStrength: 1, strobe };
        const rhythm = createRhythmState();
        const signal = {
            level: 1,
            phase: SECTION_PHASE.peak as SectionPhase,
            build: 0,
            dropCount: 0,
            dropAge: Infinity,
        };
        let time = 0;
        const jumps: number[] = [];
        let last = sources(scene, parts);
        let brightest = 0;
        for (let i = 0; i < 40 * fps; i++) {
            // Now and then a frame comes late, up to the longest step the scene takes.
            const dt = random() < 0.02 ? 0.1 : 1 / fps;
            time += dt;
            if (random() < dt / 8) dancing.restartDance();
            signal.dropAge += dt;
            if (random() < dt / 3) {
                signal.dropCount++;
                signal.dropAge = 0;
            }
            if (random() < dt) signal.phase = Math.floor(random() * 4) as SectionPhase;
            if (random() < dt) signal.level = random();
            if (random() < dt) signal.build = random();
            if (random() < dt / 2) settings.intensity = random() * 1.5;
            rhythm.beatPhase = (time * 2.3) % 1;
            rhythm.bpm = 138;
            dancing.update({
                dt,
                gateDt: dt,
                rhythm,
                // Hits that keep reaching the flash threshold, so the limiter flashes whenever it may.
                bass: (time * 5.1) % 1 < 0.4 ? 1 : 0,
                settings,
                cameraLocked: true,
                intensity: signal,
            });
            const now = sources(scene, parts);
            const rise = now.reduce((sum, value, s) => sum + Math.max(0, value - last[s]), 0);
            if (rise / now.length > FLASH_JUMP_THRESHOLD || now.some((v, s) => v - last[s] > FLASH_JUMP_THRESHOLD)) {
                jumps.push(time);
            }
            brightest = Math.max(brightest, now[3]);
            last = now;
        }
        // The show was on, or the count would say nothing.
        expect(brightest).toBeGreaterThan(0.5);
        // So did the flashes: a detector that sees none would pass any limit.
        expect(jumps.length).toBeGreaterThan(10);
        const limit = strobe ? STROBE_MAX_FLASHES_PER_SECOND : CLUB_MAX_FLASHES_PER_SECOND;
        expect(mostPerSecond(jumps)).toBeLessThanOrEqual(limit);
        if (strobe) expect(mostPerSecond(jumps)).toBeGreaterThan(CLUB_MAX_FLASHES_PER_SECOND);
        dancing.dispose();
    });
});
