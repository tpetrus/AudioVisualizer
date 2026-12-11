import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
    SPOT_ANGLE,
    SPOT_BEAM_BOTTOM,
    SPOT_BEAM_TOP,
    SPOT_INTENSITY,
    SPOT_POOL_GAIN,
    SPOT_POOL_RADIUS,
    SPOT_SOURCE,
} from './dancingCharacterConfig';
import { createSpotlightGeometry, DancerSpotlight } from './dancingCharacterSpotlight';

describe('createSpotlightGeometry', () => {
    const white = new THREE.Color(1, 1, 1);
    const geometry = createSpotlightGeometry([1, 6, -1], 0.1, 0.8, 8, white);
    const position = geometry.getAttribute('position');
    const color = geometry.getAttribute('color');

    it('runs the beam from a small ring at the source to the pool circle on the floor', () => {
        // The first ring is the source end of the beam, the second its floor end.
        for (let i = 0; i < 8; i++) {
            expect(position.getY(i)).toBeCloseTo(6, 6);
            expect(Math.hypot(position.getX(i) - 1, position.getZ(i) + 1)).toBeCloseTo(0.1, 6);
            expect(color.getX(i)).toBeCloseTo(SPOT_BEAM_TOP, 6);
            const floor = 8 + i;
            expect(position.getY(floor)).toBeLessThan(0.05);
            expect(Math.hypot(position.getX(floor), position.getZ(floor))).toBeCloseTo(0.8, 6);
            expect(color.getX(floor)).toBeCloseTo(SPOT_BEAM_BOTTOM, 6);
        }
        // The shaft is fainter at the source than where it meets the floor.
        expect(SPOT_BEAM_TOP).toBeLessThan(SPOT_BEAM_BOTTOM);
    });

    it('makes a pool brightest under the dancer that feathers to nothing past the beam', () => {
        const center = 16;
        expect(position.getX(center)).toBe(0);
        expect(position.getZ(center)).toBe(0);
        expect(color.getX(center)).toBeCloseTo(SPOT_POOL_GAIN, 6);
        // The outermost ring is past the pool's radius and adds no light.
        const last = position.count - 1;
        expect(Math.hypot(position.getX(last), position.getZ(last))).toBeGreaterThan(0.8);
        expect(color.getX(last)).toBe(0);
        // Every index points at a vertex, in whole triangles.
        const index = geometry.getIndex()!;
        expect(index.count % 3).toBe(0);
        for (let i = 0; i < index.count; i++) expect(index.getX(i)).toBeLessThan(position.count);
    });

    it('faces every pool triangle up, so the one-sided material draws the whole pool from above', () => {
        const index = geometry.getIndex()!;
        const a = new THREE.Vector3();
        const b = new THREE.Vector3();
        const c = new THREE.Vector3();
        let pool = 0;
        for (let i = 0; i < index.count; i += 3) {
            a.fromBufferAttribute(position, index.getX(i));
            b.fromBufferAttribute(position, index.getX(i + 1));
            c.fromBufferAttribute(position, index.getX(i + 2));
            // The pool's triangles lie flat on the floor; the beam's reach up to the source.
            if (Math.max(a.y, b.y, c.y) > 0.05) continue;
            pool++;
            const normal = b.clone().sub(a).cross(c.clone().sub(a));
            expect(normal.y).toBeGreaterThan(0);
        }
        // The middle fan and the two bands out to the feathered edge.
        expect(pool).toBe(8 * 5);
    });

    it('tints the light with the color it is given', () => {
        const red = createSpotlightGeometry([0, 5, 0], 0.1, 0.5, 6, new THREE.Color(1, 0, 0));
        const colors = red.getAttribute('color');
        for (let i = 0; i < colors.count; i++) {
            expect(colors.getY(i)).toBe(0);
            expect(colors.getZ(i)).toBe(0);
        }
        red.dispose();
    });
});

describe('DancerSpotlight', () => {
    it('adds a narrow spotlight aimed at the feet and one additive beam, and follows the floor', () => {
        const scene = new THREE.Scene();
        const spot = new DancerSpotlight(scene);
        expect(scene.children).toContain(spot.light);
        expect(scene.children).toContain(spot.light.target);
        expect(scene.children).toContain(spot.beam);
        expect(spot.light.angle).toBe(SPOT_ANGLE);
        expect(spot.light.intensity).toBe(SPOT_INTENSITY);
        expect(spot.light.castShadow).toBe(false);
        expect(spot.beam.material.blending).toBe(THREE.AdditiveBlending);
        expect(spot.beam.material.depthWrite).toBe(false);
        // The light's cone covers the drawn pool, so the two agree.
        const distance = Math.hypot(...SPOT_SOURCE);
        expect(Math.tan(SPOT_ANGLE) * distance).toBeGreaterThan(SPOT_POOL_RADIUS);

        spot.setFloorY(-0.9);
        expect(spot.beam.position.y).toBe(-0.9);
        expect(spot.light.position.toArray()).toEqual([SPOT_SOURCE[0], SPOT_SOURCE[1] - 0.9, SPOT_SOURCE[2]]);
        expect(spot.light.target.position.toArray()).toEqual([0, -0.9, 0]);
        spot.dispose();
    });

    it('removes everything it added and frees its geometry and material, once', () => {
        const scene = new THREE.Scene();
        const spot = new DancerSpotlight(scene);
        const geometry = vi.spyOn(spot.beam.geometry, 'dispose');
        const material = vi.spyOn(spot.beam.material, 'dispose');
        spot.dispose();
        spot.dispose();
        expect(scene.children).toHaveLength(0);
        expect(geometry).toHaveBeenCalledTimes(1);
        expect(material).toHaveBeenCalledTimes(1);
    });
});
