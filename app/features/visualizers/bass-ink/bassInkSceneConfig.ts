// Tunables of the Bass Ink scene (the cloud, its shaders and the camera), kept apart from bassInkConfig, which holds the
// set-logic tunables. Distances are world units; the unit formations have radius about 1 and are scaled by `radius`.

export const bassInkSceneConfig = {
    points: {
        // Enough points for a dense, smoky cloud on a real GPU; the density control scales it.
        basePointCount: 100000,
        // 0.8 of the base is the default: dense yet comfortably within a mid-range GPU's point budget.
        defaultDensity: 0.8,
        // Software WebGL (SwiftShader in CI and e2e) is CPU-bound, so it gets a small cloud that still renders.
        softwarePointCap: 8000,
        // Safe point-size limit when the GPU does not report one (every WebGL implementation supports at least 1; most
        // support far more).
        fallbackMaxPointSize: 64,
        // Writing a formation is cheap but not free: 20000 points per update keeps a frame's share to a few ms, so a
        // whole 100000-point formation is ready within five frames, long before a transition needs it.
        fillChunkPoints: 20000,
    },
    cloud: {
        // World radius of the unit formations.
        radius: 3.4,
        // At full tension the cloud has shrunk by this fraction: the build visibly gathers itself.
        tensionSqueeze: 0.35,
        // Breathing swells the cloud by this fraction either way, one cycle per breathing phase.
        breathingAmplitude: 0.07,
        // Every beat of a locked tempo punches the cloud out by up to this fraction, times the bass presence, so the
        // cloud keeps the tempo even before the bass gate has found the kick. A 9 percent swell moves points apart
        // without adding light (the point count and sizes stay the same).
        beatPunch: 0.09,
        // The bass bounce of the cloud: every bass bump, shaped by `swell` below, swells it outward by up to this
        // fraction, at once and with no tempo lock needed. It is deliberately larger than beatPunch, since the lock
        // takes seconds. The fit shrinks the rest radius as this grows (framing.ts), so 0.26 gives about twice the old
        // 0.12 peak in world units (framing.test.ts checks the ratio), with a rest shape about 10 percent smaller.
        swellAmplitude: 0.26,
        // Nested shells breathe one after another: each unit of shell factor delays the breathing sine by this many cycles
        // (outermost shell, factor 1, a fifth of a breath behind the innermost) so the shells ripple instead of moving as
        // one body. Shell 0, every other formation's value, is not delayed (shellBreath in inkShaders.ts).
        shellPhase: 0.2,
        // Each unit of shell factor takes this share less of the bass swell, so the outer shells swell less than the
        // inner one and never more (a share below 1 keeps every shell inside the shell-0 envelope the framing assumes).
        shellSwellLag: 0.4,
        // The cloud is tipped toward the camera by this angle (radians). Seen exactly from the side, the ring-shaped
        // formations (the armillary hoops) collapse into bright lines.
        tilt: 0.5,
        // Share of the viewport's smaller half-dimension that the cloud's outermost point reaches when every pulse
        // peaks together at the default controls (breathing, beat punch, swell, the kick-wave cap, the spectrum and the
        // turbulence at full mid level). The scene solves the cloud's world radius for it (framing.ts), so the whole
        // object stays on screen while it pulses, at any window shape. The rest shape therefore fills about half.
        fill: 0.95,
        // Growth of each formation (in FORMATION_NAMES order) on top of its fit. It was above 1 for the flat torus and disc,
        // which tipped toward the camera were as wide as the sphere but much less tall. None of the four formations is
        // flat now (the knot and the shells have at least half the sphere's thinnest extent, formations.test.ts), and the
        // fit already reaches the 95 percent fill at the worst case for each (framing.test.ts, across the section
        // swing's tilt range), so any growth would push the knot or the shells off the screen at the peak of a pulse
        // (measured: 1.1 and 1.12 gave 1.02 and 1.03 against the 0.95 fill). framing.ts still caps a growth above 1.
        formationGrowth: [1, 1, 1, 1] as readonly number[],
        // Point brightness of each formation (in FORMATION_NAMES order), times the sprite's baseAlpha. Every formation
        // has the same points, and the sphere spreads them over the most screen area: the knot packs them into a tube
        // and the rings into three thin hoops, so with one alpha those drew far more light per pixel and clipped to solid
        // white. The nested shells fill the screen about as the sphere does, so they take nearly its brightness. These
        // match the sphere's typical brightness (mean and 90th percentile of the points per screen cell over the lit cells at the
        // rest tilt, measured by projecting the real points the way the shader does; the sphere-to-formation ratios were 0.89 and 0.72
        // for the knot, 0.98 and 1.03 for the shells, and the same method gave 0.77 and 0.64 for the rings, whose
        // hand-tuned 0.56 is therefore the reference for how far to go below the ratio on thin shapes). The scene blends them across a
        // transition as it blends the fits.
        formationAlpha: [1, 0.68, 0.56, 0.95] as readonly number[],
    },
    // The swell that sizes the cloud (swellFromBump). The glow, the Focused ripple and the spray still read the gate's
    // own bump, so these tunables move only the cloud's size.
    swell: {
        // The swell has its own bump envelope (createBassInkSwellBump). The gate's margin of 1.15 and gain of 1.5 are for
        // a loud bass: a soft bassline's fast level hardly clears that over its slow one, so the cloud stayed still. A
        // margin of 1.02 lets a rise of a couple of percent of the fast level over the slow one start a pulse (and keeps a
        // steady bass's own wobble from doing so), and the gain makes a small rise a large one: a soft bassline whose
        // notes lift its level by a third swings the swell by about 0.42.
        bumpMargin: 1.02,
        bumpGain: 4,
        // The swell is weighted by BassFrame.presence (the bass's share of the music, 1 at its usual share), with a
        // smooth step between these two. Below the lower one the swell is exactly 0, so silence and mids alone leave the
        // cloud at rest; the upper one is under the share a muted bass has, so it counts as really there.
        presenceLo: 0.06,
        presenceHi: 0.22,
        // Share of the swell a pulse of any size gives once the bass is there, so a soft note is a confident bounce and
        // not a twitch; the bump supplies the rest.
        floor: 0.1,
        // Exponent on the bump, below 1 so a mid-sized pulse already reaches most of the swell.
        curve: 0.8,
    },
    bass: {
        // The glow's own bump (not the swell's shaped one) keeps the levels below, which were tuned on it.
        // The glow arms at this swell and re-arms only below the lower one, so a pulse that wobbles around one level
        // is one flash, not several.
        glowArm: 0.6,
        glowRearm: 0.25,
        // Peak of a bass glow at full swell. Smaller than a kick flash (0.35): every bass pulse glows, so it is only a
        // lift, and it goes through the BrightnessMix's soft cap and the governor like every other flash.
        glowAmount: 0.25,
        // The focused look's kicks (LayerKicks): a shockwave starts when the hub's kick layer rises through kickArm, once
        // it has fallen below kickRearm since the last, and at most every kickMinIntervalSeconds (5 a second). The levels
        // are the cubes' ring trigger's. A shockwave is displacement; the flash a kick asks for still goes through the
        // governor's limit like every other.
        kickArm: 0.25,
        kickRearm: 0.15,
        kickMinIntervalSeconds: 0.2,
        kickFollowSeconds: 0.06,
    },
    wave: {
        // Kick shockwave: world units per second the front travels, so it crosses the cloud in about a second.
        speed: 7,
        // Thickness (gaussian width) of the front.
        width: 0.7,
        // Seconds for a wave's strength to fall by a factor of e; the front fades before it leaves the cloud.
        decay: 0.7,
        // Outward push of a full-strength kick at the front, in world units.
        amplitude: 0.55,
        // The sum of overlapping waves is limited so a kick train never tears the cloud apart.
        maxDisplacement: 0.8,
    },
    spectrum: {
        // 48 log-spaced frequencies from the sub-bass to the air band: enough for distinct waves, few enough to blur.
        columns: 48,
        lowHz: 35,
        highHz: 12000,
        // About 0.8 s of history at 60 fps, so a wave takes that long to roll from the rim to the center.
        rows: 48,
        // Gaussian blur across neighboring frequencies (in columns), so a single bin becomes a rounded hill.
        blurSigma: 1.2,
        // Each frequency is measured between its running average (over this many seconds) and its recent peak, so the
        // highs move as much as the bass and every band shows its own rhythm. The peak falls about 15 percent a second.
        meanSeconds: 1.5,
        peakDecay: 0.997,
        // A frequency below this byte level (near the analyser's floor) never moves, so silence stays flat ...
        peakFloor: 40,
        // ... and a frequency that barely varies is not blown up into big jumps by a tiny peak-to-average range.
        minRange: 25,
        // Levels this little above a frequency's average do not move, so the steady part of a sound stays still and
        // only what changes makes a wave.
        knee: 0.1,
        // A frequency rises within a frame or two of getting louder and falls back more slowly, like the trio bars.
        attackSeconds: 0.03,
        releaseSeconds: 0.22,
        // World units a point on the rim moves outward at full level (less toward the center), so the outline becomes
        // the spectrum without leaving the view.
        amplitude: 0.65,
    },
    turbulence: {
        // Spatial frequency of the swirling displacement (smaller means broader swirls).
        scale: 0.55,
        // Always-on drift, kept small so a resting formation reads as a solid shape yet never looks frozen, plus a share that
        // follows the mid band.
        base: 0.03,
        midGain: 0.1,
        // The mid band is followed with these time constants (seconds), so the swirl grows over a busy passage and
        // settles in a quiet one rather than jumping on each snare or clap.
        midAttackSeconds: 0.3,
        midReleaseSeconds: 1.2,
        // How fast the swirl evolves, per second.
        speed: 0.6,
        // At full tension the points shiver by this much (world units): the build trembles before the drop.
        tensionJitter: 0.08,
    },
    sparkle: {
        // Share of points that can sparkle; the rest never do, so the highs read as glints, not a global flash.
        fraction: 0.06,
        // A sparkling point grows by up to this factor times the high-band onset. Points are additive, so a bigger point
        // adds light: with this share and amplitude the whole cloud gains at most about 8% on a full hat, under the 10%
        // a flash has to change by to count (WCAG 2.3.1), however fast the hats are. The scene also scales the high
        // band by the flash intensity, so 0 turns the glints off.
        amplitude: 0.5,
        // The high band is followed the same way: the glints shimmer with the hats' density, not flicker per hat.
        attackSeconds: 0.15,
        releaseSeconds: 0.6,
    },
    sprite: {
        // World size of one point; about 2.5 px at the default camera on a 900 px tall view.
        baseSize: 0.034,
        // Additive blending sums overlapping points, so each one is faint.
        baseAlpha: 0.5,
        // Tension shrinks points by this fraction ...
        tensionSizeShrink: 0.3,
        // ... and fades them by this fraction, chosen with the squeeze and the shrink so the light per screen area stays
        // the same at any tension: the squeezed core neither saturates nor dims, and the release after a drop reads as
        // the cloud spreading out, not as a flash (global brightness is the BrightnessMix's job alone).
        tensionAlphaNormalization: 0.14,
    },
    depth: {
        // A point at the far end of the range keeps 1 - fade of its size and its alpha, so far points are at most 0.45 of
        // the near ones (under the 0.5 the plan requires): visible, not harsh. Points are additive, so the fade only
        // removes light; it cannot add flashing.
        fade: 0.55,
        // The range is centered on the cloud's own view depth (not the camera distance, so zooming never dims it) and
        // spans this many fitted radii each way, so the nearest part of the cloud is at full strength and the farthest
        // is at the faded end. It follows the fit (framing.ts) because the radius does: near = -radius * halfRange,
        // far = +radius * halfRange, as offsets from the center's depth.
        halfRange: 1,
    },
    core: {
        // A small dense nucleus inside the main cloud gives the object inner structure instead of one surface. It takes
        // this share of the cloud's points, so the total the GPU draws does not grow.
        pointShare: 0.2,
        // Its radius as a share of the fitted shell radius, small enough that its whole pulse envelope stays inside
        // the shell's (framing.ts checks it), so the fit is unchanged.
        radiusScale: 0.38,
        // Always the sphere: a round nucleus reads inside every shell formation.
        formation: 0,
        // The core is the bass's part: it swells much more than the shell, relative to its size ...
        swellAmplitude: 0.35,
        // ... while the absolute displacements (kick waves, spectrum, turbulence) are scaled down, so it pulses as
        // one body and never pokes through the shell.
        displacementScale: 0.35,
        // Its points are packed into a small volume, so each is fainter, or additive blending turns it white.
        alphaScale: 0.6,
    },
    dust: {
        // A sparse field of faint points around everything fills the black void and gives depth and parallax. Its count
        // is this share of the cloud's, capped on a software renderer.
        pointShare: 0.08,
        softwareCap: 800,
        // A shell around the origin that the camera (at distance 12) sits inside, so dust shows in every direction at
        // any orbit angle, and the nearest dust stays well away from the lens.
        innerRadius: 18,
        outerRadius: 45,
        // World size of a dust point: about 2.5 px at distance 30 on a 900 px tall view.
        size: 0.08,
        // Faint on purpose: it is a backdrop.
        alpha: 0.3,
        // Each point twinkles around its own mean by this share of its alpha, with a random phase, so the field's total
        // light stays constant and twinkling can never read as a flash.
        twinkleDepth: 0.5,
        // Twinkle cycles per second at rest; the followed high band speeds it up by up to highGain times this.
        twinkleSpeed: 0.5,
        highGain: 2,
        // Slow rotation of the whole field (radians per second), so it drifts even when the camera is still.
        driftSpeed: 0.01,
        // Dust takes the palette's edge color mixed toward white by this share, so it follows the pickers but stays
        // a neutral backdrop.
        whiteMix: 0.4,
        // The focused look's stars: each point follows one texture layer (stepFocusedStars), so the detail the shell no
        // longer draws still shows, in the background. A full layer deepens its points' twinkle by sparkDepth (0.5 on
        // top of twinkleDepth swings them between 0 and twice their mean) and runs their phase up to sparkSpeed extra
        // cycles a second. The levels are followed fast up and slower down, so a hat reads as a tick and not a strobe.
        sparkDepth: 0.5,
        sparkSpeed: 3,
        sparkAttackSeconds: 0.03,
        sparkReleaseSeconds: 0.3,
    },
    spray: {
        // Points thrown off the shell on bass hits, from a fixed pool that is reused, newest overwriting oldest.
        poolSize: 2048,
        softwarePoolSize: 256,
        // Points per burst (software renderer: softwarePerBurst).
        perBurst: 160,
        softwarePerBurst: 24,
        // A burst fires when the swell rises through `arm`, re-arms only below `rearm`, and never more often than
        // every minIntervalSeconds, so there are at most 3 bursts a second.
        arm: 0.6,
        rearm: 0.3,
        minIntervalSeconds: 0.34,
        // Outward speed at birth (world units per second); drag slows it with this time constant, so a point travels
        // at most speed * dragSeconds (about 1 world unit) and stays inside the fit's worst-case envelope.
        speed: 3,
        dragSeconds: 0.35,
        // A point lives this long, fading in over attackSeconds and out over the rest, so a burst eases in rather
        // than appearing at once.
        lifeSeconds: 0.9,
        attackSeconds: 0.06,
        // Peak alpha, scaled by the burst strength and the flash-intensity control.
        alpha: 0.4,
        size: 0.05,
        // The orbit with the hyperspeed tunnel (contract C7; SprayPool.setOrbit, the GLSL in meshes/sprayShaders.ts).
        // While the conical aurora is on, a speck leaves the shell as above, then after handoffSeconds it swings around
        // the camera-to-ink axis at spin radians a second, widens toward radiusShare of the shell's radius (past the
        // cloud's edge, so a speck thrown off the front of the shell, near the axis, still swings out from behind the cloud
        // into the streaks around it; plus flare per unit it has streamed) with time constant radiusSeconds, and streams toward the
        // camera at stream * t * t units, so it accelerates into the streaks. lifeSeconds replaces the plain life so
        // the flight is seen; nearFade is the view depth under which it fades out before reaching the camera. These
        // specks leave the fit's envelope (sprayMaxReach) on purpose: they fly past the viewer like the streaks do.
        orbit: {
            handoffSeconds: 0.2,
            radiusShare: 1.3,
            flare: 0.08,
            radiusSeconds: 0.5,
            spin: 1.2,
            stream: 3.4,
            lifeSeconds: 2.2,
            nearFade: 3,
            // A speck is a dim dot sized for a short puff beside the shell; flying with the streaks it has to hold its own
            // against them, so the orbit scales its size and peak alpha up by these factors (eased with the level). The
            // bursts stay rate limited, so the brighter specks still cannot flash the frame.
            sizeScale: 1.7,
            alphaScale: 1.5,
        },
    },
    bands: {
        // Points take a color from what moves them, so the reactions read apart by color as well as by motion. A point
        // pushed by a kick wave shifts toward the palette core by up to this share at the wave's cap ...
        bassTint: 0.6,
        // ... and every point would shift by this share of the bass swell. It is 0: the swell follows every bass bump with
        // no rate limit and tints the whole cloud at once, and the picked core can be a saturated red, so a whole-frame
        // hue pulse could become a red flash (WCAG 2.3.1). The kick-wave tint above is a thin moving ring instead (the
        // focused look's wider shell front tints less to match, see InkCloud.setResponse).
        swellTint: 0,
        // The glinting points shift toward the palette edge, mixed toward white by highWhite, by this share of the
        // followed high band.
        highTint: 0.7,
        highWhite: 0.5,
        // Every tint keeps the point's own luminance, so it changes the hue only and never adds light or a flash.
    },
    view: {
        // On each section change (each formation transition) the view swings to a new tilt and turn, eased over the
        // transition, like a camera operator reframing. It turns the cloud, not the camera, so the fit (which uses the
        // cloud's largest 3D radius, the same at any angle) still keeps everything on screen.
        // The tilt moves within cloud.tilt +/- tiltSwing (radians), staying clear of edge-on views of the armillary hoops ...
        tiltSwing: 0.2,
        // ... and the turn by up to +/- yawSwing on top of the drift. The smoothstep over the 2 s transition peaks at 1.5
        // times the average rate, so a full swing turns at most about 0.68 rad (39 degrees) a second, slow enough to
        // read as a reframe rather than a spin.
        yawSwing: 0.45,
        // The swing is full at the camera-drift control's default (0.3) and above, scales down below it, and is off at
        // 0, so a user who wants a still view gets one.
        fullAtDrift: 0.3,
    },
    post: {
        // Trails: each frame keeps the brighter of itself and the previous frame dimmed by `damp` (three's afterimage,
        // a max and not a sum, so trails never add light). The trails control maps 0..1 onto damp 0..dampMax; 0 turns
        // the pass off.
        trailsDampMax: 0.9,
        // Bloom: a soft glow around the brightest areas. The glow control maps 0..1 onto strength 0..strengthMax; 0
        // turns the pass off. Only light above `threshold` blooms, so the faint dust and the cloud's thin edge stay
        // crisp. The strength never follows the music: global brightness stays BrightnessMix's job.
        bloomStrengthMax: 1.2,
        bloomRadius: 0.4,
        bloomThreshold: 0.55,
        // The bloom's blur runs at this share of the drawing size, which costs a quarter of the pixels and looks the
        // same for a soft glow.
        bloomResolutionScale: 0.5,
        // A soft cap on the summed light right after the render, before the trails and the bloom (lightCeiling.ts).
        // The knee sits above almost all of the sphere's light (its 99th percentile is about 1.1 times white at rest),
        // so the sphere keeps its look, while stacks of several times white on the other formations, near edge-on or
        // under a kick flash, stop feeding the bloom. The ceiling stays a little above white so the brightest areas
        // still bloom.
        lightCeiling: { knee: 0.8, max: 1.3 },
    },
    camera: {
        // The camera never moves to frame the cloud: the scene fits the cloud's radius to the view instead (cloud.fill).
        distance: 12,
        fov: 50,
        // Radians per second of cloud rotation at the camera-drift control's full value.
        driftSpeed: 0.25,
        near: 0.5,
        far: 100,
    },
    // The camera's own slow circle around the cloud while the view is locked. It speeds up as the music fills out, read
    // from the same analyser spectrum as everything else, and is scaled by the camera-drift control (0 = no orbit).
    orbit: {
        // The three bands the level is read from, in Hz. They equal the defaults of the trio visualizer's band controls
        // (a spec checks it), so "bass, mids and highs" mean the same thing in both.
        bandEdges: { bassLow: 25, bassHigh: 140, midsHigh: 4000, highsHigh: 16000 },
        // Log-spaced samples per band. Few are enough: the level is a mean, not a picture, and it is read every frame.
        columns: 32,
        // The combined level follows the music quickly upward and lets go slowly, so a hit nudges the speed and a quiet
        // bar does not make the camera stall.
        attackSeconds: 0.4,
        releaseSeconds: 1.5,
        // The combined level (mean of three band means, so rarely near 1) that maps to the floor speed and to the cap.
        levelLow: 0.15,
        levelHigh: 0.6,
        // Radians per second at the camera-drift control's full value: a slow floor so silence still drifts, and a cap
        // that is still calm. The cloud's own drift turns about as fast (camera.driftSpeed), and the post's trails smear
        // whatever moves, so a faster orbit would blur the picture.
        floorSpeed: 0.03,
        capSpeed: 0.25,
        // The speed eases toward its target at this rate (1/s) and is also limited to this change per second (rad/s^2),
        // so a sudden loud section never makes the camera lurch.
        slewRate: 1.5,
        maxChangePerSecond: 0.1,
        // A stalled frame can advance the angle by at most this much, so a long delta never jumps the view.
        maxStepPerFrame: 0.01,
        // Lean of the orbit's axis from vertical (radians). The camera therefore moves up or down by up to twice this as
        // it goes around, which keeps the view alive. The sign is negative on purpose: the section swing's most face-on
        // tilt already leaves the formations at the fill, so any view from higher up
        // pushes the formations off the screen at the peak of every pulse. A negative lean dips the camera below its starting
        // height at the far side of the circle instead, which tips the cloud toward edge-on and only makes it smaller on
        // screen; -0.06 keeps the swing's flattest view at about 0.18 rad, clear of a line. framing.test.ts checks it.
        tilt: -0.06,
    },
    // A long stall (tab switch, debugger) must not make the clock, the envelopes or the fades jump.
    maxFrameDeltaSeconds: 0.1,
};

export type SpectrumConfig = typeof bassInkSceneConfig.spectrum;
