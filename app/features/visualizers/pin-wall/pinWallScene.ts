import * as THREE from 'three';
import type { HubSignals } from '~/features/visualizers/hub-signals/hubSignalTypes';
import { pinWallBudgetFor } from './pinWallBudget';
import {
    createBackingMaterial,
    createPinWallCore,
    fitBackingUniforms,
    stepCore,
    type PinWallBackingMaterial,
    type PinWallCore,
} from './pinWallBacking';
import { fillPinColors, stepHeat } from './pinWallColors';
import {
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
import {
    createPinWallHitInput,
    createPinWallHits,
    stepPinWallHits,
    type PinWallHitInput,
    type PinWallHits,
} from './pinWallHits';
import {
    RIM_BASE,
    RIM_CALM_COLOR,
    RIM_PEAK_COLOR,
    createPinWallFrame,
    mapSignalsToFrame,
    type PinWallFrame,
} from './pinWallSignals';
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
const NO_HITS: Readonly<PinWallHitInput> = createPinWallHitInput();

// The share of each pin's travel a full bass hit throws it, in a calm part and at full intensity. The zones' heights are
// squeezed below it, so the pins stand low between hits and every hit throws the wall out.
export const BASS_THROW = 0.5;
export const BASS_THROW_PEAK = 0.88;
// The same for the snare, which snaps the rim out in this many teeth along each side.
export const SNARE_THROW = 0.34;
export const SNARE_THROW_PEAK = 0.5;
export const SNARE_TEETH = 7;
// How much of the music's travel a calm part gets; a peak gets all of it.
export const CALM_GAIN = 0.3;
// How much of the bass's share of the travel the music gives up for it.
const ZONE_YIELD = 0.8;
// How much of a fully lit hit the height shading follows; its own light does the rest.
const SHADE_OF_HIT = 0.6;
// The sculptures and the shockwave fill this share of whatever headroom the music leaves, and a full shape also quiets
// the mids and highs under it by SHAPE_DUCK. The bass throws the sculptures out: while it plays they sink to SHAPE_REST
// between hits and come out in full on each one, and SHAPE_MOLD of the hit itself goes where the sculpture stands. A hit
// stamps SHAPE_STAMP of the sculpture out on its own, so the patterns of a drop show on every bass hit of the set.
export const SHAPE_REST = 0.2;
export const SHAPE_MOLD = 0.6;
export const SHAPE_STAMP = 0.75;
export const SHAPE_FILL = 0.8;
export const SHAPE_DUCK = 0.45;
export const SHOCK_FILL = 0.85;
// Turns the shapes rotate or travel per unit of pace.
const SHAPE_TURNS_PER_PACE = 0.9;

// How far the lights sit from the wall's center: beyond the wall's widest half-diagonal (about 45 at 21:9) plus its depth.
const LIGHT_DISTANCE = 60;

const clamp01 = (value: number): number => (value > 0 ? (value < 1 ? value : 1) : 0);

export interface PinWallOptions {
    tier: PinWallTier;
    // Width over height of the canvas.
    aspect: number;
    settings: Readonly<PinWallSettings>;
    // Under reduced motion the zones' ripples and the hits, their light included, are damped.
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
// wedge and the highs its rim, each sending ripples through the rest, and the lead draws a colored contour. On top of
// that every bass hit bursts from the center and every snare snaps the rim (pinWallHits.ts). How far it all travels, how hot the steel glows and where the light stands follow the drive,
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
    // The glow behind the plates.
    readonly core: PinWallCore = createPinWallCore();
    private readonly backingMaterial: PinWallBackingMaterial = createBackingMaterial();
    private readonly rimCalm = new THREE.Color(RIM_CALM_COLOR);
    private readonly rimPeak = new THREE.Color(RIM_PEAK_COLOR);
    // The bass and snare hits; also read by the dev telemetry probe.
    readonly hits: PinWallHits = createPinWallHits(ZONE_PROFILE_SIZE);
    layout: PinLayout;
    grid: PinGrid;
    layoutVersion = 0;

    // Spring state, sized to the capacity so a relayout never reallocates.
    readonly heights: Float32Array;
    readonly shown: Float32Array;
    readonly heat: Float32Array;
    // The height each pin is lit by (PinWallLike.shade).
    readonly shade: Float32Array;
    // Each pin's light from the bass and from the snare.
    readonly bassLit: Float32Array;
    readonly snareLit: Float32Array;
    // Where the snare's teeth stand: 1 on a tooth, less in the gaps. Follows the layout.
    private readonly teeth: Float32Array;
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
        this.shade = new Float32Array(this.capacity);
        this.bassLit = new Float32Array(this.capacity);
        this.snareLit = new Float32Array(this.capacity);
        this.teeth = new Float32Array(this.capacity);
        this.cutTeeth();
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

        // A dark set of machined plates behind the pins, lit from behind by the core.
        const backingGeometry = new THREE.BufferGeometry();
        this.backingPositions = new THREE.BufferAttribute(new Float32Array(36), 3);
        this.backingPositions.setUsage(THREE.DynamicDrawUsage);
        backingGeometry.setAttribute('position', this.backingPositions);
        this.backing = new THREE.Mesh(backingGeometry, this.backingMaterial.material);
        // Its vertices are rewritten in place and its bounds are never refreshed.
        this.backing.frustumCulled = false;
        this.writeBacking();

        // A warm key and a fill that turns from steel to red with the intensity, both raking across the wall so the relief shows, with low ambient. Directional
        // lights only use the direction from their position to their target, which stays at the origin, so these are
        // the lab's directions (the key's is where its sweep starts). They sit LIGHT_DISTANCE out along them because the enhanced look's shadow camera starts
        // at the key light: that far back, the whole wall is in front of it.
        const key = new THREE.DirectionalLight(0xffc88a);
        this.aimKey(key);
        const rim = new THREE.DirectionalLight(RIM_CALM_COLOR, RIM_BASE);
        rim.position.set(7, -2, 2.5).setLength(LIGHT_DISTANCE);
        const ambient = new THREE.AmbientLight(0x333436, 0.6);
        this.lights = { key, rim, ambient };

        this.root.add(this.mesh, this.backing, key, rim, ambient);
    }

    get bassHit(): Readonly<{ age: number; size: number; lit: boolean }> {
        return this.hits.bass;
    }

    private cutTeeth(): void {
        const { along, count } = this.grid;
        for (let i = 0; i < count; i++) {
            this.teeth[i] = 0.6 + 0.4 * Math.cos(Math.PI * SNARE_TEETH * along[i]);
        }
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
        fitBackingUniforms(this.backingMaterial.uniforms, this.layout);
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
        this.cutTeeth();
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
    // hub's band energies (AudioHubSnapshot.bands); without them the zones fall to rest. `hitInput` is what the bass and
    // snare hits are found in (pinWallHits.ts); without it there are none.
    update(
        signals: Readonly<HubSignals>,
        dt: number,
        settings: Readonly<PinWallSettings>,
        drive: Readonly<PinWallDriveFrame>,
        fx?: PinWallTargetFx,
        bands: Readonly<ArrayLike<number>> = SILENT_BANDS,
        hitInput: Readonly<PinWallHitInput> = NO_HITS,
    ): void {
        const frame = mapSignalsToFrame(signals, drive, this.frame);
        stepZones(this.zones, zoneInputs(bands, this.zoneInputs), dt, this.reducedMotion ? REDUCED_MOTION_DAMPING : 1);
        const { hits } = this;
        stepPinWallHits(hits, hitInput, dt);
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
        // The height budget, in order: the music at the intensity's gain, the bass hit, then the shape, the snare and the
        // shockwave, each in the headroom the ones before it leave, then the soft knee. Everything but the music comes
        // after the springs: those are smooth envelopes already, and a spring would only make a hit late.
        const { base, normal, seam } = layout;
        const matrices = this.matrices;
        const reach = REACH * settings.relief;
        const bassProfile = hits.bass.profile;
        const snareProfile = hits.snare.profile;
        const u = grid.u;
        const { intensity } = drive;
        const gain = CALM_GAIN + (1 - CALM_GAIN) * intensity;
        // Reduced motion shortens the hits' travel and dims their light.
        const damping = this.reducedMotion ? REDUCED_MOTION_DAMPING : 1;
        const bassGain = damping * (BASS_THROW + (BASS_THROW_PEAK - BASS_THROW) * intensity);
        const snareGain = damping * (SNARE_THROW + (SNARE_THROW_PEAK - SNARE_THROW) * intensity);
        const bassLight = damping * hits.bass.light;
        const snareLight = damping * hits.snare.light;
        // The music under the hits gives way as they take over the travel.
        const zoneGain = gain * (1 - (BASS_THROW + (BASS_THROW_PEAK - BASS_THROW) * intensity) * ZONE_YIELD);
        const { shapeWeight, shapeIndex, shapeBlend } = drive;
        const shapeTurn = drive.pace * SHAPE_TURNS_PER_PACE;
        // While the bass plays a standing sculpture sinks between hits, and each hit throws it, or a stamp of it, out.
        const thrown = hits.bass.out * damping;
        const standing = shapeWeight * (1 - hits.activity * damping * (1 - SHAPE_REST));
        const shapeOut = standing + (Math.max(shapeWeight, SHAPE_STAMP) - standing) * thrown;
        const hasShape = shapeOut > 0.001;
        const shapeFill = SHAPE_FILL * shapeOut;
        const restFill = SHAPE_FILL * standing;
        const mold = SHAPE_MOLD * Math.max(shapeWeight, SHAPE_STAMP);
        const ducked = 1 - SHAPE_DUCK * Math.max(shapeWeight, thrown);
        const { shade, bassLit, snareLit, teeth } = this;
        const { shock, shown } = this;
        const hasShock = writeShockwave(shock, drive.momentAge, SHOCK_FILL * drive.momentStrength);
        const showHit = SHADE_OF_HIT * Math.max(bassLight, snareLight);
        for (let i = 0; i < count; i++) {
            const bass = sampleProfile(bassProfile, u[i]);
            const snare = sampleProfile(snareProfile, u[i]) * teeth[i];
            const music = clamp01(zoneGain * ducked * heights[i]);
            const shape = hasShape ? shapeField(shapeIndex, shapeBlend, shapeTurn, grid, i) : 0;
            // Where the hit lands: most of it on the sculpture, some everywhere.
            const hit = bass * (1 - mold * (1 - shape));
            let resting = music + (1 - music) * restFill * shape;
            let h = clamp01(music + bassGain * hit);
            h += (1 - h) * shapeFill * shape;
            h += (1 - h) * snareGain * snare;
            bassLit[i] = bassLight * hit;
            snareLit[i] = snareLight * snare;
            if (hasShock) {
                // The crest fills the headroom and the trough behind it lowers what stands there.
                const wave = sampleProfile(shock, u[i]);
                h += wave > 0 ? (1 - h) * wave : h * wave;
                resting += wave > 0 ? (1 - resting) * wave : resting * wave;
            }
            shown[i] = softKnee(h);
            const still = softKnee(resting);
            shade[i] = still + (shown[i] - still) * showHit;
            const extension = shown[i] * reach * seam[i];
            const o = i * 16;
            const v = i * 3;
            matrices[o + 12] = base[v] + normal[v] * extension;
            matrices[o + 13] = base[v + 1] + normal[v + 1] * extension;
            matrices[o + 14] = base[v + 2] + normal[v + 2] * extension;
        }
        stepHeat(this.heat, shade, count, intensity, drive.momentSwell, dt);
        fillPinColors(this.colors, shade, this.heat, grid, frame, bassLit, snareLit);
        this.mesh.instanceMatrix.needsUpdate = true;
        this.mesh.instanceColor!.needsUpdate = true;
        this.aimKey(this.lights.key);
        this.lights.rim.color.lerpColors(this.rimCalm, this.rimPeak, intensity);
        const { core, backingMaterial } = this;
        stepCore(core, intensity, drive.momentSwell, bassLight);
        backingMaterial.uniforms.uGlow.value = core.glow;
        backingMaterial.uniforms.uSpread.value = core.spread;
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
        this.backingMaterial.material.dispose();
        this.root.remove(this.mesh, this.backing, this.lights.key, this.lights.rim, this.lights.ambient);
    }
}
