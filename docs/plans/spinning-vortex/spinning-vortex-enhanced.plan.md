# Spinning vortex enhanced look and pillar removal
> wf-plan plan `spinning-vortex-enhanced` revision 1 | status **final** | lane full | risk R1 | base ad2e7f56aca8 | updated 2026-12-12T15:25:13.836Z
_Generated from plan.json by wf_plan.py. Edit plan.json, not this file._
## Request

> the PR #238 has a new spinning vortex visualization. The original iteration doesnt have much of an enhanced graphics mode. I want to add textures, lighting, bloom - all the things that other enhanced visualizations have already.  I also want to remove the pillars from the pillar variation of it. they dont provide any value.

## Problem

Spinning vortex (PR #238) is a raymarched nave whose enhanced look only adds an HDR target and bloom; its surfaces are flat-tinted with a headlamp, so turning enhanced graphics on changes little compared with other visualizers' enhanced looks (textured, environment-lit, tone-mapped, bloomed). Separately, the pillar variant (variant 0) adds pillars that the user finds add no value.

**Users:** Viewer who turns on enhanced graphics and expects the vortex to look as rich as other enhanced visualizers; Viewer watching the vortex cycle its three variants across song sections

**Evidence:**
- context-brief: SpinningVortexEnhancedLook.ts adds only HalfFloat target, UnrealBloomPass and gamma output; controls add only bloom
- spinningVortexShaders.ts lines 91-94: pillar branch for id 0; lighting is headlamp plus fissure, frost, strobe; no textures
- User request on PR #238

## Goals

- Enhanced look adds image-textured surfaces (sampled in the raymarch shader), richer lighting and tone-mapped bloom, at parity with the effects other enhanced visualizers use
- Basic look stays visually and computationally as it is, apart from variant 0's new shape
- Variant 0 replaces its pillars with a new distinct shape in both looks; the CPU clearance port and its tests match the shader
- Textures read as cold stone and ice, matching the existing cold crystal palette, orange fissures and cyan frost

## Non-goals

- No effect new to the repo (no depth of field, chromatic aberration, volumetric fog)
- No change to variant cadence, audio reactions, the flash cap or kick-glow contract
- No three.js upgrade and no changes to other visualizers or shared helpers beyond reuse
- No new user controls beyond what the enhanced look needs to stay tunable like other enhanced looks

## Success metrics

- Pixel diff between basic and enhanced at the card recipe frame exceeds the stated threshold, and the screenshots show textured, lit surfaces
- Enhanced frame time at most 1.5 times basic at the same render scale in PerformanceStats on the dev machine; low tier still renders in e2e
- Total JS stays within budget or the raise is justified in the PR; texture bytes load only when enhanced is on

## Constraints

- three.js r186 pinned; addons from three/addons
- Enhanced chunk is loaded lazily via loadSpinningVortexEnhanced.ts only when on; abort-safe; failure keeps the basic look (architecture.md section 8)
- Enhanced GLSL source, texture ?url imports, PMREM and RoomEnvironment live only in the lazy chunk
- No per-frame allocation; every texture, render target, PMREM target and material disposed on stop and teardown
- CPU clearance port must match the GLSL SDF line for line
- Bloom may be driven only by the capped flash (docs/plans/spinning-vortex/contracts.md)
- Image textures must be licensed for a public repo (CC0 preferred) with credits recorded
- Visual baselines and the landing card must be regenerated; coverage stays at 95%; a Total JS budget raise needs a stated PR reason

## Acceptance criteria

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC1 | any look and variant 0 active | the vortex renders across many rib-travel wraps | no pillars appear; three helical ribs travel with the nave with no visible jump at a wrap, distinct from spires (1) and pointed arches (2), and the camera line stays clear |
| AC2 | the CPU clearance port | its unit tests run | the port has no pillar term, includes the new variant 0 shape, and tests confirm it matches the shader SDF and the clearance radius for all three variants |
| AC3 | enhanced graphics on at full ramp | the material is built | it carries the ENHANCED_SURFACE define with the three texture uniforms bound, and a screenshot at the card frame differs from basic above a stated pixel-diff threshold |
| AC4 | enhanced graphics on | a frame renders | the material has non-zero uSpecular and uEnvIntensity and a bound envMap, output passes through Neutral tone mapping, bloom input is still only the capped flash, and fissure and frost stay orange and cyan (hue test on the tone-map function) |
| AC5 | enhanced graphics off | the visualizer runs | no texture or enhanced chunk request is made and the basic shader is unchanged except for pillar removal |
| AC6 | enhanced graphics toggled on and off repeatedly or the route left | the look stops | all textures, render targets and passes are disposed, tone mapping is restored and no WebGL context warning appears |
| AC7 | the texture load or half-float support fails | enhanced is requested | the basic look keeps rendering with no page error |
| AC8 | the change is complete | CI runs on PR #238 | format, lint, typecheck, coverage, build, size budget and e2e (with regenerated visual baselines and card image) pass |
| AC9 | enhanced is switched on | the fade runs | uEnhance starts at 0 on the first enhanced frame, rises monotonically to 1 over about 0.6 s (snaps under reduced motion), output at 0 equals basic, and a toggle off mid-ramp returns to basic at once |
| AC10 | the enhanced material fails to compile or link, or PMREM build fails | the loader warms it up with compileAsync and checks program diagnostics | the loader resolves null, disposes everything and the basic look keeps rendering with no page error |

## Decisions

| ID | Question | Answer | Decided by | Rationale |
| --- | --- | --- | --- | --- |
| D1 | Where does the work land? | Commit onto feat/spinning-vortex (PR #238) before it merges. | user |  |
| D2 | Texture source for the enhanced look? | Committed image files (licensed, e.g. CC0), loaded lazily with the enhanced look. | user |  |
| D3 | Effect scope? | Parity with the effects other enhanced visualizers already use; no effect new to the repo. | user |  |
| D4 | What does variant 0 become without pillars? | A new shape replaces the pillars in slot 0; three variant slots, VARIANT_COUNT and the cadence stay unchanged. The specific shape is chosen in Develop. | user | User chose 'Replace with a new shape' over a plain nave or two variants. |
| D5 | Closest reference for the enhanced look? | cubes enhanced look (loader, EffectComposer, UnrealBloomPass, OutputPass, tone mapping restored on dispose); dancing-character for environment light. | repo-fact |  |
| D6 | Material theme of the textures? | Cold stone and ice: weathered stone with frosted crystal detail. | user |  |
| D7 | Framing confirmed? | Yes, framing confirmed as written. | user |  |
| D8 | Which shape replaces the pillars in variant 0? | Three helical ice ribs that spiral along the wall with the twist, kept outside the clearance radius. | user |  |
| D9 | Tone mapping operator, render ownership and environment light source? | Keep the look's own HDR target and output fragment (no EffectComposer swap, renderer.toneMapping untouched). The output fragment applies three's Neutral tone mapping (chosen over AgX because it keeps the orange fissure and cyan frost hues) with an exposure from the enhanced config, mixed with the existing gamma output by uEnhance. Environment light is a PMREM of RoomEnvironment (dancing-character pattern) sampled through three's cube_uv_reflection_fragment with the CUBEUV defines and envMap uniform wired by hand. | planner assumption (confirm) | Parity effects (D3) while keeping the existing render ownership and avoiding a global tone-mapping leak (critic F2). |
| D10 | How does the enhanced look appear when switched on? | Basic keeps rendering while the loader builds textures, PMREM and compiles the material; then uEnhance ramps 0 to 1 over about 0.6 s, driving the surface, specular, environment and tone-map mix together, so at uEnhance 0 the enhanced output equals basic. Reduced motion snaps to 1. Toggling off mid-ramp stops at once; a load finishing after toggle-off is disposed. | planner assumption (confirm) | Removes the handoff pop the critic identified (F3). |

## Options considered

Weights: fit 30%, risk 25%, effort 20%, ux 15%, reversibility 10%. Scores 1-5, higher is better.

| ID | Lens | Summary | fit | risk | effort | ux | reversibility | Covers all ACs | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | minimal | Add an ENHANCED shader define that triplanar-samples two small committed stone/ice textures and adds spec plus hemisphere ambient, wrap the existing HDR path in a cubes-style composer with tone mapping, and swap the pillars for periodic hoop ribs. | 2 | 4 | 4 | 3 | 4 | yes | 3.25 |
| O2 | robust | Replace pillars with a fluted nave (8 continuous inward ridges that follow the twist), and build the enhanced variant as a separate #define-gated shader path with triplanar stone/ice textures, PMREM environment light, specular, AgX tone mapping and flash-only bloom, behind a fully tracked disposal ledger and a single failure path. | 3 | 4 | 2 | 3 | 4 | yes | 3.15 |
| O3 | experience | Enhanced look loads textures in the background while basic keeps rendering, then fades in triplanar stone/ice, specular plus environment light, tone mapping and bloom over about 0.6 s; variant 0 becomes helical ice ribs that spiral with the vortex. | 5 | 3 | 2 | 5 | 4 | yes | 3.8 |
| **O4** (chosen) | hybrid | O3's experience (helical ice ribs, background texture load with fade-in, triplanar stone and ice with distance LOD, specular plus PMREM environment light, cubes-style tone mapping and flash-only bloom) hardened with O2's safety net: ordered idempotent disposal, abort and failure lifecycle tests, a basic-shader snapshot test and an SDF gradient test. | 5 | 4 | 2 | 5 | 4 | yes | 4.05 |

## Decision

**O4**: O3's experience (helical ice ribs, background texture load with fade-in, triplanar stone and ice with distance LOD, specular plus PMREM environment light, cubes-style tone mapping and flash-only bloom) hardened with O2's safety net: ordered idempotent disposal, abort and failure lifecycle tests, a basic-shader snapshot test and an SDF gradient test.

O4 scores highest: it carries the user's chosen helical ribs (D8) and O3's no-pop switch-on, and adds O2's disposal and failure tests, which lower risk on AC6 and AC7 for little extra effort over O3. O1 is cheaper but uses hoop ribs and analytic ambient only; O2 uses the fluted shape the user did not pick.

**Approach:**
- From O3: variant 0 becomes three helical ribs (polar angle twisted by z, repeated three times, rounded rib at the wall radius outside the clearance radius); the pillar branch is deleted; the CPU clearance port mirrors it with shared exported constants.
- From O3: three small CC0 images (stone albedo, packed stone normal plus roughness, ice frost detail), imported with ?url only inside the lazy chunk and loaded in parallel by a new spinningVortexTextures.ts; basic keeps rendering until they resolve, then uEnhance ramps 0 to 1 over about 0.6 s.
- From O3: ENHANCED_SURFACE define next to HDR_OUTPUT; triplanar sampling with a distance LOD fade, stone to ice blend by height and frost mask, normal-map perturbation, GGX-style headlamp specular, PMREM RoomEnvironment ambient; fissure, frost and strobe stay the only emissive bloom drivers.
- From O2: one ordered idempotent dispose for textures, PMREM target, composer targets, passes and the enhanced material; tone mapping remembered and restored; abort checked after every await, partial results disposed; any failure resolves null so the host keeps basic.
- From O2: mocked-GL lifecycle tests (toggle N times, abort mid-load, texture failure), a snapshot test of the basic shader source with no enhanced defines, and a numeric gradient test bounding the helical SDF so the march stays safe.

## Design

Two independent changes on PR #238. (1) The variant 0 pillar term becomes three helical ice ribs in both looks, continuous across rib-travel wraps and mirrored in the CPU clearance port. (2) The enhanced look keeps its own HDR target and output fragment but gains an ENHANCED_SURFACE shader block (source in enhanced/, injected by the lazy chunk) that samples three committed CC0 stone and ice textures triplanar with explicit LOD, adds whiteout-blended normal detail, GGX headlamp specular and PMREM RoomEnvironment ambient, and outputs through Neutral tone mapping mixed by uEnhance, with the existing UnrealBloomPass still fed only by the capped flash. The loader builds textures, PMREM and compiles the material before resolving, so basic keeps rendering and any failure falls back to basic.

### Components
| Name | Responsibility | Location |
| --- | --- | --- |
| variantSdf / map | Helical ribs for id 0; pillars removed | app/features/visualizers/spinning-vortex/spinningVortexShaders.ts |
| Clearance port | CPU mirror of the SDF incl. helical ribs | app/features/visualizers/spinning-vortex/spinningVortexClearance.ts |
| Texture loader | Load, configure and dispose textures | app/features/visualizers/spinning-vortex/enhanced/spinningVortexTextures.ts |
| Enhanced look | Composer, PMREM, tone mapping, fade, disposal | app/features/visualizers/spinning-vortex/enhanced/SpinningVortexEnhancedLook.ts |
| Enhanced config | Texture scale, LOD distance, specular, env intensity, fade time | app/features/visualizers/spinning-vortex/enhanced/spinningVortexEnhancedConfig.ts |

### Contracts (freeze before dependent work)

- **C1 Helical rib SDF parity** (internal module contract): Variant 0 SDF = three helical ribs in the twisted frame: phase = HELIX_PITCH * (z + ribTravel), angle repeated three times, rounded rib of HELIX_RIB_RADIUS at the wall, distance scaled to keep the gradient at or below 1. HELIX_PITCH * RIB_SPACING must be an integer multiple of 2*pi/3 so the helix is continuous across a ribTravel wrap. Constants exported from spinningVortexConfig.ts and interpolated into the GLSL; the CPU port reads the same values and takes ribTravel; ribs never enter CLEARANCE_RADIUS; VARIANT_COUNT stays 3.
- **C2 Enhanced loader** (function): loadSpinningVortexTextures(signal) resolves { stoneAlbedo, stoneNormalRough, iceDetail, dispose } or rejects, disposing partial results. loadSpinningVortexEnhanced then builds the RoomEnvironment PMREM and the enhanced material, calls renderer.compileAsync and checks program diagnostics; it checks signal.aborted after every await, never rejects, and resolves null (all disposed) on any failure.
- **C3 ENHANCED_SURFACE shader interface** (shader): The enhanced GLSL lives in enhanced/ and is injected into MARCH_FRAGMENT at a marker by the lazy chunk, so the basic chunk ships no enhanced source. Define ENHANCED_SURFACE (only with HDR_OUTPUT), plus ENVMAP_TYPE_CUBE_UV and the CUBEUV_TEXEL_WIDTH/HEIGHT/MAX_MIP defines from the PMREM target. Uniforms: uStoneAlbedo, uStoneNormalRough, uIceDetail, envMap, uEnvIntensity, uSpecular, uTexScale, uExposure, uEnhance. Sampling uses textureLod with LOD from hit distance t and the pixel footprint (no implicit derivatives in the divergent hit branch). Triplanar coordinates use the same twisted p as map() with ribTravel added along z; the texture period divides RIB_SPACING. Normal maps blend with the whiteout method in the twisted frame; the normal is rotated back to world for lighting. Without injection the basic shader source is unchanged.

### Data

Three 512 px tileable images (WebP or AVIF supported by TextureLoader in Chromium, about 300 kB total) under enhanced/assets with a CREDITS.md listing source URLs and CC0 license.

### UX

Toggling enhanced on: no stall; basic stays until textures resolve, then a 0.6 s fade. Toggling off: immediate return to basic. The existing bloom control stays; no new controls are planned.

### Accessibility

No change to controls or flashing: bloom input stays the capped flash, so the flash cap contract holds.

### Security and privacy

Static first-party assets only; no new network origins.

### Observability

PerformanceStats frame time basic vs enhanced in npm run dev with a stated threshold (enhanced at most 1.5 times basic at the same render scale); debug:viz recording to confirm reactions unchanged; npm run size run before S3 to record headroom.

### Rollout and rollback

Commits onto feat/spinning-vortex before PR #238 merges; visual baselines and card regenerated in the PR; rollback by reverting the commits or the Cloudflare deployment.

## Test strategy

- **Unit:** Clearance port: helical term matches golden SDF samples, never enters the clearance radius, is continuous across a ribTravel wrap, and a config assertion checks HELIX_PITCH * RIB_SPACING is a multiple of 2*pi/3 and the texture period divides RIB_SPACING; numeric gradient at or below 1. Basic shader source snapshot (no injection). Neutral tone-map hue test for fissure orange and frost cyan. Loader: abort mid-load, texture failure, compile diagnostic failure each resolve null with everything disposed. Look: defines and uniforms bound (AC3, AC4), fade monotonic from 0, reduced-motion snap, toggle mid-ramp, idempotent dispose.
- **Integration:** useSpinningVortexScene with injected fakes: start then stop enhanced during load leaves basic rendering with nothing leaked; a late load after toggle-off is disposed.
- **End-to-end:** New spinning-vortex enhanced e2e: no texture request when enhanced is off, texture requests when on, toggle loop keeps one live WebGL context, console clean (the fixtures already fail on console errors including shader errors). Pixel-diff check basic vs enhanced at a fixed frame. Regenerated visual baselines and landing card.
- **Manual:** npm run dev: cycle all three variants in both looks, confirm helical ribs travel without jumps, stone and ice textures do not swim or pop at wraps, specular and bloom on flashes, fade on enable; watch for WebGL warnings.
- **Non-functional:** npm run size before S3 and at the end; frame time threshold check; Lighthouse on / unchanged since assets are lazy.

## Risks

| ID | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| K1 | Triplanar plus environment sampling drops frame rate on integrated GPUs | medium | medium | Distance LOD fade, sample only on hit, rely on the existing render-scale tier; tune uLodDistance. |
| K2 | Helical SDF breaks the Lipschitz bound and the march overshoots, causing holes | medium | medium | Scale factor on the rib distance and a numeric gradient unit test. |
| K3 | Texture license or provenance gap in a public repo | low | high | Use CC0 sources only (ambientCG or Poly Haven), record URLs in CREDITS.md. |
| K4 | Visual baselines and card image churn or flake under software WebGL | medium | low | Regenerate via the Update visual snapshots workflow and cards:capture --install; review diffs. |
| K5 | Textures swim or pop at rib-travel wraps on the twisting nave | medium | medium | C3: triplanar coordinates from the twisted p with ribTravel along z, texture period dividing RIB_SPACING, asserted in a config unit test and checked manually. |
| K6 | Total JS headroom after the recent raise is unknown | medium | low | Enhanced GLSL and PMREM code stay in the lazy chunk; npm run size before S3; any raise justified in the PR. |

## Delivery slices

| ID | Slice | Depends on | ACs | Contracts | Risk | Size | Draft paths |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | Helical ice ribs replace pillars: Variant 0 renders three helical ribs in both looks, continuous across wraps; CPU port and tests match. |  | AC1, AC2 | C1 | R1 | M | app/features/visualizers/spinning-vortex/spinningVortexShaders.ts, app/features/visualizers/spinning-vortex/spinningVortexClearance.ts, app/features/visualizers/spinning-vortex/spinningVortexClearance.test.ts, app/features/visualizers/spinning-vortex/spinningVortexConfig.ts |
| S2 | Texture assets, loader and warm-up: Three CC0 images with credits; abort-safe loader that builds textures and PMREM and compiles the enhanced material, resolving null on any failure; unit tested. |  | AC5, AC7, AC10 | C2 | R1 | S | app/features/visualizers/spinning-vortex/enhanced/assets/, app/features/visualizers/spinning-vortex/enhanced/spinningVortexTextures.ts, app/features/visualizers/spinning-vortex/enhanced/spinningVortexTextures.test.ts, app/features/visualizers/spinning-vortex/enhanced/loadSpinningVortexEnhanced.ts |
| S3 | Enhanced surface, lighting and tone-mapped bloom: Injected ENHANCED_SURFACE shader block, PMREM ambient, specular, Neutral tone mapping in the look's output fragment, uEnhance fade and ordered disposal, with lifecycle tests. | S1, S2 | AC3, AC4, AC6, AC7, AC9 | C2, C3 | R1 | L | app/features/visualizers/spinning-vortex/spinningVortexShaders.ts, app/features/visualizers/spinning-vortex/spinningVortexView.ts, app/features/visualizers/spinning-vortex/enhanced/spinningVortexEnhancedShader.ts, app/features/visualizers/spinning-vortex/enhanced/SpinningVortexEnhancedLook.ts, app/features/visualizers/spinning-vortex/enhanced/spinningVortexEnhancedConfig.ts, app/features/visualizers/spinning-vortex/useSpinningVortexScene.ts |
| S4 | Gates, baselines and card: New spinning-vortex enhanced e2e (requests, context, console, pixel diff), regenerated visual baselines and landing card, size budget, dev check; all CI gates green. | S3 | AC3, AC5, AC8 |  | R1 | S | e2e/spinning-vortex-enhanced.spec.ts, public/visualization-images/, scripts/card-images/recipes.ts, .size-limit.json |

## Open questions

| ID | Question | Owner | Blocking |
| --- | --- | --- | --- |
| Q1 | Which specific CC0 stone and ice textures (ambientCG or Poly Haven) best fit the cold palette? | implementer, reviewed by Trevor in npm run dev | no |

## Critic pre-mortem

Passes: 1. Verdict: sound with fixes

| ID | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| F1 | high | C1 defines the helical ribs as 'angle twisted by z times HELIX_PITCH' but does not say which z or how the helix scrolls and wraps. In spinningVortexShaders.ts map() the camera-relative p.z is what the existing twist uses, while everything that moves with the flight uses ribCell(), which adds uRibTravel. uRibTravel is wrapped to RIB_SPACING = 4 (spinningVortexConfig.ts). If the helix phase uses plain p.z, the ribs do not travel with the nave and read as a fixed screw. If it uses p.z + uRibTravel, the phase jumps at every wrap unless HELIX_PITCH * RIB_SPACING is a multiple of 2*pi/3. The plan has no such constraint, and AC1, AC2 and the numeric gradient test do not check it. The same CPU/GLSL phase must also be mirrored in spinningVortexClearance.ts, which takes ribTravel as an input. | Fixed: C1 now defines phase = HELIX_PITCH * (z + ribTravel) with HELIX_PITCH * RIB_SPACING a multiple of 2*pi/3; unit tests assert the constraint and continuity across a wrap in the CPU port; AC1 covers it. |
| F2 | high | D9 (planner-assumption) swaps the look's own gamma OUTPUT_FRAGMENT for a cubes-style EffectComposer, OutputPass and tone mapping. SpinningVortexEnhancedLook.ts documents that a Bloom of 0 gives the same picture as the standard look. The look does not use a composer today: the view's march writes into look.target and the host calls renderHdr/render. The plan lists no test or contract change for that guarantee or for the new render ownership. AgX or Neutral also compresses and desaturates the 2.2x orange fissure and 1.5x cyan frost emissives, which cuts against the goal of keeping the orange and cyan palette. The plan names no operator: O1 says AgX, O3 says Neutral, and D9 only says 'same as cubes'. A global renderer.toneMapping that OutputPass reads is also a leak risk if dispose misses a path. | Fixed: D9 keeps the look's own target and output fragment (no composer swap, renderer.toneMapping untouched), names Neutral tone mapping with uExposure, mixed by uEnhance so Bloom 0 and uEnhance 0 equal basic; AC4 adds a fissure and frost hue test. |
| F3 | high | D10 says the switch-on fades in through uEnhance over 0.6 s so there is no pop. But the basic look outputs gamma sRGB straight to the canvas, and enhanced goes through the HDR target, bloom and tone map. Even at uEnhance = 0 the enhanced pipeline differs from basic (tone curve, bloom base, exposure), so the pop happens at the handoff and the uniform ramp does not hide it. The ramp also does not cover toggling off during the fade, a texture load that completes after a toggle off then on, or reduced motion (the fade is motion-independent but needs a stated rule). The plan gives no AC for the fade. | Fixed: D10 ramps the surface and tone-map mix together so output at uEnhance 0 equals basic; AC9 covers start, monotonic ramp, reduced-motion snap and toggle mid-ramp; late loads after toggle-off are disposed. |
| F4 | high | ENHANCED_SURFACE samples textures inside `if (hit > 0.5)` after a data-dependent march loop (MARCH_FRAGMENT main). Implicit derivatives from texture2D in non-uniform control flow are undefined in GLSL. That gives shimmer or wrong mips along silhouettes and at the half-resolution upscale seams. The plan only says 'distance LOD fade' and never says how the mip level is chosen. Triplanar with a normal map also needs a stated blending scheme (whiteout or UDN). That scheme has to work with a normalAt() that is computed in the untwisted world frame while the SDF is evaluated in the twisted frame. | Fixed: C3 requires textureLod with LOD from t and pixel footprint, whiteout normal blend in the twisted frame, normal rotated back to world. |
| F5 | medium | K5's mitigation for texture swimming is 'twisted frame plus wrapped rib travel'. Wrapped travel resets every 4 units, so texture coordinates jump at each wrap unless the texture period divides RIB_SPACING. The mitigation is attributed to O2, which was not chosen, so no component or AC owns it. It will show up as a visible pop on every beat. The nave also twists with z, so world-space triplanar on a twisting surface shears. | Fixed: C3 owns it (twisted p plus ribTravel along z, texture period divides RIB_SPACING), K5 updated, config unit test and manual check added. |
| F6 | high | AC7 and C2 cover texture load and half-float failure. The riskier failures are not covered. The ENHANCED_SURFACE material compiles lazily at the first renderHdr, so a GLSL compile or link error would not throw in the constructor and would not resolve null; three.js only logs it and the frame goes black, with no fallback to basic. Sampling PMREM through three's cube_uv_reflection_fragment in a raw ShaderMaterial also needs ENVMAP_TYPE_CUBE_UV, CUBEUV_TEXEL_WIDTH, CUBEUV_TEXEL_HEIGHT and CUBEUV_MAX_MIP defines and the envMap uniform wired by hand. Those are easy to get wrong and invisible in mocked-GL tests. PMREM generation of RoomEnvironment plus a shader compile of a heavy march on the enable frame also contradicts the 'no stall' claim in UX and D10. | Fixed: C2 builds PMREM and compiles the material with compileAsync and checks program diagnostics before resolving; AC10 and loader tests cover compile failure; CUBEUV defines named in C3; e2e fixtures fail on shader console errors. |
| F7 | medium | The plan puts the ENHANCED_SURFACE GLSL block in spinningVortexShaders.ts. The basic view imports that module eagerly, so the extra GLSL text ships in the main vortex chunk and counts toward Total JS even when enhanced is off. This conflicts with 'Enhanced chunk is loaded lazily'. The plan assumes the budget moves only if needed because 'textures are not JS'. The last commit just raised the Total JS limit to 424.75 kB, so headroom is unknown (the brief says npm run size was not run). RoomEnvironment, PMREM, OutputPass and the new loader add more JS that dancing-character and cubes may not share in the vortex chunk. | Fixed: enhanced GLSL lives in enhanced/spinningVortexEnhancedShader.ts and is injected by the lazy chunk; npm run size runs before S3 (K6); any raise justified in the PR. |
| F8 | medium | Most criteria cannot be observed by CI as written. AC1 'visibly distinct' and AC3 'visibly differ' are verified only by manual screenshots. AC4 'lighting adds specular and ambient' has no measurable check. The e2e plan says the enhanced asset-request check is 'updated', but e2e/enhanced-graphics.spec.ts only covers the dancing-character route (its request regex lists only dancer assets) and has no spinning-vortex test. AC5, AC6 and AC7 therefore need a new vortex e2e, not an update, and they run on software GL (low tier), which may fall below the 32 px bloom floor. The frame-rate metric is 'comparable to cubes on the dev machine', which is subjective and ignores the low tier and integrated GPUs named in K1. | Fixed: S4 adds a new spinning-vortex enhanced e2e; AC3 and AC4 are assertions on defines, uniforms and a pixel diff; frame-time metric is now enhanced at most 1.5 times basic. |

## Hand-off

A wf-build draft DAG with 4 task(s) and 3 contract(s) to freeze first is embedded in plan.json under `handoff.wf_build` (plan hash `acbc11142282b00e`).
