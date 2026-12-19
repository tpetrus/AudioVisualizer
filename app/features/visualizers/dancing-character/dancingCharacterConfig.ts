import { GATE_BASS_BUMP, type BassBumpOptions } from '~/features/audio/hub/bassBump';

// Every tuning constant of the dancing character lives here, so the pure modules stay free of magic numbers.

// ---- The bass envelope that feeds the bass gate ----

// The gate hears the hub's gate-input bass (contract C1, BassPulse's feature) through BassPulse's own envelope, which
// its kick detector was tuned on before the hub (hub-regressions S4 measured the alternatives offline with
// `npm run probe:gate-inputs`). The dancer keeps its own name for the options so it can be retuned apart from the cubes.
export const DANCER_BUMP: Readonly<BassBumpOptions> = GATE_BASS_BUMP;

// ---- The dances (each character's dances.glb) ----

// The dances are motion-capture clips retargeted to each character's rig (MakeHuman bone names, contract C-BONES); the
// models ship without animation. Every clip is a whole number of 4/4 bars (DanceDefinition below), and they all play on one shared clock.
// Beats in one bar of 4/4: the shortest clip and the grid every switch happens on.
export const DANCE_CLIP_BEATS = 4;
// Tempo at which a clip plays at timeScale 1. 120 BPM sits in the middle of the range that popular music uses, so the
// clip is rarely sped up or slowed down by much; a beat is 0.5 s of clip time.
export const NATIVE_BPM = 120;
// Where in the loop (0..1 of one beat) the beat lands: the clips are built with beat 1 at t = 0.
export const STEP_PHASE_OFFSET = 0;
// Materials the body color tints: the model's single skin material.
export const BODY_MATERIAL_NAMES = ['Skin'] as const;
// Bones every dance clip must drive, by the names three.js gives them (GLTFLoader strips the dots, so 'upperarm01.L'
// loads as 'upperarm01L'). A clip without a track for each of them is left out, and with no clip left the figure keeps
// its rest pose.
export const DANCE_REQUIRED_BONES = [
    'root',
    'spine05',
    'spine04',
    'spine03',
    'spine02',
    'spine01',
    'clavicleL',
    'clavicleR',
    'upperarm01L',
    'upperarm01R',
    'lowerarm01L',
    'lowerarm01R',
    'upperleg01L',
    'upperleg01R',
    'lowerleg01L',
    'lowerleg01R',
    'footL',
    'footR',
    'neck02',
    'head',
] as const;

// ---- Choosing the dance (dancingCharacterDirector.ts) ----

// One retarget of a motion-capture dance. Every loop is a whole number of 4/4 bars, so any bar line is a point where
// one dance can hand over to another without breaking the step.
export interface DanceDefinition {
    id: string;
    label: string;
    beats: 4 | 8;
}
// The dances in every character's dances.glb, named as the clips are. The order is the Auto rotation order, and the first
// loaded one is the fallback when a chosen dance did not load.
export const DANCES = [
    { id: 'lambada', label: 'Lambada', beats: 8 },
    { id: 'twist', label: 'Twist', beats: 8 },
    { id: 'cabbage-patch', label: 'Cabbage Patch', beats: 4 },
    { id: 'salsa', label: 'Salsa', beats: 4 },
] as const satisfies readonly DanceDefinition[];
export type DanceId = (typeof DANCES)[number]['id'];
// The slowest, calmest dance: it plays first and whenever the visitor asked for reduced motion.
export const CALM_DANCE_ID: DanceId = 'lambada';
// Length of the shared dance clock in seconds: the longest clip, which every other clip length divides, so one clock
// can drive every clip and all their bar lines coincide.
export const DANCE_CLOCK_SECONDS = (Math.max(...DANCES.map((dance) => dance.beats)) * 60) / NATIVE_BPM;
// A cross-fade between two dances lasts one beat of clip time (so it follows the tempo), but never longer than this
// many seconds on the wall clock, however slowly the dance runs.
export const DANCE_FADE_BEATS = 1;
export const DANCE_FADE_MAX_SECONDS = 1;
// Largest foot slide a clip may have, in meters, as measured by the build script (scripts/): a proxy for visible
// sliding that sits just above the approved clips.
export const FOOT_SKATE_MAX_METERS = 0.16;
// The Dance setting's value that lets the dancer change dance by herself.
export const AUTO_DANCE = 'auto';
// In Auto, the dance changes after this many bars (or on a song change), so a long song does not wear one loop out.
export const AUTO_ROTATE_BARS = 8;
// Beats per bar used to find a bar line while the meter is not locked: 4/4 is by far the most common meter.
export const FALLBACK_BEATS_PER_BAR = 4;

// ---- Dance timing (dancingCharacterSync.ts) ----

// Longest frame step the timing uses in seconds, so a background tab coming back does not make a huge jump.
export const MAX_FRAME_DT = 0.1;
// The danceSpeed setting snaps to one of these while the tempo is locked, so the steps stay on the beat:
// half time and on the beat. There is no double time: nobody dances faster than MAX_DANCE_BPM.
export const STEP_MULTIPLES = [0.5, 1] as const;
// The raw tempo is folded by factors of two into [MIN, 2 * MIN) so a half or double time estimate dances the same.
// 80..160 holds the common 4/4 range.
export const NORMALIZED_BPM_MIN = 80;
// There is only so fast a person dances, and no setting exceeds this. Above it the steps fall on every second beat (or
// fewer), which stays on the music, where clamping the speed would drift off it. Half time only ends below
// MAX_DANCE_BPM * this share (139.72 BPM). The band is only about 0.3 BPM wide: a wider one kept half time for good on a
// play whose first estimate overshot (141.1) and then settled at 139.5, so that play danced at half the speed of one
// that started at 139.5. Held-tempo jitter of a tenth of a BPM around the limit still does not flip it. While the tempo is
// unknown the calm rate is capped at MAX_DANCE_BPM / NATIVE_BPM instead.
export const MAX_DANCE_BPM = 140;
export const MAX_DANCE_BPM_RELEASE = 0.998;
// How fast timeScale approaches its target, in 1/seconds (exponential). About 0.3 s to settle, so locking looks smooth.
export const TIME_SCALE_SLEW_RATE = 3;
// Hard limit on how fast timeScale may change, in timeScale units per second, so a tempo jump never snaps the dance.
export const MAX_TIME_SCALE_CHANGE_PER_SECOND = 1;
// timeScale never goes below this, so the dancer cannot freeze (a frozen pose reads as a crash).
export const MIN_TIME_SCALE = 0.1;
// How strongly the beat-slot error (in beats) is closed, in 1/seconds. About 0.3 s time constant: quick, not twitchy.
export const PHASE_CORRECTION_GAIN = 3;
// The phase correction per second is limited to this much of a loop, so catching up is a visible speed change
// (at most about 20 % at 144 BPM) rather than a teleport.
export const MAX_PHASE_NUDGE_PER_SECOND = 0.06;

// Clip speed while the tempo is unknown, before the danceSpeed setting: the clip's own native rate.
export const CALM_TIME_SCALE = 1;
// How much the club follows the dance while the tempo is unknown (1 is the full dance while locked). The dancer's own
// pose is never blended toward the rest pose: a motion-capture dance always plays at full weight.
export const CALM_DANCE_WEIGHT = 0.35;
// How fast the dance weight approaches its target, in 1/seconds (exponential). A time constant of 0.2 s, so about
// 0.6 s to settle.
export const DANCE_WEIGHT_RATE = 5;

// ---- Camera orbit (dancingCharacterOrbit.ts) ----

// Tempo range the orbit speed is mapped over, in BPM.
export const ORBIT_MIN_BPM = 60;
export const ORBIT_MAX_BPM = 180;
// Angular speed in rad/s at ORBIT_MIN_BPM (and when the tempo is unknown) at orbit speed setting 1: a slow drift.
export const ORBIT_BASE_SPEED = 0.06;
// Angular speed in rad/s at ORBIT_MAX_BPM at setting 1: lively but still comfortable to watch.
export const ORBIT_MAX_SPEED = 0.22;
// How fast the orbit speed approaches its target, in 1/seconds (exponential).
export const ORBIT_SLEW_RATE = 2;
// Hard limit on the orbit speed change in rad/s per second, so an octave flip in the tempo is not felt as a jerk.
export const ORBIT_MAX_CHANGE_PER_SECOND = 0.1;

// ---- The camera (useDancingCharacterScene.ts) ----

// Vertical field of view in degrees and the clip planes. The room (below) is sized against these.
export const CAMERA_FOV = 40;
export const CAMERA_NEAR = 0.1;
export const CAMERA_FAR = 200;

// ---- Camera framing (dancingCharacterFraming.ts) ----

// The fitted box takes 1 / margin of the view at zoom 1, leaving some room around the dancer.
export const FRAMING_MARGIN = 1.15;
// Camera height above the dancer's center as an angle in radians: slightly from above, so the floor and its beat
// ripple are visible.
export const CAMERA_ELEVATION = 0.12;
// The space the dancer takes up (width, height, depth in meters) at scale 1, measured from the dance's skinned poses
// over every dance of the default character (dancingCharacterScene.test.ts pins it to the real model); used to place the camera
// before the model has loaded.
export const NOMINAL_CHARACTER_SIZE = { width: 1.38, height: 1.73, depth: 1.18 } as const;

// ---- Bass reaction ----

// Fraction of the fitted camera distance the bass pulls the camera in at camera bump 1 and a full pulse. The default
// camera bump (0.6) gives 15 % of the distance, which reads as a clear push on a kick.
export const DOLLY_MAX_FRACTION = 0.25;
// The dolly never exceeds this fraction of the fitted distance, whatever the settings, so the dancer stays in frame.
export const DOLLY_CLAMP_FRACTION = 0.25;
// Seconds for the character to fade in once it has loaded.
export const FADE_IN_SECONDS = 0.5;

// ---- The club set (dancingCharacterClub.ts) ----

// Background and fog share one near-black blue: it is the room's haze, so whatever fades out (the far walls, distant
// tiles) turns into the background exactly, with no visible seam. The fog distances are ROOM_FOG_NEAR and ROOM_FOG_FAR.
export const CLUB_BACKGROUND = '#07080f';
// The LED floor: a square grid of tiles in a raised light frame, like a rented event dance floor. The pitch is the
// distance between tile centers and the fill is the share of it the lit tile takes, so the gaps read as thin dark seams.
export const CLUB_TILE_GRID = 10;
export const CLUB_TILE_PITCH = 0.6;
export const CLUB_TILE_FILL = 0.95;
// Half the floor's width, from its center to the inner edge of the frame.
export const CLUB_FLOOR_HALF = (CLUB_TILE_GRID * CLUB_TILE_PITCH) / 2;
// The floor sits this far above the feet so it never z-fights with the soles.
export const CLUB_FLOOR_LIFT = 0.01;
// The frame around the tiles: its width, how far it stands above the floor, and its color (a light surface that picks
// up the colored lights, as the white edging of a real LED floor does).
export const CLUB_FRAME_WIDTH = 0.35;
export const CLUB_FRAME_HEIGHT = 0.05;
export const CLUB_FRAME_COLOR = '#d8dbe6';
// The seams between tiles.
export const CLUB_SEAM_COLOR = '#05060a';
// Each tile is four facets meeting at its center, like the diffuser of an LED panel. The center is at full brightness;
// the outer edges of the front and back facets and of the side facets are dimmed by these factors, which gives the
// pyramid look.
export const CLUB_TILE_FACET_FRONT = 0.78;
export const CLUB_TILE_FACET_SIDE = 0.6;
// Tile colors: saturation and lightness of the rainbow, and the tile brightness while the dancer is calm and at full
// dance (it rises with the dance weight, slowly, as the weight does).
export const CLUB_TILE_SATURATION = 0.95;
export const CLUB_TILE_LIGHTNESS = 0.55;
export const CLUB_TILE_CALM_LEVEL = 0.45;
export const CLUB_TILE_DANCE_LEVEL = 0.9;
// The floor shows one of several patterns (diagonal bands, square rings, columns, a two-tone checkerboard). Each pattern
// spreads this much of the color wheel across the floor and drifts by this many cycles per second.
export const CLUB_PATTERN_HUE_SPREAD = 0.7;
export const CLUB_PATTERN_DRIFT = 0.08;
export const CLUB_PATTERN_COUNT = 4;
// The pattern changes every this many beats (or seconds while no beat is known), cross-fading over the fade time, so a
// change is a slow blend rather than a jump.
export const CLUB_PATTERN_BEATS = 16;
export const CLUB_PATTERN_SECONDS = 8;
export const CLUB_PATTERN_FADE_SECONDS = 1.5;
// The beat ripple: a square ring that leaves the center on each beat and travels outward. Distances are fractions of the
// floor's half width; the front goes a little past the edge so the ring fully leaves. The gain is how far the ring
// lightens the tiles toward white.
export const CLUB_RIPPLE_TRAVEL = 1.1;
export const CLUB_RIPPLE_WIDTH = 0.14;
export const CLUB_RIPPLE_GAIN = 0.45;
// The bass lift on the floor at a full flash, as how far every tile lightens toward white.
export const CLUB_FLOOR_FLASH_LIFT = 0.25;

// Photosensitivity limit: a large-area brightness jump (a spotlight flash or the floor's bass lift) may start at most
// this many times per second, whatever the tempo or the bass does.
export const CLUB_MAX_FLASHES_PER_SECOND = 3;
// The shortest gap between two flash starts: a little over 1 / CLUB_MAX_FLASHES_PER_SECOND (one 60 Hz frame), so that
// four starts can never fit in a closed one-second window [t, t + 1].
export const CLUB_MIN_FLASH_INTERVAL_SECONDS = 1 / CLUB_MAX_FLASHES_PER_SECOND + 1 / 60;
// Flash strength under reduced motion (1 is full strength).
export const CLUB_REDUCED_MOTION_FLASH_STRENGTH = 0.3;
// Bass level (0..1) that starts a flash.
export const CLUB_FLASH_BASS_THRESHOLD = 0.5;
// Time constant in seconds of the flash fading out. Between flashes brightness only decays, smoothly.
export const CLUB_FLASH_DECAY_SECONDS = 0.15;

// Spotlights: slim beams that hang high above the floor, aimed down toward the middle and swept slowly. The sweep speed
// (rad/s) is the calm speed plus the dance speed term times the dance weight, so the lights wake up with the dancer.
export const CLUB_LIGHT_COLORS = ['#ff3da0', '#31d7ff', '#8a5bff', '#ffb347'] as const;
// Each beam is a narrow cone from its source down: its length, its radius at the far end (it is a point at the source),
// and how many rings it has so the fade below is smooth. The sources sit well above and outside the camera's orbit, so
// no beam comes near the camera at any azimuth or bass dolly.
export const CLUB_CONE_HEIGHT = 9;
export const CLUB_CONE_RADIUS = 0.22;
export const CLUB_CONE_HEIGHT_SEGMENTS = 10;
export const CLUB_CONE_SOURCE_HEIGHT = 7;
export const CLUB_CONE_RING_RADIUS = 5;
// Along the beam (0 at the source, 1 at the far end) the brightness stays full until the start and is gone by the end,
// so a beam dissolves in the air before it reaches the floor instead of ending in a hard edge.
export const CLUB_CONE_FADE_START = 0.1;
export const CLUB_CONE_FADE_END = 0.8;
// How far each beam leans toward the middle, in radians, and how far the sweep swings it either way.
export const CLUB_CONE_TILT = 0.7;
export const CLUB_CONE_SWEEP_ANGLE = 0.1;
export const CLUB_SWEEP_CALM_SPEED = 0.25;
export const CLUB_SWEEP_DANCE_SPEED = 0.9;
// Beam opacity (additive) at rest, scaled up a little with the dance weight, and the flash on top at full strength.
export const CLUB_CONE_BASE_OPACITY = 0.3;
export const CLUB_CONE_FLASH_OPACITY = 0.4;

// Two cheap point lights (no shadows) tint the dancer with the club colors. Point light units, like the rim light.
export const CLUB_SPILL_BASE_INTENSITY = 5;
export const CLUB_SPILL_FLASH_INTENSITY = 14;
export const CLUB_SPILL_COLORS = ['#ff3da0', '#31d7ff'] as const;

// ---- The boiler room (dancingCharacterRoom.ts, dancingCharacterRoomPatterns.ts) ----

// A dark concrete room around the floor, its walls and ceiling covered in RGB LED tubes. Contracts C1 to C3 of
// docs/plans/dancer-boiler-room/contracts.md. Distances are in meters from the floor's center and the dancer's feet.
// Half the room's width and depth: beyond the farthest the auto orbit goes (zoom at its minimum on a view as narrow as
// ROOM_MIN_ASPECT), so the camera is always inside the room.
export const ROOM_HALF_EXTENT = 14;
// The ceiling's height above the dancer's feet: above the spotlights' sources (CLUB_CONE_SOURCE_HEIGHT).
export const ROOM_HEIGHT = 8;
// The narrowest view (width / height) the room is sized for: a phone held upright.
export const ROOM_MIN_ASPECT = 0.5;
// The room's haze: linear fog that keeps the near room clear and still shows the farthest wall, dimmed.
export const ROOM_FOG_NEAR = 8;
export const ROOM_FOG_FAR = 36;
// Most tubes each graphics mode may lay out; enhanced has more, thinner tubes.
export const ROOM_TUBES_STANDARD = 60;
export const ROOM_TUBES_ENHANCED = 100;
// A tube's level never settles below ROOM_IDLE_MIN, and on silence it breathes inside ROOM_IDLE_MIN..ROOM_IDLE_MAX.
export const ROOM_IDLE_MIN = 0.05;
export const ROOM_IDLE_MAX = 0.2;
// Photosensitivity: outside the club's limited flash, the room's mean level moves at most this much per frame (level is
// 0..1 of a tube's full brightness), so only the flash limiter can make a large-area jump.
export const ROOM_MAX_LUMA_STEP = 0.01;
// A rise of the combined floor and room luminance (0..1 of full scale) larger than this within one frame counts as a
// flash for the CLUB_MAX_FLASHES_PER_SECOND cap.
export const FLASH_JUMP_THRESHOLD = 0.1;
// Under reduced motion a kick still lifts the tubes' total level by at least this ratio from trough to peak.
export const ROOM_REDUCED_MOTION_MIN_RATIO = 1.3;

// ---- The boiler room's tube layout and patterns (dancingCharacterRoomPatterns.ts) ----

// How far inside the walls and below the ceiling the tubes sit, so they never z-fight with the shell.
export const ROOM_TUBE_WALL_INSET = 0.05;
export const ROOM_TUBE_CEILING_INSET = 0.08;
// Wall tubes span from half a meter above the feet to a little under the ceiling.
export const ROOM_WALL_TUBE_BOTTOM = 0.5;
export const ROOM_WALL_TUBE_TOP_GAP = 0.3;
// Sticks per wall: a handful with wide gaps between them, like the LED sticks of a real warehouse set. Enhanced has a few
// more, and its tubes are thinner.
export const ROOM_WALL_TUBES_STANDARD = 10;
export const ROOM_WALL_TUBES_ENHANCED = 14;
// Each stick sits within this fraction of its slot of where an even spacing would put it (a golden-ratio step, so the
// spacing never repeats), which leaves every gap at least half a slot wide.
export const ROOM_TUBE_JITTER = 0.5;
// Ceiling tubes run along x in the bays between the roof trusses: this many lines across the depth and this many
// segments along each line. 4 lines sit in the 4 bays of the 5 trusses (ROOM_TRUSS_COUNT).
export const ROOM_CEILING_LINES_STANDARD = 4;
export const ROOM_CEILING_SEGMENTS_STANDARD = 3;
export const ROOM_CEILING_LINES_ENHANCED = 6;
export const ROOM_CEILING_SEGMENTS_ENHANCED = 4;
// A ceiling tube fills this much of its segment's length, leaving a gap between neighbors.
export const ROOM_CEILING_FILL = 0.8;
// Wall rhythm: of every five slots two sticks are full height, and the rest vary. One hangs from the top at a length of
// ROOM_HANGING_LENGTH_MIN plus up to ROOM_HANGING_LENGTH_RANGE, one stands on the floor at ROOM_STANDING_LENGTH, one
// leans a little (ROOM_SLANT_MIN plus up to ROOM_SLANT_RANGE radians, alternating sides) at ROOM_SLANT_LENGTH. Meters.
export const ROOM_HANGING_LENGTH_MIN = 3;
export const ROOM_HANGING_LENGTH_RANGE = 2;
export const ROOM_STANDING_LENGTH = 4.5;
export const ROOM_SLANT_LENGTH = 6.5;
export const ROOM_SLANT_MIN = 0.08;
export const ROOM_SLANT_RANGE = 0.1;
// One idle breathe takes this long. Slow enough to read as ambience, not as a pulse.
export const ROOM_BREATHE_SECONDS = 8;
// What a known beat adds to every tube's base, so a dancing room sits near 0.3 on average, modest enough that the
// flash term has the headroom ROOM_FLASH_GAIN needs.
export const ROOM_BEAT_LIFT = 0.15;
// The wall sweep and ceiling chase: a triangular band (peak gain, half-width as a fraction of one lap) that travels one
// lap per beat, locked to the beat phase. The band's own average is subtracted, so the room's mean does not pulse.
export const ROOM_SWEEP_GAIN = 0.4;
export const ROOM_SWEEP_WIDTH = 0.25;
export const ROOM_CHASE_GAIN = 0.3;
export const ROOM_CHASE_WIDTH = 0.3;
// A gentle bass swell added to every tube (bass 0..1).
export const ROOM_SWELL_GAIN = 0.12;
// With no beat known the patterns run on time at this many laps per second, and only as strong as the bass.
export const ROOM_UNBEATEN_SPEED = 0.25;
// Reduced motion: no sweep or chase, only a fade of this depth (fraction of the lift) at this many cycles per second,
// so a tube changes by far less than 0.02 per 1/60 s step.
export const ROOM_REDUCED_FADE_SPEED = 0.15;
export const ROOM_REDUCED_FADE_DEPTH = 0.2;
// The tube palette places: the span of the wheel around the walls (and across the ceiling) and its slow drift per
// second. A wide span gives each wall its own colors.
export const ROOM_HUE_SPREAD = 0.75;
export const ROOM_HUE_DRIFT = 0.02;
// How much of the flash lifts a tube. With a dancing mean base near 0.3, a full flash lifts the total well over 2x and a
// reduced-motion flash (CLUB_REDUCED_MOTION_FLASH_STRENGTH, 0.3) over ROOM_REDUCED_MOTION_MIN_RATIO.
export const ROOM_FLASH_GAIN = 0.7;

// ---- The boiler room's look and build (dancingCharacterRoom.ts) ----

// The concrete shell: rough and dark, lit by the club's lights. The color multiplies the concrete texture (mean about 0.75),
// so it is a little lighter than a plain dark gray to let the mottling read; the small emissive keeps the walls faintly
// readable far from the two spill lights and stays well under the haze color's brightness so the room stays dark.
export const ROOM_SHELL_COLOR = '#45474d';
export const ROOM_SHELL_EMISSIVE = '#0d0e12';
export const ROOM_SHELL_ROUGHNESS = 0.95;
// The procedural concrete texture: its pixel size (a power of two, so it mipmaps), the real-world size one tile covers
// in meters (every face of the shell is mapped by meters, so floor and walls share one texel density), and the seed of
// its noise, so the room looks the same every time.
export const ROOM_TEXTURE_SIZE = 256;
export const ROOM_TEXTURE_TILE = 6;
export const ROOM_TEXTURE_SEED = 20261204;
// The walls' procedural brick (dancingCharacterRoomSurfaces.ts), on the same meter mapping as the concrete: one tile of
// ROOM_TEXTURE_TILE meters holds ROOM_BRICK_COLUMNS bricks across and ROOM_BRICK_ROWS courses up (big, 0.375 by 0.19 m
// bricks, so they still read across the room), with mortar joints ROOM_BRICK_MORTAR pixels wide. A power-of-two size.
export const ROOM_BRICK_SIZE = 512;
export const ROOM_BRICK_COLUMNS = 16;
export const ROOM_BRICK_ROWS = 32;
export const ROOM_BRICK_MORTAR = 2;
// The room falls into darkness away from the dancer, so it reads as a dark hall lit by the club rather than a lit
// building: the walls, ceiling, ground and steel keep all their light only within ROOM_DARKNESS_NEAR meters of the
// dancer's feet, a tight pool on the dancer, and fade to ROOM_DARKNESS_FLOOR of it by ROOM_DARKNESS_FAR, just past the LED
// floor's frame (CLUB_FLOOR_HALF 3 m), so the ground around the floor is already dark. Heights count
// ROOM_DARKNESS_HEIGHT_WEIGHT times, so the ceiling sinks into the dark. The tubes are self-lit and stay bright.
export const ROOM_DARKNESS_NEAR = 1;
export const ROOM_DARKNESS_FAR = 5;
export const ROOM_DARKNESS_FLOOR = 0.12;
export const ROOM_DARKNESS_HEIGHT_WEIGHT = 1.5;
// The walls keep a little more of their light than the ground and ceiling, just enough for the brick to show in the dark.
export const ROOM_DARKNESS_WALL_FLOOR = 0.4;
// Steel: dark, rough metal with a touch of emissive for the same reason as the shell.
export const ROOM_PROPS_COLOR = '#2a2c32';
export const ROOM_PROPS_EMISSIVE = '#08090c';
export const ROOM_PROPS_ROUGHNESS = 0.6;
export const ROOM_PROPS_METALNESS = 0.4;
// Roof trusses span the room along x, evenly spaced along z. Each has a top and a bottom chord ROOM_TRUSS_DEPTH apart,
// the top one ROOM_TRUSS_DROP below the ceiling (clear of the tubes at ROOM_TUBE_CEILING_INSET), and diagonal web members
// zigzagging between them over ROOM_TRUSS_PANELS panels. Thicknesses are the members' square section in meters.
export const ROOM_TRUSS_COUNT = 5;
export const ROOM_TRUSS_PANELS = 12;
export const ROOM_TRUSS_DEPTH = 1.1;
export const ROOM_TRUSS_DROP = 0.35;
export const ROOM_TRUSS_CHORD = 0.18;
export const ROOM_TRUSS_WEB = 0.09;
// The truss ends and the columns under them sit this far in from the walls; the columns are square steel posts.
export const ROOM_TRUSS_INSET = 0.5;
export const ROOM_COLUMN_WIDTH = 0.42;
// A few pipes: this many stand against each wall (diameter as a square section, and how far from the wall).
export const ROOM_PIPES_PER_WALL = 2;
export const ROOM_PIPE_DIAMETER = 0.22;
export const ROOM_PIPE_OFFSET = 0.3;
// Tube radius for each mode (enhanced tubes are thinner and more numerous) and the sides of the tube cylinder: six is
// round enough for a thin line and keeps the triangle count small.
export const ROOM_TUBE_RADIUS_STANDARD = 0.04;
export const ROOM_TUBE_RADIUS_ENHANCED = 0.028;
export const ROOM_TUBE_SEGMENTS = 6;
// The halo: a wider additive cylinder around each tube (radius multiple) at this opacity.
export const ROOM_HALO_RADIUS_SCALE = 3;
export const ROOM_HALO_OPACITY = 0.18;

// ---- The music's intensity (dancingCharacterIntensity.ts) ----

// The level may only rise and fall this fast (seconds for the whole 0..1 range), so it eases to rest when a source goes.
export const INTENSITY_RISE_SECONDS = 1;
export const INTENSITY_FALL_SECONDS = 2.5;
// Added to the level at a peak: the section level is smoothed over seconds and tops out below 1 on a real track.
export const INTENSITY_PEAK_LIFT = 0.15;
// A build-up reaches its full effect after this many seconds (about four bars at 120 BPM) and lets go in the second.
export const INTENSITY_BUILD_RAMP_SECONDS = 8;
export const INTENSITY_BUILD_FALL_SECONDS = 1.5;
// This long without sound ends a running drop's look.
export const INTENSITY_SILENCE_SECONDS = 1;
// The drop detector, set on the labeled tracks of .debug-in: before every real drop the bass presence sat under 0.15 for
// 15 s or more and jumped over 0.3 with the first kick, while kick pauses in a groove never lost the bass. Under the
// first value the bass counts as cut and over the second as back; between them nothing changes.
export const DROP_CUT_PRESENCE = 0.2;
export const DROP_BACK_PRESENCE = 0.3;
// A cut this long arms the detector: a whole bar at 120 BPM, so one skipped beat or a fill does not. At the end of a
// build-up (from DROP_BUILD_MIN on) half of it is enough, the classic one-bar gap before the drop at a fast tempo.
export const DROP_CUT_SECONDS = 2;
export const DROP_BUILD_CUT_SECONDS = 1;
export const DROP_BUILD_MIN = 0.5;
// A source that has not had any bass yet is in its intro, where the first kick is only the start of the song. After this
// much of it (at least six bars) the kick is an arrival that deserves its moment.
export const DROP_INTRO_SECONDS = 12;
// Bass that shows up for less than this in the middle of a cut does not end it.
export const DROP_CUT_TOLERANCE_SECONDS = 0.15;
// An armed detector waits this long for the kick once the bass is back (a bassline often leads by a bar).
export const DROP_ARMED_SECONDS = 3;
// How long after a kick the bass may take to confirm it. Below the 250 ms a drop may be late.
export const DROP_CONFIRM_SECONDS = 0.2;
// How long the section tracker is told about the drop.
export const DROP_CUE_SECONDS = 1;
// At most one drop in this many seconds, and none in a new source's first seconds of sound: its first kick is not a drop.
export const DROP_MIN_GAP_SECONDS = 8;
export const DROP_LOCKOUT_SECONDS = 4;

// ---- The show: what the intensity does to the lights and the camera (dancingCharacterShow.ts) ----

// Above 1 the Intensity setting only makes the beams sweep and change formation faster. Brightness, dimming, the strobe
// and the camera stop at their value for 1, so a higher setting never flashes or sways more.
export const SHOW_MAX_INTENSITY = 1.5;
// A drop's effects are over after this many seconds, and the peak look holds at least as long.
export const SHOW_DROP_SECONDS = 6;
// Time constants in seconds of the peak and build amounts. A drop opens everything almost at once; letting go takes
// about three seconds to settle, which reads as the room cooling down.
export const SHOW_PEAK_RISE_SECONDS = 0.6;
export const SHOW_PEAK_FALL_SECONDS = 1;
export const SHOW_BUILD_SECONDS = 0.6;
export const SHOW_DROP_OPEN_SECONDS = 0.12;
// Many songs sit at their peak from start to end, so the peak look starts at this share and the rest follows the level.
export const SHOW_PEAK_MIN = 0.5;
export const SHOW_PEAK_LEVEL_LOW = 0.6;
export const SHOW_PEAK_LEVEL_HIGH = 0.95;
// Added to the beams' sweep rate (a multiplier, 1 at rest) and swing (radians) by a full build-up and a full peak.
export const SHOW_BUILD_RATE = 2;
export const SHOW_PEAK_RATE = 2.6;
export const SHOW_BUILD_ANGLE = 0.08;
export const SHOW_PEAK_ANGLE = 0.22;
// A drop throws the beams this much wider for a moment: it opens and closes over these time constants.
export const SHOW_BURST_ANGLE = 0.14;
export const SHOW_BURST_OPEN_SECONDS = 0.08;
export const SHOW_BURST_CLOSE_SECONDS = 0.6;
// The formation changes on a downbeat every this many bars, or every this many seconds while the bar is unknown, and
// glides over these times (the short one right at a drop).
export const SHOW_FORMATION_BARS = 4;
export const SHOW_FORMATION_SECONDS = 8;
export const SHOW_FORMATION_BLEND_SECONDS = 1.2;
export const SHOW_FORMATION_DROP_BLEND_SECONDS = 0.4;
// The peak amount from which the beams leave their calm drift for the formations.
export const SHOW_FORMATION_PEAK = 0.3;
// How much the floor, the spill lights and the room dim in calm music and at the end of a build-up.
export const SHOW_CALM_DIM = 0.18;
export const SHOW_BUILD_DIM = 0.35;
// With the level under this the calm dimming fades out, so silence looks as it always has.
export const SHOW_DIM_LEVEL = 0.2;
// Photosensitivity: every brightness outside the flash limiter moves at most this much per second, and at most
// ROOM_MAX_LUMA_STEP per frame. The extra lights fade out slower than they come in.
export const SHOW_MAX_GAIN_PER_SECOND = 0.6;
export const SHOW_RIG_FALL_PER_SECOND = 0.35;
// The extra moving heads glow faintly through a build-up, so the peak does not come from nowhere, and the lasers join
// only in the upper part of a peak.
export const SHOW_RIG_BUILD_GAIN = 0.35;
export const SHOW_LASER_PEAK = 0.7;
// The camera at a full peak: how much faster an orbit runs (a multiplier on top of 1), how much lower it looks from
// (radians, off CAMERA_ELEVATION) and the share of the distance it moves in, plus the push of a drop.
export const SHOW_ORBIT_GAIN = 1.2;
export const SHOW_ELEVATION = 0.07;
export const SHOW_PEAK_PUSH = 0.04;
export const SHOW_DROP_PUSH = 0.12;
export const SHOW_DROP_PUSH_IN_SECONDS = 0.35;
export const SHOW_DROP_PUSH_OUT_SECONDS = 1.6;
// After the view is reset the camera's share of the show comes back over this time constant.
export const SHOW_CAMERA_RETURN_SECONDS = 1.5;

// The shockwave of a drop: one square ring that runs out over the floor in this many seconds (distances are fractions of
// the floor's half width, as for the beat ripple) and lightens the tiles by up to the gain.
export const SHOCKWAVE_SECONDS = 1;
export const SHOCKWAVE_TRAVEL = 1.3;
export const SHOCKWAVE_WIDTH = 0.2;
export const SHOCKWAVE_GAIN = 0.8;
// How far a build-up winds the floor's pattern in around the dancer, in turns of the color wheel from middle to edge.
export const SHOW_PATTERN_WIND = 0.6;
// A beam of the club fades out between these distances (meters) from the camera, once the sweep opens wide enough to
// reach it; at rest the beams hang clear of every orbit.
export const CLUB_CONE_NEAR_NONE = 0.6;
export const CLUB_CONE_NEAR_FULL = 1.6;

// ---- The opt-in strobe (dancingCharacterStrobe.ts) ----

// Photosensitivity: strobe flashes and the limiter's flashes together start at most this many times in any second.
export const STROBE_MAX_FLASHES_PER_SECOND = 8;
// One burst starts no flash after the first time and is over by the second; between bursts there is a longer rest.
export const STROBE_LAST_FLASH_SECONDS = 0.9;
export const STROBE_BURST_SECONDS = 0.95;
export const STROBE_REST_SECONDS = 2;
// How long one flash is lit (at least one frame).
export const STROBE_FLASH_SECONDS = 0.05;
// How far a strobe flash lightens the floor, on top of the limiter's own lift.
export const STROBE_FLOOR_LIFT = 0.3;
