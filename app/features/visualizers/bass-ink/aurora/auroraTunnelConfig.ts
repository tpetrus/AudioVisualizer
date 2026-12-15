// Tunables of the conical aurora (the "hyperspeed tunnel"): an open cone in world space whose axis lies on the line from
// the camera to the ink, wide around the camera and narrowing toward the ink like a vanishing point. The shader reads
// the band, fade and stream numbers as baked-in constants, so they cannot change after the program compiles; the pose
// numbers are read each frame. Distances are world units; the default camera sits 12 units from the ink (bassInkSceneConfig
// camera.distance) with a 50 degree vertical field of view and a near plane of 0.5.
export interface AuroraTunnelConfig {
    // Radius of the cone where it starts, around the camera. Much wider than the view at that depth (the half height
    // there is about 0.4), so the camera is inside the cone and its walls are out of frame at the start and sweep in from
    // the screen edges as they recede: that is what reads as flying forward.
    cameraEndRadius: number;
    // Radius where the cone ends, toward the ink. Small but not zero: a point would pinch every band into a bright knot
    // (K1), and a small disc behind the cloud reads as the vanishing point.
    inkEndRadius: number;
    // Where the cone starts, measured from the camera along the axis. A little past the camera's near plane (0.5), so
    // the mesh never meets it and no ring is clipped in (K2); the camera-end fade then hides the start itself.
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
    // walls are closest and every band is widest, so the fade stops the bright additive walls from exceeding the
    // luminance cap and blooming (K1); toward the ink the bands compress into the vanishing point, and a longer fade
    // keeps that convergence from piling up into a hot center behind the cloud.
    cameraFadeLength: number;
    inkFadeLength: number;
    // How many lit bands the cone's length holds at a time. A whole number is not required by the wrap (the stream
    // multiplier below is what has to be whole), but six reads as distinct rings that grow as they approach.
    bands: number;
    // Whole cycles of band travel per cycle of the drift phase (uDrift, 0..1, wraps). The shader scrolls v by
    // fract(bands * v + streamCycles * uDrift); a whole number makes the wrap from 1 to 0 land on the same picture, so
    // the bands stream from the ink toward and past the camera without a jump. The drift speeds up with the energy and
    // the tempo, so more cycles per drift cycle is a faster stream; 3 makes the default drift read as flying, not drifting.
    streamCycles: number;
    // The layer's vertical coordinate is a repeating band phase (0..1), and the layer maths ends in a soft top, not in
    // zero, so the last share of each band is faded out; otherwise a faint seam would travel with every band's wrap.
    bandTopFade: number;
    // The seconds a style switch fades the tunnel in or out (the scene calls setFade with it), the same short ease the
    // other style uses so neither pops.
    switchFadeSeconds: number;
}

export const auroraTunnelConfig: AuroraTunnelConfig = {
    cameraEndRadius: 4.5,
    inkEndRadius: 0.9,
    startDistance: 0.8,
    endShare: 0.6,
    minLength: 0.5,
    radialSegments: 48,
    heightSegments: 8,
    cameraFadeLength: 0.3,
    inkFadeLength: 0.35,
    bands: 6,
    streamCycles: 3,
    bandTopFade: 0.15,
    switchFadeSeconds: 0.4,
};
