// Tunables of the conical aurora (the "hyperspeed tunnel"): an open cone in world space whose axis lies on the line from
// the camera to the ink, wide around the camera and narrowing toward the ink like a vanishing point. The shader reads
// the streak, haze and fade numbers as baked-in constants, so they cannot change after the program compiles; the pose
// numbers are read each frame. Distances are world units; the default camera sits 12 units from the ink (bassInkSceneConfig
// camera.distance) with a 50 degree vertical field of view and a near plane of 0.5.
export interface AuroraTunnelConfig {
    // Radius of the cone where it starts, around the camera. Wider than the view at that depth (the half height there
    // is about 0.4), so the camera is inside the cone and its walls are out of frame at the start and sweep in from the
    // screen edges as they recede: that is what reads as flying forward. Not much wider, though: the walls enter the
    // frame where the radius meets the view's half size, and a wide start pushed that far down the cone, so the streaks
    // only filled the middle of the screen instead of surrounding the viewer.
    cameraEndRadius: number;
    // Radius where the cone ends, toward the ink. Small but not zero: a point would pinch every streak into a bright knot
    // (K1), and a small disc behind the cloud reads as the vanishing point.
    inkEndRadius: number;
    // Where the cone starts, measured from the camera along the axis. A little past the camera's near plane (0.5), so
    // the mesh never meets it and no streak is clipped in (K2); the camera-end fade then hides the start itself.
    startDistance: number;
    // Where the cone ends, as a share of the camera-to-ink distance. The ink fills about half the view out to its outer
    // radius (about 0.44 of the distance at the default fit) and is drawn after the aurora, so the cone stops about at
    // that outer radius and the ink always renders in front of it. A share, not a length, so zooming keeps the proportion.
    endShare: number;
    // The shortest length the pose will give the cone, so zooming in to the ink never collapses or inverts it.
    minLength: number;
    // Radial segments (around the cone) and height segments (along it). The shader works per pixel from uv, so the mesh
    // only has to be round enough that its silhouette does not facet; 48 around is smooth for a cone this wide, and a few
    // along keep the long triangles from skewing the interpolated uv.
    radialSegments: number;
    heightSegments: number;
    // Alpha fade lengths as shares of the length along v (0 at the camera end, 1 at the ink end). Near the camera the
    // walls are closest and every streak is widest, so the fade stops the bright additive walls from exceeding the
    // luminance cap and blooming (K1); toward the ink the streaks compress into the vanishing point, and a longer fade
    // keeps that convergence from piling up into a hot center behind the cloud.
    cameraFadeLength: number;
    inkFadeLength: number;
    // Streak lanes around the cone per layer, far layer first. Whole numbers, so the lane lattice closes at the uv seam
    // (u = 0 and 1) without a visible join. More lanes on the nearer layers make a denser, brighter field in front of
    // thinner, sparser far ones, which is what gives the depth of a star field.
    lanes: readonly number[];
    // Share of lanes that carry streaks at rest, and extra share the highs (uRipple) switch on: busier treble, denser field.
    laneDensity: number;
    laneDensityRipple: number;
    // Whole-number speed multipliers of a lane's streaks, as cycles of travel per cycle of the drift phase (uDrift
    // wraps 1 to 0, and a whole number lands on the same picture). The lane hash picks one in [min, max]; far layers use
    // the slow end of the range (the layer's speedScale) so nearer streaks sweep past faster, as parallax does.
    speedMin: number;
    speedMax: number;
    // Whole number of streak repeats along one lane's length, picked in [1, max] per lane so lanes do not line up.
    repeatMax: number;
    // Streak length as a share of one repeat: the quiet length and the loud length (scaled by uIntensity), the tail
    // that fades toward the ink. Louder is longer, which reads as higher speed.
    lengthRest: number;
    lengthLoud: number;
    // How sharply the head ramps up on the camera side (share of a repeat) and how fast the tail decays (higher is shorter).
    headSoftness: number;
    tailDecay: number;
    // Streak half width across its lane, in lane widths, far layer and near layer: far ones are thinner.
    widthFar: number;
    widthNear: number;
    // The streak's width at the end of its tail as a share of the head's, so it tapers like a comet.
    tailWidth: number;
    // Extra brightness at the head (headGlow times the profile at the head), falling off over headGlowShare of the
    // streak's length, so each streak is a bright point of light trailing a dimmer tail.
    headGlow: number;
    headGlowShare: number;
    // How far a streak may sit off its lane's center (lane widths). Each pixel also adds both neighboring lanes, so the
    // jitter plus the wave plus a couple of widths only has to stay under one and a half lanes.
    laneJitter: number;
    // The aurora-like sway of a streak: the sideways swing of its center (lane widths at the ink end, scaled with the
    // radius so it keeps one size in the world) and the whole number of wave cycles per repeat along its lane (whole,
    // because the wave travels with the drift and the drift wrap must land on the same picture).
    waveAmplitude: number;
    waveCycles: number;
    // The veil around each streak: its half width (lane widths at the ink end), its brightness relative to the core
    // and its length relative to the streak's, so the streaks read as soft, translucent ribbons.
    veilWidth: number;
    veilGain: number;
    veilLength: number;
    // Brightness per layer, far to near, and the per-layer sway twist amplitude in turns of the cone (uSway).
    farGain: number;
    streakGain: number;
    twistAmplitude: number;
    // Shimmer: the share by which uRipple modulates a streak's brightness, at the bar-phase rate times shimmerCycles
    // (whole, so the sway wrap is seamless).
    shimmerDepth: number;
    shimmerCycles: number;
    // The faint haze: lengthwise filaments, whole cells around the cone and few along it, streaming with the drift by a
    // whole number of cells; its brightness stays well below the streaks'. uHeight raises its reach.
    hazeAround: number;
    hazeAlong: number;
    hazeStream: number;
    hazeGain: number;
    hazeReachRest: number;
    hazeReachSpan: number;
    // The warp on a shape transition (contract C8, tunnelWarp.ts). warpSkew bends the fade's progress so the envelope
    // peaks a little before the middle (p^skew, under 1). At full warp the streaks reach warpLength of a repeat, are
    // warpThin as wide (a hairline at full warp), are brighter by warpGain (both set by eye; the rise stays well under
    // half, so it is a surge and not a flash) and gain warpBoost drift cycles a second (the full-energy drift is 0.16,
    // so the jump is several times faster than the loudest passage). warpReleaseSeconds is how fast the warp falls when a fade is cut off or the warp is turned off.
    warpSkew: number;
    warpLength: number;
    warpThin: number;
    warpGain: number;
    warpBoost: number;
    warpReleaseSeconds: number;
    // The intermittent turns (contract C9, tunnelTurn.ts). The tunnel counts as fast between turnFastFloor and
    // turnFastFull of the full-energy drift (a smoothstep), followed over turnFastSeconds. The wait between turns, in
    // seconds of fast flight, and each turn's length are picked in [min, max]. At a turn's peak the cone rolls at
    // turnRollRate radians a second (a turn of about 4 s leaves it about 50 degrees round) and swings turnBend radians
    // about its far end, so its near end crosses the view, in a heading up to turnMaxHeading radians from level; each
    // turn's size is picked in [turnSizeMin, 1]. Small enough to read as a gentle bank, never as the view lurching.
    turnFastFloor: number;
    turnFastFull: number;
    turnFastSeconds: number;
    turnWaitMin: number;
    turnWaitMax: number;
    turnLengthMin: number;
    turnLengthMax: number;
    turnRollRate: number;
    turnBend: number;
    turnMaxHeading: number;
    turnSizeMin: number;
    // The seconds a style switch fades the tunnel in or out (the scene calls setFade with it), the same short ease the
    // other style uses so neither pops.
    switchFadeSeconds: number;
}

export const auroraTunnelConfig: AuroraTunnelConfig = {
    cameraEndRadius: 1.8,
    inkEndRadius: 0.9,
    startDistance: 0.8,
    endShare: 0.6,
    minLength: 0.5,
    radialSegments: 48,
    heightSegments: 8,
    cameraFadeLength: 0.18,
    inkFadeLength: 0.35,
    lanes: [32, 56, 88, 128],
    laneDensity: 0.55,
    laneDensityRipple: 0.3,
    speedMin: 6,
    speedMax: 24,
    repeatMax: 3,
    lengthRest: 0.18,
    lengthLoud: 0.5,
    headSoftness: 0.05,
    tailDecay: 3.5,
    widthFar: 0.12,
    widthNear: 0.22,
    tailWidth: 0.8,
    headGlow: 1.5,
    headGlowShare: 0.08,
    laneJitter: 0.2,
    waveAmplitude: 0.3,
    waveCycles: 1,
    veilWidth: 0.5,
    veilGain: 0.22,
    veilLength: 1.5,
    farGain: 0.35,
    streakGain: 1.6,
    twistAmplitude: 0.03,
    shimmerDepth: 0.35,
    shimmerCycles: 3,
    hazeAround: 14,
    hazeAlong: 1.5,
    hazeStream: 2,
    hazeGain: 0.2,
    hazeReachRest: 0.35,
    hazeReachSpan: 0.65,
    warpSkew: 0.7,
    warpLength: 0.85,
    warpThin: 0.1,
    warpGain: 0.35,
    warpBoost: 0.35,
    warpReleaseSeconds: 0.3,
    turnFastFloor: 0.2,
    turnFastFull: 0.5,
    turnFastSeconds: 1,
    turnWaitMin: 5,
    turnWaitMax: 11,
    turnLengthMin: 3,
    turnLengthMax: 5,
    turnRollRate: 0.45,
    turnBend: 0.1,
    turnMaxHeading: 0.6,
    turnSizeMin: 0.6,
    switchFadeSeconds: 0.4,
};
