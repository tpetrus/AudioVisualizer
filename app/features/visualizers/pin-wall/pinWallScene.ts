import * as THREE from 'three';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { pinWallBudgetFor } from './pinWallBudget';
import { fillPinColors, stepHeat } from './pinWallColors';
import {
    BACKING_COLOR,
    BACKING_METALNESS,
    BACKING_ROUGHNESS,
    BACKING_OFFSET,
    CAMERA_DISTANCE,
    CAMERA_FOV,
    DAMPING_RATIO,
    PIN_LENGTH,
    REACH,
    REDUCED_MOTION_DAMPING,
} from './pinWallConfig';
import { fillHeightField, pinGridFromLayout, remapSprings, softKnee, stepSprings, type PinGrid } from './pinWallField';
import { backingVertices, buildQuadrants, copyLayout, fitWall, setDepth } from './pinWallLayout';
import { shapeField, writeShockwave } from './pinWallShapes';
import { RIM_BASE, createPinWallFrame, mapSignalsToFrame, type PinWallFrame } from './pinWallSignals';
import { createBassRipple, stepBassRipple, type BassRipple } from './pinWallBass';
import {
    ZONE_COUNT,
    ZONE_PROFILE_SIZE,
    createZoneState,
    sampleProfile,
    stepZones,
    zoneInputs,
    type ZoneState,
} from './pinWallZones';
import type {
    PinLayout,
    PinWallDriveFrame,
    PinWallLights,
    PinWallLike,
    PinWallSettings,
    PinWallTargetFx,
    PinWallTier,
    WallView,
} from './pinWallTypes';

// Stands in for the hub's bands when the caller has none: every zone at rest.
const SILENT_BANDS: ArrayLike<number> = [];

// The share of each pin's travel the bass ripple owns. The zones' heights are squeezed into the rest, so a bass hit
// always has room to push the wall out, even where the zones already hold the pins up. It grows with the intensity.
export const BASS_SHARE = 0.3;
export const BASS_SHARE_PEAK = 0.4;
// How much of the music's travel a calm part gets; a peak gets all of it.
export const CALM_GAIN = 0.3;
// The sculptures and the shockwave fill this share of whatever headroom the music leaves, and a full shape also quiets
// the music under it by SHAPE_DUCK, so its outline reads while the hits still show through it.
export const SHAPE_FILL = 0.8;
export const SHAPE_DUCK = 0.45;
export const SHOCK_FILL = 0.85;
// Turns the shapes rotate or travel per unit of pace.
const SHAPE_TURNS_PER_PACE = 0.9;

// How far the lights sit from the wall's center: beyond the wall's widest half-diagonal (about 45 at 21:9) plus its depth.
const LIGHT_DISTANCE = 60;

export interface PinWallOptions {
    tier: PinWallTier;
    // Width over height of the canvas.
    aspect: number;
    settings: Readonly<PinWallSettings>;
    // Under reduced motion the zones' ripples and the tip flash are damped.
    reducedMotion: boolean;
}

// Pin geometry: a unit-radius cylinder lying along +z with its tip at z = 0. The instance matrix scales x and y by the
// pin's radius, so one geometry serves every pitch and an instance only needs a translation per frame.
function createPinGeometry(radialSegments: number): THREE.CylinderGeometry {
    const geometry = new THREE.CylinderGeometry(1, 1, PIN_LENGTH, radialSegments, 1);
    geometry.rotateX(Math.PI / 2);
    geometry.translate(0, 0, -PIN_LENGTH / 2);
    return geometry;
}

// A steel pin-art wall seen head-on, recessed into a funnel: the bass lifts its center, the mids the middle of each
// wedge and the highs its rim, each sending ripples through the rest; the raised tips flash on the beat and the lead
// draws a colored contour. How far it all travels, how hot the steel glows and where the light stands follow the drive,
// and big moments send a shockwave out and press a sculpture from the pins. The class owns the pins, the backing plates and the lights; the hook owns the camera and the loop.
export class PinWall implements PinWallLike {
    readonly root = new THREE.Group();
    readonly mesh: THREE.InstancedMesh;
    readonly backing: THREE.Mesh;
    readonly lights: PinWallLights;
    // The last frame the signals mapped to, for the dev telemetry probe.
    readonly frame: PinWallFrame = createPinWallFrame();
    // The three frequency zones and their ripples; `zones.levels` is also read by the dev telemetry probe.
    readonly zones: ZoneState = createZoneState();
    private readonly zoneInputs = new Float32Array(ZONE_COUNT);
    // The bass pulse's ripple from the apex to the rim; `bass.pulse` is also read by the dev telemetry probe.
    readonly bass: BassRipple = createBassRipple(ZONE_PROFILE_SIZE);
    layout: PinLayout;
    grid: PinGrid;
    layoutVersion = 0;

    // Spring state, sized to the capacity so a relayout never reallocates.
    readonly heights: Float32Array;
    readonly shown: Float32Array;
    readonly heat: Float32Array;
    // The moment's shockwave along the square radius, rewritten while one is on the wall.
    private readonly shock = new Float32Array(ZONE_PROFILE_SIZE);
    private readonly velocities: Float32Array;
    private readonly targets: Float32Array;

    private readonly capacity: number;
    private readonly matrices: Float32Array;
    private readonly colors: Float32Array;
    private readonly baseMaterial: THREE.MeshStandardMaterial;
    private readonly backingPositions: THREE.BufferAttribute;
    private radialSegments: number;
    private pitch: number;
    private cap: number;
    private readonly reducedMotion: boolean;

    constructor({ tier, aspect, settings, reducedMotion }: PinWallOptions) {
        this.reducedMotion = reducedMotion;
        // The mesh is sized for the full tier, so a tier change never needs a new InstancedMesh.
        this.capacity = pinWallBudgetFor('full').cap;
        const budget = pinWallBudgetFor(tier);
        this.pitch = budget.pitch;
        this.cap = budget.cap;
        this.radialSegments = budget.radialSegments;

        this.layout = buildQuadrants({
            extent: fitWall(this.wallView(), aspect),
            pitch: this.pitch,
            cap: this.cap,
            capacity: this.capacity,
        });
        this.grid = pinGridFromLayout(this.layout);
        this.heights = new Float32Array(this.capacity);
        this.shown = new Float32Array(this.capacity);
        this.heat = new Float32Array(this.capacity);
        this.velocities = new Float32Array(this.capacity);
        this.targets = new Float32Array(this.capacity);

        this.baseMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.55, roughness: 0.35 });
        this.mesh = new THREE.InstancedMesh(createPinGeometry(this.radialSegments), this.baseMaterial, this.capacity);
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 3), 3);
        this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        // The instances move every frame and the mesh's bounds do not follow them.
        this.mesh.frustumCulled = false;
        this.mesh.count = this.layout.count;
        this.matrices = this.mesh.instanceMatrix.array as Float32Array;
        this.colors = this.mesh.instanceColor.array as Float32Array;
        setDepth(this.layout, settings.depth, this.matrices);

        // A dark set of plates behind the pins so the gaps between them read as depth rather than as the background.
        const backingGeometry = new THREE.BufferGeometry();
        this.backingPositions = new THREE.BufferAttribute(new Float32Array(36), 3);
        this.backingPositions.setUsage(THREE.DynamicDrawUsage);
        backingGeometry.setAttribute('position', this.backingPositions);
        this.backing = new THREE.Mesh(
            backingGeometry,
            new THREE.MeshStandardMaterial({
                color: BACKING_COLOR,
                metalness: BACKING_METALNESS,
                roughness: BACKING_ROUGHNESS,
            }),
        );
        // Its vertices are rewritten in place and its bounds are never refreshed.
        this.backing.frustumCulled = false;
        this.writeBacking();

        // A warm key and a cold rim, both raking across the wall so the relief shows, with low ambient. Directional
        // lights only use the direction from their position to their target, which stays at the origin, so these are
        // the lab's directions (the key's is where its sweep starts). They sit LIGHT_DISTANCE out along them because the enhanced look's shadow camera starts
        // at the key light: that far back, the whole wall is in front of it.
        const key = new THREE.DirectionalLight(0xffc88a);
        this.aimKey(key);
        const rim = new THREE.DirectionalLight(0x6f9bff, RIM_BASE);
        rim.position.set(7, -2, 2.5).setLength(LIGHT_DISTANCE);
        const ambient = new THREE.AmbientLight(0x2a3340, 0.6);
        this.lights = { key, rim, ambient };

        this.root.add(this.mesh, this.backing, key, rim, ambient);
    }

    // Puts the key light where the frame says, LIGHT_DISTANCE out.
    private aimKey(key: THREE.DirectionalLight): void {
        const { keyIntensity, keyAzimuth, keyElevation } = this.frame;
        key.intensity = keyIntensity;
        const flat = LIGHT_DISTANCE * Math.cos(keyElevation);
        key.position.set(
            flat * Math.cos(keyAzimuth),
            flat * Math.sin(keyAzimuth),
            LIGHT_DISTANCE * Math.sin(keyElevation),
        );
    }

    // The resting camera as the fit sees it, with the pitch now in use.
    private wallView(): WallView {
        return {
            fovDeg: CAMERA_FOV,
            distance: CAMERA_DISTANCE,
            backingOffset: BACKING_OFFSET,
            pitch: this.pitch,
        };
    }

    private writeBacking(): void {
        backingVertices(this.layout.extent, this.layout.depth, this.backingPositions.array as Float32Array);
        this.backingPositions.needsUpdate = true;
        // The plates shade by their normals, which follow the depth.
        this.backing.geometry.computeVertexNormals();
    }

    // Re-fits the wall to a new aspect ratio or tier, rebuilds the pin set into the same capacity and carries the
    // springs over, so a window resize does not make the pins jump.
    relayout(aspect: number, tier: PinWallTier): void {
        const budget = pinWallBudgetFor(tier);
        this.pitch = budget.pitch;
        this.cap = budget.cap;

        // buildQuadrants reuses the layout's arrays, so the springs' source layout and values are copied first.
        const before = copyLayout(this.layout);
        const beforeHeights = this.heights.slice(0, before.count);
        const beforeVelocities = this.velocities.slice(0, before.count);
        const beforeShown = this.shown.slice(0, before.count);
        const beforeHeat = this.heat.slice(0, before.count);
        this.layout = buildQuadrants(
            { extent: fitWall(this.wallView(), aspect), pitch: this.pitch, cap: this.cap, capacity: this.capacity },
            this.layout,
        );
        remapSprings(before, beforeHeights, beforeVelocities, this.layout, this.heights, this.velocities);
        remapSprings(before, beforeShown, beforeHeat, this.layout, this.shown, this.heat);
        this.grid = pinGridFromLayout(this.layout, this.grid);
        setDepth(this.layout, before.depth, this.matrices);
        this.writeBacking();

        if (budget.radialSegments !== this.radialSegments) {
            this.radialSegments = budget.radialSegments;
            const old = this.mesh.geometry;
            this.mesh.geometry = createPinGeometry(this.radialSegments);
            old.dispose();
        }
        this.mesh.count = this.layout.count;
        this.mesh.instanceMatrix.needsUpdate = true;
        this.layoutVersion++;
    }

    // One frame: the signals become a height field, the springs chase it, and the pins' translations and colors follow.
    // Allocation-free. `drive` (pinWallDrive.ts) scales all of it with the music's intensity and adds the big moments.
    // `fx` adds to the targets before the springs step (the enhanced look's ripples). `bands` are the
    // hub's band energies (AudioHubSnapshot.bands); without them the zones fall to rest. `bassPulse` is the shaped bass
    // pulse, 0..1 (pinWallBass.ts), which runs over the wall as a ripple.
    update(
        signals: Readonly<HubSignals>,
        dt: number,
        settings: Readonly<PinWallSettings>,
        drive: Readonly<PinWallDriveFrame>,
        fx?: PinWallTargetFx,
        bands: Readonly<ArrayLike<number>> = SILENT_BANDS,
        bassPulse = 0,
    ): void {
        const frame = mapSignalsToFrame(signals, drive, this.frame);
        if (this.reducedMotion) frame.tipFlash *= REDUCED_MOTION_DAMPING;
        stepZones(this.zones, zoneInputs(bands, this.zoneInputs), dt, this.reducedMotion ? REDUCED_MOTION_DAMPING : 1);
        stepBassRipple(this.bass, this.reducedMotion ? bassPulse * REDUCED_MOTION_DAMPING : bassPulse, dt);
        if (settings.depth !== this.layout.depth) {
            setDepth(this.layout, settings.depth, this.matrices);
            this.writeBacking();
        }

        const { grid, targets, heights, layout } = this;
        const count = layout.count;
        fillHeightField(targets, grid, frame, this.zones.profile);
        fx?.addTargets(targets, grid, count, dt);
        stepSprings(
            heights,
            this.velocities,
            targets,
            count,
            dt,
            settings.stiffness,
            2 * DAMPING_RATIO * Math.sqrt(settings.stiffness),
        );

        // Only the translation changes: the tip walks out along the wedge's normal, less near the seams.
        // The bass ripple rides on top, after the springs: it is already a smooth envelope, and it moves the pins
        // directly, as the cubes' backdrop lift does. The height budget, in order: the music at the intensity's gain,
        // then the shape and the shockwave in the headroom it leaves, then the soft knee. The last two are smooth
        // envelopes as well, so neither Stiffness nor the bass share weakens them.
        const { base, normal, seam } = layout;
        const matrices = this.matrices;
        const reach = REACH * settings.relief;
        const bassProfile = this.bass.profile;
        const u = grid.u;
        const gain = CALM_GAIN + (1 - CALM_GAIN) * drive.intensity;
        const bassGain = gain * (BASS_SHARE + (BASS_SHARE_PEAK - BASS_SHARE) * drive.intensity);
        const zoneGain = gain - bassGain;
        const { shapeWeight, shapeIndex, shapeBlend } = drive;
        const shapeTurn = drive.pace * SHAPE_TURNS_PER_PACE;
        const shapeFill = SHAPE_FILL * shapeWeight;
        const ducked = 1 - SHAPE_DUCK * shapeWeight;
        const { shock, shown } = this;
        const hasShock = writeShockwave(shock, drive.momentAge, SHOCK_FILL * drive.momentStrength);
        for (let i = 0; i < count; i++) {
            let h = zoneGain * heights[i] + bassGain * sampleProfile(bassProfile, u[i]);
            h = h > 0 ? (h < 1 ? h : 1) : 0;
            if (shapeWeight > 0) {
                h *= ducked;
                h += (1 - h) * shapeFill * shapeField(shapeIndex, shapeBlend, shapeTurn, grid, i);
            }
            if (hasShock) {
                // The crest fills the headroom and the trough behind it lowers what stands there.
                const wave = sampleProfile(shock, u[i]);
                h += wave > 0 ? (1 - h) * wave : h * wave;
            }
            shown[i] = softKnee(h);
            const extension = shown[i] * reach * seam[i];
            const o = i * 16;
            const v = i * 3;
            matrices[o + 12] = base[v] + normal[v] * extension;
            matrices[o + 13] = base[v + 1] + normal[v + 1] * extension;
            matrices[o + 14] = base[v + 2] + normal[v + 2] * extension;
        }
        stepHeat(this.heat, shown, count, drive.intensity, drive.momentSwell, dt);
        fillPinColors(this.colors, shown, this.heat, grid, frame);
        this.mesh.instanceMatrix.needsUpdate = true;
        this.mesh.instanceColor!.needsUpdate = true;
        this.aimKey(this.lights.key);
    }

    // Draws the pins with `material` instead of the base one; null restores it. An override stays its owner's to dispose.
    setMaterialOverride(material: THREE.Material | null): void {
        this.mesh.material = material ?? this.baseMaterial;
    }

    dispose(): void {
        this.mesh.material = this.baseMaterial;
        this.mesh.geometry.dispose();
        this.baseMaterial.dispose();
        this.mesh.dispose();
        this.backing.geometry.dispose();
        (this.backing.material as THREE.Material).dispose();
        this.root.remove(this.mesh, this.backing, this.lights.key, this.lights.rim, this.lights.ambient);
    }
}
