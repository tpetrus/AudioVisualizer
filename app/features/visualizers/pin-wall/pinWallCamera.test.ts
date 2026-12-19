import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { cameraPose, createPinWallPose, fitDistance, pinWallCameraConfig } from './pinWallCamera';
import {
    BACKING_OFFSET,
    CAMERA_DISTANCE,
    CAMERA_FAR,
    CAMERA_FOV,
    CAMERA_NEAR,
    DEPTH_MAX,
    DEPTH_MIN,
    PIN_PITCH,
} from './pinWallConfig';
import { backingVertices, fitWall } from './pinWallLayout';

const ASPECTS = [
    ['9:16', 9 / 16],
    ['4:3', 4 / 3],
    ['16:9', 16 / 9],
    ['21:9', 21 / 9],
] as const;
const REST = CAMERA_DISTANCE + BACKING_OFFSET;
const extentFor = (aspect: number) =>
    fitWall({ fovDeg: CAMERA_FOV, distance: CAMERA_DISTANCE, backingOffset: BACKING_OFFSET, pitch: PIN_PITCH }, aspect);

// Paces that cover the drift's whole envelope, both axes' extremes and their combinations included.
const PACES = Array.from({ length: 160 }, (_, i) => i * 0.173);

describe('cameraPose', () => {
    it.each([0, -1, NaN])('is exactly the resting camera at Camera motion %s', (motion) => {
        for (const pace of [0, 1.3, 40]) {
            expect(cameraPose(pace, 1, motion, 16 / 9, extentFor(16 / 9), createPinWallPose())).toEqual({
                x: 0,
                y: 0,
                z: CAMERA_DISTANCE,
                targetX: 0,
                targetY: 0,
                targetZ: -BACKING_OFFSET,
            });
        }
    });

    it('starts at rest, so the drift never begins with a jump', () => {
        const pose = cameraPose(0, 0, 1, 16 / 9, extentFor(16 / 9), createPinWallPose());
        expect([pose.x, pose.y, pose.z]).toEqual([0, 0, CAMERA_DISTANCE]);
    });

    describe.each(ASPECTS)('at %s (AC4)', (_name, aspect) => {
        const extent = extentFor(aspect);

        it.each([DEPTH_MIN, DEPTH_MAX])('keeps every edge of the view on the plates at Depth %s', (depth) => {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute(
                'position',
                new THREE.BufferAttribute(backingVertices(extent, depth, new Float32Array(36)), 3),
            );
            const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
            const camera = new THREE.PerspectiveCamera(CAMERA_FOV, aspect, CAMERA_NEAR, CAMERA_FAR);
            const raycaster = new THREE.Raycaster();
            const pose = createPinWallPose();
            // Just inside the frame: the solved distance puts the limiting corner exactly on the rim.
            const edge = 0.9999;
            const points = [-edge, 0, edge].flatMap((x) => [-edge, 0, edge].map((y) => new THREE.Vector2(x, y)));
            for (const pace of PACES) {
                for (const push of [0, 1]) {
                    cameraPose(pace, push, 1, aspect, extent, pose);
                    camera.position.set(pose.x, pose.y, pose.z);
                    camera.lookAt(pose.targetX, pose.targetY, pose.targetZ);
                    camera.updateMatrixWorld(true);
                    for (const point of points) {
                        raycaster.setFromCamera(point, camera);
                        const hit = raycaster.intersectObject(mesh).length > 0;
                        expect(hit, `pace ${pace} push ${push} ndc ${point.x},${point.y}`).toBe(true);
                    }
                }
            }
        });

        it('costs at most 8 percent of zoom to hide the edges, and really moves', () => {
            const pose = createPinWallPose();
            let widest = 0;
            for (let pace = 0; pace < 60; pace += 0.02) {
                cameraPose(pace, 0, 1, aspect, extent, pose);
                const distance = Math.hypot(pose.x, pose.y, pose.z + BACKING_OFFSET);
                expect(REST / distance).toBeLessThanOrEqual(1.08);
                widest = Math.max(widest, Math.hypot(pose.x, pose.y) / distance);
            }
            expect((Math.asin(widest) * 180) / Math.PI).toBeGreaterThan(3.5);
        });
    });

    it('pushes in with a moment, as far as Camera motion allows', () => {
        const distance = (push: number, motion: number) => {
            const pose = cameraPose(0, push, motion, 16 / 9, extentFor(16 / 9), createPinWallPose());
            return pose.z + BACKING_OFFSET;
        };
        expect(distance(1, 1)).toBeCloseTo(REST * (1 - pinWallCameraConfig.push), 6);
        expect(distance(1, 0.5)).toBeCloseTo(REST * (1 - pinWallCameraConfig.push / 2), 6);
        expect(distance(0.35, 1)).toBeGreaterThan(distance(1, 1));
        // More than 1 is read as 1.
        expect(distance(1, 4)).toBe(distance(1, 1));
    });
});

describe('fitDistance', () => {
    it('is the resting distance head on and shrinks as the camera leans', () => {
        const extent = extentFor(16 / 9);
        expect(fitDistance(0, 0, 16 / 9, extent)).toBe(REST);
        const leaning = fitDistance(0.15, 0.05, 16 / 9, extent);
        expect(leaning).toBeLessThan(REST);
        expect(fitDistance(-0.15, 0.05, 16 / 9, extent)).toBeCloseTo(leaning, 6);
    });
});
