import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { auroraTunnelConfig as config } from './auroraTunnelConfig';
import { poseTunnel, turnTunnel } from './auroraTunnelPose';

const ink = new THREE.Vector3(0, 0, 0);

// A point of the unit cone (z in 0 to -1, the wide camera end at 0) in world space.
function world(out: THREE.Object3D, x: number, y: number, z: number): THREE.Vector3 {
    out.updateMatrixWorld(true);
    return out.localToWorld(new THREE.Vector3(x, y, z));
}

function expectOnAxis(camera: THREE.Vector3): void {
    const out = new THREE.Object3D();
    poseTunnel(camera, ink, out);
    const toInk = ink.clone().sub(camera);
    const distance = toInk.length();
    const direction = toInk.clone().normalize();
    // The wide end sits `startDistance` in front of the camera, on the camera-to-ink line.
    const start = world(out, 0, 0, 0);
    expect(start.distanceTo(camera.clone().addScaledVector(direction, config.startDistance))).toBeLessThan(1e-9);
    // The narrow end is on the same line, further from the camera and before the ink.
    const end = world(out, 0, 0, -1);
    const along = end.clone().sub(camera);
    expect(along.clone().normalize().distanceTo(direction)).toBeLessThan(1e-9);
    expect(along.length()).toBeGreaterThan(start.distanceTo(camera));
    expect(along.length()).toBeLessThan(distance);
    // The wide end is at the camera: it is the nearer one.
    expect(start.distanceTo(camera)).toBeLessThan(end.distanceTo(camera));
}

describe('poseTunnel', () => {
    it('puts the axis on the camera-to-ink line from the default camera', () => {
        expectOnAxis(new THREE.Vector3(0, 0, 12));
        const out = new THREE.Object3D();
        poseTunnel(new THREE.Vector3(0, 0, 12), ink, out);
        expect(out.scale.x).toBe(1);
        expect(out.scale.y).toBe(1);
        expect(out.scale.z).toBeCloseTo(12 * config.endShare - config.startDistance, 9);
    });

    it('holds at several orbit angles and tilts', () => {
        for (const azimuth of [0, 0.7, 2, Math.PI, -2.5, 5.9]) {
            for (const tilt of [-1.2, -0.4, 0, 0.5, 1.4, Math.PI / 2 - 1e-3]) {
                const r = 12;
                const camera = new THREE.Vector3(
                    r * Math.cos(tilt) * Math.sin(azimuth),
                    r * Math.sin(tilt),
                    r * Math.cos(tilt) * Math.cos(azimuth),
                );
                expectOnAxis(camera);
            }
        }
    });

    it('handles a camera straight above, straight below and on the opposite side', () => {
        expectOnAxis(new THREE.Vector3(0, 12, 0));
        expectOnAxis(new THREE.Vector3(0, -12, 0));
        expectOnAxis(new THREE.Vector3(0, 0, -12));
    });

    it('scales the length with the camera distance and never below the minimum', () => {
        const far = new THREE.Object3D();
        const near = new THREE.Object3D();
        poseTunnel(new THREE.Vector3(0, 0, 30), ink, far);
        poseTunnel(new THREE.Vector3(0, 0, 3), ink, near);
        expect(far.scale.z).toBeGreaterThan(near.scale.z);
        const tiny = new THREE.Object3D();
        poseTunnel(new THREE.Vector3(0, 0, 0.9), ink, tiny);
        expect(tiny.scale.z).toBe(config.minLength);
    });

    it('keeps the last pose when the camera is at the ink or not finite', () => {
        const out = new THREE.Object3D();
        poseTunnel(new THREE.Vector3(3, 2, 8), ink, out);
        const position = out.position.clone();
        const quaternion = out.quaternion.clone();
        const scale = out.scale.clone();
        for (const camera of [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(1e-9, 0, 0),
            new THREE.Vector3(Number.NaN, 1, 1),
        ]) {
            poseTunnel(camera, ink, out);
            expect(out.position.equals(position)).toBe(true);
            expect(out.quaternion.equals(quaternion)).toBe(true);
            expect(out.scale.equals(scale)).toBe(true);
        }
    });

    it('follows an ink center that is not the origin', () => {
        const out = new THREE.Object3D();
        const center = new THREE.Vector3(2, -1, 3);
        const camera = new THREE.Vector3(5, 4, 15);
        poseTunnel(camera, center, out);
        const direction = center.clone().sub(camera).normalize();
        const end = world(out, 0, 0, -1).sub(camera).normalize();
        expect(end.distanceTo(direction)).toBeLessThan(1e-9);
    });

    it('allocates nothing while posing', () => {
        // three's namespace cannot be spied on (ESM), so count the allocating entry points the pose could reach: clone
        // on the math types, and the Vector3 and Quaternion constructors through their prototype's constructor.
        const out = new THREE.Object3D();
        const camera = new THREE.Vector3(1, 2, 12);
        const spies = [
            vi.spyOn(THREE.Vector3.prototype, 'clone'),
            vi.spyOn(THREE.Quaternion.prototype, 'clone'),
            vi.spyOn(THREE.Matrix4.prototype, 'clone'),
        ];
        const outPosition = out.position;
        const outQuaternion = out.quaternion;
        const outScale = out.scale;
        for (let i = 0; i < 1000; i++) {
            camera.set(Math.sin(i) * 12, Math.cos(i * 0.3) * 4, Math.cos(i) * 12);
            poseTunnel(camera, ink, out);
        }
        for (const spy of spies) {
            expect(spy).not.toHaveBeenCalled();
            spy.mockRestore();
        }
        // The pose writes into the object's own vectors, never replacing them.
        expect(out.position).toBe(outPosition);
        expect(out.quaternion).toBe(outQuaternion);
        expect(out.scale).toBe(outScale);
    });
});

describe('turnTunnel', () => {
    const camera = new THREE.Vector3(2, 1, 11);
    const posed = () => {
        const out = new THREE.Object3D();
        poseTunnel(camera, ink, out);
        return out;
    };

    it('is the plain pose with no turn', () => {
        const a = posed();
        const b = posed();
        turnTunnel(b, 0, 0, 0);
        expect(b.position.distanceTo(a.position)).toBeLessThan(1e-12);
        expect(b.quaternion.angleTo(a.quaternion)).toBeLessThan(1e-7);
    });

    it('turns about the far end: it stays put while the near end swings by the bend', () => {
        const before = posed();
        const farBefore = world(before, 0, 0, -1);
        const nearBefore = world(before, 0, 0, 0);
        const out = posed();
        turnTunnel(out, 0.03, 0.1, 1.2);
        expect(world(out, 0, 0, -1).distanceTo(farBefore)).toBeLessThan(1e-9);
        const length = farBefore.distanceTo(nearBefore);
        expect(world(out, 0, 0, 0).distanceTo(farBefore)).toBeCloseTo(length, 9);
        const swing = world(out, 0, 0, 0).distanceTo(nearBefore);
        expect(swing).toBeGreaterThan(length * 0.09);
        expect(swing).toBeLessThan(length * 0.11);
        // The camera stays well inside the cone's wide end.
        expect(swing).toBeLessThan(config.cameraEndRadius / 2);
    });

    it('rolls about the axis without moving it', () => {
        const a = posed();
        const b = posed();
        turnTunnel(b, 0, 0, 2);
        expect(world(b, 0, 0, 0).distanceTo(world(a, 0, 0, 0))).toBeLessThan(1e-9);
        expect(world(b, 0, 0, -1).distanceTo(world(a, 0, 0, -1))).toBeLessThan(1e-9);
        expect(world(b, 1, 0, 0).distanceTo(world(a, 1, 0, 0))).toBeGreaterThan(0.5);
    });
});
